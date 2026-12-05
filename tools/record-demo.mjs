// Records the Suuru demo as a captioned screen video, driving the LIVE site. Usage:
//   node record.mjs <outDir> [--skip-mainnet-pages]
// Output: <outDir>/raw.webm (one continuous recording). Convert with ffmpeg afterwards.
import { chromium } from "playwright-core";
import { mkdirSync, writeFileSync } from "node:fs";
import { execFileSync } from "node:child_process";

const OUT = process.argv[2];
const SKIP_EXPLORERS = process.argv.includes("--skip-mainnet-pages");
const SITE = "https://suuru.iamalikex.tech";
const b = await chromium.launch({ executablePath: process.env.CH, args: ["--no-sandbox"] });
const ctx = await b.newContext({ viewport: { width: 1280, height: 720 } });
const p = await ctx.newPage();
// Frames come straight from the browser (CDP screencast); ffmpeg cuts them into the video at the end.
mkdirSync(OUT + "/frames", { recursive: true });
const frames = [];
const cdp = await ctx.newCDPSession(p);
cdp.on("Page.screencastFrame", async (e) => {
  frames.push({ t: e.metadata.timestamp, data: e.data });
  await cdp.send("Page.screencastFrameAck", { sessionId: e.sessionId }).catch(() => {});
});
await cdp.send("Page.startScreencast", { format: "jpeg", quality: 85, maxWidth: 1280, maxHeight: 720, everyNthFrame: 1 });
const t0 = Date.now();
const log = (m) => console.log(`${((Date.now() - t0) / 1000).toFixed(1)}s ${m}`);

/** A caption bar at the bottom of the page, re-injected after every navigation. */
async function cap(text) {
  await p.evaluate((t) => {
    let el = document.getElementById("__cap");
    if (!el) {
      el = document.createElement("div");
      el.id = "__cap";
      el.style.cssText =
        "position:fixed;left:50%;bottom:28px;transform:translateX(-50%);max-width:1000px;padding:14px 24px;border-radius:12px;" +
        "background:rgba(8,10,24,.92);color:#f3efe3;font:500 22px/1.35 system-ui,sans-serif;text-align:center;z-index:2147483647;" +
        "border:1px solid rgba(230,196,120,.55);box-shadow:0 8px 30px rgba(0,0,0,.5);pointer-events:none";
      document.body.appendChild(el);
    }
    el.textContent = t;
  }, text);
}
const hold = (ms) => p.waitForTimeout(ms);
const scene = async (text, ms) => { await cap(text); log("caption: " + text); await hold(ms); };

// ---------------------------------------------------------------- 1. the problem
await p.goto(SITE + "/");
await hold(2500);
await scene("Stock tokens trade every hour of every day. The stock market does not.", 4500);
await p.getByRole("button", { name: /Play the weekend/ }).scrollIntoViewIfNeeded();
await hold(800);
await cap("A real weekend on Robinhood Chain: a normal stop-loss sold NVDA at $128. Monday it was $149.");
await p.getByRole("button", { name: /Play the weekend/ }).click();
await hold(16000);

// ---------------------------------------------------------------- 2. one click: your own watcher
await p.goto(SITE + "/app/");
await hold(2500);
await scene("No wallet needed: a demo wallet, play money, your own sandbox stocks.", 3500);
await p.getByRole("button", { name: "Start the demo" }).click();
await cap("Reactive Network creates YOUR own watcher: a contract that hears every trade and keeps the market clock.");
await p.getByRole("button", { name: /Open my dashboard/ }).waitFor({ timeout: 150000 });
log("onboarding done");
await scene("Ready in seconds. Its fuel is sponsored: users never touch REACT.", 3500);
await p.getByRole("button", { name: /Open my dashboard/ }).click();
await hold(2500);
const intro = p.getByRole("button", { name: "Got it" });
if (await intro.count()) await intro.click();
await hold(2500);

const marks = {};
const frameT = () => (frames.length ? frames[frames.length - 1].t - frames[0].t : 0);
const closed = /Market closed/i.test((await p.locator("header").first().innerText()).replace(/\s+/g, " "));
marks.part1End = frameT();
log("market is " + (closed ? "CLOSED: filming the closed-market scenes (splice the weekday scene in at part1End)" : "not closed: filming the weekday scene"));

