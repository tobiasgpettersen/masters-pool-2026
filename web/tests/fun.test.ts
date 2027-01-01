import { expect, it } from "vitest";
import data from "../src/data/2026.json";
import { HOLE_PARS } from "../src/shared/course";
import { rewind, scoreField, scorePool, type GolferState } from "../src/shared/engine";
import { blooms, bonusSwing, crystal, history, holeNow, pairings, recap, reigns, roar, roundsDone } from "../src/shared/fun";
import { daylight, easternHour } from "../src/shared/light";
import { clockHoles } from "../src/shared/replay";
import { fakeTournament } from "../src/server/mock";
import type { Entry } from "../src/shared/types";

const entries = (data.entries as Entry[]).slice(0, 61).map(({ sheet, sheetRank, ...e }): Entry => e); // odd on purpose
const full = fakeTournament(Object.keys(data.salaries), 3);
const at = (m: number) => { const snap = rewind(full, HOLE_PARS, clockHoles(full, m)), field = scoreField(snap); return { snap, field, pool: scorePool(field, entries) }; };
const final = { field: scoreField(full), pool: scorePool(scoreField(full), entries) };
const score = (hole: number, strokes: number, round = 1) => ({ at: 0, playerId: "x", round, hole, strokes });

it("sizes a roar by the share of the pool it helps", () => {
  expect(roar(score(1, 3), 200, 500).word).toBe("ROAR");
  expect(roar(score(1, 3), 70, 500).word).toBe("Roar");
  expect(roar(score(1, 3), 20, 500).word).toBe("Cheer");
  expect(roar(score(1, 3), 3, 500).word).toBe("Clap");
  expect(roar(score(2, 3, 4), 40, 500)).toMatchObject({ word: "Roar", points: 8 });
  expect(roar(score(12, 1), 0, 500)).toMatchObject({ word: "ROAR", loud: 1 });
  expect(roar(score(1, 5), 200, 500).word).toBe("Groan");
});
it("counts a bonus pick only when its round total moves, never below zero", () => {
  const card = "3446.............."; // birdie, birdie, par, triple bogey on pars 4 5 4 3
  expect(bonusSwing(card, score(1, 3))).toBe(1);
  expect(bonusSwing(card, score(2, 4, 2))).toBe(2);
  expect(bonusSwing(card, score(4, 6))).toBe(-2);
  expect(bonusSwing("5.................", score(1, 5))).toBe(0);
  expect(bonusSwing("54................", score(2, 4))).toBe(0);
  expect(bonusSwing("3........344444444", score(1, 3))).toBe(1);
});
it("finds the hole being played, from either tee", () => {
  const g = (card: string, thru: number) => ({ onCourse: true, player: { holes: [card, "", "", ""], thru: [thru, 0, 0, 0] } }) as unknown as GolferState;
  expect(holeNow(g("444...............", 3), 1)).toBe(4);
  expect(holeNow(g(".........444......", 3), 1)).toBe(13);
  expect(holeNow(g("4........444444444", 10), 1)).toBe(2);
  expect(holeNow({ ...g("444...............", 3), onCourse: false }, 1)).toBeNull();
});
it("awards the crystal on one round's holes", () => {
  const day = (e: (typeof final.pool)[number]) => e.picks.reduce((t, p) => t + p.rounds[1], 0);
  const c = crystal(final.pool, 2);
  expect(c.points).toBe(Math.max(...final.pool.map(day)));
  expect(c.winners.every((e) => day(e) === c.points)).toBe(true);
});
it("pairs every entry once for the final round, and only then", () => {
  const sat = at(1700);
  expect(pairings(sat.snap, sat.field, sat.pool, entries)).toBeNull();
  const duels = pairings(full, final.field, final.pool, entries)!;
  expect(duels).toHaveLength(31);
  expect(new Set(duels.flatMap((d) => [d.a, d.b].flatMap((e) => (e ? [e.entry.id] : [])))).size).toBe(61);
  expect(duels[30].b).toBeNull();
});
it("gives one flower for every hole under par", () => {
  const e = final.pool[0];
  const n = e.picks.flatMap((p) => p.golfer?.player.holes ?? []).reduce((t, card) => t + HOLE_PARS.filter((p, i) => card[i] && card[i] !== "." && parseInt(card[i], 36) < p).length, 0);
  expect(blooms(e)).toHaveLength(n);
});
it("recaps add up to the final standings", () => {
  const e = final.pool[7];
  const days = [1, 2, 3, 4].map((r) => recap(full, entries, e.entry.id, r)!);
  expect(days[0].start).toBeNull();
  expect(days[3].end.rank).toBe(e.rank);
  expect(days.reduce((t, d) => t + d.points, 0)).toBe(e.points);
  for (const i of [1, 2, 3]) expect(days[i].start!.rank).toBe(days[i - 1].end.rank);
});
it("history ends where the standings do", () => {
  const e = final.pool[7], h = history(full, entries, [e.entry.id]);
  expect(h.holes).toBe(72);
  expect(h.ranks[e.entry.id]).toHaveLength(72);
  expect(h.ranks[e.entry.id].at(-1)).toBe(e.rank);
  expect(h.leaders.at(-1)).toEqual(final.pool.filter((x) => x.rank === 1).map((x) => x.entry.id));
  expect(reigns(h.leaders).reduce((t, r) => t + r.holes, 0)).toBe(72);
  expect(history(at(0).snap, entries, []).holes).toBe(0);
});
it("counts finished rounds", () => { expect(roundsDone(at(0).field)).toBe(0); expect(roundsDone(final.field)).toBe(4); });
it("merges spells in front and treats ties as shared", () => {
  expect(reigns([["a"], ["a"], ["a", "b"], ["b"]])).toEqual([{ id: "a", from: 1, holes: 2 }, { id: null, from: 3, holes: 1 }, { id: "b", from: 4, holes: 1 }]);
});
it("follows the light in Augusta", () => {
  expect(easternHour(Date.UTC(2027, 3, 8, 16, 30))).toBe(12.5); // daylight time
  expect(easternHour(Date.UTC(2027, 3, 8, 4, 0))).toBe(0);
  expect(daylight(12).sky).toMatch(/\/ 0\.000\)/);
  expect(daylight(23)).toEqual(daylight(3));
  expect(daylight(19.2).sky).toMatch(/\/ 0\.220\)/);
});
