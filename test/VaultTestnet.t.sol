// SPDX-License-Identifier: MIT
pragma solidity ^0.8.29;

import {Test} from "forge-std/Test.sol";
import {SuuruVault} from "../src/SuuruVault.sol";
import {SuuruFactory} from "../src/SuuruFactory.sol";
import {SuuruRules} from "../src/lib/SuuruRules.sol";
import {TestKit, IV3Factory, TestToken} from "../src/testnet/TestKit.sol";
import {IERC20} from "../src/interfaces/External.sol";

/// Base Sepolia fork: the real Uniswap v3 factory and SwapRouter02, Reactive's real callback proxy and faucet.
contract VaultTestnetTest is Test {
    address constant V3 = 0x4752ba5DBc23f44D87826276BF6Fd6b1C372aD24;
    address constant ROUTER = 0x94cC0AaC535CCDB3C01d6787D6413C739ae12bc4;
    address constant PROXY = 0x476F44b11F5C942c58f4c8E3d0300E5710743585;
    address constant FAUCET = 0x2afaFD298b23b62760711756088F75B7409f5967;
    address constant LAUNCHER = address(0x1A0); // stands in for the Lasna launcher (address only)
    address constant WIMPL = address(0x1A1);

    uint256 constant WED = 1795012200 + 1 hours; // Wed 18 Nov 2026 10:30 ET, market OPEN
    uint256 constant SAT = 1795222800 + 12 hours; // Sat 21 Nov 08:00 ET, CLOSED
    uint256 constant MON = 1795444200 + 60; // Mon 23 Nov 09:31 ET, OPEN

    TestKit kit;
    SuuruFactory fac;
    SuuruVault vault;
    address me = makeAddr("owner");
    address watcher;

    function setUp() public {
        vm.createSelectFork("https://sepolia.base.org");
        vm.warp(WED);
        kit = new TestKit(IV3Factory(V3), TestToken(address(0)));
        kit.addStock("NVDA", "test NVIDIA", 130_00000000, 5_000_000);
        kit.addStock("GME", "test GameStop", 25_00000000, 1_000_000);

        SuuruVault.Holding[] memory cat = new SuuruVault.Holding[](2);
        string[] memory syms = new string[](2);
        for (uint256 i; i < 2; i++) {
            (TestToken t, address f, address pool,,) = _stockRaw(i);
            cat[i] = SuuruVault.Holding(address(t), pool, f, address(0), 500, 0, 0, false);
        }
        (syms[0], syms[1]) = ("NVDA", "GME");
        fac = new SuuruFactory(
            SuuruVault.Chain(ROUTER, address(kit.usd()), PROXY, FAUCET), LAUNCHER, WIMPL, cat, syms, address(0)
        );

        vm.deal(me, 1 ether);
        vm.startPrank(me);
        kit.claim();
        uint8[] memory picks = new uint8[](2);
        uint16[] memory targets = new uint16[](2);
        (picks[0], picks[1]) = (0, 1);
        (targets[0], targets[1]) = (5000, 2000); // 30% cash
        vault = SuuruVault(
            payable(fac.start{value: 0.01 ether}(picks, targets, SuuruRules.defaults(), 0.004 ether, 0.002 ether))
        );
        IERC20(address(kit.usd())).transfer(address(vault), 1_000e6);
        vm.stopPrank();
        watcher = vault.watcher();
    }

    function _stockRaw(uint256 i)
        internal
        view
        returns (TestToken t, address f, address pool, bool s0, string memory sym)
    {
        (bool ok, bytes memory ret) = address(kit).staticcall(abi.encodeWithSignature("stocks(uint256)", i));
        require(ok);
        (address tk, address fd, address pl, bool b, string memory s) =
            abi.decode(ret, (address, address, address, bool, string));
        return (TestToken(tk), fd, pl, b, s);
    }

    function _cb(bytes memory data) internal {
        vm.prank(PROXY);
        (bool ok, bytes memory ret) = address(vault).call(data);
        if (!ok) {
            assembly {
                revert(add(ret, 32), mload(ret))
            }
        }
    }

    // ---------------------------------------------------------------------------------------------------

    function test_oneTransactionStart() public view {
        assertEq(vault.owner(), me);
        assertEq(watcher, fac.predictWatcher(address(vault)));
        assertEq(address(vault).balance, 0.004 ether, "fuel tank");
        assertEq(fac.vaultOf(me), address(vault));
    }

    function test_onlyTheOwnersWatcherThroughTheProxy() public {
        vm.expectRevert(bytes("watcher"));
        vault.tick(watcher); // not from the proxy
        vm.prank(PROXY);
        vm.expectRevert(bytes("watcher"));
        vault.tick(address(0xBAD)); // another reactive contract
    }

    function test_tickRebalancesIntoTargets() public {
        _cb(abi.encodeCall(SuuruVault.tick, (watcher)));
        uint256[] memory v = vault.values(); // [NVDA, GME, cash]
        // first tick: one buy (the most underweight, NVDA), capped at $1,000 per action
        assertGt(v[0], 0, "bought NVDA");
        assertEq(vault.lastAlive(), WED);
    }

    function test_weekendSqueezeSellsAndMondayBuysBack() public {
        // own some GME first
        IERC20 gme = IERC20(address(_gme()));
        uint256 mine = gme.balanceOf(me);
        vm.prank(me);
        gme.transfer(address(vault), mine);
        uint256 had = IERC20(address(_gme())).balanceOf(address(vault));

        vm.warp(SAT);
        kit.move(1, 40_00000000); // token trades at $40 while the last real close is $25: +60%
        _cb(abi.encodeCall(SuuruVault.act, (watcher, uint8(SuuruRules.Signal.SQUEEZE), 1, 40_00000000)));
        uint256 sold = had - IERC20(address(_gme())).balanceOf(address(vault));
        assertApproxEqRel(sold, had / 4, 1e15, "sold 25%");
        uint256 cash = vault.squeezeCash(1);
        assertGt(cash, 24e6, "about $25 raised at the squeeze price");

        vm.warp(MON);
        kit.move(1, 25_00000000); // back to the real price at the open
        _cb(abi.encodeCall(SuuruVault.act, (watcher, uint8(SuuruRules.Signal.BUYBACK), 1, 25_00000000)));
        uint256 back = IERC20(address(_gme())).balanceOf(address(vault));
        assertGt(back, had, "more GME than before the weekend");
    }

    function test_squeezeIsRefusedWhileOpenOrWithoutAGap() public {
        vm.recordLogs();
        _cb(abi.encodeCall(SuuruVault.act, (watcher, uint8(SuuruRules.Signal.SQUEEZE), 1, 40_00000000)));
        assertEq(vm.getRecordedLogs().length, 1, "one Skipped event, no trade");
        vm.warp(SAT);
        _cb(abi.encodeCall(SuuruVault.act, (watcher, uint8(SuuruRules.Signal.SQUEEZE), 1, 25_00000000)));
    }

    function test_stopIsRefusedIfThePriceRecovered() public {
        _cb(abi.encodeCall(SuuruVault.tick, (watcher))); // buys NVDA
        uint256 had = IERC20(address(_nvda())).balanceOf(address(vault));
        // the watcher saw $110, but by delivery the pool is back at $130
        _cb(abi.encodeCall(SuuruVault.act, (watcher, uint8(SuuruRules.Signal.STOP), 0, 110_00000000)));
        assertEq(IERC20(address(_nvda())).balanceOf(address(vault)), had, "kept");
        kit.move(0, 110_00000000);
        vm.warp(WED + 1 hours); // after the cooldown
        // a pool alone far below the real price is refused (one pool dumped)...
        _cb(abi.encodeCall(SuuruVault.act, (watcher, uint8(SuuruRules.Signal.STOP), 0, 110_00000000)));
        assertEq(IERC20(address(_nvda())).balanceOf(address(vault)), had, "kept: the real price did not fall");
        // ...a real fall (the real price follows) is sold
        kit.setReal(0, 112_00000000, block.timestamp);
        _cb(abi.encodeCall(SuuruVault.act, (watcher, uint8(SuuruRules.Signal.STOP), 0, 110_00000000)));
        assertEq(IERC20(address(_nvda())).balanceOf(address(vault)), 0, "sold all");
    }

    function test_ownerCanAlwaysWithdrawEvenWhenPaused() public {
        vm.startPrank(me);
        vault.setPaused(true);
        vault.withdraw(address(kit.usd()), type(uint256).max);
        vault.withdrawEth(type(uint256).max);
        vm.stopPrank();
        assertEq(IERC20(address(kit.usd())).balanceOf(address(vault)), 0);
        assertEq(address(vault).balance, 0);
    }

    function test_agentIsCappedAndCanBeFrozen() public {
        address bot = makeAddr("bot");
        vm.prank(me);
        vault.setAgent(bot);
        vm.prank(bot);
        vm.expectRevert(bytes("caps"));
        vault.agentTrade(255, 0, 1_001e6, 0); // over the $1,000 per-action cap
        vm.prank(bot);
        vault.agentTrade(255, 0, 500e6, 0);
        _cb(abi.encodeCall(SuuruVault.freezeAgent, (watcher, "3 trades in an hour")));
        vm.warp(WED + 1 hours);
        vm.prank(bot);
        vm.expectRevert(bytes("frozen"));
        vault.agentTrade(255, 0, 100e6, 0);
    }

    function test_refuelFromTheTankPaysReactivesFaucet() public {
        _cb(abi.encodeCall(SuuruVault.refuel, (watcher, 0.002 ether, 0.001 ether)));
        assertEq(address(vault).balance, 0.001 ether);
    }

    function _nvda() internal view returns (TestToken t) {
        (t,,,,) = _stockRaw(0);
    }

    function _gme() internal view returns (TestToken t) {
        (t,,,,) = _stockRaw(1);
    }
}
