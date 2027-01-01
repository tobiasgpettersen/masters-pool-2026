import { useMemo, useRef, useState, type ReactNode } from "react";
import { HOLE_NAMES } from "../shared/course";
import { bonusSwing, holeNow, inAmenCorner, roar, type Roar } from "../shared/fun";
import { nameKey } from "../shared/names";
import type { ScoredEntry } from "../shared/engine";
import type { HoleEvent, SeasonData } from "../shared/types";
import { useNow } from "./hooks";
import { golferStatus, money, par, plural, scoreWord, signed, surname, type Model } from "./model";
import { Slat, tone } from "./parts";
import { TALL, WIDE } from "./art/positions";
import tallMap from "./art/map.svg";
import wideMap from "./art/map-wide.svg";

export const ordinal = (n: number) => n + (n % 100 > 10 && n % 100 < 14 ? "th" : ["th", "st", "nd", "rd"][n % 10] ?? "th");
export const standing = (e: ScoredEntry) => (e.tied ? "T" : "") + ordinal(e.rank);
const eventKey = (e: HoleEvent) => `${e.playerId}-${e.round}-${e.hole}-${e.strokes}`;

export interface Heard extends Roar { name: string; gkey: string; mine: boolean; key: string }
/** How long a roar rings while watching live, in ms. */
const RING = 15_000;
/** Turns scores into roars. `ringing` is the replay's own list of recent scores, or null when live. `own` maps your golfers to whether they are the bonus pick. `fresh` are still ringing around the course; `top` is the one to put in words. */
export function useRoars(model: Model, events: HoleEvent[], own: Map<string, boolean>, ringing: HoleEvent[] | null): { fresh: Heard[]; top: Heard | null } {
  const now = useNow(1000);
  const arrived = useRef(new Map<string, number>()), opened = useRef(false);
  const heard = useMemo(() => {
    const golfer = new Map(model.golfers.map((g) => [g.player.id, g]));
    return events.flatMap((e): Heard[] => {
      const g = golfer.get(e.playerId);
      if (!g) return [];
      const bonus = bonusSwing(g.player.holes[e.round - 1], e) !== 0;
      const r = roar(e, (model.owners.get(g.key) ?? []).filter((o) => bonus || !o.bonus).length, model.pool.length);
      return r.under === 0 || (!r.owners && e.strokes !== 1) ? [] : [{ ...r, name: g.player.name, gkey: g.key, mine: own.has(g.key) && (bonus || !own.get(g.key)), key: eventKey(e) }];
    });
  }, [model, events, own]);
  // Time by when this screen first saw the score, since phone clocks differ from the server's.
  const live = new Set(heard.map((h) => h.key));
  for (const k of arrived.current.keys()) if (!live.has(k)) arrived.current.delete(k);
  const first = !opened.current;
  opened.current = true;
  for (const h of heard) if (!arrived.current.has(h.key)) arrived.current.set(h.key, first ? Math.min(Date.now(), h.event.at) : Date.now());
  const fresh = heard.filter((h) => (ringing ? ringing.includes(h.event) : now - arrived.current.get(h.key)! < RING));
  const weight = (h: Heard) => (h.mine && h.under > 0 ? 10 : h.under > 0 && h.loud >= 0.34 ? 5 : h.mine ? 3 : h.under > 0 ? 1 : 0) + h.loud;
  const top = fresh.length ? fresh.reduce((a, b) => (weight(b) > weight(a) ? b : a)) : heard.filter((h) => h.under > 0 || h.mine).at(-1) ?? null;
  return { fresh, top };
}

