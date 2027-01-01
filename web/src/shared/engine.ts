// Pool scoring. Pure functions of (snapshot, entries), so the same code runs live, in replays and in tests.
import { PAR, strokesAt, BLANK } from "./course.js";
import { nameKey } from "./names.js";
import { payoutFor } from "./seasons.js";
import type { Entry, Player, Snapshot } from "./types.js";

export const MULTIPLIERS = [1, 2, 3, 4];
export const LEADER_BONUS = 5;
export const finishBonus = (pos: number): number =>
  pos === 1 ? 15 : pos <= 5 ? 10 : pos <= 10 ? 7 : pos <= 20 ? 5 : pos <= 30 ? 2 : 0;

export interface GolferState {
  player: Player;
  key: string;
  /** Still in the tournament. */
  active: boolean;
  outReason: "MC" | "WD" | "DQ" | null;
  total: number;
  position: number | null;
  tied: boolean;
  onCourse: boolean;
  /** Pool points by round, before bonuses. `penalty` marks rounds scored at the day's worst. */
  rounds: number[];
  penalty: boolean[];
  finish: number;
  leader: number;
}

export interface FieldState {
  golfers: Map<string, GolferState>;
  round: number;
  roundComplete: boolean;
  /** All regulation play done, but two or more share the lead. */
  playoff: boolean;
  complete: boolean;
  worst: number[];
  /** Winner's strokes, for the tiebreaker. Null until complete. */
  winningStrokes: number | null;
}

export interface ScoredPick {
  name: string;
  bonus: boolean;
  golfer: GolferState | null;
  rounds: number[];
  finish: number;
  leader: number;
  total: number;
}

export interface ScoredEntry {
  entry: Entry;
  rank: number;
  tied: boolean;
  points: number;
  payout: number;
  picks: ScoredPick[];
}

/** Rank a list already sorted best first. Equal items share a rank. */
function rankSorted<T>(items: T[], same: (a: T, b: T) => boolean, set: (item: T, rank: number, tied: boolean) => void) {
  for (let i = 0; i < items.length; ) {
    let j = i + 1;
    while (j < items.length && same(items[i], items[j])) j++;
    for (let k = i; k < j; k++) set(items[k], i + 1, j - i > 1);
    i = j;
  }
}

export function scoreField(snap: Snapshot): FieldState {
  const all: GolferState[] = snap.players.map((player) => ({
    player,
    key: nameKey(player.name),
    active: player.status === "active",
    outReason: player.status === "cut" ? "MC" : player.status === "wd" ? "WD" : player.status === "dq" ? "DQ" : null,
    total: player.toPar.reduce((a, b) => a + b, 0),
    position: null, tied: false, onCourse: false,
    rounds: [0, 0, 0, 0], penalty: [false, false, false, false], finish: 0, leader: 0,
  }));

  let round = 0;
  for (const g of all) g.player.thru.forEach((t, i) => { if (t > 0) round = Math.max(round, i + 1); });
  const ri = round - 1;

  // Cut: low 50 and ties after 36 holes. Feeds can lag in flagging this, so work it out.
  const through36 = all.filter((g) => g.player.thru[0] >= 18 && g.player.thru[1] >= 18);
  if (round >= 2 && through36.length > 50 && all.every((g) => !g.active || g.player.thru[1] >= 18)) {
    const two = (g: GolferState) => g.player.toPar[0] + g.player.toPar[1];
    const line = through36.map(two).sort((a, b) => a - b)[49];
    for (const g of through36) {
      if (g.active && two(g) > line && g.player.thru[2] === 0) { g.active = false; g.outReason = "MC"; }
    }
  }

  const active = all.filter((g) => g.active);
  for (const g of active) g.onCourse = ri >= 0 && snap.phase !== "final" && g.player.thru[ri] > 0 && g.player.thru[ri] < 18;

  // Worst score of each day, tracked live from holes played so far.
  const worst = [0, 1, 2, 3].map((r) => Math.max(0, ...all.filter((g) => g.player.thru[r] > 0).map((g) => PAR + g.player.toPar[r])));

  const started = round > 0 ? active.filter((g) => g.player.thru[ri] > 0) : [];
  const roundComplete = started.length > 0 && active.every((g) => g.player.thru[ri] >= 18);

  if (round > 0) {
    const sorted = [...active].sort((a, b) => a.total - b.total);
    rankSorted(sorted, (a, b) => a.total === b.total, (g, rank, tied) => { g.position = rank; g.tied = tied; });
  }
  const tops = active.filter((g) => g.position === 1);
  const regulationDone = round === 4 && roundComplete;
  let playoff = false;
  if (regulationDone && tops.length > 1) {
    const champion = tops.find((g) => g.player.id === snap.winnerId);
    if (champion) {
      for (const g of tops) if (g !== champion) { g.position = 2; g.tied = tops.length > 2; }
      champion.tied = false;
    } else playoff = true;
  }
  const complete = regulationDone && !playoff;

  for (const g of all) {
    const played = g.player.thru.reduce((m, t, i) => (t > 0 ? i + 1 : m), 0);
    for (let r = 0; r < 4; r++) {
      if (g.player.thru[r] > 0) g.rounds[r] = -g.player.toPar[r] * MULTIPLIERS[r];
      else if (r < round && !g.active && played > 0 && played <= r && worst[r] >= PAR) {
        g.rounds[r] = (PAR - worst[r]) * MULTIPLIERS[r];
        g.penalty[r] = true;
      }
    }
    if (round === 4 && g.position) g.finish = finishBonus(g.position);
  }

  // Five points to everyone leading the tournament after each of the first three rounds.
  for (let r = 0; r < 3; r++) {
    if (!all.some((g) => g.player.thru[r] > 0)) continue;
    const cum = (g: GolferState) => g.player.toPar.slice(0, r + 1).reduce((a, b) => a + b, 0);
    const best = Math.min(...active.map(cum));
    for (const g of active) if (cum(g) === best) g.leader += LEADER_BONUS;
  }

  return {
    golfers: new Map(all.map((g) => [g.key, g])),
    round, roundComplete, playoff, complete, worst,
    winningStrokes: complete && tops.length ? PAR * 4 + tops[0].total : null,
  };
}

