// SPDX-License-Identifier: MIT
pragma solidity ^0.8.29;

import {PoolPrice} from "../lib/PoolPrice.sol";
import {IV3Pool} from "../interfaces/External.sol";

// TESTNET ONLY. Robinhood Chain has no testnet that Reactive supports, so this kit rebuilds its shape on Base
// Sepolia: a 6-decimal dollar like USDG, 18-decimal stock tokens, Chainlink-style feeds that freeze when the real
// ones freeze, and real Uniswap v3 pools. A mirror script copies real Robinhood prices into it.

interface IV3Factory {
    function createPool(address, address, uint24) external returns (address);
}

interface IV3PoolActions {
    function initialize(uint160) external;
    function mint(address, int24, int24, uint128, bytes calldata) external returns (uint256, uint256);
    function swap(address, bool, int256, uint160, bytes calldata) external returns (int256, int256);
}

contract TestToken {
    string public name;
    string public symbol;
    uint8 public immutable decimals;
    uint256 public totalSupply;
    address public immutable admin;
    mapping(address => bool) public minter;
    mapping(address => uint256) public balanceOf;
    mapping(address => mapping(address => uint256)) public allowance;

    event Transfer(address indexed from, address indexed to, uint256 value);
    event Approval(address indexed owner, address indexed spender, uint256 value);

    constructor(string memory n, string memory s, uint8 d) {
        name = n;
        symbol = s;
        decimals = d;
        admin = msg.sender;
        minter[msg.sender] = true;
    }

    function setMinter(address m, bool on) external {
        require(msg.sender == admin, "admin");
        minter[m] = on;
    }

    function mint(address to, uint256 v) external {
        require(minter[msg.sender], "minter");
        totalSupply += v;
        balanceOf[to] += v;
        emit Transfer(address(0), to, v);
    }

    function approve(address s, uint256 v) external returns (bool) {
        allowance[msg.sender][s] = v;
        emit Approval(msg.sender, s, v);
        return true;
    }

    function transfer(address to, uint256 v) external returns (bool) {
        _move(msg.sender, to, v);
        return true;
    }

    function transferFrom(address f, address to, uint256 v) external returns (bool) {
        uint256 a = allowance[f][msg.sender];
        if (a != type(uint256).max) allowance[f][msg.sender] = a - v;
        _move(f, to, v);
        return true;
    }

    function _move(address f, address to, uint256 v) internal {
        balanceOf[f] -= v;
        balanceOf[to] += v;
        emit Transfer(f, to, v);
    }
}

/// @notice A Chainlink-style feed (AggregatorV3 + the AnswerUpdated event). Written only by the kit's operator.
contract TestFeed {
    event AnswerUpdated(int256 indexed current, uint256 indexed roundId, uint256 updatedAt);

    string public description;
    uint8 public constant decimals = 8;
    address public immutable kit;
    uint80 public round;
    int256 public answer;
    uint256 public updatedAt;

    constructor(string memory d) {
        description = d;
        kit = msg.sender;
    }

    function set(int256 a, uint256 at) external {
        require(msg.sender == kit, "kit");
        round++;
        answer = a;
        updatedAt = at;
        emit AnswerUpdated(a, round, at);
    }

    function latestRoundData() external view returns (uint80, int256, uint256, uint256, uint80) {
        return (round, answer, updatedAt, updatedAt, round);
    }

    function aggregator() external view returns (address) {
        return address(this);
    }
}