export function RoarWord({ h, big = false }: { h: Heard; big?: boolean }) {
  const q = h.under > 0 ? h.loud : 0;
  return <strong key={h.key} className={`roar-word ${h.under > 0 ? "" : "groan"}`} style={{ fontSize: `${(big ? 3.4 : 1.75) + q * (big ? 1.6 : 0.85)}em`, fontWeight: 450 + q * 450, fontStretch: `${70 + q * 55}%` }}>{h.word}</strong>;
}
export function RoarLine({ h, onGolfer }: { h: Heard; onGolfer?: (k: string) => void }) {
  const text = <><b>{h.name} {scoreWord(h.event.strokes, h.event.hole).verb} {h.event.hole}, {HOLE_NAMES[h.event.hole - 1]}</b>
    <span>{signed(h.points)} {h.mine ? `for you and ${plural(h.owners - 1, "other")}` : `for ${plural(h.owners, "entry", "entries")}`}</span></>;
  return onGolfer ? <button className="roar-line" onClick={() => onGolfer(h.gkey)}>{text}</button> : <p className="roar-line">{text}</p>;
}

export interface Walker { name: string; hole: number; gkey: string; lit: "" | "good" | "bad" }
/** The course, with golfers on the hole they are playing and a ring at each green that just had something to cheer. */
export function CourseMap({ wide, walkers, rings, onGolfer, children }: { wide: boolean; walkers: Walker[]; rings: Heard[]; onGolfer?: (k: string) => void; children?: ReactNode }) {
  const at = wide ? WIDE : TALL;
  const spots: { w: Walker; x: number; y: number }[] = [];
  const [dx, dy] = wide ? [13, 6] : [22, 6.6];
  for (const w of walkers) {
    let [x, y] = at.mid[w.hole - 1];
    x = Math.max(wide ? 7 : 12, Math.min(wide ? 93 : 88, x));
    while (spots.some((s) => Math.abs(s.x - x) < dx && Math.abs(s.y - y) < dy)) y += dy;
    spots.push({ w, x, y });
  }
  const loudest = [...rings].filter((r) => r.under > 0).sort((a, b) => b.loud - a.loud).slice(0, 6);
  return (
    <div className={`course ${wide ? "wide" : ""}`}>
      <img src={wide ? wideMap : tallMap} alt="Map of Augusta National's 18 holes" />
      {loudest.map((r) => { const [x, y] = at.green[r.event.hole - 1]; return <i key={r.key} className={`ring ${r.loud >= 0.34 ? "loud" : ""}`} style={{ left: `${x}%`, top: `${y}%`, width: `${(wide ? 3 : 6) + Math.sqrt(r.loud) * (wide ? 15 : 24)}%` }} aria-hidden />; })}
      {spots.map(({ w, x, y }) => onGolfer
        ? <button key={w.gkey} className={`walker ${w.lit}`} style={{ left: `${x}%`, top: `${y}%` }} onClick={() => onGolfer(w.gkey)}>{surname(w.name)}<span className="sr">, on hole {w.hole}</span></button>
        : <span key={w.gkey} className={`walker ${w.lit}`} style={{ left: `${x}%`, top: `${y}%` }}>{surname(w.name)}</span>)}
      {children}
    </div>
  );
}

const walkersFor = (model: Model, keys: string[], fresh: Heard[]): Walker[] => keys.flatMap((k) => {
  const g = model.field.golfers.get(k), hole = g ? holeNow(g, model.field.round) : null;
  const last = fresh.filter((h) => h.gkey === k).at(-1);
  return g && hole ? [{ name: g.player.name, hole, gkey: k, lit: last ? (last.under > 0 ? "good" as const : "bad" as const) : "" as const }] : [];
});
export const leaderWalkers = (model: Model, fresh: Heard[], n: number) => walkersFor(model, model.golfers.filter((g) => g.onCourse).slice(0, n).map((g) => g.key), fresh);

/** Name search for people who have not picked their entry yet. */
function FindMe({ data, toggle }: { data: SeasonData; toggle: (id: string) => void }) {
  const [q, setQ] = useState("");
  const needle = nameKey(q);
  const hits = needle.length < 2 ? [] : data.entries.filter((e) => nameKey(e.name).includes(needle)).slice(0, 5);
  return (
    <div className="find">
      <label><b>Which entry is yours?</b><input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Type your name" autoComplete="off" /></label>
      {hits.length > 0 && <ul>{hits.map((e) => <li key={e.id}><button className="btn primary" onClick={() => toggle(e.id)}>{e.name}</button></li>)}</ul>}
      {needle.length >= 2 && !hits.length && <p>No entry has that name.</p>}
    </div>
  );
}

