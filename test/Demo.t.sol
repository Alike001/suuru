// SPDX-License-Identifier: MIT
pragma solidity ^0.8.29;

import {Test, Vm} from "forge-std/Test.sol";
import {SuuruVault} from "../src/SuuruVault.sol";
import {SuuruFactory} from "../src/SuuruFactory.sol";
import {SuuruLauncher} from "../src/reactive/SuuruLauncher.sol";
import {SuuruWatcher} from "../src/reactive/SuuruWatcher.sol";
import {LogRecord, Callback, Rx} from "../src/reactive/Reactive.sol";
import {TestKit, IV3Factory, TestToken} from "../src/testnet/TestKit.sol";
import {DemoStage} from "../src/testnet/DemoStage.sol";
import {IERC20} from "../src/interfaces/External.sol";
import {MockSystem} from "./Loop.t.sol";

/// The demo path: a brand-new wallet gets its own sandbox, its own vault and its own watcher, then moves its own
/// prices and sees Suuru react. Base Sepolia fork, Reactive's system contract mocked.
contract DemoTest is Test {
    address constant V3 = 0x4752ba5DBc23f44D87826276BF6Fd6b1C372aD24;
    address constant ROUTER = 0x94cC0AaC535CCDB3C01d6787D6413C739ae12bc4;
    address constant PROXY = 0x476F44b11F5C942c58f4c8E3d0300E5710743585;
    address constant FAUCET = 0x2afaFD298b23b62760711756088F75B7409f5967;
    uint256 constant WED = 1795012200 + 1 hours; // market OPEN

    MockSystem sys;
    TestKit shared;
    DemoStage stage;
    SuuruFactory fac;
    SuuruLauncher launcher;
    uint256 delivered;

    function setUp() public {
        vm.createSelectFork("https://sepolia.base.org");
        vm.warp(WED);
        vm.etch(address(Rx.SYS), address(new MockSystem()).code);
        sys = MockSystem(address(Rx.SYS));
        shared = new TestKit(IV3Factory(V3), TestToken(address(0)));
        string[5] memory s = ["NVDA", "AAPL", "TSLA", "SPY", "GME"];
        uint256[5] memory p = [uint256(152_40126995), 351_08748482, 424_77900000, 738_96235349, 25_76345000];
        for (uint256 i; i < 5; i++) {
            shared.addStock(s[i], s[i], p[i], 1_000_000);
        }
        launcher = new SuuruLauncher(84532, PROXY, 0, 0);
        stage = new DemoStage(IV3Factory(V3), shared);
        shared.setRegistrar(address(stage));
        SuuruVault.Holding[] memory cat = new SuuruVault.Holding[](1);
        string[] memory syms = new string[](1);
        cat[0] = SuuruVault.Holding(shared.tokenOf(0), shared.poolOf(0), shared.feedOf(0), address(0), 500, 0, 0, false);
        syms[0] = "NVDA";
        fac = new SuuruFactory(
            SuuruVault.Chain(ROUTER, address(shared.usd()), PROXY, FAUCET),
            address(launcher),
            address(launcher.impl()),
            cat,
            syms,
            address(stage)
        );
        stage.setFactory(fac);
        launcher.listen(address(fac));
    }

    function _demo(address who) internal returns (SuuruVault vault, SuuruWatcher w, TestKit kit) {
        vm.deal(who, 0.02 ether);
        vm.startPrank(who);
        kit = stage.begin();
        vm.recordLogs();
        vault = SuuruVault(payable(stage.finish{value: 0.008 ether}(0.005 ether, 0.001 ether)));
        vm.stopPrank();
        _react(address(launcher), vm.getRecordedLogs(), address(fac));
        w = SuuruWatcher(payable(launcher.watcherOf(address(vault))));
        _deliverAll(w, vault);
    }

    function test_aDemoWalletGetsItsOwnSandboxVaultAndWatcher() public {
        address judge = makeAddr("judge");
        (SuuruVault vault, SuuruWatcher w, TestKit kit) = _demo(judge);
        assertEq(vault.owner(), judge);
        assertEq(address(w), vault.watcher(), "watcher at the funded address");
        assertEq(kit.operator(), judge, "the judge moves their own prices");
        uint256[] memory v = vault.values();
        assertApproxEqRel(v[0], 200e6, 1e15, "$200 of sandbox NVDA");
        assertApproxEqRel(v[1], 200e6, 1e15, "$200 of sandbox GME");
        assertEq(v[2], 600e6, "$600 cash");
        assertApproxEqRel(w.watch(0).real, 152_40126995, 1e12, "starts at the real NVDA price");
    }

    function test_aRealCrashIsSold() public {
        address judge = makeAddr("judge");
        (SuuruVault vault, SuuruWatcher w, TestKit kit) = _demo(judge);
        address nvda = kit.tokenOf(0);
        vm.recordLogs();
        vm.startPrank(judge);
        kit.setReal(0, 137_00000000, block.timestamp); // the real market falls 10%...
        kit.move(0, 136_00000000); // ...and the token with it, market open
        vm.stopPrank();
        Vm.Log[] memory logs = vm.getRecordedLogs();
        _react(address(w), logs, kit.feedOf(0));
        _react(address(w), logs, kit.poolOf(0));
        _deliverAll(w, vault);
        assertEq(IERC20(nvda).balanceOf(address(vault)), 0, "stop-loss sold the NVDA");
        assertTrue(vault.stopped(0), "the vault remembers the stop");

        // Found by the user: the next rebalance used to buy the stock straight back. It must not.
        vm.warp(block.timestamp + 20 minutes);
        vm.prank(PROXY);
        vault.tick(address(w));
        assertEq(IERC20(nvda).balanceOf(address(vault)), 0, "a stopped stock is not bought back by a rebalance");

        // Until the owner re-arms it: then it is rebalanced to its target like the others.
        vm.prank(judge);
        vault.rearm(0);
        assertFalse(vault.stopped(0));
        vm.warp(block.timestamp + 20 minutes);
        vm.prank(PROXY);
        vault.tick(address(w));
        assertGt(IERC20(nvda).balanceOf(address(vault)), 0, "after re-arming, the rebalance buys it again");
    }

    function test_onlyTheOwnerCanRearm() public {
        address judge = makeAddr("judge");
        (SuuruVault vault,,) = _demo(judge);
        vm.prank(makeAddr("eve"));
        vm.expectRevert(bytes("owner"));
        vault.rearm(0);
    }

    function test_aFakeCrashInOnePoolIsRefused() public {
        address judge = makeAddr("judge");
        (SuuruVault vault, SuuruWatcher w, TestKit kit) = _demo(judge);
        address nvda = kit.tokenOf(0);
        uint256 had = IERC20(nvda).balanceOf(address(vault));
        vm.recordLogs();
        vm.prank(judge);
        kit.move(0, 136_00000000); // one pool dumped 10.8%; the real price holds at $152.40
        Vm.Log[] memory logs = vm.getRecordedLogs();
        _react(address(w), logs, kit.poolOf(0));
        _deliverAll(w, vault);
        assertEq(IERC20(nvda).balanceOf(address(vault)), had, "kept: one pool alone is not a crash");

        // the judge then presses "Real crash": the real price falls to the dumped pool's level. Measured from the same
        // high as before (found live: a withheld stop used to forget the high, so the real crash was missed).
        vm.recordLogs();
        vm.startPrank(judge);
        kit.setReal(0, 136_00000000, block.timestamp);
        kit.move(0, 135_00000000);
        vm.stopPrank();
        logs = vm.getRecordedLogs();
        _react(address(w), logs, kit.feedOf(0));
        _react(address(w), logs, kit.poolOf(0));
        _deliverAll(w, vault);
        assertEq(IERC20(nvda).balanceOf(address(vault)), 0, "the real crash after a fake one is sold");
    }

    function test_sandboxesAreIsolated() public {
        address a = makeAddr("a");
        address b = makeAddr("b");
        (SuuruVault va,, TestKit ka) = _demo(a);
        (SuuruVault vb, SuuruWatcher wb,) = _demo(b);
        vm.prank(b);
        vm.expectRevert(bytes("operator"));
        ka.move(0, 100_00000000); // b cannot move a's prices
        assertTrue(address(va) != address(vb));
        assertEq(wb.vault(), address(vb));
    }

    function test_oneSandboxPerWallet() public {
        address judge = makeAddr("judge");
        _demo(judge);
        vm.prank(judge);
        vm.expectRevert(bytes("begun"));
        stage.begin();
    }

    // ---- helpers (as in Loop.t.sol) ----

    function _react(address rc, Vm.Log[] memory logs, address from) internal {
        for (uint256 i; i < logs.length; i++) {
            if (logs[i].emitter != from) continue;
            uint256[4] memory t;
            for (uint256 k; k < logs[i].topics.length && k < 4; k++) {
                t[k] = uint256(logs[i].topics[k]);
            }
            LogRecord memory l = LogRecord(84532, from, t[0], t[1], t[2], t[3], logs[i].data, block.number, 0, 0, 0, 0);
            vm.prank(address(Rx.SYS));
            (bool ok,) = rc.call(
                abi.encodeWithSignature(
                    "react((uint256,address,uint256,uint256,uint256,uint256,bytes,uint256,uint256,uint256,uint256,uint256))",
                    l
                )
            );
            require(ok, "react reverted");
        }
    }

    function _deliverAll(SuuruWatcher w, SuuruVault vault) internal {
        while (delivered < sys.cbCount()) {
            Callback memory c = sys.cb(delivered);
            address from = sys.cbFrom(delivered);
            delivered++;
            bytes memory p = c.payload;
            assembly {
                mstore(add(p, 36), from)
            }
            vm.recordLogs();
            vm.prank(PROXY);
            (bool ok,) = c.recipient.call{gas: c.gasLimit - 130_000}(p);
            require(ok, "delivery reverted");
            if (c.recipient == address(vault)) _react(address(w), vm.getRecordedLogs(), address(vault));
        }
    }
}
