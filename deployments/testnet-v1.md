# Suuru on testnet (Reactive Lasna + Base Sepolia), deployed 2026-12-02

| Contract | Network | Address |
|---|---|---|
| SuuruLauncher | Lasna | [0x5e4787871241C103850ecB7A458A6B104cE811e5](https://lasna.reactscan.net/address/0x5e4787871241C103850ecB7A458A6B104cE811e5) |
| SuuruWatcher (implementation) | Lasna | 0x6d24BA9B08A016fcf2bBc1f07fA335079deD355D |
| SuuruFactory | Base Sepolia | [0x830A9107E8805f0561C4DfBe2b4Be3e4068d8D2b](https://sepolia.basescan.org/address/0x830A9107E8805f0561C4DfBe2b4Be3e4068d8D2b) |
| TestKit (testnet stocks, feeds, pools) | Base Sepolia | [0xd073048093Aa45a997ec22F6c93f3Ad7De42Ac4E](https://sepolia.basescan.org/address/0xd073048093Aa45a997ec22F6c93f3Ad7De42Ac4E) |
| Suuru test dollar (tUSD, 6 decimals like USDG) | Base Sepolia | 0x23560C8c49fc5d7738FB12ecddF7F68A3A9372dC |

Test stocks start at the real Robinhood Chainlink prices of 2 Dec 2026: NVDA $152.40, AAPL $351.09, TSLA $422.57, SPY $738.96, GME $25.76.

## First live owner
- One transaction (start: vault + watcher fuel): [0x121f24518cfbb1e43fb06d3ec4d914289cd4bb3fe851a69086cc1317499dfb67](https://sepolia.basescan.org/tx/0x121f24518cfbb1e43fb06d3ec4d914289cd4bb3fe851a69086cc1317499dfb67)
- Vault: 0x6e13aB8e3f75d65E3eAdcad440E8deb8A29A5428 (NVDA 40%, TSLA 30%, GME 10%, cash 20%)
- Watcher born on Lasna about 5 s later at the predicted address: [0xa2473F8D2e1E084d2391984DEdb656CF922f5B12](https://lasna.reactscan.net/address/0xa2473F8D2e1E084d2391984DEdb656CF922f5B12)
- Birth catch-up: watcher -> vault sync -> 3 Snapshot events -> watcher holds the real prices.
- Live stop-loss (market OPEN): NVDA pool moved to $139.00 (-8.8% vs $152.40) in [0xff559e25...d278](https://sepolia.basescan.org/tx/0xff559e25083a7f01456ce9ecf1cda6a5548199d3c61f04b8e7f41a4956d2d278) (block 66560177); the vault sold 0.656 NVDA for $91.16 in [0x6f2b4ca2...c0c3](https://sepolia.basescan.org/tx/0x6f2b4ca20919917d6fa369947d4007e128c327cd1ed3e7e8512060c6be6fa0c3) (block 66560180): **3 blocks, about 0.6 s**.

## Running by itself
- Heartbeat: the watcher's ~17 min timer reached the vault unattended (lastAlive 18:04:12 UTC, 2 Dec).
- Price mirror (`tools/mirror.py`): copies the real Robinhood mainnet traded prices (Uniswap v3 pools) and Chainlink
  rounds into the test kit every minute. The test feeds only change when the real Chainlink round changes, so they
  freeze at night and over weekends like the real ones. First pass: NVDA $152.77 traded / $152.40 real,
  AAPL $351.67 / $351.09, TSLA $424.82 / $424.78, SPY $741.83 / $738.96, GME $25.68 / $25.76.
- Honest limit: the mirror is a script on the builder's machine (a testnet stand-in; mainnet needs no mirror).
