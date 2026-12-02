// SPDX-License-Identifier: MIT
pragma solidity ^0.8.29;

import {Test} from "forge-std/Test.sol";
import {MarketClock} from "../src/lib/MarketClock.sol";

contract MarketClockTest is Test {
    function s(uint256 t) internal pure returns (uint8) {
        return uint8(MarketClock.state(t));
    }

    uint8 constant OPEN = 0;
    uint8 constant EXT = 1;
    uint8 constant CLOSED = 2;

    /// 5,496 timestamps checked against an independent Python model built on the IANA tz database
    /// (tools/clock_vectors.py): random times 2026-2028 plus every kind of boundary and the DST switches.
    function test_matchesReferenceModel() public view {
        uint256[][] memory v = abi.decode(vm.parseJson(vm.readFile("test/vectors/clock.json"), ".v"), (uint256[][]));
        assertGt(v.length, 5000);
        for (uint256 i; i < v.length; i++) {
            assertEq(s(v[i][0]), v[i][1], vm.toString(v[i][0]));
        }
    }

    function test_theMeasuredWeekend() public pure {
        assertEq(s(1795222800 - 1), EXT, "Fri 19:59:59 ET 20 Nov 2026");
        assertEq(s(1795222800), CLOSED, "Fri 20:00 ET");
        assertEq(s(1795395600 - 1), CLOSED, "Sun 19:59:59 ET 22 Nov");
        assertEq(s(1795395600), EXT, "Sun 20:00 ET: overnight session");
        assertEq(s(1795444200), OPEN, "Mon 09:30 ET 23 Nov");
    }

    function test_holidaysAndEarlyCloses() public pure {
        assertEq(s(1795705200), CLOSED, "Thanksgiving 26 Nov 2026, 10:00 ET");
        assertEq(s(1795654800 + 1800), CLOSED, "Wed 25 Nov 20:30 ET, the evening before");
        assertEq(s(1795789800 + 3 hours), OPEN, "Fri 27 Nov 12:30 ET");
        assertEq(s(1795789800 + 4 hours), EXT, "Fri 27 Nov 13:30 ET, after the early close");
        assertEq(s(1783087200), CLOSED, "Fri 3 Jul 2026 (Independence Day observed)");
    }

    function test_daylightSaving() public pure {
        assertEq(s(1784122200), OPEN, "Wed 15 Jul 2026 09:30 EDT = 13:30 UTC");
        assertEq(s(1784122200 - 1), EXT, "09:29:59 EDT");
    }

    function testFuzz_neverOpenOnWeekends(uint256 t) public pure {
        t = bound(t, 1767225600, 1861920000); // 2026-01-01 .. 2029-01-01
        uint256 wd = MarketClock.weekday(MarketClock.toNewYork(t) / 1 days);
        if (wd == 0 || wd == 6) assertTrue(MarketClock.state(t) != MarketClock.State.OPEN);
        if (wd == 6) assertEq(s(t), CLOSED);
    }

    function testFuzz_civilRoundTrip(uint256 day) public pure {
        day = bound(day, 0, 200_000);
        (uint256 y, uint256 m, uint256 d) = MarketClock.civil(day);
        assertEq(MarketClock.daysFromCivil(y, m, d), day);
    }
}
