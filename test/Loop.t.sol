// SPDX-License-Identifier: MIT
pragma solidity ^0.8.29;

import {Test, Vm} from "forge-std/Test.sol";
import {SuuruVault} from "../src/SuuruVault.sol";
import {SuuruFactory} from "../src/SuuruFactory.sol";
import {SuuruRules} from "../src/lib/SuuruRules.sol";
import {SuuruLauncher} from "../src/reactive/SuuruLauncher.sol";
import {SuuruWatcher} from "../src/reactive/SuuruWatcher.sol";
import {LogRecord, Callback, Rx} from "../src/reactive/Reactive.sol";
import {TestKit, IV3Factory, TestToken, TestFeed} from "../src/testnet/TestKit.sol";
import {IERC20} from "../src/interfaces/External.sol";

/// Stands in for Reactive's system contract at 0x8888: records subscriptions and callback requests.
contract MockSystem {
    struct Sub {
        address who;
        uint256 chainId;
        address c;
        uint256 t0;
        uint256 t1;
    }

    Sub[] public subs;
    Callback[] internal _cbs;
    address[] public cbFrom;
    mapping(address => uint256) public reserves;

    function subscribe(uint256 chainId, address c, uint256 t0, uint256 t1, uint256, uint256) external {
        subs.push(Sub(msg.sender, chainId, c, t0, t1));
    }

    function requestCallbackV_1_0(Callback memory cb) external {
        _cbs.push(cb);
        cbFrom.push(msg.sender);
    }

    function depositTo(address a) external payable {
        reserves[a] += msg.value;
    }

    function debt(address) external pure returns (uint256) {
        return 0;
    }

    function setReserves(address a, uint256 v) external {
        reserves[a] = v;
    }

    function subCount() external view returns (uint256) {
        return subs.length;
    }

    function cbCount() external view returns (uint256) {
        return _cbs.length;
    }

    function cb(uint256 i) external view returns (Callback memory) {
        return _cbs[i];
    }
}

