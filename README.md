<p align="center"><img src="app/public/icon.svg" width="72" alt="" /></p>

<h1 align="center">Suuru</h1>
<p align="center"><b>Patience for your stock tokens while Wall Street sleeps.</b></p>
<p align="center">
  <a href="https://suuru.iamalikex.tech"><b>Open the app</b></a> ·
  <a href="https://suuru.iamalikex.tech/app/"><b>Try the demo, no wallet needed</b></a> ·
  <a href="https://suuru.iamalikex.tech/status/"><b>Live status</b></a> ·
  <a href="https://suuru.iamalikex.tech/docs/"><b>Docs</b></a>
</p>

Built for the **Reactive Omni Buildathon**, track **Set It and Forget It**. Live on **Reactive mainnet + Robinhood Chain** and on
**Reactive Lasna + Base Sepolia**.

*Sùúrù* is Yoruba for patience: *"Sùúrù ni baba ìwà"*, patience is the father of good character.

## The problem

Stock tokens on Robinhood Chain trade every hour of every day. The market they follow does not. When it is closed, the official price
stops moving, trading gets thin, and a token can drift far from what the share is worth. A normal stop-loss only sees "the price fell"
and sells, even when nothing real happened.

| Fact | Source |
|---|---|
| 59% of stock-token DEX volume on Robinhood Chain traded outside US market hours, $532M on weekends (24 Sep – 23 Oct 2026) | [Crypto Briefing, 25 Oct 2026](https://cryptobriefing.com/robinhood-chain-stock-tokens-after-hours-trading/) |
| The AMC token traded at $166.86 over a weekend while AMC had closed at $2.59 | [Bankless, 3 Sep 2026](https://www.bankless.com/read/the-stock-paired-memecoin-squeeze-is-a-lie) |
| From Fri 8 pm to Sun 8 pm ET (20–22 Nov), the NVDA, AAPL, TSLA and SPY Chainlink feeds updated **0 times**, while one NVDA pool traded **14,127 times, $3.1M**, up to **4.4%** away | Measured on Robinhood Chain mainnet ([`tools/measure_weekend.py`](tools/measure_weekend.py)) |
| That weekend a 1.5% stop-loss sold NVDA at **$128.03**; the real market reopened at **$133.43** and NVDA was **$148.95** on Monday morning | Same data, [replayed on the home page](https://suuru.iamalikex.tech) |
| Reactive's own Robinhood post names "weekend feed gaps" and "agent limits" as open problems | [blog.reactive.network](https://blog.reactive.network/reactivexrobinhood/) |

## The idea

Your stock tokens sit in **your own vault**. **Your own watcher**, a reactive contract on Reactive Network, hears every trade in your
pools and every real-price update, keeps the **market clock** (open, after hours, closed, holidays) and runs **your rules**:

- **A stop-loss with patience.** While the market is open: sell on an 8% fall, but only if the real price (Chainlink) falls with it, so a
  pool dumped or manipulated on its own is refused. While it is closed: only on a 15% fall that lasts 30 minutes, and only if Chainlink's
  24/7 price agrees it is not one thin pool alone.
- **A squeeze seller.** While the market is closed and your token trades 20% above the real price, sell 25% into it; buy back at the reopen.
- **Rebalancing** to your target mix, inside caps per action and per day.
- **A leash for your trading bot**: too many trades or too much lost, and Reactive freezes it within seconds.
- **A weekend report**: your result vs. simply holding, on-chain.
- **Messages on Telegram** ([@SuuruAlertBot](https://t.me/SuuruAlertBot)): when Suuru sells, holds back a fake crash, freezes your bot or
  sends the weekend report. Read-only: it holds no key.

One transaction starts everything. You never hold REACT: the launcher sponsors your watcher's fuel.

## Try it

1. **Demo (no wallet):** [suuru.iamalikex.tech/app](https://suuru.iamalikex.tech/app/) → *Start the demo*. The app makes a demo wallet in your
   browser, the Suuru worker sends it test ETH, and it builds your own sandbox: your NVDA and GME at today's real prices, $1,000 of play
   money in a real vault, and your own watcher on Reactive Lasna (born about 5 s later). Press *Fake crash* (one pool
   dumped): Suuru **holds back**, because the real price did not fall. Then press *Real crash*: **trade seen → Reactive decided →
   vault acted, in about 1–2 s**.
2. **Testnet:** your own wallet on Base Sepolia. Test stocks follow real Robinhood prices every minute and freeze when the real ones do.
3. **Mainnet:** your wallet on Robinhood Chain, real stock tokens, USDG.

## How it works

```
 Robinhood Chain (Base Sepolia on testnet)          Reactive Network (Lasna on testnet)
 ┌──────────────────────────────┐   Start event    ┌──────────────────────────────────┐
 │ SuuruFactory  ── start() ────┼─────────────────▶│ SuuruLauncher ── CREATE2 ──┐     │
 │   └─ SuuruVault (yours)      │                  │   sponsors fuel            ▼     │
 │        ▲  act / tick / sync  │   callbacks      │            SuuruWatcher (yours)  │
 │        └─────────────────────┼◀─────────────────┤  hears: pool swaps, Chainlink    │
 │ Uniswap v3 pools · Chainlink │   events         │  rounds, vault events, its own   │
 │ feeds (24/5 and 24/7)  ──────┼─────────────────▶│  failed deliveries, ~17 min cron │
 └──────────────────────────────┘                  └──────────────────────────────────┘
```

- **[`SuuruVault`](src/SuuruVault.sol)** holds your tokens, checks every signal again with its own prices before it moves anything, and only
  trades between your chosen stocks and dollars. No admin, no upgrade; you can always withdraw.
- **[`SuuruWatcher`](src/reactive/SuuruWatcher.sol)** runs the [market clock](src/lib/MarketClock.sol) and the [rules](src/lib/SuuruRules.sol).
- **[`SuuruLauncher`](src/reactive/SuuruLauncher.sol)** creates each owner's watcher at the address the factory already funded, and sponsors fuel.
- **[`SuuruFactory`](src/SuuruFactory.sol)** checks every pinned pool and feed at deployment and starts a vault in one transaction.

### Why Reactive, and not a bot

Without Reactive you would run a server that watches every trade and every price update all weekend, with a funded key that can trade
users' money. With Reactive the watching is a contract: the subscriptions are the trigger, the state (market clock, patience timers,
last real price) lives on-chain, and only the owner's own watcher can call the owner's vault.

## How Suuru meets the judging criteria

| Criterion | Proof |
|---|---|
| **Execution**: reactive transactions and callbacks on-chain | Mainnet: watcher born on Reactive mainnet in ~4 s, first callback on Robinhood Chain ~5 s after the start; live proofs of the bot leash and self-healing ([docs/evidence](docs/evidence/live-proofs-2026-12-03.md)) ([deployments/mainnet.md](deployments/mainnet.md)). Testnet: live stop-loss in 0.6 s; demo crash → sold in 1.6 s; no-wallet path ([deployments/testnet.md](deployments/testnet.md)) |
| **Integration**: the reactive contract does real work | The watcher holds the market clock, patience timers, the 24/7 witness and the agent leash; it self-heals failed deliveries and asks for fuel. Without it you need a server and a trading key |
| **Usefulness**: a problem real users have | 59% of stock-token volume trades while the market is closed; the measured weekend; the replay of a real stop-loss mistake |
| **Craft**: code, demo, docs | 63 Foundry tests (forks of Base Sepolia and Robinhood mainnet, a full reactive loop with a mocked system contract); the market clock checked against an independent model on 5,496 timestamps; a live app with a no-wallet demo; [docs](https://suuru.iamalikex.tech/docs/) |
| **Track: a tool you would keep running, a clear personal purpose** | It looks after your own portfolio every night and weekend, all year |

## Proof on mainnet

v2 (current, with the code-review fix):

| | Network | Address / tx |
|---|---|---|
| SuuruLauncher | Reactive mainnet | [`0x228C325A…72C3`](https://reactscan.net/address/0x228C325A67075B58C694A2a1549f842b1Af572C3) |
| SuuruFactory | Robinhood Chain | [`0xCE7427CD…84BD`](https://robinhoodchain.blockscout.com/address/0xCE7427CD499c0755aD2697A10C03742658d784BD) |
| First vault start | Robinhood Chain | [`0x070d8ada…`](https://robinhoodchain.blockscout.com/tx/0x070d8ada136873ab4ce746e159895e6d977ec2aa48e8b144e8703ae50fdae253) |
| Its watcher, born ~4 s later | Reactive mainnet | see [deployments/mainnet.md](deployments/mainnet.md) |
| Its first callback, ~5 s after the start | Robinhood Chain | [`0xa81b4e70…`](https://robinhoodchain.blockscout.com/tx/0xa81b4e70399146a2722c78db63c3b882f3912934424fc5759152d7c5271da078) |

v1 (the same morning) was the first proof that Reactive callbacks reach Robinhood Chain at all: a watcher born in ~4 s and its first
callback in ~8 s ([`0x953e4bc7…`](https://robinhoodchain.blockscout.com/tx/0x953e4bc720ef199136fe7073ec7e2ea90f353ec1d349411d39ccba21098f82ea)).

Swaps against real NVDA, TSLA and SPY pools are proven on a fork of Robinhood Chain mainnet ([`test/VaultRobinhood.t.sol`](test/VaultRobinhood.t.sol)).

## Real problems we hit

35 of them, each with its fix, in [docs/PROBLEMS.md](docs/PROBLEMS.md), plus what the code review found. A few:

- Reactive's callback proxy keeps ~130k gas, so a callback with 200k reached our vault with ~45k and silently reverted.
- A failed delivery leaves only a `CallbackFailure` log; the watcher now listens for its own and retries once with more gas.
- A watcher's birth must fit one reaction (900k gas): 742k for 5 stocks after packing storage.
- The sponsor pot ran dry after 11 births and new watchers silently could not react; every demo start now also buys a fuel floor.
- Robinhood's public RPC rate-limits Cloudflare's shared IPs.
- Code review: a pool dumped on its own could trigger a stop-loss while the market is open; now the real price must agree.
- A user funding a vault token by token let a timer rebalance a half-funded vault; the app now funds first, then starts.

## Safety and honest limits

- **One set of rules per vault, up to 5 stocks chosen at the start.** Per-stock rules and adding stocks later are the next version.
- The vault never sends tokens anywhere but to the owner, Uniswap or Reactive; caps, slippage limits and a re-check before every action.
- **Not audited.** Small amounts only.
- The testnet stocks follow real prices through a Cloudflare worker ([`worker/`](worker)); mainnet needs no mirror.
- Demo sandbox prices are yours to move: the demo shows behaviour, not markets.
- Stock tokens are not shares. Nothing here is advice. Suuru is not affiliated with Robinhood.

## Who pays for the watching

Every reaction on Reactive Network costs REACT, and Reactive does not pay it for anyone. Suuru does: the launcher keeps a **sponsor
pot** and gives each new watcher its first fuel (2 lREACT on testnet) and a daily top-up, so users never touch REACT. Each vault pays its
own deliveries on its chain from a little ETH put in at the start.

A watcher in debt cannot react, so it cannot ask for fuel (we found 26 of 28 testnet watchers in debt, see problem #35). So a small
**fuel keeper** in the worker checks every watcher every 10 minutes and deposits into Reactive's system contract for any in debt or low.
It can only add fuel; it touches no vault.

Measured cost: about 0.008 REACT per reaction. A demo watcher (heartbeat every ~17 minutes) uses under 1 lREACT a day. On mainnet a
watcher hears every trade in its pools, thousands a day on NVDA: roughly 50–100 REACT a day, about $0.10–0.20 at today's price. After
the hackathon Suuru would cover the pot with a small fee per action. The pots are on the [status page](https://suuru.iamalikex.tech/status/).

## Next

- Rules per stock, and adding stocks to a running vault.
- More stocks from the Robinhood token list (each needs its pool and Chainlink feed checked, as the five are).
- An audit before real amounts.

## Code map

| Path | What |
|---|---|
| [`src/`](src) | Vault, factory, rules, market clock, pool price; [`src/reactive/`](src/reactive) watcher and launcher; [`src/testnet/`](src/testnet) test kit, demo stage, ops helper |
| [`test/`](test) | 63 tests, including forks of Base Sepolia and Robinhood Chain mainnet |
| [`script/`](script) | Deployments; [`script/config/RobinhoodMainnet.sol`](script/config/RobinhoodMainnet.sol) is the mainnet catalog with its sources |
| [`app/`](app) | Next.js app (static), docs in MDX, [`app/DESIGN.md`](app/DESIGN.md) |
| [`worker/`](worker) | Cloudflare worker: testnet price mirror, demo gas, Reactive MCP check, the Telegram bot, the fuel keeper |
| [`deployments/`](deployments) | Every address and proof transaction |

## Run it

```sh
forge test                                  # contracts (fork tests use public RPCs)
cd app && npm install && npm run dev        # the app on localhost:3000
python3 tools/clock_vectors.py              # regenerate the market clock test vectors
```

## License

MIT.
