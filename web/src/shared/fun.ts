// The stories told on top of the scores: roars, crystal, final-round pairings, bouquets and recaps.
// Pure functions, like the engine, so they work live, in replays and in tests.
import { HOLE_PARS, strokesAt } from "./course.js";
import { MULTIPLIERS, rewind, scoreField, scorePool, type FieldState, type GolferState, type ScoredEntry } from "./engine.js";
import type { Entry, HoleEvent, Snapshot } from "./types.js";

export const DAYS = ["Thursday", "Friday", "Saturday", "Sunday"];

/** The tournament as it stood before a round (1 to 4) began. */
export const roundStart = (snap: Snapshot, round: number): Snapshot =>
  rewind(snap, HOLE_PARS, (p) => Math.min((round - 1) * 18, p.thru.reduce((a, b) => a + b, 0) + (p.status === "active" ? 0 : 72)));

/** How many rounds are in the books. */
export const roundsDone = (f: FieldState): number => (f.complete ? 4 : f.playoff ? 3 : f.roundComplete ? f.round : Math.max(0, f.round - 1));

/** The hole a golfer is playing now (1 to 18), or null when not on the course. Handles starts on the 10th tee. */
export function holeNow(g: GolferState, round: number): number | null {
  if (!round || !g.onCourse) return null;
  const card = g.player.holes[round - 1], thru = g.player.thru[round - 1];
  const played = (i: number) => strokesAt(card, i) !== null;
  if (![...card].some((_, i) => played(i))) return thru + 1; // no hole detail from the feed
  const first = !played(0) && played(9) ? 9 : 0;
  for (let k = 0; k < 18; k++) { const i = (first + k) % 18; if (!played(i)) return i + 1; }
  return null;
}
export const inAmenCorner = (hole: number | null) => hole !== null && hole >= 11 && hole <= 13;

export type RoarWord = "ROAR" | "Roar" | "Cheer" | "Clap" | "Groan";
export interface Roar { event: HoleEvent; under: number; owners: number; word: RoarWord; /** 0 to 1, for type and ring size. */ loud: number; points: number }

/** How loud a hole was: the share of the pool it helped, counted double for an eagle. */
export function roar(event: HoleEvent, owners: number, entries: number): Roar {
  const under = HOLE_PARS[event.hole - 1] - event.strokes;
  const share = entries ? (owners * Math.abs(under)) / entries : 0;
  const word: RoarWord = under < 0 ? "Groan" : event.strokes === 1 || share >= 0.3 ? "ROAR" : share >= 0.12 ? "Roar" : share >= 0.03 ? "Cheer" : "Clap";
  return { event, under, owners, word, loud: event.strokes === 1 ? 1 : Math.min(1, share / 0.35), points: under * MULTIPLIERS[event.round - 1] };
}

/** What a hole did to someone with this golfer as their bonus pick, whose points for a round never go below zero. */
export function bonusSwing(card: string, e: HoleEvent): number {
  const first = strokesAt(card, 0) === null && strokesAt(card, 9) !== null ? 9 : 0; // 10th-tee start
  let before = 0;
  for (let i = first; i !== e.hole - 1; i = (i + 1) % 18) { const s = strokesAt(card, i); if (s !== null) before += HOLE_PARS[i] - s; }
  const after = before + HOLE_PARS[e.hole - 1] - e.strokes;
  return (Math.max(0, after) - Math.max(0, before)) * MULTIPLIERS[e.round - 1];
}

/** Best entries of one round, on holes alone (no finishing or leader bonuses). Ties share the vase. */
export function crystal(pool: ScoredEntry[], round: number): { points: number; winners: ScoredEntry[] } {
  const day = (e: ScoredEntry) => e.picks.reduce((t, p) => t + p.rounds[round - 1], 0);
  const points = pool.reduce((m, e) => Math.max(m, day(e)), -Infinity);
  return { points, winners: pool.filter((e) => day(e) === points) };
}

export interface Duel { a: ScoredEntry; b: ScoredEntry | null; gainA: number; gainB: number; place: number }
/** Final-round pairings: first plays second, third plays fourth, scored on points made since round three ended. */
export function pairings(snap: Snapshot, field: FieldState, pool: ScoredEntry[], entries: Entry[]): Duel[] | null {
  if (field.round < 3 || (field.round === 3 && !field.roundComplete)) return null;
  const before = field.round === 3 ? pool : scorePool(scoreField(roundStart(snap, 4)), entries);
  const now = new Map(pool.map((e) => [e.entry.id, e]));
  const out: Duel[] = [];
  for (let i = 0; i < before.length; i += 2) {
    const a = now.get(before[i].entry.id)!, b = before[i + 1] ? now.get(before[i + 1].entry.id)! : null;
    out.push({ a, b, gainA: a.points - before[i].points, gainB: b ? b.points - before[i + 1].points : 0, place: i + 1 });
  }
  return out;
}

