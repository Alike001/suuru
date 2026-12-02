// SPDX-License-Identifier: MIT
pragma solidity ^0.8.29;

import {Test} from "forge-std/Test.sol";
import {TestKit, IV3Factory, TestToken} from "../src/testnet/TestKit.sol";
import {SuuruOps} from "../src/testnet/SuuruOps.sol";
import {PoolPrice} from "../src/lib/PoolPrice.sol";
import {IV3Pool} from "../src/interfaces/External.sol";

interface TestFeedLike {
    function latestRoundData() external view returns (uint80, int256, uint256, uint256, uint80);
}

contract OpsTest is Test {
    TestKit kit;
    SuuruOps ops;
    address worker = makeAddr("worker");

    function setUp() public {
        vm.createSelectFork("https://sepolia.base.org");
        kit = new TestKit(IV3Factory(0x4752ba5DBc23f44D87826276BF6Fd6b1C372aD24), TestToken(address(0)));
        kit.addStock("NVDA", "test NVIDIA", 150e8, 1_000_000);
        ops = new SuuruOps(kit, worker);
        kit.setOperator(address(ops));
        vm.deal(address(ops), 1 ether);
    }

    function test_syncCopiesPricesInOneTransaction() public {
        SuuruOps.Price[] memory ps = new SuuruOps.Price[](1);
        ps[0] = SuuruOps.Price(0, 153_31210585, 153_00000000, 1796233203);
        vm.prank(worker);
        ops.sync(ps);
        (, int256 a,, uint256 at,) = TestFeedLike(kit.feedOf(0)).latestRoundData();
        assertEq(a, 153_00000000);
        assertEq(at, 1796233203);
        (uint160 sp,,,,,,) = IV3Pool(kit.poolOf(0)).slot0();
        (,,, bool s0,) = kit.stocks(0);
        assertApproxEqRel(PoolPrice.price8(sp, s0, 18, 6), 153_31210585, 1e12);
    }

    function test_dripOncePerWalletWithADailyCap() public {
        address judge = makeAddr("judge");
        vm.startPrank(worker);
        ops.drip(payable(judge));
        assertEq(judge.balance, 0.009 ether);
        ops.drip(payable(judge)); // refused: already funded
        assertEq(judge.balance, 0.009 ether);
        vm.stopPrank();
        ops.set(worker, 0.009 ether, 1);
        vm.prank(worker);
        ops.drip(payable(makeAddr("second")));
        assertEq(makeAddr("second").balance, 0, "daily cap");
    }

    function test_onlyTheWorker() public {
        vm.expectRevert(bytes("worker"));
        ops.drip(payable(address(1)));
    }
}
