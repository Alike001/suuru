// SPDX-License-Identifier: MIT
pragma solidity ^0.8.29;

import {Script, console2} from "forge-std/Script.sol";
import {SuuruVault} from "../src/SuuruVault.sol";
import {SuuruFactory} from "../src/SuuruFactory.sol";
import {TestKit, IV3Factory, TestToken} from "../src/testnet/TestKit.sol";
import {DemoStage} from "../src/testnet/DemoStage.sol";

/// Base Sepolia: the test kit (5 Robinhood-shaped stocks at their real prices) and the factory.
/// Needs LAUNCHER and WATCHER_IMPL (the launcher on Lasna, deployed first) and PRICES (NVDA,AAPL,TSLA,SPY,GME, 8 dec).
contract DeployTestnet is Script {
    address constant V3 = 0x4752ba5DBc23f44D87826276BF6Fd6b1C372aD24;
    address constant ROUTER = 0x94cC0AaC535CCDB3C01d6787D6413C739ae12bc4;
    address constant PROXY = 0x476F44b11F5C942c58f4c8E3d0300E5710743585;
    address constant FAUCET = 0x2afaFD298b23b62760711756088F75B7409f5967;

    function run() external {
        address launcher = vm.envAddress("LAUNCHER");
        address wimpl = vm.envAddress("WATCHER_IMPL");
        uint256[] memory p = vm.envUint("PRICES", ",");
        string[5] memory sym = ["NVDA", "AAPL", "TSLA", "SPY", "GME"];
        string[5] memory name = ["test NVIDIA", "test Apple", "test Tesla", "test SPDR S&P 500", "test GameStop"];
        uint256[5] memory depth = [uint256(5_000_000), 2_000_000, 3_000_000, 2_000_000, 1_000_000];

        vm.startBroadcast();
        TestKit kit = new TestKit(IV3Factory(V3), TestToken(address(0)));
        for (uint256 i; i < 5; i++) {
            kit.addStock(sym[i], name[i], p[i], depth[i]);
        }
        SuuruVault.Holding[] memory cat = new SuuruVault.Holding[](5);
        string[] memory syms = new string[](5);
        for (uint256 i; i < 5; i++) {
            (address t, address f, address pool,,) = _stock(kit, i);
            cat[i] = SuuruVault.Holding(t, pool, f, address(0), 500, 0, 0, false);
            syms[i] = sym[i];
        }
        DemoStage stage = new DemoStage(IV3Factory(V3), kit);
        kit.setRegistrar(address(stage));
        SuuruFactory fac = new SuuruFactory(
            SuuruVault.Chain(ROUTER, address(kit.usd()), PROXY, FAUCET), launcher, wimpl, cat, syms, address(stage)
        );
        stage.setFactory(fac);
        vm.stopBroadcast();
        console2.log("STAGE", address(stage));
        console2.log("KIT", address(kit));
        console2.log("USD", address(kit.usd()));
        console2.log("FACTORY", address(fac));
    }

    function _stock(TestKit kit, uint256 i)
        internal
        view
        returns (address t, address f, address pool, bool s0, string memory s)
    {
        (bool ok, bytes memory ret) = address(kit).staticcall(abi.encodeWithSignature("stocks(uint256)", i));
        require(ok);
        return abi.decode(ret, (address, address, address, bool, string));
    }
}
