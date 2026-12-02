// SPDX-License-Identifier: MIT
pragma solidity ^0.8.29;

import {SuuruVault} from "../../src/SuuruVault.sol";

/// @notice Robinhood Chain mainnet (4663). Sources, checked 2026-12-02:
///  - stock tokens: docs.robinhood.com/chain/contracts
///  - feeds: Chainlink directory reference-data-directory.vercel.app/feeds-robinhood-mainnet.json
///    ("us_equities_24/5" feeds, plus the "(24/7)" feeds that exist for NVDA and TSLA)
///  - pools: Uniswap v3 factory 0x1f7d7550B1b028f7571E69A784071F0205FD2EfA getPool(USDG, token, fee),
///    the deepest USDG pool per token; router SwapRouter02 0xCaf681a66D020601342297493863E78C959E5cb2
///  - Reactive callback proxy: Reactive docs / Reactive MCP get_network_info (mainnet)
/// The SuuruFactory constructor re-checks every pool's tokens and fee on deployment.
library RobinhoodMainnet {
    address internal constant USDG = 0x5fc5360D0400a0Fd4f2af552ADD042D716F1d168;
    address internal constant ROUTER = 0xCaf681a66D020601342297493863E78C959E5cb2;
    address internal constant PROXY = 0x476F44b11F5C942c58f4c8E3d0300E5710743585;

    function config()
        internal
        pure
        returns (SuuruVault.Chain memory c, SuuruVault.Holding[] memory h, string[] memory s)
    {
        c = SuuruVault.Chain(ROUTER, USDG, PROXY, address(0)); // no faucet on mainnet
        h = new SuuruVault.Holding[](5);
        s = new string[](5);
        // token, pool, feed (24/5), feed (24/7), fee, target, dec, stock0 (dec/stock0 filled by the factory)
        h[0] = SuuruVault.Holding(
            0xd0601CE157Db5bdC3162BbaC2a2C8aF5320D9EEC,
            0xd4EB21209C4D6093f80B5b84f5C45cc093EA14a3,
            0x379EC4f7C378F34a1B47E4F3cbeBCbAC3E8E9F15,
            0x321A36e441DfBadA01Aa6f9884F14a344E133D1F,
            500,
            0,
            0,
            false
        );
        h[1] = SuuruVault.Holding(
            0xaF3D76f1834A1d425780943C99Ea8A608f8a93f9,
            0xAae0d815EE56e4092a5E5C2911E676Fea50B2d6D,
            0x6B22A786bAa607d76728168703a39Ea9C99f2cD0,
            address(0),
            500,
            0,
            0,
            false
        );
        h[2] = SuuruVault.Holding(
            0x322F0929c4625eD5bAd873c95208D54E1c003b2d,
            0xf4ACdAEEB7022862A763C9B1B885e11191c889E3,
            0x4A1166a659A55625345e9515b32adECea5547C38,
            0x39eDf5ef54150A30d2C4F1b982FbB8f93050BC37,
            3000,
            0,
            0,
            false
        );
        h[3] = SuuruVault.Holding(
            0x117cc2133c37B721F49dE2A7a74833232B3B4C0C,
            0xa7Bb1AC63BBaB0C44316E6c8C455213441689167,
            0x319724394D3A0e3669269846abE664Cd621f9f6A,
            address(0),
            500,
            0,
            0,
            false
        );
        h[4] = SuuruVault.Holding(
            0x1b0E319c6A659F002271B69dB8A7df2F911c153E,
            0xE9713f453aDB9245B19559790c96F470a18F2fDF,
            0x27C71df6A64fB476468EdF256CF72c038baB5B67,
            address(0),
            10000,
            0,
            0,
            false
        );
        (s[0], s[1], s[2], s[3], s[4]) = ("NVDA", "AAPL", "TSLA", "SPY", "GME");
    }
}
