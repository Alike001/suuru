// TypeScript twin of src/lib/MarketClock.sol. Checked against the same 5,496 vectors (scripts/clock.test.ts).
export type MarketState = "OPEN" | "EXTENDED" | "CLOSED";
const DAY = 86400;
const H20 = 20 * 3600;
const OPEN_AT = 9 * 3600 + 1800;
const CLOSE_AT = 16 * 3600;
const EARLY_CLOSE_AT = 13 * 3600;

const FULL = new Set([
  20260101, 20260119, 20260216, 20260403, 20260525, 20260619, 20260703, 20260907, 20261126, 20261225,
  20270101, 20270118, 20270215, 20270326, 20270531, 20270618, 20270705, 20270906, 20271125, 20271224,
  20280117, 20280221, 20280414, 20280529, 20280619, 20280704, 20280904, 20281123, 20281225,
]);
const EARLY = new Set([20261127, 20261224, 20271126, 20281124]);

export function civil(day: number): [number, number, number] {
  const z = day + 719468;
  const era = Math.floor(z / 146097);
  const doe = z - era * 146097;
  const yoe = Math.floor((doe - Math.floor(doe / 1460) + Math.floor(doe / 36524) - Math.floor(doe / 146096)) / 365);
  const doy = doe - (365 * yoe + Math.floor(yoe / 4) - Math.floor(yoe / 100));
  const mp = Math.floor((5 * doy + 2) / 153);
  const d = doy - Math.floor((153 * mp + 2) / 5) + 1;
  const m = mp < 10 ? mp + 3 : mp - 9;
  return [yoe + era * 400 + (m <= 2 ? 1 : 0), m, d];
}

export function daysFromCivil(y: number, m: number, d: number): number {
  if (m <= 2) y -= 1;
  const era = Math.floor(y / 400);
  const yoe = y - era * 400;
  const doy = Math.floor((153 * (m > 2 ? m - 3 : m + 9) + 2) / 5) + d - 1;
  const doe = yoe * 365 + Math.floor(yoe / 4) - Math.floor(yoe / 100) + doy;
  return era * 146097 + doe - 719468;
}

const weekday = (day: number) => (day + 4) % 7; // 0 = Sunday

export function isDst(t: number): boolean {
  const [y] = civil(Math.floor(t / DAY));
  const mar1 = daysFromCivil(y, 3, 1);
  const start = (mar1 + ((7 - weekday(mar1)) % 7) + 7) * DAY + 7 * 3600;
  const nov1 = daysFromCivil(y, 11, 1);
  const end = (nov1 + ((7 - weekday(nov1)) % 7)) * DAY + 6 * 3600;
  return t >= start && t < end;
}

const toNewYork = (t: number) => t - (isDst(t) ? 4 : 5) * 3600;
const ymd = (day: number) => {
  const [y, m, d] = civil(day);
  return y * 10000 + m * 100 + d;
};

export function marketState(t: number): MarketState {
  const l = toNewYork(t);
  const day = Math.floor(l / DAY);
  const sec = l % DAY;
  const wd = weekday(day);
  if (wd === 6) return "CLOSED";
  if (wd === 5 && sec >= H20) return "CLOSED";
  if (wd === 0 && sec < H20) return "CLOSED";
  const today = ymd(day);
  const fullToday = FULL.has(today);
  if (fullToday && sec < H20) return "CLOSED";
  if (sec >= H20 && FULL.has(ymd(day + 1))) return "CLOSED";
  if (wd >= 1 && wd <= 5 && !fullToday) {
    const closeAt = EARLY.has(today) ? EARLY_CLOSE_AT : CLOSE_AT;
    if (sec >= OPEN_AT && sec < closeAt) return "OPEN";
  }
  return "EXTENDED";
}

/** Seconds until the state changes, searched minute by minute (good enough for a countdown). */
export function nextChange(t: number): { at: number; to: MarketState } {
  const now = marketState(t);
  let x = t - (t % 60) + 60;
  for (let i = 0; i < 60 * 24 * 5; i++, x += 60) {
    const s = marketState(x);
    if (s !== now) return { at: x, to: s };
  }
  return { at: x, to: now };
}

export const STATE_LABEL: Record<MarketState, string> = { OPEN: "Market open", EXTENDED: "After hours", CLOSED: "Market closed" };
