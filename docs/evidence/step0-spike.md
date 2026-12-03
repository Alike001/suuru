# Step 0 spike: Reactive watches a stock pool and calls a vault (2026-12-02)
Testnet only, not product code. Contracts: src/Spike.sol. Fork test: test/Lab.t.sol (pass).

## Setup
- Base Sepolia: Lab 0x538E92733A51FAB26237EefAE453936187AC9e9D (test NVDA/USD Uniswap v3 pool 0x6A357b209AAeD037403ad98b18BeEf5330324Bb7, fee 500, can move the pool to an exact dollar price)
- Run 1: Vault 0xa69e9B97b206A7A49C5cF77093584D76C8bEe6E4, Watch (Lasna) 0x7096011D506097A4DbE30dD42cBA91e977b4f71b, callback gas 200000
- Run 2: Vault 0xE9a7E6afd071FBA2cc4914725a592Ef3C0B59813, Watch (Lasna) 0x6D59057fa6F722a231780354306671bb6A97300e, callback gas 400000, min move 0.1%
- Prices: 16 real NVDA prices sampled in order from 14,127 Robinhood mainnet swaps, weekend 20-22 Nov 2026 (nvda-weekend.json)

## Results
- Subscription confirmed by Reactive MCP list_subscriptions: OK_SUBSCRIBED (proven).
- Run 1: 16 reactions, 13 callbacks requested, 0 delivered. MCP trace_origin_event: DEST_TARGET_REVERTED; of gasLimit 200000 only ~45,288 reaches the target (proxy overhead 130,000 + intrinsic ~24,712). The vault's first storage writes needed more.
- Run 2: 15 trades, 15 reactions, 11 callbacks requested (4 moves under 0.1% correctly skipped), 11 of 11 delivered.
  Trade-to-callback latency on Base Sepolia (200 ms blocks): min 1.0 s, median 1.6 s, max 2.0 s (callbacks2.json).
- Cost: about 0.014 lREACT per reaction (0.205 for 15 reactions + 11 callbacks); about 0.00000067 ETH per callback on Base Sepolia.

## Lessons for Suuru
1. Callback gasLimit must be at least the target's need + 130k proxy overhead + ~25k; use >= 400k and test the first (cold-storage) call.
2. Failed deliveries leave a CallbackFailure on the destination and are otherwise silent: the product must surface them (status page).
3. Exact-price pool moves make real-price replay possible on testnet.
4. Run-1 watcher 0x7096011D506097A4DbE30dD42cBA91e977b4f71b is still subscribed (harmless; it burns a little lREACT per swap).
