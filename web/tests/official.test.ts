import { expect, it } from "vitest";
import data from "../src/data/2026.json";
import { scoreField, scorePool } from "../src/shared/engine";
import { nameKey } from "../src/shared/names";
import type { Entry, Player, Snapshot } from "../src/shared/types";
import official from "./official-2026.json";

// Real 2026 round scores, and the ranks, points and prizes from the official final sheet.
const players = (official.field as [string, ...number[]][]).map(([name, ...toPar]): Player => {
  const at = <T>(f: (i: number) => T) => [f(0), f(1), f(2), f(3)] as [T, T, T, T];
  return { id: nameKey(name), name, status: "active", holes: at(() => ".".repeat(18)), thru: at((i) => (i < toPar.length ? 18 : 0)), toPar: at((i) => toPar[i] ?? 0) };
});
const final: Snapshot = { eventId: "2026", eventName: "Masters", phase: "final", source: "test", winnerId: nameKey("Rory McIlroy"), players };
const entries = data.entries as Entry[];
const pool = scorePool(scoreField(final), entries);

const by = (f: (e: (typeof pool)[number]) => number) => Object.fromEntries(pool.map((e) => [e.entry.id, f(e)]));

it("matches the official 2026 sheet for all 501 entries", () => {
  expect(pool).toHaveLength(501);
  expect(by((e) => e.points)).toEqual(official.points);
  expect(by((e) => e.rank)).toEqual(official.ranks);
  expect(Object.fromEntries(pool.filter((e) => e.payout).map((e) => [e.entry.id, e.payout]))).toEqual(official.paid);
});

it("follows the rules alone until the final, and for seasons without a sheet", () => {
  const live = scorePool(scoreField({ ...final, winnerId: undefined, phase: "live", players: players.map((p) => ({ ...p, thru: [p.thru[0], p.thru[1], p.thru[2], p.thru[3] && 17] })) }), entries);
  const plain = scorePool(scoreField(final), entries.map(({ sheet, sheetRank, ...e }) => e));
  for (const list of [live, plain]) for (const e of list) expect(e.points).toBe(e.picks.reduce((s, p) => s + p.total, 0));
});
