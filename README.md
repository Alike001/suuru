<p align="center"><img src="app/public/icon.svg" width="72" alt="" /></p>

<h1 align="center">Suuru</h1>
<p align="center"><b>Patience for your stock tokens while Wall Street sleeps.</b></p>
<p align="center">
  <a href="https://suuru.iamalikex.tech"><b>Open the app</b></a> ·
  <a href="https://suuru.iamalikex.tech/app/"><b>Try the demo, no wallet needed</b></a> ·
  <a href="https://suuru.iamalikex.tech/status/"><b>Live status</b></a> ·
  <a href="https://suuru.iamalikex.tech/docs/"><b>Docs</b></a> ·
  <a href="https://youtu.be/kA2pHuNoMHM"><b>Watch the 3-minute video</b></a>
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
- **Rebalancing** to your target mix, inside caps per action and per day. A stock sold by a stop-loss is **not bought back** until you
  re-arm it.
- **A leash for your trading bot** (optional): you can let a bot or an AI agent, a separate wallet, trade your vault inside your caps. It can
  only swap between a stock and dollars and can never withdraw. Your watcher counts its trades: more than **5 in an hour**, or more than
  **$50 lost in a day** to fees and price impact, and Reactive **freezes it within seconds**. [Try it](#try-the-agent-leash).
- **A weekend report**: your result vs. simply holding, on-chain.
- **Messages on Telegram** ([@SuuruAlertBot](https://t.me/SuuruAlertBot)): when Suuru sells, holds back a fake crash, freezes your bot or
  sends the weekend report. Read-only: it holds no key.

One transaction starts everything. You never hold REACT: the launcher sponsors your watcher's fuel.

### What you can do in the app

| You can | How |
|---|---|
| Try it with no wallet | **Demo**: a demo wallet in your browser, play money, your own sandbox stocks |
| Use your own wallet | **Testnet** (Base Sepolia, test stocks at real prices) or **Mainnet** (Robinhood Chain, real stock tokens) |
| Choose up to 5 stocks and their mix | at start; the rest stays cash |
| Change the mix later | **Your rules → Edit → Your mix** (the shares each stock should hold) |
| Change the rules later | **Your rules → Edit**: stop-loss (open and closed), patience, squeeze, buy-back, rebalance band, caps, pause between actions, worst price accepted |
| See what Suuru did, and why | **What Suuru did**: the trade it saw, Reactive's decision and the vault's action, each with its transaction, and how many seconds it took |
| Re-arm a stock after a stop-loss | the **Re-arm** button under its meter |
| Pause, or take everything out, any time | **Yours, always** (and **Put it back in the vault** to resume) |
| Let a trading bot trade, on a leash | **Leash for your trading bot** ([try it](#try-the-agent-leash)) |
| Get messages on your phone | **Get alerts on Telegram** (@SuuruAlertBot, read-only) |
| Ask Reactive to check your watcher | **Ask Reactive to check my watcher** (Reactive's own diagnosis service) |
| Add delivery fuel for your vault | the **Add** button under the watcher (ETH, on the vault's own chain) |

## Try it

**1 · Demo, no wallet (1 minute).** [suuru.iamalikex.tech/app](https://suuru.iamalikex.tech/app/) → *Start the demo*. The app makes a demo wallet in your
browser, the Suuru worker sends it test ETH, and it builds your own sandbox (your NVDA and GME at today's real prices, $1,000 of play
money in a real vault) with your own watcher on Reactive Lasna, born about 5 s later. Press **Fake crash** (one pool dumped): Suuru
**holds back**, because the real price did not fall. Press **Undo**, then **Real crash**: **trade seen → Reactive decided → vault acted,
in about 1–2 s**. The stock stays sold (cash in the vault) until you press **Re-arm**.

**2 · Testnet with your own wallet (3 minutes).** Test stocks follow the real Robinhood prices every minute and freeze when the real ones do.
1. Open the app, choose **Testnet** at the top, press **Connect wallet** (MetaMask or any wallet) and switch it to **Base Sepolia** when asked.
2. **1 · Get test ETH for gas** (free, once per wallet; skip it if you already have Base Sepolia ETH).
3. **2 · Get a test kit**: $1,000 of test dollars and $100 of each of five stocks.
4. Pick your stocks and percentages (the rest stays cash), then **4 · Start Suuru**: confirm one wallet prompt per token (each moves a token to
   your vault's address), then the last one, which creates the vault already holding everything. You land on your dashboard, with your own
   watcher on Reactive Lasna.
5. *Show these tokens by name in my wallet* makes MetaMask display the test tokens. Edit your rules any time (**Your rules → Edit**),
   add a Telegram alert (**Get alerts on Telegram**), **Pause** or **Withdraw everything** whenever you like.

Testnet prices follow the real market, so a real stop-loss needs a real fall; the demo is where you can crash prices yourself.

Each wallet has **one vault** (the factory creates it at a fixed address), and its rules stay editable. If you take everything out, the dashboard says *"Nothing to watch yet"* and offers **Put it back in the vault**; to try a different set of stocks use another wallet (on the demo, **Reset demo** makes a fresh one). An empty vault is not refuelled, so it costs Suuru nothing.

**3 · Mainnet (Robinhood Chain 4663).** Real stock tokens, your own wallet. You need USDG and the stock tokens you choose in the wallet, ETH
for gas, and about 0.0005 ETH more: that deposit is your vault's **delivery fuel** (it pays each call from Reactive to your vault, about ten
days' worth; the dashboard shows what is left and has an *Add* button). You never need REACT: Suuru's sponsor pot pays your watcher. Choose
**Mainnet**, connect, pick your basket and press Start. **Not audited: small amounts only.**

### Try the agent leash

This is for anyone who wants to watch Reactive freeze a misbehaving bot. It takes about 10 minutes on the **demo** (its pause between
trades is 1 minute; on testnet it is 10 minutes unless you edit your rules). You need [Foundry](https://getfoundry.sh) for `cast`.

1. Open the app, choose **Demo** (or Testnet), and start. Copy your **vault address** from the dashboard.
2. Make a throwaway bot wallet and give it a little test ETH for gas:
   ```sh
   cast wallet new                                   # prints an address and a private key: testnet only, never use it for real money
   # send it 0.001 Base Sepolia ETH from any wallet (your demo wallet works too)
   ```
3. On the dashboard, **Leash for your trading bot**: paste the bot's address and press **Allow**.
4. Make the bot trade. `255` means dollars and `0` means the first stock in your vault; this buys $10 of it:
   ```sh
   VAULT=0xYourVault; BOT_KEY=0xYourBotKey
   cast send $VAULT "agentTrade(uint8,uint8,uint256,uint256)" 255 0 10000000 0 --rpc-url https://sepolia.base.org --private-key $BOT_KEY
   ```
   Repeat it, one minute apart (the demo's pause between actions). Trades 1 to 5 succeed.
5. The **6th** trade in the hour breaks the limit. Within seconds your watcher on Reactive freezes the bot (Telegram says *"Your trading
   bot was frozen"* if you added the alert). Check it, then try a 7th trade, which is refused with `frozen`:
   ```sh
   cast call $VAULT "agentFrozen()(bool)" --rpc-url https://sepolia.base.org     # true
   ```
6. Only you can undo it: **Allow** the bot again, or set a new one. You can **Pause** or **Withdraw everything** at any time, bot or no bot.

We ran exactly this live: see [docs/evidence/live-proofs-2026-12-03.md](docs/evidence/live-proofs-2026-12-03.md) for the transactions
(the 6th trade, the freeze about 6 seconds later, the refused 7th).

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
| **Craft**: code, demo, docs | 66 Foundry tests (forks of Base Sepolia and Robinhood mainnet, a full reactive loop with a mocked system contract); the market clock checked against an independent model on 5,496 timestamps; a live app with a no-wallet demo; [docs](https://suuru.iamalikex.tech/docs/) |
| **Track: a tool you would keep running, a clear personal purpose** | It looks after your own portfolio every night and weekend, all year |

## Proof on mainnet

v4 (current): every fix from the code review and from users' testing, and a heartbeat that does not drain the vault (see "Who pays").

| | Network | Address / tx |
|---|---|---|
| SuuruLauncher (sponsor pot) | Reactive mainnet | [`0xE115A5C0F92625729591f6d1f2BD627119479481`](https://reactscan.net/address/0xE115A5C0F92625729591f6d1f2BD627119479481) |
| SuuruFactory | Robinhood Chain | [`0xC0b53C22f7b83d15fF924a0302EBD75C313e94F9`](https://robinhoodchain.blockscout.com/address/0xC0b53C22f7b83d15fF924a0302EBD75C313e94F9) |
| A vault on AAPL, TSLA and SPY: its start | Robinhood Chain | [`0x393bbd72…`](https://robinhoodchain.blockscout.com/tx/0x393bbd72b47222f59cb9c4feb3ec3f66229af9a7ee51208f8326f9e0fc987c7e) |
| Reactive's reaction: the launcher creates the watcher, 1 s later | Reactive mainnet | [`0x04fad0ff…77d4`](https://reactscan.net/tx/0x04fad0ff793937114cc427612cf909aa3af31d68c184b6c98868ba8c66c177d4) |
| Its watcher | Reactive mainnet | [`0xD40EF7945178909bDe630aB6035c9f73374E69d0`](https://reactscan.net/address/0xD40EF7945178909bDe630aB6035c9f73374E69d0) |
| Its first callback, **2 s after the start** (block times 10:20:56 → 10:20:57 → 10:20:58 UTC) | Robinhood Chain | [`0xeefad1d5…`](https://robinhoodchain.blockscout.com/tx/0xeefad1d5fb6656682efb8b597c9703188c0be8a270b1e50ba49c8a84defa3e30) |

Earlier mainnet versions (v1–v3) are in [deployments](deployments). Swaps against real NVDA, TSLA and SPY pools are proven on a fork of
Robinhood Chain mainnet ([`test/VaultRobinhood.t.sol`](test/VaultRobinhood.t.sol)). The agent leash and self-healing are proven live on
testnet ([docs/evidence](docs/evidence/live-proofs-2026-12-03.md)). The mainnet proof vault was started with the last of the project's
funds, so its delivery fuel lasts about a day; the dashboard shows that gauge honestly, and it is how the delivery cost below was found.

## Real problems we hit

44 of them, each with its fix, in [docs/PROBLEMS.md](docs/PROBLEMS.md), plus what the code review found. A few:

- Reactive's callback proxy keeps ~130k gas, so a callback with 200k reached our vault with ~45k and silently reverted.
- A failed delivery leaves only a `CallbackFailure` log; the watcher now listens for its own and retries once with more gas.
- A watcher's birth must fit one reaction (900k gas): 742k for 5 stocks after packing storage.
- The sponsor pot ran dry after 11 births and new watchers silently could not react; every demo start now also buys a fuel floor.
- Robinhood's public RPC rate-limits Cloudflare's shared IPs.
- Code review: a pool dumped on its own could trigger a stop-loss while the market is open; now the real price must agree.
- A user funding a vault token by token let a timer rebalance a half-funded vault; the app now funds first, then starts.

## Safety and honest limits

What protects you:
- The vault never sends tokens anywhere but to the owner, Uniswap or Reactive; caps, slippage limits and a re-check by the vault itself
  before every action. Only your own watcher can call your vault; you can pause or withdraw at any moment, even without our website.

What it cannot do, said plainly:
- **Not audited.** Small amounts only. Stock tokens are not shares. Nothing here is advice. Suuru is not affiliated with Robinhood.
- **One vault per wallet, up to 5 stocks, chosen when the vault starts.** You can change the mix and the rules, but you cannot add a
  different stock to a running vault (use another wallet for another set). **One set of rules** applies to all stocks in a vault; rules
  per stock are not built yet.
- **It acts on events, and checks in on a timer.** Stop-loss and squeeze react to swaps and price updates within seconds. Rebalancing and
  the heartbeat run on a timer: about every 15 minutes on testnet, about every 3 hours on Robinhood Chain (each call to a vault costs it
  ETH there).
- **The weekend report arrives after the reopen** (Sunday 8 pm New York), not during the weekend.
- **It needs fuel.** Every reaction costs REACT. Suuru sponsors it today, from a small pot; a busy pool such as NVDA costs about $0.18 a day
  or more to watch, quiet ones cents. An empty vault is not refuelled. See the next section.
- **Mainnet is proven, not busy.** The contracts, the watcher born on Reactive mainnet and its first call on Robinhood Chain are proven
  with transactions; swaps against the real NVDA, TSLA and SPY pools are proven on a fork. We could not force a real 8% fall on mainnet.
- **The testnet follows the real market**: you cannot crash its prices (the demo is where you can: its sandbox prices are yours to move, so
  it shows behaviour, not markets). While the market is closed the demo has one scenario, a fall that lasts or bounces back.
- **Telegram alerts** arrive within about two minutes, and only for the vaults you ask to watch.
- **A sponsor pot cannot be withdrawn** (a mistake of ours, written up below).

## Who pays for the watching (and what it really costs)

Every reaction on Reactive Network costs REACT, and Reactive does not pay it for anyone. **Today Suuru pays**: the launcher keeps a
**sponsor pot** and gives each new watcher its first fuel and a top-up, so users never touch REACT. Each vault pays its own deliveries
on its chain from a little ETH put in at the start. If Suuru stops paying, a watcher stops reacting (the vault and your money stay
safe, and you can always withdraw), so the sponsor pot is part of running the product.

**The vault's own deliveries (found 4 Dec).** Every call from Reactive to a vault is paid in ETH from the vault's *delivery fuel* at the
callback proxy: about 277,000 gas, about a cent on Robinhood Chain. A heartbeat every ~15 minutes would cost a vault **$0.75 a day**: our
first mainnet proof vault ran dry in two hours (problem #39). So on Robinhood Chain the watcher still checks its rules on every timer
tick (that costs sponsored REACT) but calls the vault only every 12th tick (about 3 hours); stop-loss and squeeze sales are triggered by
swaps and price updates, not by the timer, so protection is unchanged. A vault now costs about $0.07 a day to keep alive, and the
dashboard shows the delivery fuel left, in days, with an *Add* button. (Testnet keeps the 15-minute heartbeat: Base Sepolia gas is free.)

**Measured on mainnet, 4 Dec 2026 (before the US market opened; during market hours the busy pools are about 3–5× busier, so treat these as the low end)** (a watcher reacts to every swap in its stocks' pools; one reaction costs about 0.005–0.015 REACT,
REACT at $0.0017):

| Stock pool | Swaps in 35 min (pre-market) | About, per day |
|---|---|---|
| NVDA | 459 (bots trade it all day) | **~100 REACT, $0.18** |
| AAPL | 22 | ~5–15 REACT, under $0.03 |
| SPY | 12 | ~5 REACT |
| TSLA, GME | 2, 1 | ~1 REACT |

So a vault with NVDA costs about **$5 a month** to watch; a vault of quieter stocks costs cents. The mainnet pot (280 REACT) therefore
covers a few days of NVDA watching, or weeks of the others. The dashboard shows how long a watcher's fuel lasts at its real burn rate.

How it is kept alive: a watcher in debt cannot react, so it cannot ask for fuel (we found 26 of 28 testnet watchers in debt, problem
#35). A small **fuel keeper** in the worker checks every watcher of the current launcher every 10 minutes and tops up any in debt or
low; it only adds fuel, touches no vault, is capped per day, and stops feeding a watcher after 10 days. Pots and watchers are on the
[status page](https://suuru.iamalikex.tech/status/).

After the hackathon Suuru would charge for this (a small fee per action, or a monthly fee per vault), or let owners fund their own
watcher with REACT, which costs them about $5 a month at the busiest. Reducing the cost per reaction, or watching a pool's price on a
timer instead of on every swap, are on the roadmap.

## Lessons from running it for real

- **The v3 sponsor pot (260 REACT) cannot be withdrawn.** Our launcher can only pay a watcher's fuel (`depositTo(watcher)`), and Reactive's
  system contract has no way to take reserves back out (we listed its functions). We should have given the launcher an owner-only
  withdraw; v4's launcher has the same gap, so its pot is kept small. The v3 pot is not lost: it still fuels any vault started on the v3
  factory, which stays live ([deployments/mainnet-v3.md](deployments/mainnet-v3.md)), but the app now starts new vaults on v4.
- Public RPCs hide problems: a faucet that worked for us ran dry for a visitor, a gas spike made the demo cost 100x, an idle heartbeat
  drained a vault. All are in [docs/PROBLEMS.md](docs/PROBLEMS.md) with their fixes.

## Next

- A **"top up my watcher"** button, so users can fund their own watcher's fuel with REACT (today they can fund the vault's delivery fuel with ETH; the watcher's REACT comes from Suuru's sponsor pot).
- Rules per stock, and adding stocks to a running vault.
- More stocks from the Robinhood token list (each needs its pool and Chainlink feed checked, as the five are).
- An audit before real amounts.

## Code map

| Path | What |
|---|---|
| [`src/`](src) | Vault, factory, rules, market clock, pool price; [`src/reactive/`](src/reactive) watcher and launcher; [`src/testnet/`](src/testnet) test kit, demo stage, ops helper |
| [`test/`](test) | 66 tests, including forks of Base Sepolia and Robinhood Chain mainnet |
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
