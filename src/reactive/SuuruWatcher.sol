// SPDX-License-Identifier: MIT
pragma solidity ^0.8.29;

import {LogRecord, Callback, Rx} from "./Reactive.sol";
import {SuuruRules} from "../lib/SuuruRules.sol";
import {MarketClock} from "../lib/MarketClock.sol";
import {PoolPrice} from "../lib/PoolPrice.sol";
import {SuuruVault} from "../SuuruVault.sol";

interface ILauncherFuel {
    function topUp() external;
}

/// @title SuuruWatcher
/// @notice One owner's watcher on Reactive Network. It hears every trade in the owner's pools, every real-price
///         update and a ~17-minute timer, keeps the market clock, runs the owner's rules and, when they say so,
///         calls the owner's vault. Each owner has their own (created by SuuruLauncher), paying its own way.
/// @dev    Reliability, from problems we hit while testing on Lasna:
///         - callback gas 700k (the proxy keeps ~130k; the vault's heaviest call uses ~271k);
///         - self-healing: it listens for its own failed deliveries (CallbackFailure) and retries once with more gas;
///         - heartbeat: every timer tick reaches the vault (lastAlive), so a dead watcher is visible;
///         - fuel: it checks its own reserves and asks the vault to refuel it before running dry;
///         - catch-up: after a refuel (and at birth) it asks the vault for a price snapshot and decides again.
contract SuuruWatcher {
    using SuuruRules for SuuruRules.Rules;

    uint64 internal constant GAS = 700_000;
    uint64 internal constant RETRY_GAS = 1_200_000;
    uint256 internal constant LOW_FUEL = 1 ether; // REACT / lREACT: about 70 reactions
    uint256 internal constant REFUEL_WATCHER = 0.01 ether; // origin-chain wei for the faucet (testnet: 1 lREACT)
    uint256 internal constant REFUEL_CALLBACKS = 0.0005 ether;
    uint256 internal constant AGENT_TRADES_PER_HOUR = 5;
    uint256 internal constant AGENT_LOSS_PER_DAY = 50; // dollars lost to price impact and fees, per UTC day
    uint256 internal constant BPS = 10_000;
    /// @dev Every vault callback is paid by the vault in the destination chain's gas: ~277k gas each. On Robinhood Chain
    ///      that is about a cent, so a heartbeat every ~15 minutes would cost a vault about $0.75 a day. The watcher still
    ///      runs its rules on every timer tick (that costs sponsored REACT, not the owner's ETH) but only calls the vault
    ///      every HEARTBEAT_EVERY_MAINNET-th tick (about 3 hours). Stop-loss and squeeze sales are event-driven and unaffected.
    uint256 internal constant ROBINHOOD_CHAIN = 4663;
    uint32 internal constant HEARTBEAT_EVERY_MAINNET = 12;

    address public launcher;
    uint256 public chainId; // the origin and destination chain (Base Sepolia or Robinhood Chain)
    address public vault;
    address public proxy; // the callback proxy on that chain
    uint8 public usdDec;

    /// @dev Packed so that birth fits one reaction (max 900k gas): one slot per holding for the pool and its
    ///      decimals, one for the feed's aggregator, one for the 24/7 witness and its last price.
    struct Pool {
        address pool;
        bool stock0;
        uint8 dec;
    }

    struct Witness {
        address agg;
        uint64 price;
    }

    uint256 public count;
    mapping(uint256 => Pool) internal _pool;
    mapping(uint256 => address) public aggs;
    mapping(uint256 => Witness) internal _alt;

    SuuruRules.Rules internal _rules;
    mapping(uint256 => SuuruRules.Watch) internal _watch; // all-zero = never updated (read as fresh)

    uint40 public lastRefuelAsk;
    uint40 public agentHour;
    uint32 public agentTradesThisHour;
    uint64 public agentDay;
    uint32 public beats; // timer ticks since the last heartbeat call to the vault
    uint32 public heartbeatEvery; // call the vault on every Nth timer tick (1 on testnet)
    uint128 public agentLossToday;
    mapping(bytes32 => bool) public retried;

    uint256 public reactions;
    uint256 public callbacks;

    event Decided(uint8 indexed signal, uint8 indexed i, uint256 pool8, uint256 real8, uint8 market);
    event Withheld(uint8 indexed signal, uint8 indexed i, string why);
    event Retried(bytes32 indexed payloadHash);
    event GaveUp(bytes32 indexed payloadHash);

    function init(
        uint256 chainId_,
        address vault_,
        address proxy_,
        address[] calldata pools_,
        address[] calldata aggs_,
        address[] calldata aggs247_,
        bool[] calldata stock0_,
        uint8[] calldata dec_,
        uint8 usdDec_,
        SuuruRules.Rules calldata rules_
    ) external {
        require(launcher == address(0), "init");
        launcher = msg.sender;
        (chainId, vault, proxy, usdDec, _rules) = (chainId_, vault_, proxy_, usdDec_, rules_);
        heartbeatEvery = chainId_ == ROBINHOOD_CHAIN ? HEARTBEAT_EVERY_MAINNET : 1;
        count = pools_.length;
        for (uint256 i; i < pools_.length; i++) {
            _pool[i] = Pool(pools_[i], stock0_[i], dec_[i]);
            aggs[i] = aggs_[i];
            if (aggs247_[i] != address(0)) _alt[i].agg = aggs247_[i];
            Rx.SYS.subscribe(chainId_, pools_[i], Rx.SWAP, Rx.IGNORE, Rx.IGNORE, Rx.IGNORE);
            Rx.SYS.subscribe(chainId_, aggs_[i], Rx.ANSWER, Rx.IGNORE, Rx.IGNORE, Rx.IGNORE);
            if (aggs247_[i] != address(0)) {
                Rx.SYS.subscribe(chainId_, aggs247_[i], Rx.ANSWER, Rx.IGNORE, Rx.IGNORE, Rx.IGNORE);
            }
        }
        Rx.SYS.subscribe(chainId_, vault_, Rx.IGNORE, Rx.IGNORE, Rx.IGNORE, Rx.IGNORE); // all the vault's events
        Rx.SYS.subscribe(chainId_, proxy_, Rx.CALLBACK_FAILURE, uint256(uint160(vault_)), Rx.IGNORE, Rx.IGNORE);
        Rx.SYS.subscribe(0, Rx.CRON, Rx.CRON1000, Rx.IGNORE, Rx.IGNORE, Rx.IGNORE);
        if (address(this).balance > 0) Rx.SYS.depositTo{value: address(this).balance}(address(this));
        _call(abi.encodeCall(SuuruVault.sync, (address(0))), GAS); // first prices: catch-up from birth
    }

    // ------------------------------------------------------------------------------------------- views

    function rules() external view returns (SuuruRules.Rules memory) {
        return _rules;
    }

    function watch(uint256 i) public view returns (SuuruRules.Watch memory w) {
        w = _watch[i];
        if (w.lastState == 0 && w.episode == 0 && w.pool == 0 && w.real == 0 && w.high == 0) w = SuuruRules.fresh();
    }

    function pools(uint256 i) external view returns (address) {
        return _pool[i].pool;
    }

    function alt(uint256 i) public view returns (uint64) {
        return _alt[i].price;
    }

    // ------------------------------------------------------------------------------------------- react

    function react(LogRecord calldata l) external {
        require(msg.sender == address(Rx.SYS), "system");
        reactions++;
        if (l._contract == Rx.CRON) return _onTimer();
        if (l.chainId != chainId) return;
        if (l._contract == vault) return _onVault(l);
        if (l._contract == proxy && l.topic0 == Rx.CALLBACK_FAILURE) return _onFailure(l);
        uint256 n = count;
        for (uint256 i; i < n; i++) {
            Pool memory pl = _pool[i];
            if (l._contract == pl.pool && l.topic0 == Rx.SWAP) {
                (,, uint160 sp,,) = abi.decode(l.data, (int256, int256, uint160, uint128, int24));
                uint256 p = PoolPrice.price8(sp, pl.stock0, pl.dec, usdDec);
                (SuuruRules.Watch memory w, SuuruRules.Signal s) = _rules.onPool(watch(i), uint64(p), block.timestamp);
                return _apply(uint8(i), w, s);
            }
            if (l._contract == aggs[i] && l.topic0 == Rx.ANSWER) {
                _watch[i] = SuuruRules.onReal(watch(i), _pos(l.topic1));
                return;
            }
            if (l.topic0 == Rx.ANSWER && l._contract == _alt[i].agg && l._contract != address(0)) {
                _alt[i].price = _pos(l.topic1);
                return;
            }
        }
    }

    function _onTimer() internal {
        uint256 n = count;
        for (uint256 i; i < n; i++) {
            (SuuruRules.Watch memory w, SuuruRules.Signal s) = _rules.onTick(watch(i), block.timestamp);
            _apply(uint8(i), w, s);
        }
        if (++beats >= heartbeatEvery) {
            beats = 0;
            _call(abi.encodeCall(SuuruVault.tick, (address(0))), GAS); // heartbeat + rebalance check
        }
        if (Rx.SYS.reserves(address(this)) < LOW_FUEL && block.timestamp > uint256(lastRefuelAsk) + 1 hours) {
            lastRefuelAsk = uint40(block.timestamp);
            // sponsored fuel from the launcher (both networks; the only way on mainnet, which has no faucet)
            try ILauncherFuel(launcher).topUp() {} catch {}
            _call(abi.encodeCall(SuuruVault.refuel, (address(0), REFUEL_WATCHER, REFUEL_CALLBACKS)), GAS);
        }
    }

    function _onVault(LogRecord calldata l) internal {
        bytes32 t = bytes32(l.topic0);
        if (t == SuuruVault.RulesSet.selector) {
            _rules = abi.decode(l.data, (SuuruRules.Rules));
        } else if (t == SuuruVault.Snapshot.selector) {
            uint8 i = uint8(l.topic1);
            (uint256 p, uint256 real,, uint256 a) = abi.decode(l.data, (uint256, uint256, uint256, uint256));
            if (_alt[i].agg != address(0)) _alt[i].price = uint64(a);
            SuuruRules.Watch memory w = SuuruRules.onReal(watch(i), uint64(real));
            SuuruRules.Signal s;
            (w, s) = _rules.onPool(w, uint64(p), block.timestamp);
            _apply(i, w, s);
        } else if (t == SuuruVault.Refuelled.selector) {
            _call(abi.encodeCall(SuuruVault.sync, (address(0))), GAS); // catch up on anything missed
        } else if (t == SuuruVault.AgentTraded.selector) {
            _onAgent(l);
        }
    }

    /// @dev The agent leash: too many trades in an hour, or too much lost in a day, and the agent is frozen.
    function _onAgent(LogRecord calldata l) internal {
        (,,,, uint256 valueIn, uint256 valueOut) =
            abi.decode(l.data, (uint8, uint8, uint256, uint256, uint256, uint256));
        uint40 hour = uint40(block.timestamp / 1 hours);
        if (hour != agentHour) (agentHour, agentTradesThisHour) = (hour, 0);
        agentTradesThisHour++;
        uint64 day = uint64(block.timestamp / 1 days);
        if (day != agentDay) (agentDay, agentLossToday) = (day, 0);
        if (valueIn > valueOut) agentLossToday += uint128(valueIn - valueOut);
        string memory why;
        if (agentTradesThisHour > AGENT_TRADES_PER_HOUR) why = "too many trades in an hour";
        else if (agentLossToday > AGENT_LOSS_PER_DAY * 10 ** usdDec) why = "lost too much today";
        if (bytes(why).length > 0) _call(abi.encodeCall(SuuruVault.freezeAgent, (address(0), why)), GAS);
    }

    /// @dev Self-healing delivery: a failed callback is retried once with more gas.
    function _onFailure(LogRecord calldata l) internal {
        bytes memory payload = abi.decode(l.data, (bytes));
        bytes32 h = keccak256(abi.encode(payload, l.blockNumber / 1000));
        if (retried[h]) {
            emit GaveUp(h);
            return;
        }
        retried[h] = true;
        emit Retried(h);
        _call(payload, RETRY_GAS);
    }

    function _apply(uint8 i, SuuruRules.Watch memory w, SuuruRules.Signal s) internal {
        // Market open or after hours: the real price (Chainlink) follows the real market, so a real fall shows in both
        // prices. A pool that falls alone is one pool being dumped (or manipulated): hold back.
        if (
            s == SuuruRules.Signal.STOP && w.lastState != uint8(MarketClock.State.CLOSED)
                && uint256(w.pool) * BPS < uint256(w.real) * (BPS - _rules.stopOpenBps / 2)
        ) {
            w.high = _watch[i].high; // a withheld stop is not a stop: keep measuring from the same high
            _watch[i] = w;
            emit Withheld(uint8(s), i, "real price did not follow: one pool alone");
            return;
        }
        if (s != SuuruRules.Signal.NONE && s != SuuruRules.Signal.BUYBACK && alt(i) != 0) {
            // A 24/7 witness exists: while the market is closed, only act if it agrees the move is not one pool alone.
            if (w.lastState == uint8(MarketClock.State.CLOSED)) {
                uint256 a = alt(i);
                if (s == SuuruRules.Signal.STOP && a * BPS > uint256(w.real) * (BPS - _rules.stopClosedBps / 2)) {
                    w.dipSince = 0;
                    w.high = _watch[i].high;
                    _watch[i] = w;
                    emit Withheld(uint8(s), i, "24/7 price did not fall: one pool alone");
                    return;
                }
                if (s == SuuruRules.Signal.SQUEEZE && a * BPS >= uint256(w.real) * (BPS + _rules.squeezeBps / 2)) {
                    _watch[i] = w;
                    emit Withheld(uint8(s), i, "24/7 price rose too: real news, not a squeeze");
                    return;
                }
            }
        }
        _watch[i] = w;
        if (s == SuuruRules.Signal.NONE) return;
        emit Decided(uint8(s), i, w.pool, w.real, w.lastState);
        _call(abi.encodeCall(SuuruVault.act, (address(0), uint8(s), i, uint256(w.pool))), GAS);
    }

    function _call(bytes memory payload, uint64 gas) internal {
        callbacks++;
        Rx.SYS.requestCallbackV_1_0(Callback(chainId, vault, gas, payload));
    }

    function _pos(uint256 topic) internal pure returns (uint64) {
        int256 a = int256(topic);
        return a > 0 ? uint64(uint256(a)) : 0;
    }

    function pay(uint256) external {}

    receive() external payable {
        if (msg.sender != address(Rx.SYS)) Rx.SYS.depositTo{value: msg.value}(address(this));
    }
}
