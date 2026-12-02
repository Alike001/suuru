// SPDX-License-Identifier: MIT
pragma solidity ^0.8.29;

import {Script, console2} from "forge-std/Script.sol";
import {SuuruVault} from "../src/SuuruVault.sol";
import {SuuruFactory} from "../src/SuuruFactory.sol";
import {TestKit, IV3Factory} from "../src/testnet/TestKit.sol";
import {DemoStage} from "../src/testnet/DemoStage.sol";

/// Base Sepolia: a new factory and demo stage on the EXISTING test kit (KIT), for a new launcher (LAUNCHER, WATCHER_IMPL).
contract DeployTestnetCore is Script {
    address constant V3 = 0x4752ba5DBc23f44D87826276BF6Fd6b1C372aD24;
    address constant ROUTER = 0x94cC0AaC535CCDB3C01d6787D6413C739ae12bc4;
    address constant PROXY = 0x476F44b11F5C942c58f4c8E3d0300E5710743585;
    address constant FAUCET = 0x2afaFD298b23b62760711756088F75B7409f5967;

    function run() external {
        TestKit kit = TestKit(vm.envAddress("KIT"));
        string[5] memory sym = ["NVDA", "AAPL", "TSLA", "SPY", "GME"];
        SuuruVault.Holding[] memory cat = new SuuruVault.Holding[](5);
        string[] memory syms = new string[](5);
        for (uint256 i; i < 5; i++) {
            cat[i] = SuuruVault.Holding(kit.tokenOf(i), kit.poolOf(i), kit.feedOf(i), address(0), 500, 0, 0, false);
            syms[i] = sym[i];
        }
        vm.startBroadcast();
        DemoStage stage = new DemoStage(IV3Factory(V3), kit);
        kit.setRegistrar(address(stage));
        SuuruFactory fac = new SuuruFactory(
            SuuruVault.Chain(ROUTER, address(kit.usd()), PROXY, FAUCET),
            vm.envAddress("LAUNCHER"),
            vm.envAddress("WATCHER_IMPL"),
            cat,
            syms,
            address(stage)
        );
        stage.setFactory(fac);
        vm.stopBroadcast();
        console2.log("STAGE", address(stage));
        console2.log("FACTORY", address(fac));
    }
}
