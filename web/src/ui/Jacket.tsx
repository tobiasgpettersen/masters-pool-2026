import { useMemo, useState } from "react";
import { crystal, DAYS, pairings, reigns, roundsDone, type Duel, type History } from "../shared/fun";
import type { SeasonData } from "../shared/types";
import { plural, signed, type Model } from "./model";
import { standing } from "./Course";
import { Slat } from "./parts";
import jacket from "./art/jacket.svg";
import vase from "./art/vase.svg";

const list = (names: string[]) => names.length > 3 ? `${names[0]} and ${names.length - 1} others` : names.length > 1 ? `${names.slice(0, -1).join(", ")} and ${names.at(-1)}` : names[0] ?? "";

export function DuelRow({ d, model, mine, onEntry }: { d: Duel; model: Model; mine: Set<string>; onEntry: (id: string) => void }) {
  const side = (e: Duel["a"] | null, gain: number, up: boolean) => e
    ? <button className={`${up ? "up" : ""} ${mine.has(e.entry.id) ? "mine" : ""}`} onClick={() => onEntry(e.entry.id)}><span>{e.entry.name}</span><Slat value={signed(gain)} /></button>
    : <p>Plays alone, with a marker</p>;
  return <li className="duel" aria-label={model.field.complete ? "Final" : undefined}><span className="duel-no">{d.b ? `${d.place} v ${d.place + 1}` : d.place}</span>{side(d.a, d.gainA, !!d.b && d.gainA > d.gainB)}{side(d.b, d.gainB, d.gainB > d.gainA)}</li>;
}

export function JacketView({ model, data, past, following, onEntry }: { model: Model; data: SeasonData; past: History | null; following: string[]; onEntry: (id: string) => void }) {
  const [all, setAll] = useState(false);
  const f = model.field, done = roundsDone(f);
  const mine = useMemo(() => new Set(following), [following]);
  const duels = useMemo(() => pairings(model.snap, f, model.pool, data.entries), [model, data, f]);
  const leaders = model.pool.filter((e) => e.rank === 1);
  const spells = useMemo(() => reigns(past?.leaders ?? []), [past]);
  const wearers = useMemo(() => {
    const t = new Map<string, number>();
    for (const s of spells) if (s.id) t.set(s.id, (t.get(s.id) ?? 0) + s.holes);
    const top = [...t].sort((a, b) => b[1] - a[1]).slice(0, 4);
    const now = leaders.length === 1 ? leaders[0].entry.id : null;
    if (now && t.has(now) && !top.some(([id]) => id === now)) top[top.length - 1] = [now, t.get(now)!];
    return top;
  }, [spells, leaders[0]?.entry.id, leaders.length]); // eslint-disable-line react-hooks/exhaustive-deps
  const shade = new Map(wearers.map(([id], i) => [id, `w${i}`]));
  if (!f.round) return <section><header><h2>The jacket</h2></header><p className="hint">Whoever leads the pool wears it. The first one is handed out when play starts.</p></section>;
  const own = duels?.filter((d) => mine.has(d.a.entry.id) || (d.b && mine.has(d.b.entry.id))) ?? [];
  const rest = duels?.filter((d) => !own.includes(d)) ?? [];
  return (
    <>
      <section className="jacket">
        <div className="jacket-top">
          <h2>{leaders.length === 1 ? `${leaders[0].entry.name} ${f.complete ? "won" : "has"} the jacket` : `${list(leaders.map((e) => e.entry.name))} share the jacket`}</h2>
          <img src={jacket} alt="" />
        </div>
        {spells.length > 0 && <div className="jacket-log">
          <p>The lead changed {plural(Math.max(0, spells.length - 1), "time")}. Each block is who was in front, hole by hole. Striped blocks were ties.</p>
          <div className="reigns" role="img" aria-label={wearers.map(([id, n]) => `${model.byId.get(id)?.entry.name} led for ${plural(n, "hole")}`).join(". ")}>
            {spells.map((s) => <i key={s.from} className={s.id ? shade.get(s.id) ?? "" : "shared"} style={{ flexGrow: s.holes }} />)}
          </div>
          <div className="reign-days" aria-hidden>{DAYS.slice(0, Math.ceil((past?.holes ?? 0) / 18)).map((d, i, a) => <span key={d} style={{ flexGrow: i === a.length - 1 ? (past!.holes - 1) % 18 + 1 : 18 }}>{d.slice(0, 3)}</span>)}</div>
          <ol>{wearers.map(([id, n]) => { const e = model.byId.get(id)!; return <li key={id}><button onClick={() => onEntry(id)}><i className={shade.get(id)} aria-hidden /><b>{e.entry.name}</b><span>{plural(n, "hole")} in front</span><span>{f.complete ? "finished" : "now"} {standing(e)}</span></button></li>; })}</ol>
          <p className="note">Counted as if every golfer played each hole together.</p>
        </div>}
      </section>
      <section>
        <header><h2>Crystal</h2></header>
        <p className="quiet lede">The best entry each day wins a vase, on points from that round's holes.</p>
        <ul className="crystal">{DAYS.map((d, i) => { const won = i < done ? crystal(model.pool, i + 1) : null; return (
          <li key={d} className={won ? "" : "empty"}><img src={vase} alt="" /><b>{won ? list(won.winners.map((e) => e.entry.name)) : i + 1 === f.round ? "Being played for" : "Not yet won"}</b><span>{d}{won ? `, ${signed(won.points)}` : ""}</span></li>); })}</ul>
      </section>
      <section>
        <header><h2>Sunday pairings</h2></header>
        {!duels ? <p className="hint">When round three ends, first place is paired with second, third with fourth, and so on. Each pair then plays the last round for bragging rights.</p> : <>
          <p className="quiet lede">Paired by place after three rounds. Most points on Sunday wins the match{f.complete ? "" : ", so far"}.</p>
          <ol className="duels">{[...own, ...rest.slice(0, all ? undefined : 8)].map((d) => <DuelRow key={d.place} d={d} model={model} mine={mine} onEntry={onEntry} />)}</ol>
          {!all && rest.length > 8 && <button className="btn wide" onClick={() => setAll(true)}>Show all {duels.length} pairings</button>}
        </>}
      </section>
    </>
  );
}
