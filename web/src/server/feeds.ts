// Turns third-party scoring JSON into our Snapshot. Both feeds are public but undocumented, so every
// field is treated as optional and a payload that does not look right is rejected, never half-used.
import { BLANK, HOLE_PARS } from "../shared/course.js";
import { nameKey } from "../shared/names.js";
import type { Season } from "../shared/seasons.js";
import type { Phase, Player, Snapshot } from "../shared/types.js";

type Json = any; // eslint-disable-line

const num = (v: unknown): number | null => {
  const n = typeof v === "number" ? v : typeof v === "string" && v.trim() !== "" ? Number(v) : NaN;
  return Number.isFinite(n) ? n : null;
};
const toParValue = (v: unknown): number | null =>
  typeof v === "string" && /^e(ven)?$/i.test(v.trim()) ? 0 : num(typeof v === "string" ? v.replace("+", "") : v);

const quad = <T>(f: (i: number) => T): [T, T, T, T] => [f(0), f(1), f(2), f(3)];

function phaseOf(text: string): Phase {
  // "Play Complete" and "Round 2 Complete" mean the day is over, not the tournament.
  if (/\bfinal\b(?! round)|official/i.test(text)) return "final";
  if (/suspend|delay/i.test(text)) return "suspended";
  if (/progress|live|play|round|complete/i.test(text)) return "live";
  return "pre";
}
const statusOf = (text: string): Player["status"] =>
  /withdr|^wd$/i.test(text) ? "wd" : /disq|^dq$/i.test(text) ? "dq" : /cut|^mc$/i.test(text) ? "cut" : "active";

export function findEspnEvent(data: Json, season: Season): Json | null {
  const events: Json[] = Array.isArray(data?.events) ? data.events : [];
  return events.find((e) => season.espnId && String(e.id) === season.espnId) ??
    events.find((e) => /masters/i.test(e.name ?? "") && String(e.date ?? "").startsWith(String(season.year)) && !season.espnId) ?? null;
}

export function parseEspn(data: Json, season: Season): Snapshot | null {
  const event = findEspnEvent(data, season);
  const comp = event?.competitions?.[0];
  if (!comp || !Array.isArray(comp.competitors) || comp.competitors.length < 10) return null;
  const phase = phaseOf(`${event.status?.type?.description ?? comp.status?.type?.description ?? ""} ${event.status?.type?.completed ? "final" : ""}`);

  const players: Player[] = comp.competitors.map((c: Json): Player => {
    const period = num(c.status?.period) ?? 0;
    const through = num(c.status?.thru) ?? 0;
    const lines: Json[] = Array.isArray(c.linescores) ? c.linescores : [];
    const round = (i: number) => lines.find((l) => num(l?.period) === i + 1) ?? (lines[i]?.period === undefined ? lines[i] : undefined);
    const holes = quad((i) => {
      const cells = BLANK.split("");
      const inner: Json[] = Array.isArray(round(i)?.linescores) ? round(i).linescores : [];
      inner.forEach((h, k) => {
        const at = (num(h?.period) ?? k + 1) - 1, s = num(h?.value);
        if (at >= 0 && at < 18 && s !== null && s > 0 && s < 36) cells[at] = Math.round(s).toString(36);
      });
      return cells.join("");
    });
    const thru = quad((i) => {
      const rd = round(i);
      if (!rd || num(rd.value) === null) return 0;
      const detail = 18 - (holes[i].match(/\./g)?.length ?? 0);
      if (period > i + 1) return 18;
      return Math.min(18, Math.max(detail, period === i + 1 ? through : 0));
    });
    return {
      id: nameKey(c.athlete?.displayName ?? ""), // same id from either feed, so switching is seamless
      name: c.athlete?.displayName ?? "",
      country: c.athlete?.flag?.alt,
      status: statusOf(`${c.status?.type?.description ?? ""}`),
      holes, thru,
      toPar: quad((i) => (thru[i] ? toParValue(round(i)?.displayValue) ?? 0 : 0)),
      ...(c.status?.teeTime ? { tee: String(c.status.teeTime) } : {}),
    };
  });
  const named = comp.competitors.find((c: Json) => c.winner === true) ??
    (phase === "final" ? comp.competitors.find((c: Json) => num(c.order) === 1 || num(c.sortOrder) === 1) : undefined);
  return { eventId: `masters-${season.year}`, eventName: event.name ?? "Masters Tournament", phase, source: "ESPN", winnerId: named ? nameKey(named.athlete?.displayName ?? "") : undefined, players };
}

/** The tournament's own scoreboard feed. */
export function parseMasters(data: Json, season: Season): Snapshot | null {
  const d = data?.data ?? data;
  const list: Json[] = Array.isArray(d?.player) ? d.player : [];
  if (list.length < 50) return null;
  const fullName = (p: Json): string => p.full_name ?? [p.first_name, p.last_name].filter(Boolean).join(" ");
  const players: Player[] = list.map((p): Player => {
    const holes = quad((i) => {
      const s: Json[] = p[`round${i + 1}`]?.scores ?? [];
      return Array.from({ length: 18 }, (_, h) => { const v = num(s[h]); return v && v > 0 && v < 36 ? v.toString(36) : "."; }).join("");
    });
    const thru = quad((i) => 18 - (holes[i].match(/\./g)?.length ?? 0));
    return {
      id: nameKey(fullName(p)),
      name: fullName(p),
      country: p.countryName,
      status: statusOf(String(p.status ?? p.pos ?? "")) === "active" ? statusOf(String(p.pos ?? "")) : statusOf(String(p.status ?? p.pos)),
      holes, thru,
      toPar: quad((i) => [...holes[i]].reduce((t, c, h) => (c === "." ? t : t + parseInt(c, 36) - HOLE_PARS[h]), 0)),
    };
  });
  if (players.some((p) => !p.name || !p.id)) return null;
  const played = players.reduce((n, p) => n + p.thru.reduce((a, b) => a + b, 0), 0);
  const phase: Phase = /final|official/i.test(String(d.statusRound ?? "")) && players.some((p) => p.thru[3] === 18) ? "final" : played ? "live" : "pre";
  const ones = list.filter((p) => String(p.pos) === "1");
  return { eventId: `masters-${season.year}`, eventName: "Masters Tournament", phase, source: "Masters.com", winnerId: phase === "final" && ones.length === 1 ? nameKey(fullName(ones[0])) : undefined, players };
}


export const espnUrls = (s: Season): string[] => [
  `https://site.api.espn.com/apis/site/v2/sports/golf/pga/scoreboard?dates=${s.start}-${s.end}`,
  // Thinner than the scoreboard, but better than nothing. Avoid ?tournamentId=, which returns this week's event.
  ...(s.espnId ? [`https://site.api.espn.com/apis/site/v2/sports/golf/leaderboard?event=${s.espnId}`] : []),
];
export const mastersUrl = (s: Season): string => `https://www.masters.com/en_US/scores/feeds/${s.year}/scores.json`;

export const progress = (s: Snapshot): number => s.players.reduce((n, p) => n + p.thru.reduce((a, b) => a + b, 0), 0);
