# Suuru on testnet v6 (Reactive Lasna + Base Sepolia), 4 Dec 2026

v6 adds: a stock sold by a stop-loss is not bought back by the rebalance; sponsor birth fuel 2 lREACT, top-up 2; pot 48 lREACT.

| Contract | Network | Address |
|---|---|---|
| SuuruLauncher | Lasna | [0x7Df108f27de035d0e7890501C631E0011eA01C6B](https://lasna.reactscan.net/address/0x7Df108f27de035d0e7890501C631E0011eA01C6B) |
| SuuruFactory | Base Sepolia | [0x579576f822c78AEb7Fbb7677027F39a5F4128c80](https://sepolia.basescan.org/address/0x579576f822c78AEb7Fbb7677027F39a5F4128c80) |
| DemoStage | Base Sepolia | [0x9d49c2A150AD74E48443C17ECe4047a0Af79bf3D](https://sepolia.basescan.org/address/0x9d49c2A150AD74E48443C17ECe4047a0Af79bf3D) |

Live check from a browser, 4 Dec: real crash → sold in ~1.4 s → *"NVDA was sold by your stop-loss"* → Re-arm.

---

# Suuru on testnet v5 (Reactive Lasna + Base Sepolia), 3 Dec 2026

v5 adds the code-review fix (an open-market stop needs the real price to agree) and the fix found live (a withheld stop keeps its
price high). Same test kit and price mirror as v3.

| Contract | Network | Address |
|---|---|---|
| SuuruLauncher (0.5 lREACT at birth, 0.5 per daily top-up) | Lasna | [0x2d8983253568B363615fe1f5956813b8a6d848Ac](https://lasna.reactscan.net/address/0x2d8983253568B363615fe1f5956813b8a6d848Ac) |
| SuuruFactory | Base Sepolia | [0x6d4b105f6789d7cd43e3b44bcee156f6b38e2fa6](https://sepolia.basescan.org/address/0x6d4b105f6789d7cd43e3b44bcee156f6b38e2fa6) |
| DemoStage | Base Sepolia | [0x3bfc2bcdc4faaed9d485ded6a070a74b76f5aa15](https://sepolia.basescan.org/address/0x3bfc2bcdc4faaed9d485ded6a070a74b76f5aa15) |

Live check, 3 Dec: a no-wallet demo pressed *Fake crash* (refused: "real price did not follow: one pool alone"), then *Real crash*
(sold 1.3406 NVDA for $179.89, 0.8 s after the trade). Live proofs of the agent leash and self-healing:
[docs/evidence/live-proofs-2026-12-03.md](../docs/evidence/live-proofs-2026-12-03.md).

---

# Suuru on testnet v3 (Reactive Lasna + Base Sepolia), 2 Dec 2026

| Contract | Network | Address |
|---|---|---|
| SuuruLauncher (sponsors fuel: 0.5 lREACT at birth, 0.5 per daily top-up) | Lasna | [0xF9c9A8778859B093E0785b7125C806cd71C7b03C](https://lasna.reactscan.net/address/0xF9c9A8778859B093E0785b7125C806cd71C7b03C) |
| SuuruWatcher implementation | Lasna | 0x9c0DAC83b9fA39818eeb44223e45120067466636 |
| SuuruFactory | Base Sepolia | [0x51EE25651398A8A7d96F7384a8BC0856DB4d0F36](https://sepolia.basescan.org/address/0x51EE25651398A8A7d96F7384a8BC0856DB4d0F36) |
| DemoStage (personal sandboxes) | Base Sepolia | [0xce2194Cf7659cFE350C68d8398E332bA91C1BeBc](https://sepolia.basescan.org/address/0xce2194Cf7659cFE350C68d8398E332bA91C1BeBc) |
| TestKit (5 stocks mirroring real Robinhood prices) | Base Sepolia | [0x47A7AbFDA170100FC952B77f8E5A0C22275204b0](https://sepolia.basescan.org/address/0x47A7AbFDA170100FC952B77f8E5A0C22275204b0) |
| SuuruOps (kit operator: price sync + demo gas) | Base Sepolia | [0xd8Acf2Cb802C2C6e484D745175eef7BEf6111eC3](https://sepolia.basescan.org/address/0xd8Acf2Cb802C2C6e484D745175eef7BEf6111eC3) |
| Cloudflare worker | Cloudflare | https://suuru-worker.hammedoye10.workers.dev (`/status`, `POST /fund`) |

Earlier deployments: testnet-v1.md (first owner, live stop-loss 0.6 s), testnet-v2.md (first demo wallet, crash -> sold 1.6 s).

## The no-wallet path, live
1. A brand-new wallet 0x974cB3fA11dAc44421d38418c0FE0C4C610a70fE (0 ETH) asked the worker for gas: [0x037a7971...715c](https://sepolia.basescan.org/tx/0x037a7971a78b166075721b4deff0bd76cfc320ae97897cf57e2f62bb9208715c) (0.009 test ETH).
2. It built its sandbox (begin, then finish with no faucet fuel): [0xd9ee91b6...2b4f](https://sepolia.basescan.org/tx/0xd9ee91b6e21ba4dd2c7ee817482960d8d1b033047c4f1221ad850d3c24e32b4f).
3. Its watcher [0xadBbA6EdF42C98A2AE8dc614Bc2E1fb55d716a8d](https://lasna.reactscan.net/address/0xadBbA6EdF42C98A2AE8dc614Bc2E1fb55d716a8d) was born about 5 s later with 0.5 lREACT of sponsored fuel; the user never held REACT.
4. Vault 0x6439b0162D5c4e1FF8b886ccfc37944f826A5c5D: $200 sandbox NVDA, $200 sandbox GME, $600 cash.

> Note: testnet v6 was deployed before the heartbeat throttle (`heartbeatEvery`, mainnet only) was added to the watcher; on testnet it is 1 (a call on every tick), so behaviour is identical. The throttle is live on mainnet v4.