export interface Bloom { golfer: string; hole: number; round: number; under: number }
/** One flower for every hole an entry's golfers played under par. */
export function blooms(e: ScoredEntry): Bloom[] {
  return e.picks.flatMap((p) => !p.golfer ? [] : p.golfer.player.holes.flatMap((card, r) => HOLE_PARS.flatMap((par, i) => {
    const s = strokesAt(card, i);
    return s !== null && s < par ? [{ golfer: p.name, hole: i + 1, round: r + 1, under: par - s }] : [];
  })));
}

export interface Recap {
  round: number; start: ScoredEntry | null; end: ScoredEntry; entries: number; points: number;
  best: { name: string; points: number } | null;
  swing: { name: string; hole: number; strokes: number; points: number } | null;
  crystal: ReturnType<typeof crystal>; leaders: ScoredEntry[];
}
/** What one finished round did to one entry. */
export function recap(snap: Snapshot, entries: Entry[], id: string, round: number): Recap | null {
  const at = (s: Snapshot) => scorePool(scoreField(s), entries);
  const pool = at(round === 4 ? snap : roundStart(snap, round + 1));
  const end = pool.find((e) => e.entry.id === id);
  if (!end) return null;
  const start = round > 1 ? at(roundStart(snap, round)).find((e) => e.entry.id === id) ?? null : null;
  const r = round - 1;
  const played = end.picks.filter((p) => p.golfer && p.golfer.player.thru[r] > 0);
  const best = [...played].sort((a, b) => b.rounds[r] - a.rounds[r])[0];
  const fell = start !== null && end.rank > start.rank;
  const holes = played.filter((p) => !p.bonus || p.rounds[r] > 0).flatMap((p) => HOLE_PARS.flatMap((par, i) => {
    const strokes = strokesAt(p.golfer!.player.holes[r], i);
    return strokes === null || strokes === par ? [] : [{ name: p.name, hole: i + 1, strokes, points: (par - strokes) * MULTIPLIERS[r] }];
  }));
  // The biggest single hole. Between equals, tell the one that matches how the day went.
  holes.sort((a, b) => Math.abs(b.points) - Math.abs(a.points) || (fell ? a.points - b.points : b.points - a.points));
  return {
    round, start, end, entries: entries.length, points: end.points - (start?.points ?? 0),
    best: best ? { name: best.name, points: best.rounds[r] } : null, swing: holes[0] ?? null,
    crystal: crystal(pool, round), leaders: pool.filter((e) => e.rank === 1),
  };
}

export interface History { holes: number; /** Entry ids in front after each hole. */ leaders: string[][]; ranks: Record<string, number[]> }
/** Who led, and where `ids` stood, after each hole of the week, counting every golfer as playing each hole together. */
export function history(snap: Snapshot, entries: Entry[], ids: string[]): History {
  const field = scoreField(snap);
  const played = (g: GolferState) => g.player.thru.reduce((a, b) => a + b, 0);
  const holes = Math.min(72, Math.max(0, ...[...field.golfers.values()].filter((g) => g.active).map(played)));
  const out: History = { holes, leaders: [], ranks: Object.fromEntries(ids.map((i) => [i, []])) };
  for (let h = 1; h <= holes; h++) {
    const pool = scorePool(h === holes ? field : scoreField(rewind(snap, HOLE_PARS, () => h)), entries);
    out.leaders.push(pool.filter((e) => e.rank === 1).map((e) => e.entry.id));
    for (const e of pool) out.ranks[e.entry.id]?.push(e.rank);
  }
  return out;
}

export interface Reign { id: string | null; from: number; holes: number }
/** Unbroken spells in front. A null id is a shared lead. */
export function reigns(leaders: string[][]): Reign[] {
  const out: Reign[] = [];
  leaders.forEach((l, i) => {
    const id = l.length === 1 ? l[0] : null, last = out.at(-1);
    if (last && last.id === id) last.holes++; else out.push({ id, from: i + 1, holes: 1 });
  });
  return out;
}