if (!closed) {
await p.getByText("Try a scenario on your sandbox").scrollIntoViewIfNeeded();
await scene("Someone dumps one NVDA pool by 10%. A normal stop-loss would sell here.", 3500);
await p.getByRole("button", { name: /Fake crash/ }).click();
await cap("Suuru asks first: did the REAL price fall too?");
const held = p.getByText(/Stop-loss withheld · NVDA/).first();
await held.waitFor({ timeout: 120000 });
await held.scrollIntoViewIfNeeded();
await scene("No. Reactive held back. Nothing was sold.", 4500);
await p.getByRole("button", { name: /Undo: put the NVDA pool/ }).scrollIntoViewIfNeeded();
await p.getByRole("button", { name: /Undo: put the NVDA pool/ }).click();
await hold(9000);
await p.getByRole("button", { name: /Real crash/ }).scrollIntoViewIfNeeded();
await scene("Now the real market falls 10%.", 2500);
await p.getByRole("button", { name: /Real crash/ }).click();
const sold = p.getByText(/^Stop-loss · NVDA/).first();
await sold.waitFor({ timeout: 120000 });
await hold(2500);
await sold.scrollIntoViewIfNeeded();
await scene("Trade on Base, decision on Reactive, vault sells: about 1.4 seconds, every step on-chain.", 6000);
const stopped = p.getByText(/was sold by your stop-loss/);
await stopped.scrollIntoViewIfNeeded();
await scene("The money stays in your vault as cash. Suuru will not buy it back until you re-arm it.", 5000);
await p.getByRole("button", { name: /Re-arm NVDA/ }).click();
await hold(3500);

} else {
  // ---------------------------------------------------------------- 3. the market is closed
  await p.getByText("Try a scenario on your sandbox").scrollIntoViewIfNeeded();
  await scene("It is the weekend: the market is closed. The real price is frozen at Friday's close.", 4500);
  await cap("A token trades far above its real price: a squeeze.");
  await hold(2500);
  await p.getByRole("button", { name: /Squeeze GME/ }).click();
  const sq = p.getByText(/Squeeze sale · GME/).first();
  await sq.waitFor({ timeout: 150000 });
  await hold(1500);
  await sq.scrollIntoViewIfNeeded();
  await scene("Suuru sells part of it to the people overpaying: 1.2 seconds. It buys back when the market reopens.", 7000);
  await p.getByText("Try a scenario on your sandbox").scrollIntoViewIfNeeded();
  await scene("Now one pool falls 18%. With no real price to check, a normal stop-loss would panic.", 4000);
  await p.getByRole("button", { name: /NVDA falls 18% and stays down/ }).click();
  await scene("Suuru waits: only a fall that LASTS is sold (30 minutes in real life, 5 here).", 6000);
  await p.getByRole("button", { name: /Undo: put the NVDA pool/ }).click();
  await hold(9000);
  await scene("The price bounced back. Nothing was sold. That is the patience rule.", 5500);
}
marks.part3End = frameT();

// ---------------------------------------------------------------- 4. it is real: mainnet
if (!SKIP_EXPLORERS) {
  for (const [url, text] of [
    ["https://reactscan.net/address/0xD40EF7945178909bDe630aB6035c9f73374E69d0", "Mainnet: this watcher was born on Reactive Network 6 seconds after the vault started."],
    ["https://robinhoodchain.blockscout.com/tx/0xeefad1d5fb6656682efb8b597c9703188c0be8a270b1e50ba49c8a84defa3e30", "...and its first call landed on Robinhood Chain 8 seconds after the start."],
  ]) {
    try {
      await p.goto(url, { timeout: 45000, waitUntil: "domcontentloaded" });
      await hold(3000);
      await scene(text, 5500);
    } catch {
      log("explorer page did not load: " + url);
    }
  }
}

// ---------------------------------------------------------------- 5. close
await p.goto(SITE + "/");
await hold(2500);
await scene("Suuru. Patience for your stock tokens while Wall Street sleeps.", 4500);

await hold(500);
await cdp.send("Page.stopScreencast").catch(() => {});
await ctx.close();
await b.close();

// ---- cut: each frame stays on screen until the next one arrives
const lines = [];
frames.forEach((f, i) => {
  const name = `frames/${String(i).padStart(6, "0")}.jpg`;
  writeFileSync(`${OUT}/${name}`, Buffer.from(f.data, "base64"));
  const dur = i + 1 < frames.length ? Math.max(0.01, frames[i + 1].t - f.t) : 2;
  lines.push(`file '${name}'`, `duration ${dur.toFixed(4)}`);
});
lines.push(`file 'frames/${String(frames.length - 1).padStart(6, "0")}.jpg'`);
writeFileSync(`${OUT}/list.txt`, lines.join("\n"));
execFileSync("ffmpeg", ["-loglevel", "error", "-y", "-f", "concat", "-safe", "0", "-i", `${OUT}/list.txt`, "-vf", "fps=25,format=yuv420p", "-c:v", "libx264", "-crf", "21", "-preset", "veryfast", `${OUT}/suuru-demo-silent.mp4`]);
writeFileSync(`${OUT}/marks.json`, JSON.stringify({ ...marks, total: frames[frames.length - 1].t - frames[0].t, closed }));
console.log(`VIDEO: ${OUT}/suuru-demo-silent.mp4 (${frames.length} frames) marks ${JSON.stringify(marks)}`);
