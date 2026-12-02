// SPDX-License-Identifier: MIT
pragma solidity ^0.8.29;

/// @notice Reactive Network (Omni) system interface, as used by Suuru. Same on Lasna (5318007) and mainnet (1597).
struct LogRecord {
    uint256 chainId;
    address _contract;
    uint256 topic0;
    uint256 topic1;
    uint256 topic2;
    uint256 topic3;
    bytes data;
    uint256 blockNumber;
    uint256 opCode;
    uint256 blockHash;
    uint256 txHash;
    uint256 logIndex;
}

struct Callback {
    uint256 chainId;
    address recipient;
    uint64 gasLimit;
    bytes payload; // the proxy overwrites the first argument with the sending reactive contract's address
}

interface ISystem {
    function subscribe(uint256 chainId, address c, uint256 t0, uint256 t1, uint256 t2, uint256 t3) external;
    function unsubscribe(uint256 chainId, address c, uint256 t0, uint256 t1, uint256 t2, uint256 t3) external;
    function requestCallbackV_1_0(Callback memory cb) external;
    function depositTo(address) external payable;
    function reserves(address) external view returns (uint256);
    function debt(address) external view returns (uint256);
}

library Rx {
    ISystem internal constant SYS = ISystem(0x8888888888888888888888888888888888888888);
    /// @dev Cron events come from this emitter (subscribing to cron on 0x8888 is accepted and never fires).
    address internal constant CRON = 0x0000000000000000000000000000000000fffFfF;
    uint256 internal constant IGNORE = 0xa65f96fc951c35ead38878e0f0b7a3c744a6f5ccc1476b313353ce31712313ad;
    uint256 internal constant CRON1000 = 0xe20b31294d84c3661ddc8f423abb9c70310d0cf172aa2714ead78029b325e3f4; // ~17 min

    uint256 internal constant SWAP = uint256(keccak256("Swap(address,address,int256,int256,uint160,uint128,int24)"));
    uint256 internal constant ANSWER = uint256(keccak256("AnswerUpdated(int256,uint256,uint256)"));
    uint256 internal constant CALLBACK_FAILURE = uint256(keccak256("CallbackFailure(address,bytes)"));
}
