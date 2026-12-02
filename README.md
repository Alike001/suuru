# Suuru

Patience for your stock tokens while Wall Street sleeps.

*Sùúrù* is Yoruba for patience. Stock tokens trade around the clock, but the real market does not. Suuru keeps your rules running at night and over weekends, and before it touches your money it asks one question first: **is this price real right now?**

Work in progress for the Reactive Omni Buildathon (track: Set It and Forget It).

## Status

- [x] Market clock: open, extended session or closed, from New York time and the NYSE holiday calendar 2026-2028. Checked against an independent model built on the IANA time zone database (5,496 timestamps).
- [x] Rules: rebalance, stop-loss with patience on weekends, squeeze seller with buy-back at the reopen, caps and cooldown.
- [x] Vault: holds your stocks, checks prices again before acting, caps every action, owner can always withdraw (no admin, no upgrade).
- [x] Factory: one transaction starts your vault and fuels your watcher.
- [x] Test kit (testnet only): Robinhood-shaped tokens, Chainlink-style feeds that freeze like the real ones, Uniswap v3 pools.
- [x] Robinhood mainnet settings (`script/config/RobinhoodMainnet.sol`), proven on a mainnet fork: the vault buys real NVDA, TSLA and SPY through the real pools and sells them back.
- [x] Watcher and launcher on Reactive: market clock, rules, 24/7 witness, heartbeat, self-healing delivery, refuel and catch-up, agent leash. Full loop tested (factory Start -> launcher -> watcher -> callbacks -> vault -> back to the watcher).
- [ ] Live on testnet, app

## Run the tests

```sh
forge test                       # includes forks of Base Sepolia and Robinhood Chain mainnet (public RPCs)
python3 tools/clock_vectors.py   # regenerates test/vectors/clock.json
```