/** Your place, the same on every screen. */
export function Hero({ model, data, me, group, onPick, toggle, onEntry }: { model: Model; data: SeasonData; me: ScoredEntry | undefined; group: ScoredEntry[]; onPick: (id: string) => void; toggle: (id: string) => void; onEntry: (id: string) => void }) {
  if (!me) return <div className="hero"><FindMe data={data} toggle={toggle} /></div>;
  const f = model.field;
  return (
    <div className="hero">
      <button className="hero-rank" onClick={() => onEntry(me.entry.id)} aria-label={`${me.entry.name}, ${standing(me)}. Open entry`}><strong>{me.tied && <small>T</small>}{me.rank}<small>{ordinal(me.rank).replace(/\d+/, "")}</small></strong></button>
      <div className="hero-who">
        {group.length > 1 ? <select value={me.entry.id} onChange={(e) => onPick(e.target.value)} aria-label="Whose golfers to show">{group.map((e) => <option key={e.entry.id} value={e.entry.id}>{e.entry.name}</option>)}</select> : <b>{me.entry.name}</b>}
        <span>{!f.round ? `of ${model.pool.length}` : me.payout > 0 ? `${money(me.payout)} ${f.complete ? "won" : "if it ended now"}` : f.complete ? "Out of the money" : "Outside the money for now"}</span>
      </div>
      <div className="hero-pts"><Slat value={signed(me.points)} /><span>points</span></div>
    </div>
  );
}

export function CourseView({ model, me, events, ringing, wide, onGolfer, extras }: { model: Model; me: ScoredEntry | undefined; events: HoleEvent[]; ringing: HoleEvent[] | null; wide: boolean; onGolfer: (k: string) => void; extras: ReactNode }) {
  const own = useMemo(() => new Map((me?.picks ?? []).map((p) => [nameKey(p.name), p.bonus])), [me]);
  const { fresh, top } = useRoars(model, events, own, ringing);
  const walkers = me ? walkersFor(model, [...own.keys()], fresh) : leaderWalkers(model, fresh, 5);
  const amen = walkers.filter((w) => inAmenCorner(w.hole)).map((w) => surname(w.name));
  const f = model.field;
  return (
    <section className="course-view" aria-label="Live course">
      {top ? <div className="roar"><RoarWord h={top} /><RoarLine h={top} onGolfer={onGolfer} /></div> : !f.complete && <p className="roar hint">Roars land here the moment someone goes under par.</p>}
      <CourseMap wide={wide} walkers={walkers} rings={fresh} onGolfer={onGolfer}>
        {amen.length > 0 && <p className="amen">{amen.length > 2 ? `${amen.slice(0, -1).join(", ")} and ${amen.at(-1)}` : amen.join(" and ")} {amen.length > 1 ? "are" : "is"} in Amen Corner</p>}
        {walkers.length === 0 && <p className="amen quiet-map">{f.complete ? "The week is done. Replay it with the controls above." : !f.round ? "Golfers appear here once play starts." : me ? "None of your golfers are on the course." : "Nobody is on the course."}</p>}
      </CourseMap>
      <div className="course-panel">
        {me && <ul className="five">{me.picks.map((p) => { const g = p.golfer, hole = g && holeNow(g, f.round); return (
          <li key={p.name}><button className={hole ? "on" : g && !g.active ? "out" : ""} onClick={() => g && onGolfer(g.key)}>
            <b>{surname(p.name)}</b><span>{hole ? `Hole ${hole}` : g ? golferStatus(g, f.round) : "Not in field"}</span><span className={`five-par ${g ? tone(g.total) : ""}`}>{g ? par(g.total) : ""}</span><Slat value={signed(p.total)} />
          </button></li>); })}</ul>}
        {extras}
      </div>
    </section>
  );
}
