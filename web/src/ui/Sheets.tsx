import { useState } from "react";
import { nameKey } from "../shared/names";
import { roundsDone } from "../shared/fun";
import type { SimResult } from "../shared/simulate";
import type { SeasonData } from "../shared/types";
import type { ScoredEntry, ScoredPick } from "../shared/engine";
import { golferStatus, money, par, percent, place, plural, signed, type Model } from "./model";
import { Scorecard, Sheet, Slat, tone } from "./parts";

function PickRow({ p, model, live }: { p: ScoredPick; model: Model; live: boolean }) {
  const [open, setOpen] = useState(false);
  const g = p.golfer;
  const notes = [
    ...p.rounds.map((v, r) => (g && (g.player.thru[r] > 0 || g.penalty[r]) ? `R${r + 1} ${signed(v)}${g.penalty[r] ? " (worst of day)" : ""}` : "")).filter(Boolean),
    p.leader ? `Round leader ${signed(p.leader)}` : "", p.finish ? `Finish ${live ? "if it ended now " : ""}${signed(p.finish)}` : "",
  ].filter(Boolean);
  return (
    <li className={g && !g.active ? "out" : ""}>
      <button className="pick" aria-expanded={open} onClick={() => setOpen(!open)}>
        <span className="pick-name">{p.name}{p.bonus && <em>Bonus pick</em>}</span>
        <span className={g ? tone(g.total) : ""}>{g ? par(g.total) : ""}</span>
        <span className="quiet">{g ? golferStatus(g, model.field.round) : "Not in field"}</span>
        <Slat value={signed(p.total)} />
      </button>
      <p className="notes">{notes.join(", ") || "No points yet"}</p>
      {open && g && <Scorecard g={g} />}
    </li>
  );
}

export function RootFor({ id, odds, model }: { id: string; odds: SimResult | null; model: Model }) {
  const list = odds?.swings[id] ?? [];
  if (!list.length) return null;
  const e = model.byId.get(id)!;
  const own = new Set(e.picks.map((p) => nameKey(p.name)));
  const golfer = new Map(model.golfers.map((g) => [g.player.id, g]));
  const row = (x: { playerId: string; money: number }) => {
    const g = golfer.get(x.playerId);
    return g && <li key={x.playerId}><span>{g.player.name}{own.has(g.key) && <em>Yours</em>}</span><strong>{Math.round(Math.abs(x.money) * 100)}%</strong></li>;
  };
  const up = list.filter((x) => x.money > 0).slice(0, 5), down = list.filter((x) => x.money < 0).slice(0, 5);
  return (
    <section className="rooting">
      <h3>Who to root for</h3>
      <p className="quiet">How much {e.entry.name}'s chance of cashing moves between a good and a bad finish by each golfer.</p>
      <div className="two">{up.length > 0 && <div><h4>Root for</h4><ol>{up.map(row)}</ol></div>}{down.length > 0 && <div><h4>Root against</h4><ol>{down.map(row)}</ol></div>}</div>
    </section>
  );
}

function Versus({ a, b }: { a: ScoredEntry; b: ScoredEntry }) {
  const key = (p: ScoredPick) => nameKey(p.name);
  const A = new Set(a.picks.map(key)), B = new Set(b.picks.map(key));
  const onlyA = a.picks.filter((p) => !B.has(key(p))), onlyB = b.picks.filter((p) => !A.has(key(p)));
  const gap = a.points - b.points;
  const col = (name: string, l: ScoredPick[]) => <div><h4>{name}</h4><ol>{l.map((p) => <li key={p.name}><span>{p.name}</span><strong>{signed(p.total)}</strong></li>)}</ol></div>;
  return (
    <section className="rooting">
      <h3>{a.entry.name} against {b.entry.name}</h3>
      <p className="quiet">{gap === 0 ? "Level on points." : `${gap > 0 ? a.entry.name : b.entry.name} leads by ${plural(Math.abs(gap), "point")}.`} {5 - onlyA.length > 0 ? `${plural(5 - onlyA.length, "shared golfer")} left out.` : "No golfers in common."}</p>
      <div className="two">{col(a.entry.name, onlyA)}{col(b.entry.name, onlyB)}</div>
    </section>
  );
}

