# Suuru

Patience for your stock tokens while Wall Street sleeps.

*Sùúrù* is Yoruba for patience. Stock tokens trade around the clock, but the real market does not. Suuru keeps your rules running at night and over weekends, and before it touches your money it asks one question first: **is this price real right now?**

Work in progress for the Reactive Omni Buildathon (track: Set It and Forget It).

## Status

- [x] Market clock: open, extended session or closed, from New York time and the NYSE holiday calendar 2026-2028. Checked against an independent model built on the IANA time zone database (5,496 timestamps).
- [x] Rules: rebalance, stop-loss with patience on weekends, squeeze seller with buy-back at the reopen, caps and cooldown.
- [ ] Vault, test stock kit, watcher, app

## Run the tests

```sh
forge test
python3 tools/clock_vectors.py   # regenerates test/vectors/clock.json
```
