import { afterEach, beforeEach, expect, it, vi } from "vitest";
import data from "../src/data/2026.json";
import { HOLE_PARS } from "../src/shared/course";
import { applyPlayers } from "../src/shared/diff";
import { rewind } from "../src/shared/engine";
import { clockHoles } from "../src/shared/replay";
import { SEASONS } from "../src/shared/seasons";
import type { Message, Snapshot } from "../src/shared/types";
import { Hub } from "../src/server/hub";
import { fakeTournament } from "../src/server/mock";
import { upstream } from "../src/server/source";
import { toEspn } from "./legacy";

const full = fakeTournament(Object.keys(data.salaries), 9);
const at = (m: number) => rewind(full, HOLE_PARS, clockHoles(full, m));
beforeEach(() => { vi.useFakeTimers(); });
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

it("many viewers share one poller, end in step, and it stops when they leave", async () => {
  let minute = 300, reads = 0;
  const hub = new Hub({ read: async () => { reads++; return at((minute += 5)); } });
  const states: (Snapshot | null)[] = [null, null, null];
  const join = (i: number) => hub.join((m: Message) => {
    if (m.type === "snapshot") states[i] = m.snapshot;
    if (m.type === "delta") states[i] = applyPlayers(states[i]!, m.meta, m.players);
  });
  const leave = [join(0), join(1)];
  await vi.advanceTimersByTimeAsync(7_000);
  leave.push(join(2)); // arrives late
  await vi.advanceTimersByTimeAsync(9_000);
  expect(reads).toBe(6);
  for (const s of states) expect(s).toEqual(at(minute));
  leave.forEach((f) => f());
  await vi.advanceTimersByTimeAsync(60_000);
  expect(reads).toBe(6);
});

it("takes the feed that is ahead, and survives either one failing", async () => {
  const masters = (s: Snapshot) => ({ data: { player: s.players.map((p) => ({ id: p.id, full_name: p.name, ...Object.fromEntries(p.holes.map((h, i) => [`round${i + 1}`, { scores: [...h].map((c) => (c === "." ? null : parseInt(c, 36))) }])) })) } });
  let espn: Snapshot | null = at(400), official: Snapshot | null = at(415);
  vi.stubGlobal("fetch", async (url: string) => {
    const s = url.includes("masters.com") ? official : espn;
    return s ? Response.json(url.includes("masters.com") ? masters(s) : toEspn({ ...s, eventId: "401811941" })) : new Response("", { status: 500 });
  });
  const src = upstream(SEASONS[2026]);
  const first = await src.read();
  expect(first.source).toBe("Masters.com");
  espn = at(430);
  const second = await src.read();
  expect(second.source).toBe("ESPN");
  expect(second.players.map((p) => p.id).sort()).toEqual(first.players.map((p) => p.id).sort());
  espn = null;
  expect((await src.read()).source).toBe("Masters.com");
  official = null;
  await expect(src.read()).rejects.toThrow();
  espn = official = full; // ESPN has named a champion
  await vi.advanceTimersByTimeAsync(31_000);
  expect((await src.read()).winnerId).toBeTruthy();
});

it("gives a returning viewer the scores even when nothing changed while the room was empty", async () => {
  const hub = new Hub({ read: async () => at(300) });
  const first: string[] = [], second: string[] = [];
  const leave = hub.join((m) => first.push(m.type));
  await vi.advanceTimersByTimeAsync(4_000);
  leave();
  await vi.advanceTimersByTimeAsync(121_000);
  hub.join((m) => second.push(m.type))
  await vi.advanceTimersByTimeAsync(4_000);
  expect(first).toEqual(["snapshot", "tick"]);
  expect(second).toEqual(["snapshot", "tick"]);
});
