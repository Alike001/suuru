// SPDX-License-Identifier: MIT
pragma solidity ^0.8.29;

import {TestKit, IV3Factory} from "./TestKit.sol";
import {SuuruFactory} from "../SuuruFactory.sol";
import {SuuruVault} from "../SuuruVault.sol";
import {SuuruRules} from "../lib/SuuruRules.sol";
import {IFeed} from "../interfaces/External.sol";

/// @title DemoStage (TESTNET ONLY)
/// @notice Gives a demo wallet its own sandbox: two stocks (NVDA and GME) with their own pools and feeds, starting at
///         the real prices the shared kit mirrors, play money inside a real Suuru vault, and a real watcher on
///         Reactive Lasna. The demo wallet is the sandbox's operator: it can push its own prices ("crash NVDA 10%",
///         "squeeze GME 60%") and watch Suuru react, without touching anyone else's vault.
/// @dev    Two transactions to stay under the per-transaction gas cap: begin() then finish().
contract DemoStage {
    IV3Factory public immutable v3;
    TestKit public immutable shared; // the kit that mirrors real Robinhood prices
    SuuruFactory public factory;
    address public immutable deployer;

    mapping(address => TestKit) public sandboxOf;
    uint256 public sandboxes;

    event Begun(address indexed who, address kit);
    event Finished(address indexed who, address vault);

    constructor(IV3Factory v3_, TestKit shared_) {
        v3 = v3_;
        shared = shared_;
        deployer = msg.sender;
    }

    function setFactory(SuuruFactory f) external {
        require(msg.sender == deployer && address(factory) == address(0) && f.stage() == address(this), "once");
        factory = f;
    }

    /// @notice Step 1 of 2: your sandbox kit and your NVDA, at today's real NVDA price.
    function begin() external returns (TestKit kit) {
        require(address(sandboxOf[msg.sender]) == address(0), "begun");
        kit = new TestKit(v3, shared.usd()); // the network's one test dollar, so the vault accepts the pools
        shared.allowMinter(address(kit));
        sandboxOf[msg.sender] = kit;
        sandboxes++;
        kit.addStock("NVDA", "sandbox NVIDIA", _real(0), 2_000_000);
        emit Begun(msg.sender, address(kit));
    }

    /// @notice Step 2 of 2: your GME, your play money and your Suuru vault (whose watcher Reactive then creates).
    /// @dev msg.value pays the fuel: `watcherFuel` to Reactive's faucet, `callbackFuel` for callbacks, the rest to the
    ///      vault's tank.
    function finish(uint256 watcherFuel, uint256 callbackFuel) external payable returns (address vault) {
        TestKit kit = sandboxOf[msg.sender];
        require(address(kit) != address(0) && kit.count() == 1, "begin first");
        kit.addStock("GME", "sandbox GameStop", _real(4), 1_000_000);
        kit.setOperator(msg.sender);

        SuuruVault.Holding[] memory hs = new SuuruVault.Holding[](2);
        hs[0] = SuuruVault.Holding(kit.tokenOf(0), kit.poolOf(0), kit.feedOf(0), address(0), kit.FEE(), 5000, 0, false);
        hs[1] = SuuruVault.Holding(kit.tokenOf(1), kit.poolOf(1), kit.feedOf(1), address(0), kit.FEE(), 3000, 0, false);
        SuuruRules.Rules memory r = SuuruRules.defaults();
        r.cooldown = 1 minutes; // a demo moves faster than a real week
        r.patience = 5 minutes;
        vault = factory.startFor{value: msg.value}(msg.sender, hs, r, watcherFuel, callbackFuel);
        kit.grant(vault, 600e6, 200); // $600 cash, $200 of each stock: 50% / 30% / 20% would be the targets
        emit Finished(msg.sender, vault);
    }

    function _real(uint256 i) internal view returns (uint256) {
        (, int256 a,,,) = IFeed(shared.feedOf(i)).latestRoundData();
        return uint256(a);
    }
}
