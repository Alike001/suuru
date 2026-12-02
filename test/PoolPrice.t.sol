// SPDX-License-Identifier: MIT
pragma solidity ^0.8.29;

import {Test} from "forge-std/Test.sol";
import {PoolPrice} from "../src/lib/PoolPrice.sol";

contract PoolPriceTest is Test {
    /// Real Robinhood NVDA/USDG pool (fee 500): token0 = USDG (6 dec), token1 = NVDA (18 dec).
    /// Swap price at the start of our measured weekend: about $130.10.
    function test_realRobinhoodPoolPrice() public pure {
        // sqrtPriceX96 implied by $130.10: sqrt(1e18 / (130.10 * 1e6)) * 2^96
        uint160 sp = PoolPrice.sqrtFor(130_10000000, false, 18, 6);
        assertApproxEqRel(PoolPrice.price8(sp, false, 18, 6), 130_10000000, 1e12); // within 0.0001%
    }

    function testFuzz_roundTrip(uint256 p8, bool stock0) public pure {
        p8 = bound(p8, 1e6, 1e13); // $0.01 .. $100,000
        uint160 sp = PoolPrice.sqrtFor(p8, stock0, 18, 6);
        assertApproxEqRel(PoolPrice.price8(sp, stock0, 18, 6), p8, 1e13); // within 0.001%
    }
}
