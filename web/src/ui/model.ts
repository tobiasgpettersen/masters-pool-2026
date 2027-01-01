import { formatToPar, HOLE_NAMES, HOLE_PARS } from "../shared/course";
import { MULTIPLIERS, scoreField, scorePool, rewind, type FieldState, type GolferState, type ScoredEntry } from "../shared/engine";
import { nameKey } from "../shared/names";
import type { Entry, HoleEvent, SeasonData, Snapshot } from "../shared/types";

export interface Model {
  snap: Snapshot; field: FieldState; pool: ScoredEntry[]; byId: Map<string, ScoredEntry>;
  /** Places gained (+) or lost since the round began. */
  moved: Map<string, number>;
  owners: Map<string, { entry: ScoredEntry; bonus: boolean }[]>;
  golfers: GolferState[];
}

const roundStart = (snap: Snapshot, round: number) => rewind(snap, HOLE_PARS, (p) => Math.min((round - 1) * 18, p.thru.reduce((a, b) => a + b, 0) + (p.status === "active" ? 0 : 72)));

export function buildModel(snap: Snapshot, data: SeasonData): Model {
  const field = scoreField(snap);
  const pool = scorePool(field, data.entries);
  const moved = new Map<string, number>();
  if (field.round > 1) {
    const before = scorePool(scoreField(roundStart(snap, field.round)), data.entries);
    const was = new Map(before.map((e) => [e.entry.id, e.rank]));
    for (const e of pool) moved.set(e.entry.id, (was.get(e.entry.id) ?? e.rank) - e.rank);
  }
  const owners: Model["owners"] = new Map();
  for (const entry of pool) for (const p of entry.picks) {
    const k = nameKey(p.name);
    if (!owners.has(k)) owners.set(k, []);
    owners.get(k)!.push({ entry, bonus: p.bonus });
  }
  const golfers = [...field.golfers.values()].sort((a, b) => (a.position ?? 999) - (b.position ?? 999) || a.total - b.total || a.player.name.localeCompare(b.player.name));
  return { snap, field, pool, byId: new Map(pool.map((e) => [e.entry.id, e])), moved, owners, golfers };
}

/** Rank after every hole of the week, for the race chart. Assumes everyone plays a hole at once. */
export function rankHistory(snap: Snapshot, entries: Entry[], ids: string[]): { holes: number[]; ranks: Map<string, number[]> } {
  const field = scoreField(snap);
  const last = Math.min(72, Math.max(0, ...[...field.golfers.values()].filter((g) => g.active).map((g) => g.player.thru.reduce((a, b) => a + b, 0))));
  const holes: number[] = [];
  const ranks = new Map<string, number[]>(ids.map((id) => [id, []]));
  for (let h = 3; h <= last; h += 3) holes.push(h);
  if (last && holes.at(-1) !== last) holes.push(last);
  for (const h of holes) {
    const pool = scorePool(h === last ? field : scoreField(rewind(snap, HOLE_PARS, () => h)), entries);
    for (const e of pool) ranks.get(e.entry.id)?.push(e.rank);
  }
  return { holes, ranks };
}

export const place = (rank: number, tied: boolean) => `${tied ? "T" : ""}${rank}`;
export const signed = (n: number) => (n > 0 ? `+${n}` : n < 0 ? `\u2212${-n}` : "0");
export const par = (n: number) => formatToPar(n).replace("-", "\u2212");
export const money = (n: number) => `$${Math.round(n).toLocaleString("en-US")}`;
export const percent = (x: number) => (x <= 0 ? "0%" : x < 0.001 ? "<0.1%" : x < 0.1 ? `${(x * 100).toFixed(1)}%` : x > 0.99 && x < 1 ? ">99%" : `${Math.round(x * 100)}%`);
export const surname = (n: string) => n.replace(/^(\S+)\s+/, "");
export const plural = (n: number, one: string, many = `${one}s`) => `${n.toLocaleString("en-US")} ${n === 1 ? one : many}`;

export function golferStatus(g: GolferState, round: number): string {
  if (!g.active) return g.outReason === "MC" ? "Missed cut" : g.outReason === "WD" ? "Withdrew" : "Disqualified";
  const t = round ? g.player.thru[round - 1] : 0;
  if (t >= 18) return "Finished";
  if (t > 0) return `Thru ${t}`;
  if (g.player.tee) { const d = new Date(g.player.tee); if (!Number.isNaN(+d)) return d.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" }); }
  return "Not started";
}

export function scoreWord(strokes: number, hole: number): { verb: string; tone: "good" | "bad" | "even" } {
  const d = strokes - HOLE_PARS[hole - 1];
  if (strokes === 1) return { verb: "aced", tone: "good" };
  if (d <= -3) return { verb: "made albatross on", tone: "good" };
  if (d === -2) return { verb: "eagled", tone: "good" };
  if (d === -1) return { verb: "birdied", tone: "good" };
  if (d === 0) return { verb: "parred", tone: "even" };
  if (d === 1) return { verb: "bogeyed", tone: "bad" };
  if (d === 2) return { verb: "double bogeyed", tone: "bad" };
  return { verb: `made ${strokes} on`, tone: "bad" };
}
export const holeLabel = (h: number) => `${h}, ${HOLE_NAMES[h - 1]}`;
/** Points the hole itself was worth to an entry holding this golfer. */
export const eventPoints = (e: HoleEvent) => (HOLE_PARS[e.hole - 1] - e.strokes) * MULTIPLIERS[e.round - 1];
