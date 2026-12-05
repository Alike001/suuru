# Suuru on MAINNET v4 (Reactive Network 1597 + Robinhood Chain 4663), 4 Dec 2026

v4 adds: on Robinhood Chain the watcher calls the vault only every 12th timer tick (about 3 hours) instead of every tick, because each
delivery costs the vault ETH (found on v3's proof vault, which ran dry in two hours).

| Contract | Network | Address |
|---|---|---|
| SuuruLauncher (sponsor pot 52 REACT, birth fuel 8, top-up 4) | Reactive mainnet | [0xE115A5C0F92625729591f6d1f2BD627119479481](https://reactscan.net/address/0xE115A5C0F92625729591f6d1f2BD627119479481) |
| SuuruWatcher implementation | Reactive mainnet | 0x82550d499728c5B62b1cA73D1A551539c161775e |
| SuuruFactory | Robinhood Chain | [0xC0b53C22f7b83d15fF924a0302EBD75C313e94F9](https://robinhoodchain.blockscout.com/address/0xC0b53C22f7b83d15fF924a0302EBD75C313e94F9) |

Deploys: launcher [0x0db21fa9…](https://reactscan.net/tx/0x0db21fa9d1de989e9016deb4b3483c4ec4535ab24fc1482b0e1211433341ad44) · factory [0xe894d8e2…](https://robinhoodchain.blockscout.com/tx/0xe894d8e25c65b2506188490fddd4f7bf30a0266adce60e1aaa7f789c3b4df97e)

## v4 proof
- start (AAPL, TSLA, SPY): [0x393bbd72…](https://robinhoodchain.blockscout.com/tx/0x393bbd72b47222f59cb9c4feb3ec3f66229af9a7ee51208f8326f9e0fc987c7e), vault 0x6f9ce15649Dd2de38Acb625aC38a313af7f5a442
- Reactive's reaction: [0x04fad0ff…](https://reactscan.net/tx/0x04fad0ff793937114cc427612cf909aa3af31d68c184b6c98868ba8c66c177d4), Reactive block 11,363,800 at 10:20:57 UTC; it created the watcher: [0xD40EF7945178909bDe630aB6035c9f73374E69d0](https://reactscan.net/address/0xD40EF7945178909bDe630aB6035c9f73374E69d0), `heartbeatEvery()` = 12 on the live watcher
- first callback on Robinhood, **2 s after the start by block timestamps** (start 10:20:56, callback 10:20:58 UTC; a script that polled every 3 s saw 6 s and 8 s): [0xeefad1d5…](https://robinhoodchain.blockscout.com/tx/0xeefad1d5fb6656682efb8b597c9703188c0be8a270b1e50ba49c8a84defa3e30)

---

# Suuru on MAINNET v3 (Reactive Network 1597 + Robinhood Chain 4663), 4 Dec 2026

v3 adds: a stock sold by a stop-loss is not bought back by the rebalance (owner re-arms it); sponsor birth fuel 20 REACT, top-up 10.

| Contract | Network | Address |
|---|---|---|
| SuuruLauncher (sponsor pot 280 REACT) | Reactive mainnet | [0xe4a5083f62585A213eDB3f40EACC4853B2a8feaA](https://reactscan.net/address/0xe4a5083f62585A213eDB3f40EACC4853B2a8feaA) |
| SuuruWatcher implementation | Reactive mainnet | 0xC3ae5371E4803E44822Fe5e1f087F38a1aD28A51 |
| SuuruFactory | Robinhood Chain | [0x3506c7E65C475e9ee56A8D8cEAC434220c919C4B](https://robinhoodchain.blockscout.com/address/0x3506c7E65C475e9ee56A8D8cEAC434220c919C4B) |

Deploys: launcher [0xc5325df3…](https://reactscan.net/tx/0xc5325df3b6ba2a973dfa2db2d46a32b1b569df9623d41970e66326a88e3c8aa2) · factory [0x7aff9971…](https://robinhoodchain.blockscout.com/tx/0x7aff99713f092c2773d30a85a69dbc0536bc59cce04cf68004cc880279f5230c)

## v3 proof
- start (AAPL, TSLA, SPY) on Robinhood Chain: [0xa1230860…](https://robinhoodchain.blockscout.com/tx/0xa1230860e81c528310c5fc1382ebb93836743cb08c30d862dbac56b0f019c877), vault 0x53F84132E34DAE543228be0D1754f28Ef51719AE
- watcher born on Reactive mainnet ~4 s later: [0x5dB068fD8eE561665dc67527F0d00169b3e43620](https://reactscan.net/address/0x5dB068fD8eE561665dc67527F0d00169b3e43620), 20 REACT of sponsored fuel
- first callback on Robinhood ~6 s after the start: [0x419ad390…](https://robinhoodchain.blockscout.com/tx/0x419ad390288ecc1de28ca563b6f51a40a7e0d72e501b08dd767239134acc8369)
- funding for v3: vendor ETH on Base, Relay to Robinhood and to REACT on Base, REACT through the official bridge ([0xa2f11c60…](https://basescan.org/tx/0xa2f11c60b43cd0f672bfbf4ce2d8cfdc8892c094df3baaaed568e39563122ba5))

---

# Suuru on MAINNET v2 (Reactive Network 1597 + Robinhood Chain 4663), 3 Dec 2026

v2 adds the code-review fix (while the market is open a stop-loss needs the real price to agree; buy-backs retried).

| Contract | Network | Address |
|---|---|---|
| SuuruLauncher (sponsors watchers: 2 REACT at birth, 2 per daily top-up) | Reactive mainnet | [0x228C325A67075B58C694A2a1549f842b1Af572C3](https://reactscan.net/address/0x228C325A67075B58C694A2a1549f842b1Af572C3) |
| SuuruWatcher implementation | Reactive mainnet | 0x29C232993e44453897033bA91e7A5107171e1B9E |
| SuuruFactory | Robinhood Chain | [0xce7427cd499c0755ad2697a10c03742658d784bd](https://robinhoodchain.blockscout.com/address/0xce7427cd499c0755ad2697a10c03742658d784bd) |

Deploys: launcher [0x8f6fa7e107…](https://reactscan.net/tx/0x8f6fa7e1073d6a11c152b51bf96a49c1bedea083dca4a645910ea53ed228cfcb) · factory [0x7aa4466061…](https://robinhoodchain.blockscout.com/tx/0x7aa44660615113e9ea4b664a60cd9d607c6902429ab99de14edacbce81152e43)

## v2 proof
- start on Robinhood Chain: [0x070d8ada13…](https://robinhoodchain.blockscout.com/tx/0x070d8ada136873ab4ce746e159895e6d977ec2aa48e8b144e8703ae50fdae253) (vault 0x35D504a3d5F59d8f4b49ee3ca37d189348Ae57EC)
- watcher born on Reactive mainnet ~4 s later: [0x4A1B447998C2cA0168ec5b90aD72c134166A6504](https://reactscan.net/address/0x4A1B447998C2cA0168ec5b90aD72c134166A6504), sponsored fuel
- first callback delivered on Robinhood ~5 s after the start: [0xa81b4e70…](https://robinhoodchain.blockscout.com/tx/0xa81b4e70399146a2722c78db63c3b882f3912934424fc5759152d7c5271da078)
- extra ETH for v2 via Relay: [0x63514d2e…](https://basescan.org/tx/0x63514d2e5fa9bb00114abbf2d14b2be22b868538629f7b11562dcd51796d12bd)

---

# v1 (first deployment, same day): the first proof that the Robinhood route works

| Contract | Network | Address |
|---|---|---|
| SuuruLauncher (sponsors watchers' fuel: 2 REACT at birth, 2 per daily top-up; pot 50 REACT) | Reactive mainnet | [0x56eAE65851F641B2065c74A4e49e111cA1f42f4c](https://reactscan.net/address/0x56eAE65851F641B2065c74A4e49e111cA1f42f4c) |
| SuuruWatcher implementation | Reactive mainnet | 0xbe3825611cc2b9122B4F25A2E6eAf027fc863527 |
| SuuruFactory (official Robinhood token list, Chainlink feeds, USDG, Uniswap v3) | Robinhood Chain | [0x56eAE65851F641B2065c74A4e49e111cA1f42f4c](https://robinhoodchain.blockscout.com/address/0x56eAE65851F641B2065c74A4e49e111cA1f42f4c) |

Launcher deploy: [0x77075...5a01](https://reactscan.net/tx/0x770757a2f93927f234ab682abd427e01b95c3730763d4631842bec64d5f25a01) ·
Factory deploy: [0x01321d...518c](https://robinhoodchain.blockscout.com/tx/0x01321de3355a8949bde57360fa98440e4cd5a549db6c55a81c220d877ad1518c) (6.54M gas) ·
listen: [0x6a8e29...2159](https://reactscan.net/tx/0x6a8e2960dfac0b11cdc51986d780b09d2da20ce5f7cdf7970ac56dd08c212159) · Reactive MCP: OK_SUBSCRIBED (proven) on Robinhood Chain (4663).

## The Robinhood delivery route, proven live
Before this, nobody could confirm from outside that Reactive callbacks reach Robinhood Chain (the proxy logs nothing on success;
the hackathon Q&A asked and got no answer). The first mainnet vault answered it:
1. start on Robinhood Chain: [0xc73fb79f024278910d0258606de4a4a128d1360640f5de07e583794ba380feb2](https://robinhoodchain.blockscout.com/tx/0xc73fb79f024278910d0258606de4a4a128d1360640f5de07e583794ba380feb2) (vault 0x26DDee9bD4Aa657A6765c26EA51189a77357E062)
2. watcher born on Reactive mainnet about 4 s later at the predicted address [0x245C468fF0ED68bEd1DCCF589e550Ac7F0E99B1f](https://reactscan.net/address/0x245C468fF0ED68bEd1DCCF589e550Ac7F0E99B1f), with 2 REACT of sponsored fuel (the owner held no REACT)
3. its first callback (catch-up sync) delivered on Robinhood Chain about 8 s after the start: [0x953e4bc7...82ea](https://robinhoodchain.blockscout.com/tx/0x953e4bc720ef199136fe7073ec7e2ea90f353ec1d349411d39ccba21098f82ea), block 128801939

## How it was funded ($1.15, no REACT bought on an exchange)
Bybit USDT -> ETH, withdrawn on Base to the deployer 0x347cD2a6F27142DB3bdeEED27030d75163361998 (0.0004873 ETH).
Relay (v2 depository) Base -> Robinhood: 0.00026 ETH -> 0.0002466 ETH ([0x4cd0fc...26c3](https://basescan.org/tx/0x4cd0fcdd5ea9afe7920c5bc3aff14a270ebac76209deb17c6a846b3d414226c3)).
Relay swap on Base: 0.00008 ETH -> 72.52 REACT ([0x0017b5...ec04](https://basescan.org/tx/0x0017b54f72ac7b93c938ddc7511e7ca0adb00651fb5333cab227caa9f946ec04)).
Reactive's official bridge (Base 0xe68eAD31..., an authorized minter of REACT): 72.52 REACT to Reactive mainnet ([0x1bf7d9...d099](https://basescan.org/tx/0x1bf7d947dc36266b33c7c6309c04c5083272856b702d25e64e35cda8c26dd099)).
