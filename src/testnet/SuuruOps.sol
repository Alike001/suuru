// SPDX-License-Identifier: MIT
pragma solidity ^0.8.29;

import {TestKit} from "./TestKit.sol";

/// @title SuuruOps (TESTNET ONLY)
/// @notice The test kit's operator, driven by a Cloudflare worker with one signed transaction a minute:
///         - sync(): copies real Robinhood mainnet prices into the test kit (traded prices and Chainlink rounds);
///         - drip(): gives a brand-new demo wallet the little test ETH it needs, once per wallet, with a daily cap.
/// @dev    The worker's key can only do these two things; the owner can change the worker, the cap or the amount.
contract SuuruOps {
    struct Price {
        uint8 i; // kit stock index
        uint256 pool8; // traded price to copy (0 = leave the pool)
        uint256 real8; // real price to copy (0 = no new Chainlink round)
        uint256 realAt; // the real round's updatedAt
    }

    TestKit public immutable kit;
    address public owner;
    address public worker;
    uint256 public dripWei = 0.009 ether;
    uint256 public perDay = 40;
    mapping(address => bool) public dripped;
    mapping(uint256 => uint256) public drippedOn; // UTC day => count

    event Synced(uint256 count);
    event Dripped(address indexed to, uint256 amount);
    event DripRefused(address indexed to, string why);

    constructor(TestKit kit_, address worker_) {
        kit = kit_;
        owner = msg.sender;
        worker = worker_;
    }

    modifier onlyWorker() {
        require(msg.sender == worker, "worker");
        _;
    }

    function sync(Price[] calldata ps) external onlyWorker {
        for (uint256 k; k < ps.length; k++) {
            Price calldata p = ps[k];
            if (p.real8 != 0) kit.setReal(p.i, p.real8, p.realAt);
            if (p.pool8 != 0) kit.move(p.i, p.pool8);
        }
        emit Synced(ps.length);
    }

    /// @notice Never reverts on a refusal, so one bad request cannot block a batch.
    function drip(address payable to) external onlyWorker {
        uint256 day = block.timestamp / 1 days;
        if (dripped[to]) {
            emit DripRefused(to, "already funded");
            return;
        }
        if (drippedOn[day] >= perDay) {
            emit DripRefused(to, "daily cap");
            return;
        }
        if (to.balance >= dripWei / 2) {
            emit DripRefused(to, "has gas");
            return;
        }
        if (address(this).balance < dripWei) {
            emit DripRefused(to, "empty");
            return;
        }
        dripped[to] = true;
        drippedOn[day]++;
        (bool ok,) = to.call{value: dripWei}("");
        require(ok, "send");
        emit Dripped(to, dripWei);
    }

    function set(address worker_, uint256 dripWei_, uint256 perDay_) external {
        require(msg.sender == owner, "owner");
        (worker, dripWei, perDay) = (worker_, dripWei_, perDay_);
    }

    function withdraw(uint256 amount) external {
        require(msg.sender == owner, "owner");
        (bool ok,) = owner.call{value: amount}("");
        require(ok, "send");
    }

    receive() external payable {}
}
