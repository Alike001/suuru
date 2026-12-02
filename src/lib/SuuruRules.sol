// SPDX-License-Identifier: MIT
pragma solidity ^0.8.29;

import {MarketClock} from "./MarketClock.sol";

/// @title SuuruRules
/// @notice The owner's rules and the decisions they lead to. Pure functions, shared by the watcher on Reactive
///         (which decides when to act) and the vault (which checks again with its own on-chain prices before it
///         moves anything). Prices are US dollars with 8 decimals, like a Chainlink feed.
library SuuruRules {
    uint256 internal constant BPS = 10_000;

    struct Rules {
        uint16 driftBps; // rebalance when a holding is this far off its target share of the vault
        uint16 stopOpenBps; // OPEN/EXTENDED: sell when the price is this far below its real-price high
        uint16 stopClosedBps; // CLOSED: sell only on a fall this deep below the last real price...
        uint32 patience; // ...that lasts this many seconds
        uint16 squeezeBps; // CLOSED: sell into a squeeze this far above the last real price...
        uint16 squeezeSellBps; // ...selling this share of the holding, once per closed window
        bool buyBack; // buy back what the squeeze sold when the market reopens
        uint16 slippageBps; // the worst price accepted vs the pool price the decision saw
        uint128 perActionCap; // most US dollars (6 decimals) moved in one action
        uint128 perDayCap; // most US dollars (6 decimals) moved per UTC day
        uint32 cooldown; // seconds between two actions
    }

    /// @notice The presets offered in the app.
    function defaults() internal pure returns (Rules memory) {
        return Rules(500, 800, 1500, 30 minutes, 2000, 2500, true, 100, 1_000e6, 3_000e6, 10 minutes);
    }

    /// @notice Reverts on rules that could not work as the owner means them.
    function check(Rules memory r) internal pure {
        require(r.driftBps > 0 && r.driftBps < BPS, "drift");
        require(r.stopOpenBps > 0 && r.stopOpenBps < BPS, "stop open");
        require(r.stopClosedBps >= r.stopOpenBps && r.stopClosedBps < BPS, "stop closed");
        require(r.patience <= 1 days, "patience");
        require(r.squeezeBps > 0 && r.squeezeSellBps <= BPS, "squeeze");
        require(r.slippageBps <= 1000, "slippage");
        require(r.perActionCap > 0 && r.perDayCap >= r.perActionCap, "caps");
        require(r.cooldown <= 1 days, "cooldown");
    }

    enum Signal {
        NONE,
        STOP, // sell the whole holding
        SQUEEZE, // sell squeezeSellBps of the holding
        BUYBACK // buy back what the last squeeze sold
    }

    /// @notice What the watcher remembers about one token.
    struct Watch {
        uint64 high; // highest real price seen since the last stop
        uint64 real; // last real price (feed)
        uint64 pool; // last traded price (pool)
        uint40 dipSince; // CLOSED: when the price first fell below the closed stop line, 0 if it is not below
        uint32 episode; // counts CLOSED windows
        uint32 squeezedIn; // the CLOSED window in which a squeeze sale happened (0 = none yet)
        uint8 lastState; // MarketClock.State of the last update, 255 before the first one
    }

    function fresh() internal pure returns (Watch memory w) {
        w.lastState = 255;
    }

    /// @notice A new real price arrived (feed update).
    function onReal(Watch memory w, uint64 real) internal pure returns (Watch memory) {
        w.real = real;
        if (real > w.high) w.high = real;
        return w;
    }

    /// @notice A new traded price arrived (pool swap) at time `t`.
    function onPool(Rules memory r, Watch memory w, uint64 pool, uint256 t)
        internal
        pure
        returns (Watch memory, Signal)
    {
        w.pool = pool;
        return _step(r, w, t);
    }

    /// @notice A timer tick at time `t`: catches market open/close changes and the end of a patience wait.
    function onTick(Rules memory r, Watch memory w, uint256 t) internal pure returns (Watch memory, Signal) {
        return _step(r, w, t);
    }

    function _step(Rules memory r, Watch memory w, uint256 t) private pure returns (Watch memory, Signal) {
        bool wasClosed = w.lastState == uint8(MarketClock.State.CLOSED);
        w = _clock(w, t);
        if (
            wasClosed && w.lastState != uint8(MarketClock.State.CLOSED) && r.buyBack && w.squeezedIn != 0
                && w.squeezedIn == w.episode
        ) {
            w.squeezedIn = type(uint32).max; // bought back: never again for this window
            return (w, Signal.BUYBACK);
        }
        return _decide(r, w, t);
    }

    function _clock(Watch memory w, uint256 t) private pure returns (Watch memory) {
        MarketClock.State s = MarketClock.state(t);
        if (s == MarketClock.State.CLOSED && w.lastState != uint8(MarketClock.State.CLOSED)) {
            w.episode++;
            w.dipSince = 0;
        }
        if (s != MarketClock.State.CLOSED) w.dipSince = 0;
        w.lastState = uint8(s);
        return w;
    }

    function _decide(Rules memory r, Watch memory w, uint256 t) private pure returns (Watch memory, Signal) {
        if (w.real == 0 || w.pool == 0) return (w, Signal.NONE);
        uint256 p = w.pool;
        if (w.lastState != uint8(MarketClock.State.CLOSED)) {
            if (w.high != 0 && p * BPS <= uint256(w.high) * (BPS - r.stopOpenBps)) {
                w.high = 0;
                return (w, Signal.STOP);
            }
            return (w, Signal.NONE);
        }
        // CLOSED: the real price is frozen, so judge the traded price against it, with patience.
        if (p * BPS <= uint256(w.real) * (BPS - r.stopClosedBps)) {
            if (w.dipSince == 0) {
                w.dipSince = uint40(t);
                if (r.patience != 0) return (w, Signal.NONE);
            }
            if (t - w.dipSince >= r.patience) {
                w.dipSince = 0;
                w.high = 0;
                return (w, Signal.STOP);
            }
            return (w, Signal.NONE);
        }
        w.dipSince = 0;
        if (w.squeezedIn != w.episode && p * BPS >= uint256(w.real) * (BPS + r.squeezeBps)) {
            w.squeezedIn = w.episode;
            return (w, Signal.SQUEEZE);
        }
        return (w, Signal.NONE);
    }

    /// @notice Signed gap of the traded price from the real price, in basis points.
    function gapBps(uint256 pool, uint256 real) internal pure returns (int256) {
        return (int256(pool) - int256(real)) * int256(BPS) / int256(real);
    }

    /// @notice How far each holding should move to get back to its target, if any holding drifted past the
    ///         band. values: US dollars per holding (any one unit); targets: shares in bps summing to 10,000.
    ///         Positive = buy, negative = sell. All zero when nothing drifted past the band.
    function rebalance(uint256[] memory values, uint16[] memory targets, uint16 driftBps)
        internal
        pure
        returns (int256[] memory moves)
    {
        require(values.length == targets.length, "length");
        moves = new int256[](values.length);
        uint256 total;
        uint256 sum;
        for (uint256 i; i < values.length; i++) {
            total += values[i];
            sum += targets[i];
        }
        require(sum == BPS, "targets");
        if (total == 0) return moves;
        bool drifted;
        for (uint256 i; i < values.length; i++) {
            uint256 want = total * targets[i] / BPS;
            uint256 off = values[i] > want ? values[i] - want : want - values[i];
            if (off * BPS > total * driftBps) drifted = true;
            moves[i] = int256(want) - int256(values[i]);
        }
        if (!drifted) {
            for (uint256 i; i < moves.length; i++) {
                moves[i] = 0;
            }
        }
    }

    struct Spend {
        uint64 day; // UTC day index of `spent`
        uint128 spent; // US dollars moved that day
        uint40 lastAt; // time of the last action
    }

    /// @notice How much of `want` the caps allow now, and the spend record after taking it.
    function allow(Rules memory r, Spend memory s, uint256 want, uint256 t)
        internal
        pure
        returns (uint256 amount, Spend memory)
    {
        if (s.lastAt != 0 && t < uint256(s.lastAt) + r.cooldown) return (0, s);
        uint64 day = uint64(t / 1 days);
        if (day != s.day) {
            s.day = day;
            s.spent = 0;
        }
        uint256 left = r.perDayCap > s.spent ? r.perDayCap - s.spent : 0;
        amount = want;
        if (amount > r.perActionCap) amount = r.perActionCap;
        if (amount > left) amount = left;
        if (amount != 0) {
            s.spent += uint128(amount);
            s.lastAt = uint40(t);
        }
        return (amount, s);
    }
}
