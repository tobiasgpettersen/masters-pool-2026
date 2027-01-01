import { strokesAt } from "./course.js";
import type { HoleEvent, Player, Snapshot } from "./types.js";

const same = (a: Player, b: Player) =>
  a.status === b.status && a.tee === b.tee && a.name === b.name &&
  a.holes.join() === b.holes.join() && a.thru.join() === b.thru.join() && a.toPar.join() === b.toPar.join();

export function diff(prev: Snapshot, next: Snapshot, at: number): { players: Player[]; events: HoleEvent[]; changed: boolean } {
  const before = new Map(prev.players.map((p) => [p.id, p]));
  const players = next.players.filter((p) => { const o = before.get(p.id); return !o || !same(o, p); });
  const events: HoleEvent[] = [];
  for (const p of players) {
    const old = before.get(p.id);
    if (!old) continue;
    for (let r = 0; r < 4; r++) for (let h = 0; h < 18; h++) {
      const strokes = strokesAt(p.holes[r], h);
      if (strokes !== null && strokesAt(old.holes[r], h) === null) events.push({ at, playerId: p.id, round: r + 1, hole: h + 1, strokes });
    }
  }
  const meta = prev.phase !== next.phase || prev.winnerId !== next.winnerId || prev.source !== next.source || prev.eventId !== next.eventId;
  return { players, events, changed: meta || players.length > 0 || prev.players.length !== next.players.length };
}

export function applyPlayers(snap: Snapshot, meta: Omit<Snapshot, "players">, players: Player[]): Snapshot {
  const patch = new Map(players.map((p) => [p.id, p]));
  const merged = snap.players.map((p) => { const n = patch.get(p.id); patch.delete(p.id); return n ?? p; });
  return { ...meta, players: [...merged, ...patch.values()] };
}
