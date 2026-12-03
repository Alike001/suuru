# Suuru on MAINNET (Reactive Network 1597 + Robinhood Chain 4663), deployed 3 Dec 2026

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