contract TestKit {
    struct Stock {
        TestToken token;
        TestFeed feed;
        address pool;
        bool stock0;
        string symbol;
    }

    uint24 public constant FEE = 500;
    address public immutable owner;
    address public operator; // the price mirror
    IV3Factory public immutable v3;
    TestToken public immutable usd;
    Stock[] public stocks;
    mapping(address => uint256) public lastClaim;
    address internal _pending; // the pool allowed to call back right now

    event StockAdded(uint256 indexed i, string symbol, address token, address feed, address pool);
    event Claimed(address indexed who);

    address public registrar; // may let other kits mint this kit's dollar (the demo stage, for sandboxes)

    /// @param usd_ zero for a new test dollar; a sandbox kit passes the shared kit's dollar (and must be let mint it)
    constructor(IV3Factory v3_, TestToken usd_) {
        owner = msg.sender;
        operator = msg.sender;
        v3 = v3_;
        usd = address(usd_) == address(0) ? new TestToken("Suuru test dollar", "tUSD", 6) : usd_;
    }

    function setRegistrar(address r) external {
        require(msg.sender == owner, "owner");
        registrar = r;
    }

    /// @notice Let `m` mint this kit's dollar (only works when this kit created the dollar).
    function allowMinter(address m) external {
        require(msg.sender == owner || msg.sender == registrar, "registrar");
        usd.setMinter(m, true);
    }

    function count() external view returns (uint256) {
        return stocks.length;
    }

    function setOperator(address o) external {
        require(msg.sender == owner, "owner");
        operator = o;
    }

    function feedOf(uint256 i) external view returns (address) {
        return address(stocks[i].feed);
    }

    function poolOf(uint256 i) external view returns (address) {
        return stocks[i].pool;
    }

    function tokenOf(uint256 i) external view returns (address) {
        return address(stocks[i].token);
    }

    /// @notice A new test stock at `price8`, with a full-range pool holding about `depthUsd` dollars a side.
    function addStock(string calldata sym, string calldata name, uint256 price8, uint256 depthUsd) external {
        require(msg.sender == owner, "owner");
        TestToken t = new TestToken(name, sym, 18);
        TestFeed f = new TestFeed(string.concat(sym, " / USD (Suuru testnet mirror)"));
        address pool = v3.createPool(address(t), address(usd), FEE);
        bool s0 = address(t) < address(usd);
        uint160 sp = PoolPrice.sqrtFor(price8, s0, 18, 6);
        IV3PoolActions(pool).initialize(sp);
        // USD side of a full-range position: L * sqrtP / 2^96 when USD is token1, L * 2^96 / sqrtP when token0.
        uint256 depth = depthUsd * 1e6;
        uint256 l = s0 ? depth * (1 << 96) / sp : depth * sp / (1 << 96);
        _pending = pool;
        IV3PoolActions(pool).mint(address(this), -887270, 887270, uint128(l), "");
        _pending = address(0);
        f.set(int256(price8), block.timestamp);
        stocks.push(Stock(t, f, pool, s0, sym));
        emit StockAdded(stocks.length - 1, sym, address(t), address(f), pool);
    }

    /// @notice Move stock `i`'s pool to exactly `price8` (the mirror copies real traded prices this way).
    function move(uint256 i, uint256 price8) external {
        require(msg.sender == operator, "operator");
        Stock storage s = stocks[i];
        uint160 target = PoolPrice.sqrtFor(price8, s.stock0, 18, 6);
        (uint160 cur,,,,,,) = IV3Pool(s.pool).slot0();
        if (target == cur) return;
        _pending = s.pool;
        IV3PoolActions(s.pool).swap(address(this), target < cur, type(int128).max, target, "");
        _pending = address(0);
    }

    /// @notice Write the real price (only when the real feed updates, so it freezes when the real one freezes).
    function setReal(uint256 i, uint256 price8, uint256 at) external {
        require(msg.sender == operator, "operator");
        stocks[i].feed.set(int256(price8), at);
    }

    /// @notice Free test money: $1,000 of tUSD and $100 of each stock, once a day per address.
    function claim() external {
        require(block.timestamp >= lastClaim[msg.sender] + 1 days, "tomorrow");
        lastClaim[msg.sender] = block.timestamp;
        _give(msg.sender, 1_000e6, 100);
        emit Claimed(msg.sender);
    }

    /// @notice The kit's owner (the demo stage, for a sandbox kit) hands out test money: `usd6` tUSD and `each`
    ///         dollars of every stock.
    function grant(address to, uint256 usd6, uint256 each) external {
        require(msg.sender == owner, "owner");
        _give(to, usd6, each);
    }

    function _give(address to, uint256 usd6, uint256 each) internal {
        usd.mint(to, usd6);
        for (uint256 i; i < stocks.length; i++) {
            (, int256 p,,,) = stocks[i].feed.latestRoundData();
            stocks[i].token.mint(to, each * 1e8 * 1e18 / uint256(p));
        }
    }

    function uniswapV3MintCallback(uint256 a0, uint256 a1, bytes calldata) external {
        _pay(a0, a1);
    }

    function uniswapV3SwapCallback(int256 d0, int256 d1, bytes calldata) external {
        _pay(d0 > 0 ? uint256(d0) : 0, d1 > 0 ? uint256(d1) : 0);
    }

    /// @dev The kit mints what the pool is owed, so it never has to hold inventory.
    function _pay(uint256 a0, uint256 a1) internal {
        require(msg.sender == _pending && _pending != address(0), "pool");
        address t0 = IV3Pool(msg.sender).token0();
        address t1 = IV3Pool(msg.sender).token1();
        if (a0 > 0) TestToken(t0).mint(msg.sender, a0);
        if (a1 > 0) TestToken(t1).mint(msg.sender, a1);
    }
}
