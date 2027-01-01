// Plays out the rest of the tournament many times to estimate each entry's chances.
// A simple model: a golfer's expected round blends his salary (a stand-in for world ranking) with how he
// has scored this week; remaining holes vary around that by the usual round-to-round spread.
import { PAR } from "./course.js";
import { finishBonus, LEADER_BONUS, MULTIPLIERS, scoreField } from "./engine.js";
import { nameKey } from "./names.js";
import { PAID_PLACES, payoutFor } from "./seasons.js";
import type { Entry, Snapshot } from "./types.js";

export interface Odds { win: number; top5: number; money: number; payout: number }
export interface Swing { playerId: string; /** Change in chance of cashing between his good and bad finishes, 0 to 1. */ money: number }
export interface SimResult { runs: number; odds: Record<string, Odds>; champion: Record<string, number>; swings: Record<string, Swing[]> }

const ROUND_SPREAD = 2.9;
const PRIOR_ROUNDS = 8;
const expectedToPar = (salary: number | undefined, bonus: boolean) => (bonus ? 4.5 : 2.4 - ((salary ?? 80) / 300) * 3.2);

function generator(seed: number) {
  const next = () => { seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  return { next, normal: () => Math.sqrt(-2 * Math.log(1 - next())) * Math.cos(2 * Math.PI * next()) };
}

export function simulate(snap: Snapshot, entries: Entry[], salaries: Record<string, number>, bonusPlayers: string[], mine: string[], runs = 3000): SimResult {
  const field = scoreField(snap);
  const gs = [...field.golfers.values()];
  const N = gs.length, M = entries.length;
  const index = new Map(gs.map((g, i) => [g.key, i]));
  const sal = new Map(Object.entries(salaries).map(([k, v]) => [nameKey(k), v]));
  const extra = new Set(bonusPlayers.map(nameKey));
  const seed = gs.reduce((h, g) => Math.imul(h ^ (g.total * 31 + g.player.thru.reduce((a, b) => a * 19 + b, 0)), 16777619), 2166136261);
  const { next, normal } = generator(seed);

  const mean = gs.map((g) => {
    const prior = expectedToPar(sal.get(g.key), extra.has(g.key));
    const rounds = g.player.thru.reduce((a, b) => a + b, 0) / 18;
    return (PRIOR_ROUNDS * prior + g.total) / (PRIOR_ROUNDS + rounds);
  });
  const teams = entries.map((e) => [...e.picks, e.bonus].map((n) => index.get(nameKey(n)) ?? -1));
  const cutPending = gs.some((g) => g.active && g.player.thru[1] < 18);
  const settled = field.complete;
  const n = settled ? 1 : runs;

  const win = new Float64Array(M), top5 = new Float64Array(M), money = new Float64Array(M), paid = new Float64Array(M);
  const champ = new Float64Array(N);
  const watch = mine.map((id) => entries.findIndex((e) => e.id === id)).filter((i) => i >= 0);
  const cashed = watch.map(() => new Uint8Array(n));
  const future = new Float32Array(N * n);

  const par = new Float64Array(N * 4), played = new Uint8Array(N * 4), made = new Uint8Array(N);
  const normalPts = new Float64Array(N), bonusPts = new Float64Array(N), points = new Float64Array(M);
  const pos = new Int16Array(N), order = Array.from({ length: M }, (_, i) => i);

  for (let s = 0; s < n; s++) {
    for (let g = 0; g < N; g++) {
      const p = gs[g].player;
      made[g] = gs[g].active ? 1 : 0;
      let ahead = 0;
      for (let r = 0; r < 4; r++) {
        const k = g * 4 + r, left = (18 - p.thru[r]) / 18;
        if (!gs[g].active) { par[k] = p.toPar[r]; played[k] = p.thru[r] ? 1 : 0; continue; }
        const rest = left > 0 ? Math.round(mean[g] * left + ROUND_SPREAD * Math.sqrt(left) * normal()) : 0;
        par[k] = p.toPar[r] + rest; played[k] = 1; ahead += rest;
      }
      future[g * n + s] = ahead;
    }
    if (cutPending) {
      const two: number[] = [];
      for (let g = 0; g < N; g++) if (made[g]) two.push(par[g * 4] + par[g * 4 + 1]);
      two.sort((a, b) => a - b);
      const line = two.length > 50 ? two[49] : Infinity;
      for (let g = 0; g < N; g++) if (made[g] && par[g * 4] + par[g * 4 + 1] > line) { made[g] = 0; played[g * 4 + 2] = played[g * 4 + 3] = 0; }
    }
    const worst = [0, 0, 0, 0];
    for (let g = 0; g < N; g++) for (let r = 0; r < 4; r++) if (played[g * 4 + r]) worst[r] = Math.max(worst[r], par[g * 4 + r]);

    const alive: number[] = [], total = new Float64Array(N);
    for (let g = 0; g < N; g++) if (made[g]) { alive.push(g); total[g] = par[g * 4] + par[g * 4 + 1] + par[g * 4 + 2] + par[g * 4 + 3]; }
    alive.sort((a, b) => total[a] - total[b]);
    pos.fill(0);
    for (let i = 0; i < alive.length; i++) pos[alive[i]] = i && total[alive[i]] === total[alive[i - 1]] ? pos[alive[i - 1]] : i + 1;
    let first = alive.length;
    while (first > 1 && pos[alive[first - 1]] !== 1) first--;
    let champion = alive[Math.floor(next() * first)];
    if (settled) { const w = gs.findIndex((g) => g.position === 1); if (w >= 0) champion = w; }
    for (let i = 0; i < first; i++) if (alive[i] !== champion) pos[alive[i]] = 2;
    champ[champion]++;

    for (let g = 0; g < N; g++) {
      let a = 0, b = 0;
      const started = played[g * 4];
      for (let r = 0; r < 4; r++) {
        const score = played[g * 4 + r] ? par[g * 4 + r] : started ? worst[r] : 0;
        const pts = -score * MULTIPLIERS[r];
        a += pts; if (pts > 0) b += pts;
      }
      const f = pos[g] ? finishBonus(pos[g]) : 0;
      normalPts[g] = a + f; bonusPts[g] = b + f;
    }
    for (let r = 0; r < 3; r++) {
      let best = Infinity;
      const cum = (g: number) => { let t = 0; for (let i = 0; i <= r; i++) t += par[g * 4 + i]; return t; };
      // Before the cut everyone can lead; afterwards only those still playing.
      const pool = (g: number) => (r < 2 ? played[g * 4 + r] && gs[g].active : made[g]);
      for (let g = 0; g < N; g++) if (pool(g)) best = Math.min(best, cum(g));
      for (let g = 0; g < N; g++) if (pool(g) && cum(g) === best) { normalPts[g] += LEADER_BONUS; bonusPts[g] += LEADER_BONUS; }
    }

    const strokes = PAR * 4 + total[champion];
    for (let e = 0; e < M; e++) {
      const t = teams[e];
      let p = 0;
      for (let k = 0; k < 4; k++) if (t[k] >= 0) p += normalPts[t[k]];
      if (t[4] >= 0) p += bonusPts[t[4]];
      // Points are whole numbers, so the tiebreaker can ride along as a fraction.
      points[e] = p - Math.min(999, Math.abs(entries[e].winning - strokes)) / 1000;
    }
    order.sort((a, b) => points[b] - points[a]);
    for (let i = 0; i < M; ) {
      if (i >= PAID_PLACES) break;
      let j = i, pot = 0;
      while (j < M && points[order[j]] === points[order[i]]) pot += payoutFor(++j);
      for (let k = i; k < j; k++) {
        const e = order[k];
        if (i === 0) win[e] += 1 / (j - i);
        if (i < 5) top5[e]++;
        money[e]++; paid[e] += pot / (j - i);
        const w = watch.indexOf(e);
        if (w >= 0) cashed[w][s] = 1;
      }
      i = j;
    }
  }

  const swings: SimResult["swings"] = {};
  if (!settled) watch.forEach((e, w) => {
    const list: Swing[] = [];
    for (let g = 0; g < N; g++) {
      if (!gs[g].active) continue;
      const f = future.subarray(g * n, g * n + n);
      const mid = Float32Array.from(f).sort()[n >> 1];
      let good = 0, goodN = 0, bad = 0, badN = 0;
      for (let s = 0; s < n; s++) { if (f[s] < mid) { goodN++; good += cashed[w][s]; } else if (f[s] > mid) { badN++; bad += cashed[w][s]; } }
      if (goodN && badN) list.push({ playerId: gs[g].player.id, money: good / goodN - bad / badN });
    }
    swings[entries[e].id] = list.filter((x) => Math.abs(x.money) >= 0.03).sort((a, b) => Math.abs(b.money) - Math.abs(a.money)).slice(0, 10);
  });
  return {
    runs: n,
    odds: Object.fromEntries(entries.map((e, i) => [e.id, { win: win[i] / n, top5: top5[i] / n, money: money[i] / n, payout: paid[i] / n }])),
    champion: Object.fromEntries(gs.map((g, i) => [g.player.id, champ[i] / n])),
    swings,
  };
}
