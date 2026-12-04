// SPDX-License-Identifier: MIT
pragma solidity ^0.8.29;

import {MarketClock} from "./lib/MarketClock.sol";
import {SuuruRules} from "./lib/SuuruRules.sol";
import {PoolPrice} from "./lib/PoolPrice.sol";
import {FullMath} from "./lib/FullMath.sol";
import {IERC20, IFeed, ISwapRouter02, ICallbackProxy, IReactFaucet} from "./interfaces/External.sol";

/// @title SuuruVault
/// @notice One owner's stock tokens and the rules that look after them. The owner's own reactive contract on
///         Reactive Network (the watcher) decides when to act; this vault checks again with its own prices before
///         it moves anything, and only ever trades between the owner's chosen tokens and US dollars.
/// @dev    What it can never do:
///         - send any token or ETH to anyone but the owner (withdrawals), Uniswap (swaps) or Reactive (fuel);
///         - go over the owner's per-action or per-day caps, or trade worse than the slippage limit;
///         - stop the owner from withdrawing: pause, caps and a missing watcher never block `withdraw`.
///         No admin, no upgrade, no fee. Deployed as one EIP-1167 clone per owner by SuuruFactory.
contract SuuruVault {
    using SuuruRules for SuuruRules.Rules;

    uint256 internal constant BPS = 10_000;
    uint8 internal constant CASH = 255;

    struct Chain {
        address router; // Uniswap SwapRouter02
        address usd; // USDG on Robinhood Chain, test USD on testnet
        address proxy; // Reactive callback proxy on this chain
        address faucet; // Reactive testnet faucet (zero on mainnet)
    }

    struct Holding {
        address token;
        address pool; // the owner's pinned Uniswap v3 stock/USD pool
        address feed; // Chainlink 24/5 feed: the real market price
        address feed247; // optional Chainlink 24/7 feed: a second witness (zero if none)
        uint24 fee;
        uint16 target; // share of the vault in bps (the rest is cash)
        uint8 dec;
        bool stock0; // stock is the pool's token0
    }

    address public factory;
    address public owner;
    address public watcher;
    Chain public chain;
    Holding[] internal _holdings;
    SuuruRules.Rules internal _rules;
    SuuruRules.Spend public spend;
    bool public paused;
    address public agent;
    bool public agentFrozen;
    uint40 public lastAlive;
    uint8 public usdDec;

    /// @notice The current closed window, for the weekend report: what was held at the close and what Suuru did.
    struct Window {
        uint40 closedAt;
        uint40 reopenSeenAt;
        uint16 actions;
        bool open;
        uint256 cash;
    }

    Window public window;
    mapping(uint256 => uint256) public heldAtClose;
    mapping(uint256 => uint256) public squeezeCash; // dollars a squeeze sale raised, per holding, to buy back
    /// @notice A holding Suuru sold on a stop-loss. Rebalancing never buys it back; only the owner re-arms it.
    mapping(uint256 => bool) public stopped;

    event Started(address indexed owner, address indexed watcher);
    event Acted(
        uint8 indexed signal,
        uint8 indexed i,
        uint256 amountIn,
        uint256 amountOut,
        uint256 pool8,
        uint256 real8,
        uint8 market
    );
    event Skipped(uint8 indexed signal, uint8 indexed i, string why);
    event Rearmed(uint8 indexed i);
    event Rebalanced(uint8 indexed from, uint8 indexed to, uint256 amountIn, uint256 amountOut);
    event Alive(uint256 at, uint8 market);
    event Snapshot(uint8 indexed i, uint256 pool8, uint256 real8, uint256 realAt, uint256 alt8);
    event RulesSet(SuuruRules.Rules rules);
    event TargetsSet(uint16[] targets);
    event Paused(bool on);
    event AgentSet(address indexed agent);
    event AgentFrozen(string why);
    event AgentTraded(
        address indexed agent,
        uint8 from,
        uint8 to,
        uint256 amountIn,
        uint256 amountOut,
        uint256 valueIn,
        uint256 valueOut
    );
    event Withdrawn(address indexed token, uint256 amount);
    event Refuelled(uint256 watcherWei, uint256 callbackWei);
    event LowFuel();
    /// @notice After a closed window: the vault's value now vs. if it had simply held what it had at the close,
    ///         both at today's traded prices (USD token units).
    event WeekendReport(uint256 closedAt, uint256 reportedAt, uint256 valueIfHeld, uint256 valueNow, uint16 actions);

    modifier onlyOwner() {
        require(msg.sender == owner, "owner");
        _;
    }

    /// @dev Callbacks: sent by Reactive's proxy, and the proxy writes the sending reactive contract into `rvm`.
    modifier fromWatcher(address rvm) {
        require(msg.sender == chain.proxy && rvm == watcher, "watcher");
        _;
    }

    function init(
        address owner_,
        address watcher_,
        Chain calldata c,
        Holding[] calldata hs,
        SuuruRules.Rules calldata r
    ) external {
        require(factory == address(0), "init");
        factory = msg.sender;
        owner = owner_;
        watcher = watcher_;
        chain = c;
        usdDec = IERC20(c.usd).decimals();
        uint256 sum;
        for (uint256 i; i < hs.length; i++) {
            _holdings.push(hs[i]);
            sum += hs[i].target;
        }
        require(hs.length > 0 && hs.length < CASH && sum <= BPS, "holdings");
        SuuruRules.check(r);
        _rules = r;
        emit Started(owner_, watcher_);
        emit RulesSet(r);
    }

    // ------------------------------------------------------------------------------------------- views

    function holdings() external view returns (Holding[] memory) {
        return _holdings;
    }

    function rules() external view returns (SuuruRules.Rules memory) {
        return _rules;
    }

    function market() public view returns (MarketClock.State) {
        return MarketClock.state(block.timestamp);
    }

    /// @notice Traded price, real price (and when it was set), and the 24/7 witness (0 if none), 8 decimals.
    function prices(uint256 i) public view returns (uint256 pool8, uint256 real8, uint256 realAt, uint256 alt8) {
        Holding storage x = _holdings[i];
        pool8 = PoolPrice.read(x.pool, x.token, x.dec, usdDec);
        (real8, realAt) = _feed(x.feed);
        if (x.feed247 != address(0)) (alt8,) = _feed(x.feed247);
    }

    /// @notice US dollars (USD token units) held in each holding at the traded price, then cash last.
    function values() public view returns (uint256[] memory v) {
        uint256 n = _holdings.length;
        v = new uint256[](n + 1);
        for (uint256 i; i < n; i++) {
            (uint256 p,,,) = prices(i);
            v[i] = _toUsd(IERC20(_holdings[i].token).balanceOf(address(this)), p, _holdings[i].dec);
        }
        v[n] = IERC20(chain.usd).balanceOf(address(this));
    }

    // --------------------------------------------------------------------------------------- callbacks

    /// @notice The watcher saw a signal for holding `i` at traded price `seen8`. Checked again here first.
    function act(address rvm, uint8 signal, uint8 i, uint256 seen8) external fromWatcher(rvm) {
        if (paused) return _skip(signal, i, "paused");
        if (i >= _holdings.length) return _skip(signal, i, "holding");
        Holding storage x = _holdings[i];
        (uint256 p, uint256 real,,) = prices(i);
        MarketClock.State m = market();
        SuuruRules.Rules memory r = _rules;
        if (m == MarketClock.State.CLOSED) _openWindow();

        if (signal == uint8(SuuruRules.Signal.STOP)) {
            // Fresh check: the price must not have recovered past the slippage limit since the watcher saw it.
            if (p * BPS > seen8 * (BPS + r.slippageBps)) return _skip(signal, i, "recovered");
            // While the market is not closed the real price follows it: never sell into a pool far below the real price
            // (one pool dumped or manipulated). While closed the real price is frozen, so patience guards instead.
            if (m != MarketClock.State.CLOSED && p * BPS < real * (BPS - r.stopOpenBps / 2)) {
                return _skip(signal, i, "pool far below the real price");
            }
            // After a stop-loss the stock stays sold: rebalancing must not buy it straight back (found by the user).
            if (_sellStock(signal, i, IERC20(x.token).balanceOf(address(this)), p, real, m, false)) stopped[i] = true;
        } else if (signal == uint8(SuuruRules.Signal.SQUEEZE)) {
            if (m != MarketClock.State.CLOSED) return _skip(signal, i, "market open");
            if (p * BPS < real * (BPS + r.squeezeBps)) return _skip(signal, i, "no squeeze");
            uint256 amt = IERC20(x.token).balanceOf(address(this)) * r.squeezeSellBps / BPS;
            _sellStock(signal, i, amt, p, real, m, true);
        } else if (signal == uint8(SuuruRules.Signal.BUYBACK)) {
            if (m == MarketClock.State.CLOSED) return _skip(signal, i, "market closed");
            uint256 cash = squeezeCash[i];
            if (cash == 0) return _skip(signal, i, "nothing to buy back");
            uint256 got = _allow(cash);
            if (got == 0) return _skip(signal, i, "caps");
            squeezeCash[i] = cash - got;
            uint256 out = _swap(chain.usd, x.token, x.fee, got, _minTokens(got, p, x.dec, r.slippageBps));
            if (window.open) window.actions++;
            emit Acted(signal, i, got, out, p, real, uint8(m));
        } else {
            _skip(signal, i, "signal");
        }
    }

    /// @notice Heartbeat from the watcher's timer; also the rebalance check while the market is not closed.
    function tick(address rvm) external fromWatcher(rvm) {
        MarketClock.State m = market();
        lastAlive = uint40(block.timestamp);
        emit Alive(block.timestamp, uint8(m));
        if (m == MarketClock.State.CLOSED) {
            _openWindow();
            return;
        }
        if (window.open) {
            // report on the first tick at least 10 minutes after the reopen, so buy-backs are counted
            if (window.reopenSeenAt == 0) window.reopenSeenAt = uint40(block.timestamp);
            else if (block.timestamp >= uint256(window.reopenSeenAt) + 10 minutes) _report();
        }
        if (paused) return;
        if (_retryBuyBack()) return;
        _rebalanceOnce();
    }

    /// @dev A buy-back the caps or the cooldown put off is retried on the next tick while the market is not closed.
    function _retryBuyBack() internal returns (bool done) {
        for (uint256 i; i < _holdings.length; i++) {
            uint256 cash = squeezeCash[i];
            if (cash == 0) continue;
            uint256 got = _allow(cash);
            if (got == 0) return false;
            Holding storage x = _holdings[i];
            (uint256 p, uint256 real,,) = prices(i);
            squeezeCash[i] = cash - got;
            uint256 out = _swap(chain.usd, x.token, x.fee, got, _minTokens(got, p, x.dec, _rules.slippageBps));
            emit Acted(uint8(SuuruRules.Signal.BUYBACK), uint8(i), got, out, p, real, uint8(market()));
            return true;
        }
    }

    /// @notice Let Suuru buy a stopped holding again (it is then rebalanced to its target like the others).
    function rearm(uint256 i) external onlyOwner {
        require(i < _holdings.length, "holding");
        stopped[i] = false;
        emit Rearmed(uint8(i));
    }

    /// @notice The weekend report can also be asked for by the owner once the market is open again.
    function reportNow() external onlyOwner {
        require(window.open && market() != MarketClock.State.CLOSED, "no closed window to report");
        _report();
    }

    function _openWindow() internal {
        if (window.open) return;
        window = Window(uint40(block.timestamp), 0, 0, true, IERC20(chain.usd).balanceOf(address(this)));
        for (uint256 i; i < _holdings.length; i++) {
            heldAtClose[i] = IERC20(_holdings[i].token).balanceOf(address(this));
        }
    }

    function _report() internal {
        uint256 held = window.cash;
        uint256 now_;
        uint256[] memory v = values();
        for (uint256 i; i < _holdings.length; i++) {
            (uint256 p,,,) = prices(i);
            held += _toUsd(heldAtClose[i], p, _holdings[i].dec);
            now_ += v[i];
        }
        now_ += v[_holdings.length];
        emit WeekendReport(window.closedAt, block.timestamp, held, now_, window.actions);
        window.open = false;
    }

    /// @notice Catch-up after any gap: publish every price so the watcher can decide again from fresh data.
    function sync(address rvm) external fromWatcher(rvm) {
        _snapshot();
    }

    /// @notice The watcher's agent leash: freeze the agent the moment it breaks a limit.
    function freezeAgent(address rvm, string calldata why) external fromWatcher(rvm) {
        agentFrozen = true;
        emit AgentFrozen(why);
    }

    /// @notice The watcher is low on fuel. On testnet the vault's ETH tank buys it more through Reactive's faucet;
    ///         on mainnet it raises LowFuel for the owner (REACT must be added on Reactive Network).
    function refuel(address rvm, uint256 watcherWei, uint256 callbackWei) external fromWatcher(rvm) {
        if (watcherWei > 0.01 ether) watcherWei = 0.01 ether;
        if (callbackWei > 0.01 ether) callbackWei = 0.01 ether;
        if (chain.faucet == address(0)) watcherWei = 0;
        uint256 bal = address(this).balance;
        if (bal < watcherWei + callbackWei) {
            // pay what the tank holds, callbacks first, and tell the owner it needs topping up
            emit LowFuel();
            if (callbackWei > bal) callbackWei = bal;
            watcherWei = bal - callbackWei;
        }
        if (watcherWei > 0) IReactFaucet(chain.faucet).request{value: watcherWei}(watcher);
        if (callbackWei > 0) ICallbackProxy(chain.proxy).depositTo{value: callbackWei}(address(this));
        if (chain.faucet == address(0)) emit LowFuel();
        emit Refuelled(watcherWei, callbackWei);
    }

    // ------------------------------------------------------------------------------------------- owner

    function withdraw(address token, uint256 amount) external onlyOwner {
        uint256 bal = IERC20(token).balanceOf(address(this));
        if (amount > bal) amount = bal;
        require(IERC20(token).transfer(owner, amount), "transfer");
        emit Withdrawn(token, amount);
    }

    function withdrawEth(uint256 amount) external onlyOwner {
        if (amount > address(this).balance) amount = address(this).balance;
        (bool ok,) = owner.call{value: amount}("");
        require(ok, "eth");
        emit Withdrawn(address(0), amount);
    }

    function setRules(SuuruRules.Rules calldata r) external onlyOwner {
        SuuruRules.check(r);
        _rules = r;
        emit RulesSet(r);
    }

    function setTargets(uint16[] calldata t) external onlyOwner {
        require(t.length == _holdings.length, "length");
        uint256 sum;
        for (uint256 i; i < t.length; i++) {
            _holdings[i].target = t[i];
            sum += t[i];
        }
        require(sum <= BPS, "targets");
        emit TargetsSet(t);
    }

    function setPaused(bool on) external onlyOwner {
        paused = on;
        emit Paused(on);
    }

    /// @notice Let a bot or AI agent trade this vault, inside the same caps. Zero removes it.
    function setAgent(address a) external onlyOwner {
        agent = a;
        agentFrozen = false;
        emit AgentSet(a);
    }

    /// @notice Callback fuel for this vault at Reactive's proxy. Anyone may add.
    function fuelCallbacks() external payable {
        ICallbackProxy(chain.proxy).depositTo{value: msg.value}(address(this));
    }

    receive() external payable {}

    // ------------------------------------------------------------------------------------------- agent

    /// @notice A trade by the owner's agent: holding index or 255 for cash, both ways. Caps apply.
    function agentTrade(uint8 from, uint8 to, uint256 amountIn, uint256 minOut) external returns (uint256 out) {
        require(msg.sender == agent && agent != address(0), "agent");
        require(!agentFrozen && !paused, "frozen");
        require(from != to && (from == CASH || to == CASH), "pair");
        uint8 si = from == CASH ? to : from;
        Holding storage x = _holdings[si];
        (uint256 p,,,) = prices(si);
        uint256 valueIn = from == CASH ? amountIn : _toUsd(amountIn, p, x.dec);
        require(_allow(valueIn) == valueIn, "caps");
        out = from == CASH
            ? _swap(chain.usd, x.token, x.fee, amountIn, minOut)
            : _swap(x.token, chain.usd, x.fee, amountIn, minOut);
        uint256 valueOut = from == CASH ? _toUsd(out, p, x.dec) : out;
        emit AgentTraded(msg.sender, from, to, amountIn, out, valueIn, valueOut);
    }

    // ----------------------------------------------------------------------------------------- internal

    function _sellStock(uint8 signal, uint8 i, uint256 amt, uint256 p, uint256 real, MarketClock.State m, bool keep)
        internal
        returns (bool sold)
    {
        Holding storage x = _holdings[i];
        if (amt == 0) return _skipped(signal, i, "empty");
        uint256 value = _toUsd(amt, p, x.dec);
        uint256 ok = _allow(value);
        if (ok == 0) return _skipped(signal, i, "caps");
        if (ok < value) amt = amt * ok / value;
        uint256 out = _swap(x.token, chain.usd, x.fee, amt, ok * (BPS - _rules.slippageBps) / BPS);
        if (keep) squeezeCash[i] += out;
        if (m == MarketClock.State.CLOSED) window.actions++;
        emit Acted(signal, i, amt, out, p, real, uint8(m));
        return true;
    }

    function _skipped(uint8 signal, uint8 i, string memory why) internal returns (bool) {
        _skip(signal, i, why);
        return false;
    }

    /// @dev One sell (the most overweight stock) and one buy (the most underweight) per tick, inside the caps.
    function _rebalanceOnce() internal {
        uint256 n = _holdings.length;
        uint256[] memory v = values();
        uint16[] memory t = new uint16[](n + 1);
        uint256 sum;
        for (uint256 i; i < n; i++) {
            t[i] = _holdings[i].target;
            sum += t[i];
        }
        t[n] = uint16(BPS - sum);
        int256[] memory mv = SuuruRules.rebalance(v, t, _rules.driftBps);
        (uint256 sellI, int256 most) = (CASH, 0);
        (uint256 buyI, int256 least) = (CASH, 0);
        for (uint256 i; i < n; i++) {
            if (mv[i] < most) (sellI, most) = (i, mv[i]);
            if (mv[i] > least && !stopped[i]) (buyI, least) = (i, mv[i]);
        }
        uint16 slip = _rules.slippageBps;
        if (sellI != CASH) {
            Holding storage x = _holdings[sellI];
            uint256 ok = _allow(uint256(-most));
            if (ok > 0) {
                uint256 amt = FullMath.mulDiv(IERC20(x.token).balanceOf(address(this)), ok, v[sellI]);
                uint256 out = _swap(x.token, chain.usd, x.fee, amt, ok * (BPS - slip) / BPS);
                emit Rebalanced(uint8(sellI), CASH, amt, out);
            }
        }
        if (buyI != CASH) {
            Holding storage x = _holdings[buyI];
            (uint256 p,,,) = prices(buyI);
            uint256 cash = IERC20(chain.usd).balanceOf(address(this));
            uint256 want = uint256(least) < cash ? uint256(least) : cash;
            uint256 ok = _allow(want, true);
            if (ok > 0) {
                uint256 out = _swap(chain.usd, x.token, x.fee, ok, _minTokens(ok, p, x.dec, slip));
                emit Rebalanced(CASH, uint8(buyI), ok, out);
            }
        }
    }

    function _snapshot() internal {
        for (uint256 i; i < _holdings.length; i++) {
            (uint256 p, uint256 real, uint256 at, uint256 a) = prices(i);
            emit Snapshot(uint8(i), p, real, at, a);
        }
    }

    function _allow(uint256 usd) internal returns (uint256 ok) {
        return _allow(usd, false);
    }

    /// @param sameAction the second leg of one rebalance: the cooldown that the first leg started does not apply.
    function _allow(uint256 usd, bool sameAction) internal returns (uint256 ok) {
        SuuruRules.Spend memory s = spend;
        if (sameAction && s.lastAt == block.timestamp) s.lastAt = 0;
        (ok, s) = SuuruRules.allow(_rules, s, usd, block.timestamp);
        if (sameAction && ok == 0) s.lastAt = spend.lastAt;
        spend = s;
    }

    function _swap(address tin, address tout, uint24 fee, uint256 amountIn, uint256 minOut) internal returns (uint256) {
        require(IERC20(tin).approve(chain.router, amountIn), "approve");
        return ISwapRouter02(chain.router)
            .exactInputSingle(ISwapRouter02.ExactInputSingleParams(tin, tout, fee, address(this), amountIn, minOut, 0));
    }

    function _feed(address f) internal view returns (uint256 p8, uint256 at) {
        (, int256 a,, uint256 upd,) = IFeed(f).latestRoundData();
        require(a > 0, "feed");
        uint8 d = IFeed(f).decimals();
        p8 = d == 8 ? uint256(a) : d > 8 ? uint256(a) / 10 ** (d - 8) : uint256(a) * 10 ** (8 - d);
        at = upd;
    }

    function _toUsd(uint256 amt, uint256 p8, uint8 dec) internal view returns (uint256) {
        return FullMath.mulDiv(amt, p8 * 10 ** usdDec, 10 ** (uint256(dec) + 8));
    }

    function _minTokens(uint256 usd, uint256 p8, uint8 dec, uint16 slip) internal view returns (uint256) {
        return FullMath.mulDiv(usd, 10 ** (uint256(dec) + 8), p8 * 10 ** usdDec) * (BPS - slip) / BPS;
    }

    function _skip(uint8 signal, uint8 i, string memory why) internal {
        emit Skipped(signal, i, why);
    }
}
