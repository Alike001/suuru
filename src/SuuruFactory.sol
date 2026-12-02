// SPDX-License-Identifier: MIT
pragma solidity ^0.8.29;

import {SuuruVault} from "./SuuruVault.sol";
import {SuuruRules} from "./lib/SuuruRules.sol";
import {IFeed, IV3Pool, IERC20, ICallbackProxy, IReactFaucet} from "./interfaces/External.sol";

interface IAggregatorProxy {
    function aggregator() external view returns (address);
}

/// @title SuuruFactory
/// @notice One transaction starts everything: your own vault here, and (through the Start event, heard by the
///         Suuru launcher on Reactive Network) your own watcher there. Fuel for both comes out of the same
///         transaction. No REACT and no second network needed on testnet.
/// @dev    The catalog of tokens is fixed at deployment, each with its pinned pool and its Chainlink feeds,
///         checked against the pool's own tokens. Owners pick from it.
contract SuuruFactory {
    /// @dev Measured on Lasna: the watcher's birth costs 463k gas for 1 stock, 619k for 3, 742k for 5. Reactive
    ///      allows 900k per reaction, so a vault holds at most 5 stocks.
    uint256 public constant MAX_PICKS = 5;
    SuuruVault public immutable impl;
    /// @notice Testnet only: the demo stage, which may start a vault on an owner's personal sandbox stocks.
    ///         Zero on mainnet, where only the catalog can be used.
    address public immutable stage;
    address public immutable launcher; // SuuruLauncher on Reactive Network
    address public immutable watcherImpl; // the watcher implementation the launcher clones
    SuuruVault.Chain internal _chain;
    SuuruVault.Holding[] internal _catalog;
    string[] public symbols;
    mapping(address => address) public vaultOf;

    /// @notice Everything the launcher needs to build and subscribe the owner's watcher.
    event Start(
        address indexed owner,
        address indexed vault,
        address indexed watcher,
        address[] pools,
        address[] aggregators,
        address[] aggregators247,
        bool[] stock0,
        uint8[] dec,
        uint8 usdDec,
        SuuruRules.Rules rules
    );

    constructor(
        SuuruVault.Chain memory c,
        address launcher_,
        address watcherImpl_,
        SuuruVault.Holding[] memory catalog,
        string[] memory syms,
        address stage_
    ) {
        impl = new SuuruVault();
        stage = stage_;
        launcher = launcher_;
        watcherImpl = watcherImpl_;
        _chain = c;
        require(catalog.length == syms.length, "length");
        for (uint256 i; i < catalog.length; i++) {
            SuuruVault.Holding memory h = _checked(catalog[i]);
            h.target = 0;
            _catalog.push(h);
            symbols.push(syms[i]);
        }
    }

    /// @dev The pool must hold exactly this token and the chain's dollar, at the stated fee, and the feed must answer.
    function _checked(SuuruVault.Holding memory h) internal view returns (SuuruVault.Holding memory) {
        address t0 = IV3Pool(h.pool).token0();
        address t1 = IV3Pool(h.pool).token1();
        require((t0 == h.token && t1 == _chain.usd) || (t1 == h.token && t0 == _chain.usd), "pool tokens");
        require(IV3Pool(h.pool).fee() == h.fee, "pool fee");
        h.stock0 = t0 == h.token;
        h.dec = IERC20(h.token).decimals();
        IFeed(h.feed).latestRoundData(); // must answer
        return h;
    }

    function catalog() external view returns (SuuruVault.Holding[] memory) {
        return _catalog;
    }

    function chain() external view returns (SuuruVault.Chain memory) {
        return _chain;
    }

    /// @notice The address the owner's vault has (or will have).
    function predictVault(address owner) public view returns (address) {
        return _predict(address(this), address(impl), bytes32(uint256(uint160(owner))));
    }

    /// @notice The address the launcher gives the owner's watcher on Reactive Network.
    function predictWatcher(address vault) public view returns (address) {
        return _predict(launcher, watcherImpl, bytes32(uint256(uint160(vault))));
    }

    /// @param picks catalog indexes; @param targets their shares in bps (the rest stays cash)
    /// @param watcherFuel wei sent to Reactive's faucet for the watcher (testnet); @param callbackFuel wei for the
    ///        vault's callbacks. The rest of msg.value goes to the vault's fuel tank.
    function start(
        uint8[] calldata picks,
        uint16[] calldata targets,
        SuuruRules.Rules calldata rules,
        uint256 watcherFuel,
        uint256 callbackFuel
    ) external payable returns (address vault) {
        require(picks.length == targets.length && picks.length > 0 && picks.length <= MAX_PICKS, "picks");
        SuuruVault.Holding[] memory hs = new SuuruVault.Holding[](picks.length);
        for (uint256 i; i < picks.length; i++) {
            for (uint256 j; j < i; j++) {
                require(picks[j] != picks[i], "duplicate");
            }
            hs[i] = _catalog[picks[i]];
            hs[i].target = targets[i];
        }
        return _start(msg.sender, hs, rules, watcherFuel, callbackFuel);
    }

    /// @notice Testnet demo: start `owner`'s vault on their personal sandbox stocks. Only the demo stage may call.
    function startFor(
        address owner,
        SuuruVault.Holding[] calldata holdings,
        SuuruRules.Rules calldata rules,
        uint256 watcherFuel,
        uint256 callbackFuel
    ) external payable returns (address) {
        require(msg.sender == stage && stage != address(0), "stage");
        require(holdings.length > 0 && holdings.length <= MAX_PICKS, "picks");
        SuuruVault.Holding[] memory hs = new SuuruVault.Holding[](holdings.length);
        for (uint256 i; i < holdings.length; i++) {
            hs[i] = _checked(holdings[i]);
        }
        return _start(owner, hs, rules, watcherFuel, callbackFuel);
    }

    function _start(
        address owner,
        SuuruVault.Holding[] memory hs,
        SuuruRules.Rules calldata rules,
        uint256 watcherFuel,
        uint256 callbackFuel
    ) internal returns (address vault) {
        require(vaultOf[owner] == address(0), "started");
        require(msg.value >= watcherFuel + callbackFuel, "fuel");
        require(_chain.faucet != address(0) || watcherFuel == 0, "no faucet");
        uint256 n = hs.length;
        address[] memory pools = new address[](n);
        address[] memory aggs = new address[](n);
        address[] memory aggs247 = new address[](n);
        bool[] memory s0 = new bool[](n);
        uint8[] memory dec = new uint8[](n);
        for (uint256 i; i < n; i++) {
            pools[i] = hs[i].pool;
            aggs[i] = _aggregator(hs[i].feed);
            aggs247[i] = hs[i].feed247 == address(0) ? address(0) : _aggregator(hs[i].feed247);
            s0[i] = hs[i].stock0;
            dec[i] = hs[i].dec;
        }

        bytes memory code = _cloneCode(address(impl));
        bytes32 salt = bytes32(uint256(uint160(owner)));
        assembly {
            vault := create2(0, add(code, 32), mload(code), salt)
        }
        require(vault != address(0), "clone");
        vaultOf[owner] = vault;
        address w = predictWatcher(vault);
        SuuruVault(payable(vault)).init(owner, w, _chain, hs, rules);

        if (callbackFuel > 0) ICallbackProxy(_chain.proxy).depositTo{value: callbackFuel}(vault);
        if (watcherFuel > 0) IReactFaucet(_chain.faucet).request{value: watcherFuel}(w);
        uint256 rest = msg.value - watcherFuel - callbackFuel;
        if (rest > 0) {
            (bool ok,) = vault.call{value: rest}("");
            require(ok, "tank");
        }
        emit Start(owner, vault, w, pools, aggs, aggs247, s0, dec, IERC20(_chain.usd).decimals(), rules);
    }

    /// @dev Chainlink proxies do not emit price events; their current aggregator does. Our testnet feed is both.
    function _aggregator(address feed) internal view returns (address a) {
        try IAggregatorProxy(feed).aggregator() returns (address x) {
            a = x;
        } catch {
            a = feed;
        }
    }

    function _cloneCode(address target) internal pure returns (bytes memory) {
        return
            abi.encodePacked(hex"3d602d80600a3d3981f3363d3d373d3d3d363d73", target, hex"5af43d82803e903d91602b57fd5bf3");
    }

    function _predict(address deployer, address target, bytes32 salt) internal pure returns (address) {
        return address(
            uint160(uint256(keccak256(abi.encodePacked(bytes1(0xff), deployer, salt, keccak256(_cloneCode(target))))))
        );
    }
}
