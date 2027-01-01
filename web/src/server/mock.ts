// A made-up tournament for tests and `npm run mock`. Never used by the deployed site.
import { BLANK, HOLE_PARS } from "../shared/course.js";
import { rewind } from "../shared/engine.js";
import { clockHoles, DAY_MINUTES } from "../shared/replay.js";
import type { Player, Snapshot } from "../shared/types.js";
import type { Source } from "./source.js";

export function rng(seed: number) {
  return () => { seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

export function fakeTournament(names: string[], seed = 7, wdAfterR1: string[] = []): Snapshot {
  const rand = rng(seed);
  const players: Player[] = names.map((name, n) => {
    const skill = (n / names.length) * 0.14;
    const holes = [0, 1, 2, 3].map(() => HOLE_PARS.map((par) => {
      const x = rand() + skill;
      return (par + (x < 0.01 ? -2 : x < 0.2 ? -1 : x < 0.84 ? 0 : x < 1.06 ? 1 : 2)).toString(36);
    }).join(""));
    const toPar = holes.map((r) => [...r].reduce((t, c, h) => t + parseInt(c, 36) - HOLE_PARS[h], 0));
    return { id: String(1000 + n), name, status: "active", holes: holes as Player["holes"], toPar: toPar as Player["toPar"], thru: [18, 18, 18, 18] };
  });
  const line = players.map((p) => p.toPar[0] + p.toPar[1]).sort((a, b) => a - b)[Math.min(49, players.length - 1)];
  for (const p of players) {
    const wd = wdAfterR1.includes(p.name);
    if (!wd && p.toPar[0] + p.toPar[1] <= line) continue;
    p.status = wd ? "wd" : "cut";
    for (let r = wd ? 1 : 2; r < 4; r++) { p.holes[r] = BLANK; p.toPar[r] = 0; p.thru[r] = 0; }
  }
  const low = [...players].filter((p) => p.status === "active").sort((a, b) => a.toPar.reduce((x, y) => x + y) - b.toPar.reduce((x, y) => x + y))[0];
  return { eventId: "mock", eventName: "Simulated tournament", phase: "final", source: "Simulation", winnerId: low?.id, players };
}

/** Plays the fake tournament in real time, `speed` tournament minutes per second. */
export function mockSource(full: Snapshot, startMinute: number, speed: number): Source {
  const t0 = Date.now();
  return { async read() {
    const minute = Math.min(DAY_MINUTES * 4, startMinute + ((Date.now() - t0) / 1000) * speed);
    return rewind(full, HOLE_PARS, clockHoles(full, minute));
  } };
}
