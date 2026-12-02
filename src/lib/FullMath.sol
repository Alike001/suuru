// SPDX-License-Identifier: MIT
pragma solidity ^0.8.29;

/// @notice floor(a * b / d) with a 512-bit intermediate, so a * b may exceed 2^256.
/// @dev The standard algorithm by Remco Bloemen (MIT), as used across DeFi. Reverts if d == 0 or the result
///      overflows 256 bits.
library FullMath {
    function mulDiv(uint256 a, uint256 b, uint256 d) internal pure returns (uint256 r) {
        unchecked {
            uint256 lo;
            uint256 hi;
            assembly {
                let mm := mulmod(a, b, not(0))
                lo := mul(a, b)
                hi := sub(sub(mm, lo), lt(mm, lo))
            }
            if (hi == 0) {
                require(d > 0, "div0");
                return lo / d;
            }
            require(d > hi, "overflow");
            uint256 rem;
            assembly {
                rem := mulmod(a, b, d)
                hi := sub(hi, gt(rem, lo))
                lo := sub(lo, rem)
            }
            uint256 twos = d & (~d + 1);
            assembly {
                d := div(d, twos)
                lo := div(lo, twos)
                twos := add(div(sub(0, twos), twos), 1)
            }
            lo |= hi * twos;
            uint256 inv = (3 * d) ^ 2;
            inv *= 2 - d * inv;
            inv *= 2 - d * inv;
            inv *= 2 - d * inv;
            inv *= 2 - d * inv;
            inv *= 2 - d * inv;
            inv *= 2 - d * inv;
            r = lo * inv;
        }
    }

    function sqrt(uint256 x) internal pure returns (uint256 z) {
        if (x == 0) return 0;
        z = x;
        uint256 y = (x >> 1) + 1;
        while (y < z) {
            z = y;
            y = (x / y + y) >> 1;
        }
    }
}
