import { readFileSync } from "node:fs";
import { marketState } from "../src/lib/clock.ts";
const v: [number, number][] = JSON.parse(readFileSync("../test/vectors/clock.json", "utf8")).v;
const names = ["OPEN", "EXTENDED", "CLOSED"];
let bad = 0;
for (const [t, s] of v) if (marketState(t) !== names[s]) bad++;
console.log(`${v.length - bad}/${v.length} vectors match the Solidity/zoneinfo reference`);
if (bad) process.exit(1);
