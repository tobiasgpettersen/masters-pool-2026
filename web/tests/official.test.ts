import { expect, it } from "vitest";
import data from "../src/data/2026.json";
import { scoreField, scorePool } from "../src/shared/engine";
import { nameKey } from "../src/shared/names";
import type { Entry, Player, Snapshot } from "../src/shared/types";
import official from "./official-2026.json";

// Real 2026 round scores, and the points and prizes from the official final sheet.
const players = (official.field as [string, ...number[]][]).map(([name, ...toPar]): Player => {
  const at = <T>(f: (i: number) => T) => [f(0), f(1), f(2), f(3)] as [T, T, T, T];
  return { id: nameKey(name), name, status: "active", holes: at(() => ".".repeat(18)), thru: at((i) => (i < toPar.length ? 18 : 0)), toPar: at((i) => toPar[i] ?? 0) };
});
const final: Snapshot = { eventId: "2026", eventName: "Masters", phase: "final", source: "test", winnerId: nameKey("Rory McIlroy"), players };
const pool = scorePool(scoreField(final), data.entries as Entry[]);

it("pays exactly who the official 2026 sheet paid", () => {
  expect(Object.fromEntries(pool.filter((e) => e.payout).map((e) => [e.entry.id, e.payout]))).toEqual(official.paid);
});

it("matches the official points, except seven bonuses mistyped in the sheet", () => {
  // Finish and leader bonuses were typed into the sheet by hand. These differ from the rules by this much.
  const typos: Record<string, number> = {"3efnf": 5, "3t4kp": 5, "7utum": 5, "6zjlm": 5, "82lqi": 5, "1yirj": -7, "ibt28": -2};
  const points: Record<string, number> = official.points;
  expect(Object.fromEntries(pool.filter((e) => e.points !== points[e.entry.id]).map((e) => [e.entry.id, e.points - points[e.entry.id]]))).toEqual(typos);
});
