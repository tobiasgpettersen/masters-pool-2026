import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { HOLE_NAMES, HOLE_PARS } from "../shared/course";
import type { ScoredEntry } from "../shared/engine";
import { blooms, DAYS, recap, roundsDone, type Bloom } from "../shared/fun";
import type { SeasonData } from "../shared/types";
import { useHistory } from "./hooks";
import { money, plural, scoreWord, signed, surname, type Model } from "./model";
import { ordinal, standing } from "./Course";
import vase from "./art/vase.svg";

const FLOWERS = Object.entries(import.meta.glob<string>("./art/f*.svg", { eager: true, query: "?url", import: "default" }))
  .reduce<string[]>((a, [path, url]) => { a[Number(/f(\d+)\.svg/.exec(path)![1]) - 1] = url; return a; }, []);

function Full({ label, className, onClose, children }: { label: string; className: string; onClose: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => { const d = ref.current!; if (!d.open) d.showModal(); return () => d.close(); }, []);
  return <dialog ref={ref} className={`full ${className}`} aria-label={label} onCancel={(e) => { e.preventDefault(); onClose(); }} onClick={(e) => { if (e.target === ref.current) onClose(); }}>{children}</dialog>;
}

const say = (b: Bloom) => `${b.golfer} ${scoreWord(HOLE_PARS[b.hole - 1] - b.under, b.hole).verb} ${b.hole}, ${HOLE_NAMES[b.hole - 1]}, on ${DAYS[b.round - 1]}.`;

export function Bouquet({ e, model, onClose }: { e: ScoredEntry; model: Model; onClose: () => void }) {
  const [whose, setWhose] = useState<"me" | "top">("me");
  const [picked, setPicked] = useState(-1);
  const top = model.pool[0];
  const shown = whose === "me" ? e : top;
  const flowers = useMemo(() => {
    const all = blooms(shown).sort((a, b) => b.round - a.round || b.under - a.under || a.hole - b.hole);
    const fit = Math.min(1.25, Math.sqrt(62 / Math.max(1, all.length)));
    return all.map((b, i) => {
      const r = Math.sqrt((i + 0.4) / all.length), a = i * 2.39996; // sunflower spiral, so any number fills the same dome
      return { b, x: 195 + Math.cos(a) * r * 150, y: 178 + Math.sin(a) * r * 150, s: (34 + b.round * 7 + (b.under > 1 ? 14 : 0)) * fit };
    }).sort((a, b) => a.s - b.s);
  }, [shown]);
  const final = model.field.complete;
  return (
    <Full label="Bouquet" className="bouquet" onClose={onClose}>
      <header><div><h2>{whose === "me" ? e.entry.name : top.entry.name}</h2><p>{plural(flowers.length, "flower")}, one for every birdie or better. Later rounds grow bigger.</p></div><button className="btn" onClick={onClose}>Close</button></header>
      <div className="stage-flowers">
        <svg viewBox="0 0 390 570" aria-hidden>{flowers.map((f, i) => <path key={i} d={`M${f.x} ${f.y}Q${(f.x + 195) / 2} ${f.y + (420 - f.y) * 0.45} ${195 + (f.x - 195) * 0.1} 440`} />)}</svg>
        {flowers.map((f, i) => <button key={`${whose}-${f.b.golfer}-${f.b.round}-${f.b.hole}`} className={i === picked ? "on" : ""} aria-label={say(f.b)} onClick={() => setPicked(i)}
          style={{ left: `${(f.x - f.s / 2) / 3.9}%`, top: `${(f.y - f.s / 2) / 5.7}%`, width: `${f.s / 3.9}%` }}><img src={FLOWERS[f.b.hole - 1]} alt="" /></button>)}
        <img className="vase" src={vase} alt="" />
      </div>
      <footer>
        <p role="status">{picked >= 0 && flowers[picked] ? say(flowers[picked].b) : flowers.length ? "Every hole at Augusta is named for a plant. Tap a flower." : "No birdies yet. The first one plants the first flower."}</p>
        {top !== e && <div className="pair"><button className="btn" aria-pressed={whose === "me"} onClick={() => { setWhose("me"); setPicked(-1); }}>{surname(e.entry.name)}</button><button className="btn" aria-pressed={whose === "top"} onClick={() => { setWhose("top"); setPicked(-1); }}>{final ? "The winner" : "The leader"}</button></div>}
      </footer>
    </Full>
  );
}

