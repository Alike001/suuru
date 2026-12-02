# Suuru DESIGN.md (v1, 2026-12-02)

Every visual property in the app resolves to a token here. Anything without a token is undefined: add it here first.

## Anchors (mined 2026-12-02, screenshots in the research scratchpad)
- **Mercury** (mercury.com): calm landscape at dusk, low energy, a "Launch demo" button beside the real sign-up. We take: the twilight mood, the demo-first entry, quiet confidence.
- **Midday** (midday.ai, OSS): editorial serif display on paper white, tiny UI chrome, black square CTA. We take: the serif and sans pairing, restraint.
- **Trigger.dev** (trigger.dev): run timelines with spans and durations. We take: the action trail (trade seen -> Reactive decided -> vault acted) as a timed run.
- **BetterStack** status pages: uptime bars. We take: the heartbeat strip on /status.
- **Copilot Money**: friendly consumer finance numbers. We take: big, calm numbers with a small caption.

## The idea in the look
Suuru is patience. The app has two moods driven by the REAL market clock, not by a toggle:
- **Day** (market OPEN): warm paper, ink, a sun-amber accent. Clear and quick.
- **Night** (market CLOSED or EXTENDED): deep *adire* indigo (the Yoruba indigo-dyed cloth), moonlight text, a soft moon-gold accent, a faint adire line pattern. Still and calm: Suuru is keeping watch.
The user can still force light/dark; the default follows the market.

## Palette
Day (light)
- Background `#F5F1E8` (paper) · Surface `#FBF9F4` · Raised `#FFFFFF`
- Border `#E3DDD0` · Hairline `#ECE7DC`
- Text primary `#16181D` · secondary `#5C5F66` · tertiary `#8A8C92`
- Accent `#C8741A` (sun amber): ONLY the primary CTA, the active network chip and the "acted" node of the trail
Night (dark)
- Background `#0C1226` (adire indigo) · Surface `#121A33` · Raised `#18223F`
- Border `#25305A` · Hairline `#1C2647`
- Text primary `#E9ECF5` · secondary `#A3AAC2` · tertiary `#6D7594`
- Accent `#E3C27A` (moon gold): same roles as the day accent
Semantic (both)
- Real price / truth `#2F7D5B` day, `#5FC79A` night
- Gap / warning `#B7791F` day, `#E8B55A` night
- Loss / sold `#B4412F` day, `#F07A66` night
- Reactive (the network's own steps in the trail) `#5B5BD6` day, `#8F8FF2` night
Banned: purple-to-pink or blue-to-cyan gradients, pure #000 on #FFF, neon greens.

## Typography (Google Fonts)
- Display: **Instrument Serif** 400 (+ italic): H1/H2 and the big portfolio number only
- Body: **Geist** 400/500/600: all UI and copy
- Mono: **Geist Mono** 400/500: prices, addresses, tx hashes, timings (tabular numbers)
- Scale (px): 12 / 13 / 14 / 16 / 18 / 22 / 28 / 40 / 56 / 72

## Spacing and shape
- Base 4px. Scale: 4, 8, 12, 16, 20, 24, 32, 40, 56, 80
- Radius: 6 (chips, inputs), 10 (cards), 999 (pills). No 24px "bubbly" cards.
- Cards: 1px border token + surface token; shadow only on Raised (0 1px 2px rgba(22,24,29,.06)).

## Signature components
1. **Truth meter** (per holding): a horizontal rail. A fixed tick = the last real price (Chainlink); a dot = the traded price; the band between them is coloured by the gap (green under 0.5%, amber 0.5-5%, red over 5%). Label: "Traded $136.00 · Real $153.31 · gap -11.3%". When the market is closed: "Real price frozen since Fri 4:00 pm".
2. **Market clock**: a pill showing OPEN / AFTER HOURS / CLOSED with a sun or moon glyph and "opens in 14h 22m". It drives the theme.
3. **Action trail**: three nodes on a line, like a run timeline:
   (1) Trade seen · Base Sepolia · block 66583480 → (2) Reactive decided · Lasna · "stop-loss: -10.8% while open" → (3) Vault acted · "sold 1.30 NVDA for $179.89" · **+1.6 s**.
   The line draws node to node as events arrive; every node links to its explorer. Pending nodes pulse softly.
4. **Watcher card**: "Your watcher on Reactive" with born-at, reactions, callbacks, fuel gauge, last heartbeat ("2 min ago"), status dot.
5. **Heartbeat strip** (/status): one bar per timer tick for 24 h (BetterStack style): green = arrived, gold = late, red = missed.
6. **Network switch**: a segmented control: Demo · Testnet · Mainnet. Demo shows a "play money" badge everywhere.

## Motion
- Hover: background shifts one surface step + border darkens; 120 ms ease-out. No lift on cards.
- Press: scale 0.98, 80 ms.
- Trail: the line draws in 400 ms per segment; a node "lands" with a 1-pulse ring.
- Day/night switch: 800 ms colour cross-fade (respect prefers-reduced-motion: instant).
- Loading: skeleton blocks in the Hairline colour with a slow 1.6 s shimmer. Never a blank flash.

## States (every component)
Hover, focus (2px accent ring, 2px offset), active, disabled (40% + not-allowed + a reason in a tooltip), empty (one sentence + one action), loading (skeleton), error (inline, plain words, a retry).

## Copy
Plain, calm, short. Name the real thing: "Your watcher on Reactive", not "the engine". Numbers always with a unit and a time. Never: "Lorem", "John Doe", "Revolutionary", "Seamless", emoji in UI.

## Banned
- Centered hero on a gradient; three identical feature cards; generic shadcn defaults left unstyled
- Inter as the only font; text-gray-600 body on white
- Fake data: every number shown comes from the chain or is labelled "example"
- Any Robinhood logo, colours or wording that suggests Suuru is a Robinhood product. Robinhood Chain is named as a network only.
