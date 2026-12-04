# Real problems we hit while building Suuru, and what each became
Each row is something that actually happened to us, with evidence. Keep adding. The "Suuru feature" column says how the product answers it.

| # | Problem we hit | Evidence | Suuru feature |
|---|---|---|---|
| 1 | A callback gets ~130k less gas than requested (proxy overhead); the target reverts out of gas and nothing tells you | suuru-spike run 1: 0/13 delivered; MCP trace "of gasLimit 200000 about 45288 reaches the target" | Gas floor built in (>= 400k) + a first-call self-test at start |
| 2 | Failed deliveries are silent: only a CallbackFailure(address indexed target, bytes payload) log on the destination proxy; Reactive never posts results back ("CALLBACK_NOT_POSTED") | tx 0x9549ab78...6b75; MCP getCallbacks empty | Self-healing delivery: the watcher subscribes to CallbackFailure for its own vault, retries with more gas, and shows it on the status page |
| 3 | A cron subscription on the wrong emitter (0x8888 instead of 0x...fffFfF) is accepted and never fires | 08 ROUND 6 (ajo run 1, stranded ~0.11 lREACT) | Heartbeat check: if no tick arrives in time, the status turns red, and the start flow verifies the first tick |
| 4 | When fuel runs out, events in the gap are lost; a refuel alone does not catch up | 08 ROUND 5 live test | Catch-up: after a refuel the vault emits a fresh Sync snapshot and the watcher re-decides from it |
| 5 | Users need REACT + a second network + a deploy to own an automation | Flow 52343 limits; Telegram "very hard to get" | One Base transaction starts your own watcher; it self-fuels from a small cut |
| 6 | Dust drain / shared callback pot between users | 08 ROUND 5 | One vault + one watcher per user; each vault pays its own callbacks |
| 7 | Robinhood price feeds freeze all weekend while pools trade (0 updates, 14,127 NVDA swaps, up to 4.4% gap) | 10-robinhood-portfolio.md | Market-aware rules, real-price meter, fake-crash shield, squeeze seller |
| 8 | Reactive MCP cannot read Robinhood (rpcHost null) | get_network_info mainnet, 2026-12-02 | Suuru's own status/answers cover Robinhood vaults (and plain-English questions) |
| 9 | Robinhood delivery route cannot be verified from outside (the proxy logs nothing on success; no testnet) | 10, proxy checks | Status page proves each delivery from the vault side (receipt event per callback) |
| 10 | Uniswap refuses a move to the current price; a pool calls back into a contract still under construction | spike Lab | Builder kit: the exact-price pool mover handles both |
| 11 | The public Robinhood RPC has no archive state | wk.py | Read prices from logs, not historical calls |
| 12 | MCP argument names are undocumented (rc, originChainId) | spike calls | Docs: copy-paste prompts and calls that work |
| 13 | Testnet ETH is hard to get (faucets refuse new wallets) | sessions 2026-12-01/02 | Start flow: test stocks + gas from one "Get test kit" button; README lists the PoW-faucet + bridge route |
| 14 | Not every stock token has a price feed (AMC has none); 24/7 feeds exist for only 4 tokens and move in 0.5% steps | Chainlink directory 2026-12-02 | Suuru only offers tokens with a feed on mainnet; uses a 24/7 feed as a second witness where one exists |
| 15 | A rebalance sold dust ($0.47 left by price impact) and the cooldown it started blocked the buy in the same tick | suuru VaultRobinhood fork test, 2026-12-02 | Only holdings past the band trade; a rebalance's legs count as one action |
| 16 | Chainlink proxies emit no price events; their aggregator does, and it can change on a feed upgrade | factory design | The watcher subscribes to the aggregator and the vault always reads the proxy; a re-sync after an upgrade (to do) |
| 17 | The callback gas floor is set by the vault's heaviest call (tick up to ~271k) + 130k proxy overhead | gas report | The watcher requests 700k per callback |
| 18 | The 24/7 witness price was unknown to a newborn watcher (it only learns it on the next update), so a one-pool crash slipped through | suuru Loop test, 2026-12-02 | The vault snapshot now carries the witness price |
| 19 | The watcher asked for more refuel than the vault allows per call, and a small tank then paid nothing | suuru Loop test | Sensible ask (1 lREACT); a low tank pays what it has and raises LowFuel |
| 20 | A watcher birth in one reaction can exceed the 900k react gas limit (1.7M with unpacked storage in a mock) | Lasna estimate 2026-12-02: 463k/619k/742k for 1/3/5 stocks after packing | Packed storage, max 5 stocks per vault |
| 21 | Robinhood's public RPC rate-limits Cloudflare's shared IPs (HTTP 429) and Base Sepolia's refuses bursts | worker /debug, 2026-12-02 | Worker falls back across public RPCs |
| 22 | Cloudflare free plan: 10 ms CPU per run, too little to sign many transactions | design | One signed transaction a minute, batched by the on-chain SuuruOps helper |
| 23 | The launcher's sponsor pot ran dry after 11 births; new watchers were born with 0 fuel and could not react (silently) | live E2E 2026-12-03 | Pot refilled (50 lREACT), 5 stuck watchers revived; every demo start also buys a 0.3 lREACT faucet floor; app warns at 0 fuel; status flags a low pot |
| 24 | My own onboarding remounted when the demo wallet appeared and lost its progress | live E2E | Onboarding stays on screen until the user opens the dashboard |
| 25 | A user pressed Withdraw everything and the vault looked broken ($0) | user screenshot | Confirm dialog, withdrawals in the trail, wallet balance shown, Put it back |
| 26 | (Resolved) Is the Robinhood Chain callback route live? Unverifiable from outside | mainnet start 2026-12-03 | Proven: watcher born in ~4 s on Reactive mainnet, first callback delivered on Robinhood in ~8 s (tx 0x953e4bc7) |
| 27 | Forge budgets 2x the gas price; with a tiny balance the deploy fails the balance check, and Robinhood base fee drifts above a pinned price | factory deploy | Pin --with-gas-price at base fee + 5% |
| 28 | Funding a new vault token by token let a timer tick rebalance a half-funded vault (it sold NVDA because NVDA was 100% of what had arrived) | user test on testnet, 2026-12-03 | The app moves tokens to the predicted vault address first, then starts: the vault is born full |
| 29 | After a withheld (fake) crash the watcher forgot the price high, so a real crash right after it was missed | live demo test, 2026-12-03 | A withheld stop keeps its high; test: fake crash then real crash |
| 30 | The demo faucet (SuuruOps) ran dry during testing and a new visitor got stuck at step 2 | live demo test, 2026-12-03 | Refilled; the worker now says "the demo faucet is empty" instead of sending a transaction that cannot pay |
| 31 | After a redeploy the app looked only in the newest factory, so a user's existing vault seemed gone (onboarding showed again) | user test, 2026-12-03 | The app also checks earlier factories and labels an older vault, with "Start a new vault" |
| 32 | On the home page the network switch changed nothing visible; only "Try it now" led to the app | user test, 2026-12-03 | Choosing Testnet or Mainnet goes to that dashboard; the main button follows the network |
| 33 | Rejecting a wallet prompt mid-setup showed "An unknown RPC error occurred" and, after a refresh, no sign of tokens already sent | break test, 2026-12-03 | Plain-language errors; the app shows tokens waiting at the vault address; a retry finishes with everything in the vault |
| 34 | The Telegram bot estimated block numbers from time; Reactive makes blocks unevenly, so the estimate was ~350 blocks off and "held back" alerts would have been missed | offline test on real events, 2026-12-04 | Step back until the first block is truly before the window; tested on the real fake-then-real crash |
