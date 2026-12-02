// SPDX-License-Identifier: MIT
pragma solidity ^0.8.29;

import {Test} from "forge-std/Test.sol";
import {SuuruRules as R} from "../src/lib/SuuruRules.sol";

contract SuuruRulesTest is Test {
    uint256 constant FRI_CLOSE = 1795222800; // Fri 20 Nov 2026 20:00 ET: CLOSED starts
    uint256 constant SAT = FRI_CLOSE + 12 hours;
    uint256 constant MON_OPEN = 1795444200; // Mon 23 Nov 09:30 ET
    uint256 constant WED_OPEN = 1795012200 + 1 hours; // Wed 18 Nov 2026 10:30 ET, market OPEN

    R.Rules r;

    function setUp() public {
        r = R.defaults();
    }

    function sig(R.Signal x) internal pure returns (uint8) {
        return uint8(x);
    }

    function closedWatch(uint64 real) internal view returns (R.Watch memory w) {
        w = R.onReal(R.fresh(), real);
        (w,) = R.onTick(r, w, SAT); // enter the CLOSED window
    }

    // --- the fake-crash shield ---------------------------------------------------------------------------

    function test_weekendDipOf4PercentIsIgnored() public view {
        R.Watch memory w = closedWatch(130e8);
        R.Signal s;
        (w, s) = R.onPool(r, w, 124_80e6, SAT); // -4%: the real 20-22 Nov NVDA move
        assertEq(sig(s), 0);
        assertEq(w.dipSince, 0, "not even a patience timer");
    }

    function test_sameDipSellsWhenTheMarketIsOpen() public view {
        R.Watch memory w = R.onReal(R.fresh(), 130e8);
        R.Signal s;
        (w, s) = R.onPool(r, w, 119_00e6, WED_OPEN); // -8.5% while OPEN
        assertEq(sig(s), sig(R.Signal.STOP));
    }

    function test_deepWeekendCrashNeedsPatience() public view {
        R.Watch memory w = closedWatch(100e8);
        R.Signal s;
        (w, s) = R.onPool(r, w, 84e8, SAT); // -16%
        assertEq(sig(s), 0, "waits");
        assertEq(w.dipSince, SAT);
        (w, s) = R.onTick(r, w, SAT + 29 minutes);
        assertEq(sig(s), 0, "still waiting");
        (w, s) = R.onTick(r, w, SAT + 30 minutes);
        assertEq(sig(s), sig(R.Signal.STOP), "lasted 30 min: sell");
    }

    function test_crashThatRecoversIsNeverSold() public view {
        R.Watch memory w = closedWatch(100e8);
        R.Signal s;
        (w, s) = R.onPool(r, w, 84e8, SAT);
        (w, s) = R.onPool(r, w, 95e8, SAT + 10 minutes); // bounced back above the line
        assertEq(w.dipSince, 0, "timer reset");
        (w, s) = R.onTick(r, w, SAT + 40 minutes);
        assertEq(sig(s), 0);
    }

    // --- the squeeze seller ------------------------------------------------------------------------------

    function test_squeezeSellsOncePerWeekendThenBuysBackAtTheOpen() public view {
        R.Watch memory w = closedWatch(2_59e6); // AMC real close $2.59
        R.Signal s;
        (w, s) = R.onPool(r, w, 166_86e6, SAT); // the token at $166.86
        assertEq(sig(s), sig(R.Signal.SQUEEZE));
        (w, s) = R.onPool(r, w, 170e8, SAT + 1 hours);
        assertEq(sig(s), 0, "only once per closed window");
        (w, s) = R.onTick(r, w, MON_OPEN);
        assertEq(sig(s), sig(R.Signal.BUYBACK));
        (w, s) = R.onTick(r, w, MON_OPEN + 1 minutes);
        assertEq(sig(s), 0, "buys back once");
    }

    function test_buyBackAlsoFiresWhenATradeArrivesBeforeTheTick() public view {
        R.Watch memory w = closedWatch(100e8);
        R.Signal s;
        (w, s) = R.onPool(r, w, 125e8, SAT);
        assertEq(sig(s), sig(R.Signal.SQUEEZE));
        (w, s) = R.onPool(r, w, 101e8, MON_OPEN + 5);
        assertEq(sig(s), sig(R.Signal.BUYBACK));
    }

    function test_noSqueezeWhileOpen() public view {
        R.Watch memory w = R.onReal(R.fresh(), 100e8);
        (, R.Signal s) = R.onPool(r, w, 125e8, WED_OPEN);
        assertEq(sig(s), 0);
    }

    // --- rebalance -----------------------------------------------------------------------------------------

    function test_rebalanceOnlyPastTheBand() public view {
        uint256[] memory v = new uint256[](2);
        uint16[] memory t = new uint16[](2);
        t[0] = 5000;
        t[1] = 5000;
        v[0] = 540;
        v[1] = 460; // 4% off: inside the 5% band
        int256[] memory m = R.rebalance(v, t, r.driftBps);
        assertEq(m[0], 0);
        v[0] = 600;
        v[1] = 400; // 10% off
        m = R.rebalance(v, t, r.driftBps);
        assertEq(m[0], -100);
        assertEq(m[1], 100);
    }

    function testFuzz_onlyHoldingsPastTheBandMove(uint64 a, uint64 b, uint64 c, uint16 ta, uint16 tb) public pure {
        ta = uint16(bound(ta, 0, 10_000));
        tb = uint16(bound(tb, 0, 10_000 - ta));
        uint256[] memory v = new uint256[](3);
        uint16[] memory t = new uint16[](3);
        (v[0], v[1], v[2]) = (a, b, c);
        (t[0], t[1], t[2]) = (ta, tb, uint16(10_000 - ta - tb));
        int256[] memory m = R.rebalance(v, t, 500);
        uint256 total = uint256(a) + b + c;
        for (uint256 i; i < 3; i++) {
            if (m[i] == 0) continue;
            uint256 want = total * t[i] / 10_000;
            assertEq(int256(want) - int256(v[i]), m[i], "moves exactly to target");
            uint256 off = v[i] > want ? v[i] - want : want - v[i];
            assertGt(off * 10_000, total * 500, "only past the band");
        }
    }

    // --- caps ----------------------------------------------------------------------------------------------

    function test_capsAndCooldown() public view {
        R.Spend memory sp;
        uint256 got;
        (got, sp) = R.allow(r, sp, 5_000e6, WED_OPEN);
        assertEq(got, 1_000e6, "per-action cap");
        (got, sp) = R.allow(r, sp, 1_000e6, WED_OPEN + 5 minutes);
        assertEq(got, 0, "cooldown");
        (got, sp) = R.allow(r, sp, 1_000e6, WED_OPEN + 10 minutes);
        (got, sp) = R.allow(r, sp, 1_000e6, WED_OPEN + 20 minutes);
        (got, sp) = R.allow(r, sp, 1_000e6, WED_OPEN + 30 minutes);
        assertEq(got, 0, "per-day cap reached");
        (got, sp) = R.allow(r, sp, 1_000e6, WED_OPEN + 1 days);
        assertEq(got, 1_000e6, "new day");
    }

    function testFuzz_neverOverTheDailyCap(uint256[8] memory wants, uint32[8] memory gaps) public view {
        R.Spend memory sp;
        uint256 t = WED_OPEN - (WED_OPEN % 1 days); // start of a UTC day
        uint256 total;
        for (uint256 i; i < 8; i++) {
            t += bound(gaps[i], 0, 3 hours);
            if (t >= WED_OPEN - (WED_OPEN % 1 days) + 1 days) break;
            uint256 got;
            (got, sp) = R.allow(r, sp, bound(wants[i], 0, 10_000e6), t);
            assertLe(got, r.perActionCap);
            total += got;
        }
        assertLe(total, r.perDayCap);
    }

    function test_rulesCheck() public {
        R.check(r);
        R.Rules memory bad = R.defaults();
        bad.stopClosedBps = 100; // shallower than the open stop: makes no sense
        vm.expectRevert(bytes("stop closed"));
        this.checkExt(bad);
    }

    function checkExt(R.Rules memory x) external pure {
        R.check(x);
    }
}