export function scorePick(name: string, bonus: boolean, field: FieldState): ScoredPick {
  const golfer = field.golfers.get(nameKey(name)) ?? null;
  if (!golfer) return { name, bonus, golfer, rounds: [0, 0, 0, 0], finish: 0, leader: 0, total: 0 };
  const rounds = bonus ? golfer.rounds.map((p) => Math.max(0, p)) : golfer.rounds;
  const total = rounds.reduce((a, b) => a + b, 0) + golfer.finish + golfer.leader;
  return { name, bonus, golfer, rounds, finish: golfer.finish, leader: golfer.leader, total };
}

export function scorePool(field: FieldState, entries: Entry[]): ScoredEntry[] {
  const miss = (e: ScoredEntry) => (field.winningStrokes === null ? 0 : Math.abs(e.entry.winning - field.winningStrokes));
  const cache = new Map<string, ScoredPick>();
  const pick = (name: string, bonus: boolean) => {
    const k = (bonus ? "b:" : "p:") + name;
    let v = cache.get(k);
    if (!v) cache.set(k, (v = scorePick(name, bonus, field)));
    return v;
  };
  const scored: ScoredEntry[] = entries.map((entry) => {
    const picks = [...entry.picks.map((n) => pick(n, false)), pick(entry.bonus, true)];
    return { entry, picks, points: picks.reduce((s, p) => s + p.total, field.complete ? entry.sheet ?? 0 : 0), rank: 0, tied: false, payout: 0 };
  });
  scored.sort((a, b) => b.points - a.points || miss(a) - miss(b));
  rankSorted(scored, (a, b) => a.points === b.points && miss(a) === miss(b), (e, rank, tied) => { e.rank = rank; e.tied = tied; });
  for (const e of scored) e.payout = 0;
  // Tied entries pool the prizes for the places they cover and split them.
  for (let i = 0; i < scored.length; ) {
    let j = i, pot = 0;
    while (j < scored.length && scored[j].rank === scored[i].rank) pot += payoutFor(++j);
    for (let k = i; k < j; k++) scored[k].payout = Math.floor((pot * 100) / (j - i)) / 100;
    i = j;
  }
  // The prediction still decided the prizes above, but the sheet lists equal points as tied.
  if (field.complete && entries.some((e) => e.sheet !== undefined)) {
    rankSorted(scored, (a, b) => a.points === b.points && a.entry.sheetRank === b.entry.sheetRank, (e, rank, tied) => { e.rank = rank; e.tied = tied; });
  }
  return scored;
}

/** The tournament as it stood when each player had finished `holes(player)` holes (0 to 72). */
export function rewind(full: Snapshot, parsByHole: number[], holes: (p: Player, i: number) => number): Snapshot {
  let anyLeft = false;
  const players = full.players.map((p, i) => {
    const want = Math.max(0, Math.min(72, Math.floor(holes(p, i))));
    const played = p.thru.reduce((a, b) => a + b, 0);
    if (want < played) anyLeft = true;
    const out: Player = { ...p, status: want > played ? p.status : "active", holes: [BLANK, BLANK, BLANK, BLANK], thru: [0, 0, 0, 0], toPar: [0, 0, 0, 0] };
    for (let r = 0; r < 4; r++) {
      const n = Math.min(p.thru[r], Math.max(0, want - r * 18));
      if (n === p.thru[r]) { out.holes[r] = p.holes[r]; out.thru[r] = n; out.toPar[r] = p.toPar[r]; continue; }
      let par = 0, known = 0;
      for (let h = 0; h < n; h++) { const s = strokesAt(p.holes[r], h); if (s !== null) { par += s - parsByHole[h]; known++; } }
      out.holes[r] = p.holes[r].slice(0, n) + BLANK.slice(n);
      out.thru[r] = n;
      // Without hole detail, spread the round evenly.
      out.toPar[r] = known === n ? par : Math.round((p.toPar[r] * n) / p.thru[r]);
    }
    return out;
  });
  const { winnerId, ...rest } = full;
  return anyLeft ? { ...rest, phase: "live", players } : { ...full, players };
}