contract LoopTest is Test {
    address constant V3 = 0x4752ba5DBc23f44D87826276BF6Fd6b1C372aD24;
    address constant ROUTER = 0x94cC0AaC535CCDB3C01d6787D6413C739ae12bc4;
    address constant PROXY = 0x476F44b11F5C942c58f4c8E3d0300E5710743585;
    address constant FAUCET = 0x2afaFD298b23b62760711756088F75B7409f5967;
    uint256 constant BASE_SEPOLIA = 84532;

    uint256 constant WED = 1795012200 + 1 hours; // OPEN
    uint256 constant SAT = 1795222800 + 12 hours; // CLOSED
    uint256 constant MON = 1795444200 + 60; // OPEN

    MockSystem sys;
    TestKit kit;
    TestFeed nvda247;
    SuuruFactory fac;
    SuuruLauncher launcher;
    SuuruVault vault;
    SuuruWatcher w;
    address me = makeAddr("owner");
    uint256 delivered;
    uint256 reportHeld;
    uint256 reportNow;
    uint256 reports;

    function setUp() public {
        vm.createSelectFork("https://sepolia.base.org");
        vm.warp(WED);
        MockSystem m = new MockSystem();
        vm.etch(address(Rx.SYS), address(m).code);
        sys = MockSystem(address(Rx.SYS));

        kit = new TestKit(IV3Factory(V3), TestToken(address(0)));
        kit.addStock("NVDA", "test NVIDIA", 130_00000000, 5_000_000);
        kit.addStock("GME", "test GameStop", 25_00000000, 1_000_000);
        nvda247 = new TestFeed("NVDA (24/7) test witness");
        nvda247.set(130_00000000, block.timestamp);

        launcher = new SuuruLauncher(BASE_SEPOLIA, PROXY, 0.5 ether, 0.2 ether);
        launcher.fundSponsor{value: 2 ether}();
        SuuruVault.Holding[] memory cat = new SuuruVault.Holding[](2);
        string[] memory syms = new string[](2);
        (TestToken t0, address f0, address p0) = _stock(0);
        (TestToken t1, address f1, address p1) = _stock(1);
        cat[0] = SuuruVault.Holding(address(t0), p0, f0, address(nvda247), 500, 0, 0, false);
        cat[1] = SuuruVault.Holding(address(t1), p1, f1, address(0), 500, 0, 0, false);
        (syms[0], syms[1]) = ("NVDA", "GME");
        fac = new SuuruFactory(
            SuuruVault.Chain(ROUTER, address(kit.usd()), PROXY, FAUCET),
            address(launcher),
            address(launcher.impl()),
            cat,
            syms,
            address(0)
        );
        launcher.listen(address(fac));

        // The owner's one transaction, recorded so its Start event can be handed to the launcher.
        vm.deal(me, 1 ether);
        vm.startPrank(me);
        kit.claim();
        uint8[] memory picks = new uint8[](2);
        uint16[] memory targets = new uint16[](2);
        (picks[0], picks[1], targets[0], targets[1]) = (0, 1, 5000, 2000);
        vm.recordLogs();
        vault = SuuruVault(
            payable(fac.start{value: 0.01 ether}(picks, targets, SuuruRules.defaults(), 0.004 ether, 0.002 ether))
        );
        Vm.Log[] memory logs = vm.getRecordedLogs();
        IERC20(address(t0)).transfer(address(vault), t0.balanceOf(me));
        IERC20(address(t1)).transfer(address(vault), t1.balanceOf(me));
        IERC20(address(kit.usd())).transfer(address(vault), 500e6);
        vm.stopPrank();

        _react(address(launcher), logs, address(fac));
        w = SuuruWatcher(payable(launcher.watcherOf(address(vault))));
        _deliverAll(); // the birth sync: Snapshot events
    }

    // ----------------------------------------------------------------------------------- the loop

    function test_launcherBuildsTheWatcherAtTheAddressTheFactoryFunded() public view {
        assertEq(address(w), vault.watcher());
        assertEq(address(w), fac.predictWatcher(address(vault)));
        assertEq(w.vault(), address(vault));
        assertEq(w.count(), 2);
        // pools x2, feeds x2, NVDA 24/7, vault, CallbackFailure, cron, + the launcher's own factory subscription
        assertEq(sys.subCount(), 9);
        (, uint256 chainId, address c, uint256 t0,) = sys.subs(8);
        assertEq(c, Rx.CRON, "cron on the real emitter, not 0x8888");
        assertEq(t0, Rx.CRON1000);
        assertEq(chainId, 0);
    }

    function test_birthSyncGivesTheWatcherPrices() public view {
        SuuruRules.Watch memory x = w.watch(0);
        assertApproxEqRel(x.pool, 130_00000000, 1e15);
        assertEq(x.real, 130_00000000);
    }

    function test_weekendCrashThatLastsIsSoldOnlyAfterPatience() public {
        vm.recordLogs();
        nvda247.set(110_00000000, SAT); // the 24/7 witness agrees: the whole market fell, not one pool
        _react(address(w), vm.getRecordedLogs(), nvda247Address());
        assertEq(w.alt(0), 110_00000000);
        vm.warp(SAT);
        _swapTo(0, 110_00000000); // -15.4% vs the last real close, market CLOSED
        assertEq(sys.cbCount(), delivered, "no callback yet: patience");
        vm.warp(SAT + 31 minutes);
        _cron();
        uint256 had = IERC20(_token(0)).balanceOf(address(vault));
        _deliverAll();
        assertEq(IERC20(_token(0)).balanceOf(address(vault)), 0, "sold after 30 min");
        assertGt(had, 0);
    }

    function test_onePoolCrashWithoutTheWitnessIsWithheld() public {
        vm.warp(SAT);
        _swapTo(0, 100_00000000); // the pool alone falls 23%; the 24/7 witness stays at $130
        vm.warp(SAT + 31 minutes);
        _cron();
        _deliverAll();
        assertGt(IERC20(_token(0)).balanceOf(address(vault)), 0, "kept: one pool alone is not a real crash");
    }

    function test_squeezeThenBuyBackFullLoop() public {
        uint256 had = IERC20(_token(1)).balanceOf(address(vault));
        vm.warp(SAT);
        _cron(); // the clock notices the market closed
        _deliverAll();
        _swapTo(1, 40_00000000); // GME token +60% while closed
        _deliverAll();
        assertLt(IERC20(_token(1)).balanceOf(address(vault)), had, "sold some into the squeeze");
        vm.warp(MON);
        _swapTo(1, 25_00000000);
        _deliverAll();
        assertGt(IERC20(_token(1)).balanceOf(address(vault)), had, "bought back more than it sold");

        // the weekend report: on the first tick 10+ minutes after the reopen
        _cron();
        _deliverAll();
        vm.warp(MON + 20 minutes);
        _cron();
        _deliverAll();
        assertEq(reports, 1, "one weekend report");
        assertGt(reportNow, reportHeld, "selling into the squeeze beat holding");
    }

    function test_sponsoredFuelAtBirthAndWhenLow() public {
        assertGe(sys.reserves(address(w)), 0.5 ether, "birth fuel from the launcher");
        sys.setReserves(address(w), 0.3 ether);
        _cron();
        assertEq(sys.reserves(address(w)), 0.5 ether, "topped up by 0.2 from the sponsor");
        vm.expectRevert(bytes("tomorrow"));
        vm.prank(address(w));
        launcher.topUp();
        vm.expectRevert(bytes("watcher"));
        launcher.topUp();
    }

    function test_selfHealingRetriesAFailedDeliveryOnce() public {
        bytes memory payload = abi.encodeCall(SuuruVault.tick, (address(0)));
        LogRecord memory l =
            _record(BASE_SEPOLIA, PROXY, Rx.CALLBACK_FAILURE, uint256(uint160(address(vault))), abi.encode(payload));
        uint256 before = sys.cbCount();
        vm.prank(address(Rx.SYS));
        w.react(l);
        assertEq(sys.cbCount(), before + 1, "retried");
        assertEq(sys.cb(before).gasLimit, 1_200_000, "with more gas");
        vm.prank(address(Rx.SYS));
        w.react(l);
        assertEq(sys.cbCount(), before + 1, "gave up the second time");
    }

    function test_lowFuelAsksTheVaultToRefuelThenCatchesUp() public {
        sys.setReserves(address(w), 0.5 ether); // below the 1 REACT floor
        _cron();
        uint256 tank = address(vault).balance;
        _deliverAll(); // tick + refuel -> Refuelled -> sync
        assertLt(address(vault).balance, tank, "tank paid Reactive's faucet");
    }

    function test_rulesChangedOnTheVaultReachTheWatcher() public {
        SuuruRules.Rules memory r = SuuruRules.defaults();
        r.patience = 2 hours;
        vm.recordLogs();
        vm.prank(me);
        vault.setRules(r);
        _react(address(w), vm.getRecordedLogs(), address(vault));
        assertEq(w.rules().patience, 2 hours);
    }

    // ----------------------------------------------------------------------------------- helpers

    function nvda247Address() internal view returns (address) {
        return address(nvda247);
    }

    function _stock(uint256 i) internal view returns (TestToken t, address f, address pool) {
        (bool ok, bytes memory ret) = address(kit).staticcall(abi.encodeWithSignature("stocks(uint256)", i));
        require(ok);
        (address tk, address fd, address pl,,) = abi.decode(ret, (address, address, address, bool, string));
        return (TestToken(tk), fd, pl);
    }

    function _token(uint256 i) internal view returns (address) {
        (TestToken t,,) = _stock(i);
        return address(t);
    }

    function _swapTo(uint256 i, uint256 p8) internal {
        (,, address pool) = _stock(i);
        vm.recordLogs();
        kit.move(i, p8);
        _react(address(w), vm.getRecordedLogs(), pool);
    }

    function _cron() internal {
        LogRecord memory l = _record(0, Rx.CRON, Rx.CRON1000, block.number, "");
        vm.prank(address(Rx.SYS));
        w.react(l);
    }

    function _record(uint256 chainId, address c, uint256 t0, uint256 t1, bytes memory data)
        internal
        view
        returns (LogRecord memory l)
    {
        l = LogRecord(chainId, c, t0, t1, 0, 0, data, block.number, 0, 0, 0, 0);
    }

    /// Hand every log emitted by `from` to reactive contract `rc`, as Reactive's system contract would.
    function _react(address rc, Vm.Log[] memory logs, address from) internal {
        for (uint256 i; i < logs.length; i++) {
            if (logs[i].emitter != from) continue;
            uint256[4] memory t;
            for (uint256 k; k < logs[i].topics.length && k < 4; k++) {
                t[k] = uint256(logs[i].topics[k]);
            }
            LogRecord memory l =
                LogRecord(BASE_SEPOLIA, from, t[0], t[1], t[2], t[3], logs[i].data, block.number, 0, 0, 0, 0);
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

    /// Deliver every pending callback the way Reactive's proxy does: the first argument becomes the sender's
    /// address, and the call comes from the proxy. The vault's events go back to the watcher (a full loop).
    function _deliverAll() internal {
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
            Vm.Log[] memory got = vm.getRecordedLogs();
            for (uint256 k; k < got.length; k++) {
                if (got[k].emitter == address(vault) && got[k].topics[0] == SuuruVault.WeekendReport.selector) {
                    (,, reportHeld, reportNow,) = abi.decode(got[k].data, (uint256, uint256, uint256, uint256, uint16));
                    reports++;
                }
            }
            _react(address(w), got, address(vault));
        }
    }
}
