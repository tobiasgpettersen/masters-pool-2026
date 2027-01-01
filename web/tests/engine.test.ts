import { describe, expect, it } from "vitest";
import data from "../src/data/2026.json";
import { HOLE_PARS } from "../src/shared/course";
import { rewind, scoreField, scorePool } from "../src/shared/engine";
import { clockHoles, DAY_MINUTES } from "../src/shared/replay";
import { applyPlayers, diff } from "../src/shared/diff";
import { SEASONS } from "../src/shared/seasons";
import { fakeTournament } from "../src/server/mock";
import { parseEspn, parseMasters } from "../src/server/feeds";
import { legacyScores, toEspn } from "./legacy";
import type { Entry, Snapshot } from "../src/shared/types";

const names = Object.keys(data.salaries);
const entries = (data.entries as Entry[]).map(({ sheet, sheetRank, ...e }): Entry => e);
const at = (full: Snapshot, minute: number) => rewind(full, HOLE_PARS, clockHoles(full, minute));
// The 2026 site dropped the cents from split prizes.
const ours = (s: Snapshot) => scorePool(scoreField(s), entries).map((e) => ({ name: e.entry.name.trim(), points: e.points, rank: e.rank, payout: Math.floor(e.payout) }));
// Four names were corrected to match the official results sheet.
const RENAMED: Record<string, string> = { "John Ker": "John Kern", "Connor wern": "Connor Wern", "Patrick L": "Patrick Loo", "Heston Wesley": "Wesley Heston" };
const byName = (l: { name: string }[]) => [...l].map((e) => ({ ...e, name: RENAMED[e.name.trim()] ?? e.name.trim() })).sort((a, b) => a.name.localeCompare(b.name));

describe("matches the 2026 site", () => {
  for (const seed of [1, 2, 3]) {
    const full = fakeTournament(names, seed);
    for (const m of [40, 330, 660, 900, 1320, 1600, 1980, 2300, 2500])
      it(`seed ${seed}, minute ${m}`, () => { const s = at(full, m); expect(byName(ours(s))).toEqual(byName(legacyScores(s))); });
    it(`seed ${seed}, final`, () => expect(byName(ours(full))).toEqual(byName(legacyScores(full))));
  }
});

describe("rules", () => {
  const full = fakeTournament(names, 4);
  it("keeps a playoff provisional until a champion is named", () => {
    const s: Snapshot = structuredClone({ ...full, phase: "live", winnerId: undefined });
    const act = s.players.filter((p) => p.status === "active").sort((a, b) => a.toPar.reduce((x, y) => x + y) - b.toPar.reduce((x, y) => x + y));
    act[1].toPar = [...act[0].toPar];
    let f = scoreField(s);
    expect([f.playoff, f.complete, f.winningStrokes]).toEqual([true, false, null]);
    f = scoreField({ ...s, phase: "final", winnerId: act[1].id });
    const st = [...f.golfers.values()];
    expect(f.complete).toBe(true);
    expect(st.find((g) => g.player === act[1])!.finish).toBe(15);
    expect(st.find((g) => g.player === act[0])!.finish).toBe(10);
  });
  it("does not let an early withdrawal take a place inside the cut line", () => {
    const wd = names[80];
    const s = at(fakeTournament(names, 4, [wd]), DAY_MINUTES * 2);
    const totals = s.players.filter((p) => p.thru[1] === 18).map((p) => p.toPar[0] + p.toPar[1]).sort((a, b) => a - b);
    const made = [...scoreField(s).golfers.values()].filter((g) => g.active).length;
    expect(made).toBe(totals.filter((t) => t <= totals[49]).length);
  });
  it("never lets the bonus player cost points", () => {
    for (const e of scorePool(scoreField(full), entries)) expect(e.picks[4].total).toBeGreaterThanOrEqual(0);
  });
  it("pays out no more than the prize fund", () => {
    const paid = scorePool(scoreField(full), entries).reduce((t, e) => t + e.payout, 0);
    expect(paid).toBeLessThanOrEqual(5010); expect(paid).toBeGreaterThan(4900);
  });
});

describe("feeds and deltas", () => {
  const full = fakeTournament(names, 5);
  const mid = at(full, 400), later = at(full, 430);
  it("round-trips an ESPN payload", () => {
    const back = parseEspn(toEspn({ ...mid, eventId: "401811941" }), SEASONS[2026])!;
    expect(ours(back)).toEqual(ours(mid));
    expect(back.phase).toBe("live");
  });
  it("refuses a different tournament", () => {
    expect(parseEspn(toEspn({ ...mid, eventId: "999" }), SEASONS[2026])).toBeNull();
    expect(parseEspn(toEspn({ ...mid, eventId: "999" }), SEASONS[2027])).toBeNull();
  });
  it("does not read a finished day as a finished tournament", () => {
    const d = toEspn({ ...mid, eventId: "401811941" });
    d.events[0].status.type.description = "Play Complete";
    expect(parseEspn(d, SEASONS[2026])!.phase).toBe("live");
  });
  it("reads the Masters feed shape and rejects junk", () => {
    const d = { data: { player: mid.players.map((p) => ({ id: p.id, full_name: p.name, pos: "T5", ...Object.fromEntries(p.holes.map((h, i) => [`round${i + 1}`, { scores: [...h].map((c) => (c === "." ? null : parseInt(c, 36))) }])) })) } };
    expect(ours(parseMasters(d, SEASONS[2026])!)).toEqual(ours(mid));
    expect(parseMasters({ data: { player: [] } }, SEASONS[2026])).toBeNull();
  });
  it("rebuilds the next state from a delta", () => {
    const d = diff(mid, later, 1);
    const { players: _, ...meta } = later;
    expect(applyPlayers(mid, meta, d.players)).toEqual(later);
    const holes = (s: Snapshot) => s.players.reduce((n, p) => n + p.thru.reduce((a, b) => a + b, 0), 0);
    expect(d.events.length).toBe(holes(later) - holes(mid));
  });
});
