# Suuru on testnet v2 (Reactive Lasna + Base Sepolia), deployed 2026-12-02

| Contract | Network | Address |
|---|---|---|
| SuuruLauncher | Lasna | [0x9377e803eE4D607e4070Adc396c7022585A0fECd](https://lasna.reactscan.net/address/0x9377e803eE4D607e4070Adc396c7022585A0fECd) |
| SuuruWatcher implementation | Lasna | 0xf1C06f39451A1ee107E24F4E7Ac2284aacE66a68 |
| SuuruFactory | Base Sepolia | [0xAc9E8255295Dec1E47Ee511BA6d2392b22E80EA3](https://sepolia.basescan.org/address/0xAc9E8255295Dec1E47Ee511BA6d2392b22E80EA3) |
| TestKit (5 stocks mirroring real Robinhood prices) | Base Sepolia | [0x47A7AbFDA170100FC952B77f8E5A0C22275204b0](https://sepolia.basescan.org/address/0x47A7AbFDA170100FC952B77f8E5A0C22275204b0) |
| DemoStage (personal sandboxes) | Base Sepolia | [0x033176F640C3132316f595B7F962061c7aAb9ad9](https://sepolia.basescan.org/address/0x033176F640C3132316f595B7F962061c7aAb9ad9) |
| Suuru test dollar (6 decimals, like USDG) | Base Sepolia | 0x44E53721e9127d06c5AA70BBDac5D7decED9D0B5 |

v1 (first live owner, live stop-loss in 0.6 s) is recorded in testnet-v1.md.

## First live demo wallet
- Sandbox step 1 (begin): [0xe991ed36...b761](https://sepolia.basescan.org/tx/0xe991ed3614d6770551b58982a12c4fe5b48a8f152ae9c47fe2c3fb2f90a1b761), 8.36M gas
- Step 2 (finish: GME, play money, vault): [0x0e052e21...8672](https://sepolia.basescan.org/tx/0x0e052e21f22d1ee282449ec22087f9de0dbd3d23914f057fa590185f8a638672), 6.68M gas
- Watcher born on Lasna about 7 s later: [0xfa540909851cA256f280a22B2e19BCFF6d638A81](https://lasna.reactscan.net/address/0xfa540909851cA256f280a22B2e19BCFF6d638A81); vault 0xB33F6bce4a150092541eb694a8fbE6ABdd4BF3B4, sandbox kit 0xB62A4C6e77b1e51E88188E2877BBc28232bA8C2E
- The demo wallet crashed its own NVDA to $137.98 (-10% vs real $153.31): [0x6340ab09879321413b7979fd2c2bbaebf8a01b7a73530827102c74d856dccca0](https://sepolia.basescan.org/tx/0x6340ab09879321413b7979fd2c2bbaebf8a01b7a73530827102c74d856dccca0) (block 66583480)
- Suuru's stop-loss sold 1.3045 sandbox NVDA for $179.89: [0xf0c9d414...da36](https://sepolia.basescan.org/tx/0xf0c9d414d5b19a6620e01c4536f065ecc1a792462277548e809660013629da36) (block 66583488): **8 blocks, 1.6 s**

## Always on: the Cloudflare worker (fixes the "mirror on a laptop" limit)
- Worker: https://suuru-worker.hammedoye10.workers.dev (cron every minute; `/status` shows mirror health; `POST /fund` gives a new demo wallet its test ETH).
- It signs one transaction a minute at most, to SuuruOps [0xd8Acf2Cb802C2C6e484D745175eef7BEf6111eC3](https://sepolia.basescan.org/address/0xd8Acf2Cb802C2C6e484D745175eef7BEf6111eC3), which is the test kit's operator and can only copy prices (sync) and drip demo gas (once per wallet, 40 a day).
- Worker key 0x033A620c36C9aa40cF743EB9E063A6fE12d94438: testnet only, stored as a Cloudflare secret; it can call nothing else.
- Robinhood's own RPC rate-limits Cloudflare's shared IPs (HTTP 429), so the worker falls back across public RPCs (publicnode, dRPC, official); Base Sepolia likewise.
