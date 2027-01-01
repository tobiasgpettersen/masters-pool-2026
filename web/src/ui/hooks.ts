import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { HOLE_PARS } from "../shared/course";
import { rewind } from "../shared/engine";
import { daylight } from "../shared/light";
import type { History } from "../shared/fun";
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

export interface Replay { minute: number; playing: boolean; speed: number; snapshot: Snapshot | null; events: HoleEvent[]; /** Scores still being cheered. Pausing holds them. */ ringing: HoleEvent[]; error: boolean; seek(m: number): void; setPlaying(p: boolean): void; setSpeed(s: number): void }
export const REPLAY_END = DAY_MINUTES * 4;
const HOLE_MINUTES = 14;

/** Replayed events carry no time (at: 0), since the real one is not known. */
export function useReplay(year: number, enabled: boolean): Replay {
  const [full, setFull] = useState<Snapshot | null>(null);
  const [error, setError] = useState(false);
  const [minute, setMinute] = useState(REPLAY_END);
  const [playing, setPlaying] = useState(false);
  const [speed, setSpeed] = useState(4);
  const [log, setLog] = useState<{ e: HoleEvent; at: number }[]>([]); // at: the replay minute it was shown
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
    if (snapshot && last.current && playing) { const e = diff(last.current, snapshot, 0).events; if (e.length) setLog((w) => [...w, ...e.map((x) => ({ e: x, at: minute }))].slice(-200)); }
    last.current = snapshot;
  }, [snapshot, playing]); // eslint-disable-line react-hooks/exhaustive-deps
  const events = useMemo(() => log.map((x) => x.e), [log]);
  // About four seconds of playback, measured on the replay's clock so a pause freezes it.
  const ringing = useMemo(() => (minute >= REPLAY_END ? [] : log.filter((x) => minute - x.at < speed * 4).map((x) => x.e)), [log, minute, speed]);
  return { minute, playing, speed, snapshot, events, ringing, error, setPlaying, setSpeed, seek: (m) => {
    // Jumping somewhere shows the holes that had just finished there.
    const there = full && m > 0 && m < REPLAY_END ? diff(rewind(full, HOLE_PARS, clockHoles(full, Math.max(0, m - HOLE_MINUTES))), rewind(full, HOLE_PARS, clockHoles(full, m)), 0).events : [];
    last.current = null; setLog(there.map((e) => ({ e, at: m }))); setMinute(m);
  } };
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

/** Leaders and ranks hole by hole, from a background thread. Null until the first answer. */
export function useHistory(snap: Snapshot, data: SeasonData, ids: string[], enabled: boolean): History | null {
  const [result, setResult] = useState<History | null>(null);
  const state = useRef<{ w: Worker | null; busy: boolean; next: object | null; id: number }>({ w: null, busy: false, next: null, id: 0 });
  const key = ids.join();
  useEffect(() => {
    if (!enabled) return;
    const s = state.current;
    const w = (s.w = new Worker(new URL("./story.worker.ts", import.meta.url), { type: "module" }));
    w.onmessage = (e) => {
      s.busy = false;
      if (e.data.id === s.id) setResult(e.data.result);
      if (s.next) { s.busy = true; w.postMessage(s.next); s.next = null; }
    };
    return () => { w.terminate(); s.w = null; s.busy = false; s.next = null; };
  }, [enabled]);
  useEffect(() => {
    const s = state.current;
    if (!enabled || !s.w) return;
    const job = { id: ++s.id, snap, entries: data.entries, ids: key ? key.split(",") : [] };
    if (s.busy) s.next = job; else { s.busy = true; s.w.postMessage(job); }
  }, [snap, data, key, enabled]);
  return result;
}

/** Tints the page with the light at Augusta. Dark mode keeps its own page color. */
export function useDaylight(hour: number) {
  const dark = useMedia("(prefers-color-scheme: dark)");
  const { page, sky } = daylight(hour);
  useEffect(() => {
    const s = document.documentElement.style;
    s.setProperty("--sky", sky);
    if (dark) s.removeProperty("--page"); else s.setProperty("--page", page);
    return () => { s.removeProperty("--sky"); s.removeProperty("--page"); };
  }, [page, sky, dark]);
}