const WORTH = ["one", "two", "three", "four"];
export function RecapStory({ e, model, data, onBouquet, onClose }: { e: ScoredEntry; model: Model; data: SeasonData; onBouquet: () => void; onClose: () => void }) {
  const done = roundsDone(model.field);
  const [round, setRound] = useState(done);
  const [i, setI] = useState(0);
  const id = e.entry.id;
  const r = useMemo(() => recap(model.snap, data.entries, id, round), [model, data, id, round]);
  const past = useHistory(model.snap, data, useMemo(() => [id], [id]), true);
  if (!r) return null;
  const day = DAYS[round - 1];
  const span = past?.ranks[id]?.slice((round - 1) * 18, round * 18) ?? [];
  const peak = span.length ? Math.min(...span) : null, peakHole = peak === null ? 0 : span.lastIndexOf(peak) + 1;
  const sharp = peak !== null && peak < r.end.rank;
  const moved = r.start ? r.start.rank - r.end.rank : 0;
  const big = (t: string) => <p className="giant" style={{ fontSize: `min(${t.length > 5 ? 9 : t.length > 4 ? 10.5 : 13}rem, ${t.length > 5 ? 34 : t.length > 4 ? 40 : 50}vw)` }}>{t}</p>;
  const swingWord = r.swing ? scoreWord(r.swing.strokes, r.swing.hole) : null;
  const cards: { look: string; title: string; big: string; text: string }[] = [
    r.start
      ? { look: "pine", title: `You started ${day}`, big: standing(r.start), text: `Out of ${r.entries}. ${plural(r.end.picks.filter((p) => p.golfer && p.golfer.player.thru[round - 1] > 0).length, "golfer")} of yours teed off.` }
      : { look: "pine", title: "Everyone started level", big: String(r.entries), text: `That is how many entries you were up against, counting your own. You had ${r.end.picks.map((p) => surname(p.name)).slice(0, 4).join(", ")} and ${surname(r.end.picks[4].name)}.` },
    ...(peak !== null && r.best ? [{ look: "sky", title: sharp ? "At your best you were" : "Your best spot was the last one", big: ordinal(peak), text: `${sharp ? `That was through hole ${peakHole}. ` : ""}${r.best.points > 0 ? `${r.best.name} did the most for you, with ${signed(r.best.points)} on the day.` : "None of your golfers broke par on the day."}` }] : []),
    ...(r.swing && swingWord ? [{ look: r.swing.points > 0 ? "sun" : "red", title: `${r.swing.name} ${swingWord.verb} ${r.swing.hole}, ${HOLE_NAMES[r.swing.hole - 1]}`, big: String(r.swing.strokes), text: `Your biggest hole of the day, worth ${signed(r.swing.points)}. Every stroke counted ${WORTH[round - 1]}.` }] : []),
    { look: "pine", title: `You finished ${round === 4 ? "the week" : day}`, big: standing(r.end), text: `${moved > 0 ? `Up ${plural(moved, "place")}. ` : moved < 0 ? `Down ${plural(-moved, "place")}. ` : ""}${round === 4 ? (r.end.payout > 0 ? `You won ${money(r.end.payout)}. ` : "Out of the money this time. ") : ""}${r.crystal.winners.length === 1 ? `${r.crystal.winners[0].entry.name} won the day's crystal with ${signed(r.crystal.points)}.` : `${r.crystal.winners.length} entries shared the day's crystal.`}` },
  ];
  const at = Math.min(i, cards.length - 1), c = cards[at], last = at === cards.length - 1;
  return (
    <Full label={`${day} recap`} className={`story ${c.look}`} onClose={onClose}>
      <div className="ticks" aria-hidden>{cards.map((_, k) => <i key={k} className={k <= at ? "on" : ""} />)}</div>
      <header><label className="field"><span className="sr">Day</span><select value={round} onChange={(x) => { setRound(Number(x.target.value)); setI(0); }}>{DAYS.slice(0, done).map((d, k) => <option key={d} value={k + 1}>{d}</option>)}</select></label><span>{e.entry.name}</span><button className="btn" onClick={onClose}>Close</button></header>
      <div className="story-card" aria-live="polite"><h2>{c.title}</h2>{big(c.big)}<p>{c.text}</p>
        {last && <button className="btn primary" onClick={onBouquet}>See your bouquet</button>}
        {c.look === "sky" && <p className="note">Ranks within a day count every golfer as playing each hole together.</p>}</div>
      <footer><button className="btn" disabled={at === 0} onClick={() => setI(at - 1)}>Back</button><button className="btn solid" onClick={() => (last ? onClose() : setI(at + 1))}>{last ? "Done" : "Next"}</button></footer>
    </Full>
  );
}
