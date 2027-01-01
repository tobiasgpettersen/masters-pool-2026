import { expect, it } from "vitest";
import data from "../src/data/2026.json";
import { HOLE_PARS } from "../src/shared/course";
import { rewind, scoreField, scorePool } from "../src/shared/engine";
import { clockHoles } from "../src/shared/replay";
import { simulate } from "../src/shared/simulate";
import { fakeTournament } from "../src/server/mock";
import type { Entry } from "../src/shared/types";

const names = Object.keys(data.salaries), entries = (data.entries as Entry[]).map(({ sheet, sheetRank, ...e }): Entry => e);
const full = fakeTournament(names, 3);
const sim = (m: number, runs: number, mine: string[] = []) => simulate(rewind(full, HOLE_PARS, clockHoles(full, m)), entries, data.salaries, data.bonusPlayers, mine, runs);

it("probabilities add up at every stage", () => {
  for (const m of [0, 400, 1000, 1700, 2500]) {
    const o = Object.values(sim(m, 200).odds);
    expect(o.reduce((t, x) => t + x.win, 0)).toBeCloseTo(1, 5);
    expect(o.reduce((t, x) => t + x.payout, 0)).toBeCloseTo(5010, 0);
  }
});
it("agrees exactly with the scoreboard once the tournament is over", () => {
  const r = simulate(full, entries, data.salaries, data.bonusPlayers, []);
  for (const e of scorePool(scoreField(full), entries)) expect(Math.floor(r.odds[e.entry.id].payout * 100 + 1e-6) / 100).toBe(e.payout);
});
it("roots for your own golfers", () => {
  const t0 = performance.now();
  const mid = rewind(full, HOLE_PARS, clockHoles(full, 1900));
  const me = scorePool(scoreField(mid), entries)[25].entry;
  const r = simulate(mid, entries, data.salaries, data.bonusPlayers, [me.id], 3000);
  console.log(Math.round(performance.now() - t0), "ms", r.odds[me.id], r.swings[me.id].slice(0, 4));
  const own = new Set([...me.picks, me.bonus]);
  const top = mid.players.find((p) => p.id === r.swings[me.id][0].playerId)!;
  expect(own.has(top.name)).toBe(true);
  expect(r.swings[me.id][0].money).toBeGreaterThan(0);
});
