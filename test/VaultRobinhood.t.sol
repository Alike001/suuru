// SPDX-License-Identifier: MIT
pragma solidity ^0.8.29;

import {Test, console2} from "forge-std/Test.sol";
import {SuuruVault} from "../src/SuuruVault.sol";
import {SuuruFactory} from "../src/SuuruFactory.sol";
import {SuuruRules} from "../src/lib/SuuruRules.sol";
import {MarketClock} from "../src/lib/MarketClock.sol";
import {IERC20} from "../src/interfaces/External.sol";
import {RobinhoodMainnet} from "../script/config/RobinhoodMainnet.sol";

/// Robinhood Chain MAINNET fork: real stock tokens, real Uniswap pools, real Chainlink feeds, real router.
/// Nothing here touches the live chain; it proves the same vault works there.
contract VaultRobinhoodTest is Test {
    SuuruFactory fac;
    SuuruVault vault;
    address me = makeAddr("owner");
    address watcher;
    address constant USDG = 0x5fc5360D0400a0Fd4f2af552ADD042D716F1d168;

    function setUp() public {
        vm.createSelectFork("https://rpc.mainnet.chain.robinhood.com");
        (SuuruVault.Chain memory c, SuuruVault.Holding[] memory cat, string[] memory syms) = RobinhoodMainnet.config();
        fac = new SuuruFactory(c, address(0x1A0), address(0x1A1), cat, syms, address(0)); // launcher/impl: address only here
        uint8[] memory picks = new uint8[](3);
        uint16[] memory t = new uint16[](3);
        (picks[0], picks[1], picks[2]) = (0, 2, 3); // NVDA, TSLA, SPY
        (t[0], t[1], t[2]) = (4000, 3000, 2000);
        vm.prank(me);
        vault = SuuruVault(payable(fac.start(picks, t, SuuruRules.defaults(), 0, 0)));
        watcher = vault.watcher();
        // $2,000 of real USDG, taken from the deepest NVDA pool (a fork only)
        vm.prank(0xd4EB21209C4D6093f80B5b84f5C45cc093EA14a3);
        IERC20(USDG).transfer(address(vault), 2_000e6);
        // make sure the market is open, so the vault may rebalance
        while (MarketClock.state(block.timestamp) != MarketClock.State.OPEN) vm.warp(block.timestamp + 1 hours);
    }

    function _cb(bytes memory data) internal {
        vm.prank(0x476F44b11F5C942c58f4c8E3d0300E5710743585);
        (bool ok, bytes memory ret) = address(vault).call(data);
        if (!ok) {
            assembly {
                revert(add(ret, 32), mload(ret))
            }
        }
    }

    function test_realPoolPriceMatchesChainlink() public view {
        for (uint256 i; i < 3; i++) {
            (uint256 pool8, uint256 real8,, uint256 alt8) = vault.prices(i);
            console2.log("pool / real / 24-7 (8 dec)", pool8, real8, alt8);
            assertApproxEqRel(pool8, real8, 0.05e18, "within 5% of the real price");
        }
    }

    function test_buysRealStockTokensAndSellsThemBack() public {
        for (uint256 k; k < 3; k++) {
            _cb(abi.encodeCall(SuuruVault.tick, (watcher)));
            vm.warp(block.timestamp + 11 minutes);
        }
        SuuruVault.Holding[] memory h = vault.holdings();
        for (uint256 i; i < 3; i++) {
            console2.log("holding", i, IERC20(h[i].token).balanceOf(address(vault)));
        }
        assertGt(IERC20(h[0].token).balanceOf(address(vault)), 0, "real NVDA bought");
        assertGt(IERC20(h[2].token).balanceOf(address(vault)), 0, "real SPY bought");
        uint256 tsla = IERC20(h[1].token).balanceOf(address(vault));
        assertGt(tsla, 0, "real TSLA bought");

        (uint256 p,,,) = vault.prices(1);
        uint256 before = IERC20(USDG).balanceOf(address(vault));
        _cb(abi.encodeCall(SuuruVault.act, (watcher, uint8(SuuruRules.Signal.STOP), 1, p)));
        assertEq(IERC20(h[1].token).balanceOf(address(vault)), 0, "all TSLA sold");
        assertGt(IERC20(USDG).balanceOf(address(vault)), before, "for USDG");

        vm.startPrank(me);
        vault.withdraw(h[0].token, type(uint256).max);
        vault.withdraw(USDG, type(uint256).max);
        vm.stopPrank();
        assertGt(IERC20(h[0].token).balanceOf(me), 0, "owner holds the real NVDA");
    }
}
