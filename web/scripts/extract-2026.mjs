// One-off: lifts the 2026 entries, salaries and payouts out of the original page.
import { readFileSync, writeFileSync } from "node:fs";
import vm from "node:vm";
const html = readFileSync(new URL("../../index.html", import.meta.url), "utf8").split("\n");
const pick = (re) => html.findIndex((l) => re.test(l));
const src = html.slice(pick(/^const ENTRIES/), pick(/^function getPositionPayout/)).join("\n");
const d = vm.runInNewContext(src + "\n;({ENTRIES,BONUS:[...BONUS_PLAYERS],FIELD_SALARIES,NAME_ALIASES,PAYOUTS})");
const file = new URL("../src/data/2026.json", import.meta.url);
// Names and differences from the official results sheet are not in the old page, so carry them over.
const sheet = new Map(JSON.parse(readFileSync(file, "utf8")).entries.map((e) => [e.id, { name: e.name, sheet: e.sheet, sheetRank: e.sheetRank }]));
const seen = new Map();
const id = (n) => { let h = 2166136261; for (const c of n.toLowerCase()) h = Math.imul(h ^ c.charCodeAt(0), 16777619) >>> 0;
  let s = h.toString(36).slice(-5); while (seen.has(s)) s += "x"; seen.set(s, 1); return s; };
const out = { entries: d.ENTRIES.map((e) => ({ id: id(e.n), name: e.n.trim(), picks: e.p, bonus: e.b, winning: e.w })).map((e) => ({ ...e, ...sheet.get(e.id) })), salaries: d.FIELD_SALARIES, bonusPlayers: d.BONUS };
writeFileSync(file, JSON.stringify(out));
console.log(out.entries.length, Object.keys(out.salaries).length, d.NAME_ALIASES);
