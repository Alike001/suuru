// SPDX-License-Identifier: MIT
pragma solidity ^0.8.29;

import {LogRecord, Rx} from "./Reactive.sol";
import {SuuruWatcher} from "./SuuruWatcher.sol";
import {SuuruRules} from "../lib/SuuruRules.sol";
import {SuuruFactory} from "../SuuruFactory.sol";

/// @title SuuruLauncher
/// @notice Lives on Reactive Network. Hears SuuruFactory's Start event on the origin chain and creates that owner's
///         own watcher at a predictable address (CREATE2, salt = the owner's vault), so the factory could send the
///         watcher its fuel before it existed. The watcher sweeps that fuel into its own reserves at birth.
/// @dev    Deploy order: launcher (here) -> factory (origin chain, given launcher + impl) -> listen(factory) here.
contract SuuruLauncher {
    SuuruWatcher public immutable impl;
    address public immutable deployer;
    uint256 public immutable chainId;
    address public immutable proxy; // callback proxy on the origin chain
    address public factory;
    mapping(address => address) public watcherOf; // vault => watcher
    uint256 public launched;

    event Launched(address indexed vault, address indexed watcher, address indexed owner);
    event Refused(address indexed vault, string why);

    constructor(uint256 chainId_, address proxy_) payable {
        impl = new SuuruWatcher();
        deployer = msg.sender;
        chainId = chainId_;
        proxy = proxy_;
        if (msg.value > 0) Rx.SYS.depositTo{value: msg.value}(address(this));
    }

    /// @notice Start listening to the factory's Start events. Once.
    function listen(address factory_) external {
        require(msg.sender == deployer && factory == address(0), "once");
        factory = factory_;
        Rx.SYS.subscribe(chainId, factory_, uint256(SuuruFactory.Start.selector), Rx.IGNORE, Rx.IGNORE, Rx.IGNORE);
    }

    function predict(address vault) public view returns (address) {
        bytes32 h = keccak256(
            abi.encodePacked(bytes1(0xff), address(this), bytes32(uint256(uint160(vault))), keccak256(_code()))
        );
        return address(uint160(uint256(h)));
    }

    function react(LogRecord calldata l) external {
        require(msg.sender == address(Rx.SYS), "system");
        if (l.chainId != chainId || l._contract != factory || l.topic0 != uint256(SuuruFactory.Start.selector)) return;
        address owner = address(uint160(l.topic1));
        address vault = address(uint160(l.topic2));
        address expected = address(uint160(l.topic3));
        if (watcherOf[vault] != address(0)) {
            emit Refused(vault, "already launched");
            return;
        }
        if (predict(vault) != expected) {
            emit Refused(vault, "address mismatch");
            return;
        }

        (
            address[] memory pools,
            address[] memory aggs,
            address[] memory aggs247,
            bool[] memory s0,
            uint8[] memory dec,
            uint8 usdDec,
            SuuruRules.Rules memory rules
        ) = abi.decode(l.data, (address[], address[], address[], bool[], uint8[], uint8, SuuruRules.Rules));

        bytes memory code = _code();
        bytes32 salt = bytes32(uint256(uint160(vault)));
        address w;
        assembly {
            w := create2(0, add(code, 32), mload(code), salt)
        }
        require(w == expected, "create2");
        watcherOf[vault] = w;
        launched++;
        SuuruWatcher(payable(w)).init(chainId, vault, proxy, pools, aggs, aggs247, s0, dec, usdDec, rules);
        emit Launched(vault, w, owner);
    }

    function _code() internal view returns (bytes memory) {
        return abi.encodePacked(
            hex"3d602d80600a3d3981f3363d3d373d3d3d363d73", address(impl), hex"5af43d82803e903d91602b57fd5bf3"
        );
    }

    function pay(uint256) external {}

    receive() external payable {
        if (msg.sender != address(Rx.SYS)) Rx.SYS.depositTo{value: msg.value}(address(this));
    }
}
