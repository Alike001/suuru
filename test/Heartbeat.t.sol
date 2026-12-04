// SPDX-License-Identifier: MIT
pragma solidity ^0.8.29;

import {Test} from "forge-std/Test.sol";
import {SuuruWatcher} from "../src/reactive/SuuruWatcher.sol";
import {SuuruVault} from "../src/SuuruVault.sol";
import {SuuruRules} from "../src/lib/SuuruRules.sol";
import {LogRecord, Rx} from "../src/reactive/Reactive.sol";
import {MockSystem} from "./Loop.t.sol";

/// Every vault callback is paid by the vault in the chain's gas. On Robinhood Chain the watcher must not call the vault
/// on every ~15-minute timer tick (about $0.75 a day), only every 12th; on testnet it stays on every tick.
contract HeartbeatTest is Test {
    MockSystem sys;

    function setUp() public {
        vm.etch(address(Rx.SYS), address(new MockSystem()).code);
        sys = MockSystem(address(Rx.SYS));
    }

    function _watcher(uint256 chainId) internal returns (SuuruWatcher w) {
        w = new SuuruWatcher();
        w.init(
            chainId,
            makeAddr("vault"),
            makeAddr("proxy"),
            new address[](0),
            new address[](0),
            new address[](0),
            new bool[](0),
            new uint8[](0),
            6,
            SuuruRules.defaults()
        );
        sys.setReserves(address(w), 100 ether); // plenty of fuel, so no refuel callback muddies the count
    }

    function _ticks(SuuruWatcher w, uint256 n) internal returns (uint256 ticks) {
        uint256 before = sys.cbCount();
        LogRecord memory l = LogRecord(0, Rx.CRON, Rx.CRON1000, 0, 0, 0, "", 1, 0, 0, 0, 0);
        for (uint256 i; i < n; i++) {
            vm.prank(address(Rx.SYS));
            w.react(l);
        }
        for (uint256 i = before; i < sys.cbCount(); i++) {
            if (bytes4(sys.cb(i).payload) == SuuruVault.tick.selector) ticks++;
        }
    }

    function test_robinhoodCallsTheVaultEveryTwelfthTick() public {
        SuuruWatcher w = _watcher(4663);
        assertEq(w.heartbeatEvery(), 12);
        assertEq(_ticks(w, 11), 0, "eleven timer ticks: the rules ran, the vault was not called");
        assertEq(_ticks(w, 1), 1, "the twelfth calls the vault");
        assertEq(_ticks(w, 24), 2, "then every twelfth");
    }

    function test_testnetCallsTheVaultEveryTick() public {
        SuuruWatcher w = _watcher(84532);
        assertEq(w.heartbeatEvery(), 1);
        assertEq(_ticks(w, 5), 5);
    }
}
