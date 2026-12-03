# Live proofs on Reactive Lasna + Base Sepolia, 3 Dec 2026

A fresh demo vault, a separate "bot" wallet, nothing mocked. Script: run from a scratch folder with throwaway keys.

Vault `0x24F69254D9Aea580fe2d4C69606F811e800f3571` · watcher `0xA58d4815425222F3046c62C020908c3a2379a8d4` (Lasna)

## 1. The agent leash: a bot over-trades, Reactive freezes it

Limit: 5 trades per hour. The bot traded about every 1.5 minutes.

| | Base Sepolia tx |
|---|---|
| Owner allows the bot (`setAgent`) | `0x609a85d8…f7007` |
| Trades #1–#5 | `0x92abf74e…`, `0x38513fc0…`, `0x333878d2…`, `0x184472f0…`, `0x5b1a821a…` |
| Trade #6 (breaks the limit) | `0x3a22c96e…0a675b` |
| **Watcher froze the bot ~6 s later** | `AgentFrozen` from the watcher's callback |
| Trade #7 | **refused: frozen** |

## 2. Self-healing: a delivery fails, the watcher retries once, then stops

The NVDA price feed was broken on purpose (answer 0), so the next timer delivery to the vault had to revert.

| | Tx |
|---|---|
| Feed broken | `0x4e52f9cd…c81b35` (Base Sepolia) |
| **Delivery failed**: the proxy's `CallbackFailure` for this vault | `0x3beb663f…e0a3`, `0xc6e877d9…e573` (Base Sepolia) |
| **Watcher heard its own failure and retried with 1.2M gas** | `0xa5fed99f…6f6182` (Lasna, `Retried`) |
| **Watcher gave up after one retry, no loop** | `0xe701c634…a50e60` (Lasna, `GaveUp`) |
| Feed repaired | `0x752a8ac8…6b6932` (Base Sepolia) |

The retry failed too, as it must: the feed was still broken. The point is that the watcher notices a failed delivery on
another chain, retries once with more gas, and never loops on a delivery that cannot succeed.

| Deliveries work again after the repair | heartbeat `0xd0d80707…bbd21` (Base Sepolia) |
