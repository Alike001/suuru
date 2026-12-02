// SPDX-License-Identifier: MIT
pragma solidity ^0.8.29;

import {FullMath} from "./FullMath.sol";
import {IV3Pool} from "../interfaces/External.sol";

/// @notice US dollars (8 decimals) per whole stock token, from a Uniswap v3 stock/USD pool price.
library PoolPrice {
    uint256 internal constant Q96 = 1 << 96;

    /// @param stockIsToken0 whether the stock is the pool's token0
    /// @param stockDec,usdDec the two tokens' decimals
    function price8(uint160 sqrtP, bool stockIsToken0, uint8 stockDec, uint8 usdDec) internal pure returns (uint256) {
        uint256 scale = 10 ** (uint256(stockDec) + 8); // per whole stock, in 8-decimal dollars...
        uint256 usdUnit = 10 ** uint256(usdDec); // ...from raw USD units
        if (stockIsToken0) {
            // raw USD per raw stock = sqrtP^2 / 2^192
            uint256 r = FullMath.mulDiv(sqrtP, sqrtP, Q96);
            return FullMath.mulDiv(r, scale / usdUnit, Q96);
        }
        // raw USD per raw stock = 2^192 / sqrtP^2
        uint256 inv = FullMath.mulDiv(Q96, Q96, sqrtP);
        return FullMath.mulDiv(inv, scale / usdUnit, sqrtP);
    }

    function read(address pool, address stock, uint8 stockDec, uint8 usdDec) internal view returns (uint256) {
        (uint160 sqrtP,,,,,,) = IV3Pool(pool).slot0();
        return price8(sqrtP, IV3Pool(pool).token0() == stock, stockDec, usdDec);
    }

    /// @notice The pool sqrt price for a target price (8-decimal dollars per whole stock). Test kit use.
    function sqrtFor(uint256 p8, bool stockIsToken0, uint8 stockDec, uint8 usdDec) internal pure returns (uint160) {
        uint256 scale = 10 ** (uint256(stockDec) + 8) / 10 ** uint256(usdDec);
        // ratio (raw USD per raw stock) = p8 / scale ; sqrtP = sqrt(ratio) * 2^96
        if (stockIsToken0) return uint160(FullMath.sqrt(FullMath.mulDiv(p8, Q96 * Q96 / scale, 1)));
        return uint160(FullMath.sqrt(FullMath.mulDiv(scale, Q96 * Q96 / p8, 1)));
    }
}
