// SPDX-License-Identifier: MIT
pragma solidity ^0.8.29;

import {Test, Vm} from "forge-std/Test.sol";
import {SuuruVault} from "../src/SuuruVault.sol";
import {SuuruFactory} from "../src/SuuruFactory.sol";
import {SuuruRules} from "../src/lib/SuuruRules.sol";
import {SuuruLauncher} from "../src/reactive/SuuruLauncher.sol";
import {SuuruWatcher} from "../src/reactive/SuuruWatcher.sol";
import {LogRecord, Rx} from "../src/reactive/Reactive.sol";
import {TestKit, IV3Factory, TestToken} from "../src/testnet/TestKit.sol";
import {DemoStage} from "../src/testnet/DemoStage.sol";
import {SuuruOps} from "../src/testnet/SuuruOps.sol";
import {IERC20} from "../src/interfaces/External.sol";
import {MockSystem} from "./Loop.t.sol";

/// Every way we could think of to misuse Suuru. Each must fail safely.
contract AttacksTest is Test {
    address constant V3 = 0x4752ba5DBc23f44D87826276BF6Fd6b1C372aD24;
    address constant ROUTER = 0x94cC0AaC535CCDB3C01d6787D6413C739ae12bc4;
    address constant PROXY = 0x476F44b11F5C942c58f4c8E3d0300E5710743585;
    address constant FAUCET = 0x2afaFD298b23b62760711756088F75B7409f5967;
    uint256 constant WED = 1795012200 + 1 hours;

    MockSystem sys;
    TestKit kit;
    DemoStage stage;
    SuuruFactory fac;
    SuuruLauncher launcher;
    SuuruVault vault;
    SuuruWatcher w;
    address me = makeAddr("owner");
    address eve = makeAddr("attacker");
    address bot = makeAddr("bot");
    address USD; // looked up once: an external call inside an argument would consume vm.expectRevert / vm.prank

    function setUp() public {
        vm.createSelectFork("https://sepolia.base.org");
        vm.warp(WED);
        vm.etch(address(Rx.SYS), address(new MockSystem()).code);
        sys = MockSystem(address(Rx.SYS));
        kit = new TestKit(IV3Factory(V3), TestToken(address(0)));
        kit.addStock("NVDA", "NVDA", 150e8, 1_000_000);
        kit.addStock("GME", "GME", 25e8, 1_000_000);
        USD = address(kit.usd());
        launcher = new SuuruLauncher(84532, PROXY, 0, 0);
        stage = new DemoStage(IV3Factory(V3), kit);
        kit.setRegistrar(address(stage));
        SuuruVault.Holding[] memory cat = new SuuruVault.Holding[](2);
        string[] memory syms = new string[](2);
        cat[0] = SuuruVault.Holding(kit.tokenOf(0), kit.poolOf(0), kit.feedOf(0), address(0), 500, 0, 0, false);
        cat[1] = SuuruVault.Holding(kit.tokenOf(1), kit.poolOf(1), kit.feedOf(1), address(0), 500, 0, 0, false);
        (syms[0], syms[1]) = ("NVDA", "GME");
        fac = new SuuruFactory(
            SuuruVault.Chain(ROUTER, USD, PROXY, FAUCET),
            address(launcher),
            address(launcher.impl()),
            cat,
            syms,
            address(stage)
        );
        stage.setFactory(fac);
        launcher.listen(address(fac));

        vm.deal(me, 1 ether);
        vm.startPrank(me);
        kit.claim();
        uint8[] memory picks = new uint8[](2);
        uint16[] memory t = new uint16[](2);
        (picks[0], picks[1], t[0], t[1]) = (0, 1, 5000, 2000);
        vm.recordLogs();
        vault = SuuruVault(payable(fac.start{value: 0.01 ether}(picks, t, SuuruRules.defaults(), 0, 0.002 ether)));
        Vm.Log[] memory logs = vm.getRecordedLogs();
        IERC20(kit.tokenOf(0)).transfer(address(vault), IERC20(kit.tokenOf(0)).balanceOf(me));
        IERC20(USD).transfer(address(vault), 500e6);
        vm.stopPrank();
        for (uint256 i; i < logs.length; i++) {
            if (logs[i].emitter != address(fac)) continue;
            LogRecord memory l = LogRecord(
                84532,
                address(fac),
                uint256(logs[i].topics[0]),
                uint256(logs[i].topics[1]),
                uint256(logs[i].topics[2]),
                uint256(logs[i].topics[3]),
                logs[i].data,
                1,
                0,
                0,
                0,
                0
            );
            vm.prank(address(Rx.SYS));
            launcher.react(l);
        }
        w = SuuruWatcher(payable(launcher.watcherOf(address(vault))));
    }

    // ---------------------------------------------------------------- the vault's money

    function test_strangerCannotWithdrawOrChangeAnything() public {
        vm.startPrank(eve);
        vm.expectRevert(bytes("owner"));
        vault.withdraw(USD, 1);
        vm.expectRevert(bytes("owner"));
        vault.withdrawEth(1);
        vm.expectRevert(bytes("owner"));
        vault.setRules(SuuruRules.defaults());
        vm.expectRevert(bytes("owner"));
        vault.setAgent(eve);
        vm.expectRevert(bytes("owner"));
        vault.setPaused(true);
        vm.expectRevert(bytes("owner"));
        vault.setTargets(new uint16[](2));
        vm.stopPrank();
    }

    function test_nobodyCanCallTheCallbacksDirectly() public {
        vm.startPrank(eve);
        vm.expectRevert(bytes("watcher"));
        vault.act(address(w), 1, 0, 1);
        vm.expectRevert(bytes("watcher"));
        vault.tick(address(w));
        vm.expectRevert(bytes("watcher"));
        vault.refuel(address(w), 1, 1);
        vm.expectRevert(bytes("watcher"));
        vault.freezeAgent(address(w), "x");
        vm.stopPrank();
    }

    function test_anotherReactiveContractCannotDriveThisVault() public {
        // the proxy writes the SENDING reactive contract into the first argument: a stranger's contract is refused
        vm.prank(PROXY);
        vm.expectRevert(bytes("watcher"));
        vault.act(eve, 1, 0, 1);
    }

    function test_vaultCannotBeReInitialisedOrHijacked() public {
        SuuruVault.Holding[] memory hs = new SuuruVault.Holding[](0);
        vm.expectRevert(bytes("init"));
        vault.init(eve, eve, SuuruVault.Chain(ROUTER, USD, PROXY, FAUCET), hs, SuuruRules.defaults());
        vm.expectRevert(bytes("init"));
        w.init(
            84532,
            eve,
            PROXY,
            new address[](0),
            new address[](0),
            new address[](0),
            new bool[](0),
            new uint8[](0),
            6,
            SuuruRules.defaults()
        );
    }

    function test_refuelIsCappedSoAWatcherCannotDrainTheTank() public {
        vm.deal(address(vault), 1 ether);
        vm.prank(PROXY);
        vault.refuel(address(w), 100 ether, 100 ether);
        assertEq(address(vault).balance, 1 ether - 0.02 ether, "at most 0.01 + 0.01 per call");
    }

    // ---------------------------------------------------------------- the agent

    function test_agentCannotWithdrawOrBreakCaps() public {
        vm.prank(me);
        vault.setAgent(bot);
        vm.startPrank(bot);
        vm.expectRevert(bytes("owner"));
        vault.withdraw(USD, 1);
        vm.expectRevert(bytes("caps"));
        vault.agentTrade(255, 0, 1_001e6, 0); // over the $1,000 per-action cap
        vm.expectRevert(bytes("pair"));
        vault.agentTrade(0, 1, 1, 0); // stock to stock is not allowed
        vm.expectRevert(bytes("pair"));
        vault.agentTrade(255, 255, 1, 0);
        vm.stopPrank();
        vm.prank(eve);
        vm.expectRevert(bytes("agent"));
        vault.agentTrade(255, 0, 1e6, 0);
    }

    function test_agentStopsWhenPausedOrFrozenButOwnerStillWithdraws() public {
        vm.prank(me);
        vault.setAgent(bot);
        vm.prank(me);
        vault.setPaused(true);
        vm.prank(bot);
        vm.expectRevert(bytes("frozen"));
        vault.agentTrade(255, 0, 1e6, 0);
        vm.prank(PROXY);
        vault.freezeAgent(address(w), "test");
        uint256 cash = IERC20(USD).balanceOf(address(vault));
        uint256 before = IERC20(USD).balanceOf(me);
        vm.prank(me);
        vault.withdraw(USD, type(uint256).max);
        assertEq(IERC20(USD).balanceOf(me) - before, cash, "paused and frozen, the owner still gets everything");
        assertEq(IERC20(USD).balanceOf(address(vault)), 0);
    }

    // ---------------------------------------------------------------- the factory, launcher and watcher

    function test_factoryRejectsBadStarts() public {
        address x = makeAddr("x");
        vm.deal(x, 1 ether);
        vm.startPrank(x);
        uint8[] memory dup = new uint8[](2);
        uint16[] memory t = new uint16[](2);
        vm.expectRevert(bytes("duplicate"));
        fac.start(dup, t, SuuruRules.defaults(), 0, 0);
        uint8[] memory six = new uint8[](6);
        vm.expectRevert(bytes("picks"));
        fac.start(six, new uint16[](6), SuuruRules.defaults(), 0, 0);
        uint8[] memory one = new uint8[](1);
        uint16[] memory big = new uint16[](1);
        big[0] = 10_001;
        vm.expectRevert(bytes("holdings"));
        fac.start(one, big, SuuruRules.defaults(), 0, 0);
        SuuruRules.Rules memory bad = SuuruRules.defaults();
        bad.perDayCap = 1;
        vm.expectRevert(bytes("caps"));
        fac.start(one, new uint16[](1), bad, 0, 0);
        vm.expectRevert(bytes("stage"));
        fac.startFor(x, new SuuruVault.Holding[](1), SuuruRules.defaults(), 0, 0);
        vm.stopPrank();
        vm.prank(me);
        vm.expectRevert(bytes("started"));
        fac.start(one, new uint16[](1), SuuruRules.defaults(), 0, 0);
    }

    function test_launcherAndWatcherOnlyListenToTheSystem() public {
        LogRecord memory l = LogRecord(84532, address(fac), 0, 0, 0, 0, "", 1, 0, 0, 0, 0);
        vm.prank(eve);
        vm.expectRevert(bytes("system"));
        launcher.react(l);
        vm.prank(eve);
        vm.expectRevert(bytes("system"));
        w.react(l);
    }

    function test_launcherIgnoresStartsFromOtherContracts() public {
        uint256 before = launcher.launched();
        LogRecord memory l = LogRecord(
            84532,
            eve,
            uint256(SuuruFactory.Start.selector),
            uint256(uint160(eve)),
            uint256(uint160(eve)),
            0,
            "",
            1,
            0,
            0,
            0,
            0
        );
        vm.prank(address(Rx.SYS));
        launcher.react(l);
        assertEq(launcher.launched(), before);
    }

    function test_launcherRefusesAWatcherAddressThatDoesNotMatch() public {
        uint256 before = launcher.launched();
        LogRecord memory l = LogRecord(
            84532,
            address(fac),
            uint256(SuuruFactory.Start.selector),
            uint256(uint160(eve)),
            uint256(uint160(makeAddr("v"))),
            uint256(uint160(eve)),
            "",
            1,
            0,
            0,
            0,
            0
        );
        vm.prank(address(Rx.SYS));
        launcher.react(l);
        assertEq(launcher.launched(), before, "refused: the expected watcher address is wrong");
    }

    function test_watcherIgnoresTheSameEventsFromAnotherChain() public {
        uint256 cbs = sys.cbCount();
        LogRecord memory l = LogRecord(
            1,
            kit.poolOf(0),
            Rx.SWAP,
            0,
            0,
            0,
            abi.encode(int256(1), int256(1), uint160(1), uint128(1), int24(1)),
            1,
            0,
            0,
            0,
            0
        );
        vm.prank(address(Rx.SYS));
        w.react(l);
        assertEq(sys.cbCount(), cbs);
    }

    function test_onlyWatchersCanTakeSponsoredFuel() public {
        vm.prank(eve);
        vm.expectRevert(bytes("watcher"));
        launcher.topUp();
        vm.prank(eve);
        vm.expectRevert(bytes("deployer"));
        launcher.setSponsor(1, 1);
        vm.prank(eve);
        vm.expectRevert(bytes("once"));
        launcher.listen(eve);
    }

    // ---------------------------------------------------------------- the testnet kit, demo stage and ops helper

    function test_testnetPiecesAreLockedDown() public {
        vm.startPrank(eve);
        vm.expectRevert(bytes("operator"));
        kit.move(0, 1e8);
        vm.expectRevert(bytes("operator"));
        kit.setReal(0, 1e8, 1);
        vm.expectRevert(bytes("owner"));
        kit.addStock("X", "X", 1e8, 1);
        vm.expectRevert(bytes("owner"));
        kit.grant(eve, 1, 1);
        vm.expectRevert(bytes("registrar"));
        kit.allowMinter(eve);
        vm.stopPrank();
        vm.prank(me);
        vm.expectRevert(bytes("tomorrow"));
        kit.claim();
        SuuruOps ops = new SuuruOps(kit, address(this));
        vm.prank(eve);
        vm.expectRevert(bytes("worker"));
        ops.drip(payable(eve));
        vm.prank(eve);
        vm.expectRevert(bytes("once"));
        stage.setFactory(fac);
    }

    function test_rulesThatCannotWorkAreRefused() public {
        SuuruRules.Rules memory r = SuuruRules.defaults();
        r.slippageBps = 2000;
        vm.prank(me);
        vm.expectRevert(bytes("slippage"));
        vault.setRules(r);
        r = SuuruRules.defaults();
        r.patience = 2 days;
        vm.prank(me);
        vm.expectRevert(bytes("patience"));
        vault.setRules(r);
    }
}
