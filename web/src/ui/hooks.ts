import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { HOLE_PARS } from "../shared/course";
import { rewind } from "../shared/engine";
import { clockHoles, DAY_MINUTES } from "../shared/replay";
import { diff } from "../shared/diff";
import type { SimResult } from "../shared/simulate";
import type { HoleEvent, Message, SeasonData, Snapshot } from "../shared/types";

/** Odds from a background thread. Keeps the last answer on screen while the next one is worked out. */
export function useOdds(snap: Snapshot | null, data: SeasonData | null, mine: string[]): SimResult | null {
  const [result, setResult] = useState<SimResult | null>(null);
  const state = useRef<{ w: Worker | null; busy: boolean; next: object | null; id: number }>({ w: null, busy: false, next: null, id: 0 });
  useEffect(() => {
    const s = state.current;
    const w = (s.w = new Worker(new URL("./sim.worker.ts", import.meta.url), { type: "module" }));
    w.onmessage = (e) => {
      s.busy = false;
      if (e.data.id === s.id) setResult(e.data.result);
      if (s.next) { s.busy = true; w.postMessage(s.next); s.next = null; }
    };
    return () => { w.terminate(); s.w = null; s.busy = false; };
  }, []);
  const key = mine.join();
  useEffect(() => {
    const s = state.current;
    if (!snap || !data || !s.w) return;
    const t = setTimeout(() => {
      const job = { id: ++s.id, snap, entries: data.entries, salaries: data.salaries, bonus: data.bonusPlayers, mine: key ? key.split(",") : [] };
      if (s.busy) s.next = job; else { s.busy = true; s.w?.postMessage(job); }
    }, 400);
    return () => clearTimeout(t);
  }, [snap, data, key]);
  return result;
}

/** Entries you follow, kept on this device. A shared link (#follow=a,b) adds to them. */
export function useFollowing(year: number, data: SeasonData | null) {
  const store = `pool-following-${year}`;
  const [ids, setIds] = useState<string[]>(() => {
    try { const v = JSON.parse(localStorage.getItem(store) ?? "[]"); return Array.isArray(v) ? v.filter((x) => typeof x === "string") : []; } catch { return []; }
  });
  const save = useCallback((next: string[]) => { setIds(next); try { localStorage.setItem(store, JSON.stringify(next)); } catch { /* private mode */ } }, [store]);
  useEffect(() => {
    const m = /follow=([\w,]+)/.exec(location.hash);
    if (!m || !data) return;
    const known = new Set(data.entries.map((e) => e.id));
    save([...new Set([...ids, ...m[1].split(",").filter((x) => known.has(x))])]);
    history.replaceState(null, "", location.pathname + location.search);
  }, [data]); // eslint-disable-line react-hooks/exhaustive-deps
  const toggle = useCallback((id: string) => save(ids.includes(id) ? ids.filter((x) => x !== id) : [...ids, id]), [ids, save]);
  return { ids, toggle };
}

export interface Replay { minute: number; playing: boolean; speed: number; snapshot: Snapshot | null; events: HoleEvent[]; error: boolean; seek(m: number): void; setPlaying(p: boolean): void; setSpeed(s: number): void }
export const REPLAY_END = DAY_MINUTES * 4;

export function useReplay(year: number, enabled: boolean): Replay {
  const [full, setFull] = useState<Snapshot | null>(null);
  const [error, setError] = useState(false);
  const [minute, setMinute] = useState(REPLAY_END);
  const [playing, setPlaying] = useState(false);
  const [speed, setSpeed] = useState(4);
  const [events, setEvents] = useState<HoleEvent[]>([]);
  const last = useRef<Snapshot | null>(null);
  useEffect(() => {
    if (!enabled) return;
    const get = (url: string) => fetch(url).then((r) => { if (!r.ok) throw new Error(String(r.status)); return r.json(); });
    get(`/api/snapshot?season=${year}`).then((m: Message) => { if (m.type === "snapshot") setFull(m.snapshot); }).catch(() => setError(true));
  }, [year, enabled]);
  useEffect(() => {
    if (!playing) return;
    const t = setInterval(() => setMinute((m) => { const n = Math.min(REPLAY_END, m + speed); if (n >= REPLAY_END) setPlaying(false); return n; }), 1000);
    return () => clearInterval(t);
  }, [playing, speed]);
  const snapshot = useMemo(() => (full ? (minute >= REPLAY_END ? full : rewind(full, HOLE_PARS, clockHoles(full, minute))) : null), [full, minute]);
  useEffect(() => {
    if (snapshot && last.current && playing) { const e = diff(last.current, snapshot, Date.now()).events; if (e.length) setEvents((w) => [...w, ...e].slice(-200)); }
    last.current = snapshot;
  }, [snapshot, playing]);
  return { minute, playing, speed, snapshot, events, error, setPlaying, setSpeed, seek: (m) => { setEvents([]); setMinute(m); } };
}

export function useMedia(q: string): boolean {
  const [on, set] = useState(() => matchMedia(q).matches);
  useEffect(() => { const m = matchMedia(q); const f = () => set(m.matches); m.addEventListener("change", f); return () => m.removeEventListener("change", f); }, [q]);
  return on;
}
export function useNow(ms: number): number {
  const [n, set] = useState(Date.now);
  useEffect(() => { const t = setInterval(() => set(Date.now()), ms); return () => clearInterval(t); }, [ms]);
  return n;
}
