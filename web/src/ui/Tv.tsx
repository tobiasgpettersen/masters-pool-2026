import { useEffect, useMemo, type ReactNode } from "react";
import type { HoleEvent } from "../shared/types";
import { CourseMap, leaderWalkers, RoarLine, RoarWord, useRoars } from "./Course";
import { money, place, signed, type Model } from "./model";
import { Slat } from "./parts";
import jacket from "./art/jacket.svg";

const NOBODY = new Map<string, boolean>();
/** A full-screen view for a TV: nothing to tap, and it keeps the screen awake. */
export function Tv({ title, model, events, ringing, bar }: { title: string; model: Model; events: HoleEvent[]; ringing: HoleEvent[] | null; bar: ReactNode }) {
  const { fresh, top } = useRoars(model, events, NOBODY, ringing);
  const walkers = useMemo(() => leaderWalkers(model, fresh, 6), [model, fresh]);
  useEffect(() => {
    let lock: { release(): Promise<void> } | undefined, gone = false;
    const ask = () => { if (!document.hidden) void navigator.wakeLock?.request("screen").then((l) => { if (gone) void l.release(); else lock = l; }).catch(() => {}); };
    ask(); document.addEventListener("visibilitychange", ask);
    return () => { gone = true; document.removeEventListener("visibilitychange", ask); void lock?.release(); };
  }, []);
  const f = model.field, leaders = model.pool.filter((e) => e.rank === 1);
  return (
    <main className="tv">
      <div className="tv-map"><CourseMap wide walkers={walkers} rings={fresh} /><div className="tv-bar"><b>{title}</b>{bar}</div></div>
      <div className="tv-side">
        <div className="tv-roar">{top ? <><RoarWord h={top} big /><RoarLine h={top} /></> : <><strong className="roar-word tv-quiet">{f.complete ? "Final" : f.round ? `Round ${f.round}` : "Soon"}</strong><p className="roar-line"><span>{f.complete ? "That is the week." : "Roars land here as they happen."}</span></p></>}</div>
        <h2><img src={jacket} alt="" />{leaders.length === 1 ? `${leaders[0].entry.name} ${f.complete ? "won" : "has"} the jacket` : `${leaders.length} entries share the jacket`}</h2>
        <ol>{model.pool.slice(0, 7).map((e) => <li key={e.entry.id}><span>{place(e.rank, e.tied)}</span><b>{e.entry.name}</b><span className="tv-pay">{money(e.payout)}</span><Slat value={signed(e.points)} /></li>)}</ol>
      </div>
    </main>
  );
}
