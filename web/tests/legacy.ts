// Runs the 2026 page's own scoring code, so the new engine can be held to it.
import { readFileSync } from "node:fs";
import vm from "node:vm";
import type { Snapshot } from "../src/shared/types";
import { formatToPar, PAR, strokesAt } from "../src/shared/course";

const lines = readFileSync(new URL("../../index.html", import.meta.url), "utf8").split("\n");
const from = lines.findIndex((l) => l.startsWith("const ENTRIES"));
const to = lines.findIndex((l) => l.startsWith("// ===== API LAYER"));
const ctx = vm.createContext({ window: {}, requestIdleCallback: () => 0, console });
vm.runInContext(lines.slice(from, to).join("\n") + "\nfunction run(d){const p=parseESPNData(d);return {p,s:calculateAllScores(p)}}", ctx);

export function toEspn(s: Snapshot) {
  const order = [...s.players].sort((a, b) => a.toPar.reduce((x, y) => x + y) - b.toPar.reduce((x, y) => x + y));
  const first = order.findIndex((p) => p.id === s.winnerId);
  if (first > 0) order.unshift(...order.splice(first, 1));
  const sum = (p: Snapshot["players"][number]) => p.toPar.reduce((a, b) => a + b, 0);
  const alive = order.filter((p) => p.status === "active");
  const place = (p: Snapshot["players"][number]) => p.id === s.winnerId ? 1 : Math.max(s.winnerId && sum(p) === sum(alive[0]) ? 2 : 1, 1 + alive.filter((q) => sum(q) < sum(p)).length);
  return { events: [{ id: s.eventId, name: "Masters Tournament", date: "2026-04-09", status: { type: { description: s.phase === "final" ? "Final" : "In Progress" } },
    competitions: [{ competitors: order.map((p, i) => ({
      id: p.id, order: i + 1, sortOrder: i + 1, athlete: { displayName: p.name },
      score: formatToPar(p.toPar.reduce((a, b) => a + b, 0)),
      status: { type: { description: p.status === "wd" ? "Withdrawn" : p.status === "cut" ? "Cut" : "Active" }, ...(s.phase === "final" && p.status === "active" ? { position: { id: String(place(p)) } } : {}), period: p.thru.reduce((m, t, k) => (t ? k + 1 : m), 0), thru: p.thru.filter(Boolean).at(-1) ?? 0 },
      linescores: p.thru.flatMap((t, r) => t ? [{ period: r + 1, value: PAR + p.toPar[r], displayValue: formatToPar(p.toPar[r]),
        linescores: Array.from({ length: t }, (_, h) => ({ period: h + 1, value: strokesAt(p.holes[r], h) })) }] : []),
    })) }] }] };
}
export const legacyScores = (s: Snapshot): { name: string; points: number; rank: number; payout: number }[] =>
  vm.runInContext("run", ctx)(JSON.parse(JSON.stringify(toEspn(s)))).s.map((e: any) => ({ name: e.name, points: e.totalPoints, rank: e.rank, payout: e.payout }));