export function EntrySheet({ e, model, odds, following, toggle, onClose, onStory }: { e: ScoredEntry; model: Model; odds: SimResult | null; following: string[]; toggle: (id: string) => void; onClose: () => void; onStory: (kind: "recap" | "bouquet") => void }) {
  const o = odds?.odds[e.entry.id];
  const on = following.includes(e.entry.id);
  const rivals = following.filter((x) => x !== e.entry.id).map((x) => model.byId.get(x)).filter((x) => !!x);
  const [vs, setVs] = useState(rivals[0]?.entry.id ?? "");
  const rival = rivals.find((x) => x.entry.id === vs);
  const final = model.field.complete;
  return (
    <Sheet title={e.entry.name} onClose={onClose}>
      <div className="facts">
        <div><strong>{place(e.rank, e.tied)}</strong><span>of {model.pool.length}</span></div>
        <div><strong>{signed(e.points)}</strong><span>points</span></div>
        <div><strong>{money(e.payout)}</strong><span>{final ? "won" : "if it ended now"}</span></div>
        {o && !final && <div><strong>{percent(o.money)}</strong><span>chance of cashing</span></div>}
        {o && !final && <div><strong>{percent(o.win)}</strong><span>chance of winning</span></div>}
      </div>
      <p className="quiet">Predicted winning score: {e.entry.winning}{model.field.winningStrokes ? `. Actual: ${model.field.winningStrokes}` : ""}</p>
      <button className={on ? "btn" : "btn primary"} aria-pressed={on} onClick={() => toggle(e.entry.id)}>{on ? "Following" : "Follow"}</button>{" "}
      {roundsDone(model.field) > 0 && <button className="btn" onClick={() => onStory("recap")}>Recap</button>}{" "}
      <button className="btn" onClick={() => onStory("bouquet")}>Bouquet</button>
      <ul className="picks">{e.picks.map((p) => <PickRow key={p.name} p={p} model={model} live={!final} />)}</ul>
      {final && !!e.entry.sheet && <p className="quiet">The total includes {signed(e.entry.sheet)} to match the official results.</p>}
      <RootFor id={e.entry.id} odds={odds} model={model} />
      {rivals.length > 1 && <label className="field">Compare with <select value={vs} onChange={(x) => setVs(x.target.value)}>{rivals.map((x) => <option key={x.entry.id} value={x.entry.id}>{x.entry.name}</option>)}</select></label>}
      {rival && <Versus a={e} b={rival} />}
    </Sheet>
  );
}

export function GolferSheet({ gkey, model, data, odds, following, onEntry, onClose }: { gkey: string; model: Model; data: SeasonData; odds: SimResult | null; following: string[]; onEntry: (id: string) => void; onClose: () => void }) {
  const g = model.field.golfers.get(gkey);
  const [all, setAll] = useState(false);
  if (!g) return null;
  const owners = model.owners.get(gkey) ?? [];
  const mine = new Set(following);
  const sorted = [...owners].sort((a, b) => Number(mine.has(b.entry.entry.id)) - Number(mine.has(a.entry.entry.id)) || a.entry.rank - b.entry.rank);
  const salary = Object.entries(data.salaries).find(([n]) => nameKey(n) === gkey)?.[1];
  const win = odds?.champion[g.player.id] ?? 0;
  return (
    <Sheet title={g.player.name} onClose={onClose}>
      <div className="facts">
        <div><strong>{g.position ? place(g.position, g.tied) : g.outReason ?? ""}</strong><span>{golferStatus(g, model.field.round)}</span></div>
        <div><strong className={tone(g.total)}>{par(g.total)}</strong><span>to par</span></div>
        <div><strong>{signed(g.rounds.reduce((a, b) => a + b, 0) + g.finish + g.leader)}</strong><span>pool points</span></div>
        <div><strong>{Math.round((owners.length / data.entries.length) * 100)}%</strong><span>picked him</span></div>
        {!model.field.complete && g.active && <div><strong>{percent(win)}</strong><span>to win</span></div>}
        {!!salary && <div><strong>{salary}</strong><span>salary</span></div>}
      </div>
      <Scorecard g={g} />
      <h3>{owners.length ? plural(owners.length, "entry has", "entries have") + " him" : "Nobody picked him"}</h3>
      <ol className="owners">{(all ? sorted : sorted.slice(0, 12)).map(({ entry: e }) => <li key={e.entry.id} className={mine.has(e.entry.id) ? "mine" : ""}><button onClick={() => onEntry(e.entry.id)}><span>{place(e.rank, e.tied)}</span><span>{e.entry.name}</span><strong>{signed(e.points)}</strong></button></li>)}</ol>
      {!all && sorted.length > 12 && <button className="btn" onClick={() => setAll(true)}>Show all {sorted.length}</button>}
    </Sheet>
  );
}
