// SPDX-License-Identifier: MIT
pragma solidity ^0.8.29;

import {Script, console2} from "forge-std/Script.sol";
import {SuuruVault} from "../src/SuuruVault.sol";
import {SuuruFactory} from "../src/SuuruFactory.sol";
import {RobinhoodMainnet} from "./config/RobinhoodMainnet.sol";

/// MAINNET, step 2 of 3: the factory on Robinhood Chain (4663), with the official catalog and no demo stage.
/// Step 1 (Reactive mainnet, 1597): forge create SuuruLauncher --constructor-args 4663 <proxy> <birthFuel> <topUpFuel>
///         then fundSponsor{value: ...}.
/// Step 3 (Reactive mainnet): launcher.listen(factory).
/// Needs LAUNCHER and WATCHER_IMPL from step 1.
contract DeployMainnet is Script {
    function run() external {
        require(block.chainid == 4663, "Robinhood Chain only");
        (SuuruVault.Chain memory c, SuuruVault.Holding[] memory cat, string[] memory syms) = RobinhoodMainnet.config();
        vm.startBroadcast();
        SuuruFactory fac =
            new SuuruFactory(c, vm.envAddress("LAUNCHER"), vm.envAddress("WATCHER_IMPL"), cat, syms, address(0));
        vm.stopBroadcast();
        console2.log("FACTORY", address(fac));
    }
}
