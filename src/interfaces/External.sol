// SPDX-License-Identifier: MIT
pragma solidity ^0.8.29;

interface IERC20 {
    function balanceOf(address) external view returns (uint256);
    function transfer(address, uint256) external returns (bool);
    function transferFrom(address, address, uint256) external returns (bool);
    function approve(address, uint256) external returns (bool);
    function decimals() external view returns (uint8);
}

/// @notice Chainlink AggregatorV3 (also what our testnet feed implements).
interface IFeed {
    function decimals() external view returns (uint8);
    function latestRoundData() external view returns (uint80, int256, uint256, uint256, uint80);
}

interface IV3Pool {
    function slot0() external view returns (uint160, int24, uint16, uint16, uint16, uint8, bool);
    function token0() external view returns (address);
    function token1() external view returns (address);
    function fee() external view returns (uint24);
}

/// @notice Uniswap SwapRouter02 (same contract on Robinhood Chain and Base Sepolia).
interface ISwapRouter02 {
    struct ExactInputSingleParams {
        address tokenIn;
        address tokenOut;
        uint24 fee;
        address recipient;
        uint256 amountIn;
        uint256 amountOutMinimum;
        uint160 sqrtPriceLimitX96;
    }

    function exactInputSingle(ExactInputSingleParams calldata) external payable returns (uint256);
}

/// @notice Reactive Network callback proxy on the destination chain.
interface ICallbackProxy {
    function depositTo(address) external payable;
}

/// @notice Reactive testnet faucet on Base Sepolia: pays lREACT on Lasna to `to` (1 ETH = 100 lREACT).
interface IReactFaucet {
    function request(address to) external payable;
}
