import { useEffect, useRef, useState, type ReactNode } from "react";
import { HOLE_PARS, strokesAt } from "../shared/course";
import type { GolferState } from "../shared/engine";
import type { Model } from "./model";
import { par } from "./model";

/** A number on the hand-operated board. It flips only when its value changes. */
export function Slat({ value, tone }: { value: string; tone?: "under" | "over" | "" }) {
  const was = useRef(value);
  const [n, setN] = useState(0);
  useEffect(() => { if (was.current !== value) { was.current = value; setN((x) => x + 1); } }, [value]);
  return <span key={n} className={`slat ${n ? "flip" : ""} ${tone ?? (value.startsWith("\u2212") ? "neg" : "")}`}>{value}</span>;
}
export const tone = (n: number): "under" | "over" => (n < 0 ? "under" : "over");

export function Board({ model, wide, onGolfer }: { model: Model; wide: boolean; onGolfer: (key: string) => void }) {
  const { field, golfers } = model;
  const r = Math.max(1, field.round) - 1;
  const rows = golfers.filter((g) => g.active).slice(0, wide ? 10 : 8);
  // Small screens show six holes, following the leader round.
  const start = wide ? 0 : Math.max(0, Math.min(12, (rows[0]?.player.thru[r] ?? 0) - 5));
  const holes = Array.from({ length: wide ? 18 : 6 }, (_, i) => start + i);
  return (
    <section className="board" aria-label="Tournament leaders">
      <table>
        <thead>
          <tr><th scope="col" className="b-prior">Prior</th><th scope="col" className="b-name">Leaders</th>
            {holes.map((h) => <th scope="col" key={h} className={h === 9 ? "turn" : ""}>{h + 1}</th>)}
            {!wide && <th scope="col" className="b-total">Total</th>}</tr>
          <tr className="b-par"><td /><td className="b-name">Par</td>{holes.map((h) => <td key={h} className={h === 9 ? "turn" : ""}>{HOLE_PARS[h]}</td>)}{!wide && <td />}</tr>
        </thead>
        <tbody>
          {rows.map((g) => {
            const prior = g.player.toPar.slice(0, r).reduce((a, b) => a + b, 0);
            let run = prior;
            const cum = HOLE_PARS.map((p, h) => { const s = strokesAt(g.player.holes[r], h); if (s === null) return null; run += s - p; return run; });
            return (
              <tr key={g.player.id} onClick={() => onGolfer(g.key)}>
                <td className="b-prior">{r > 0 && <span className={tone(prior)}>{Math.abs(prior)}</span>}</td>
                <th scope="row" className="b-name"><button>{g.player.name}</button></th>
                {holes.map((h) => <td key={h} className={h === 9 ? "turn" : ""}>{cum[h] !== null && <Slat value={String(Math.abs(cum[h]!))} tone={tone(cum[h]!)} />}</td>)}
                {!wide && <td className="b-total"><Slat value={par(g.total)} tone={tone(g.total)} /></td>}
              </tr>
            );
          })}
        </tbody>
      </table>
      <p className="board-key"><span className="under">Red</span> is strokes under par, <span className="over">green</span> is even or over.</p>
    </section>
  );
}

export function Scorecard({ g }: { g: GolferState }) {
  const rounds = [0, 1, 2, 3].filter((r) => g.player.thru[r] > 0);
  if (!rounds.length) return <p className="quiet">No holes played yet.</p>;
  const half = (from: number, label: string) => (
    <table className="card-table">
      <thead>
        <tr><th scope="col">Hole</th>{HOLE_PARS.slice(from, from + 9).map((_, i) => <th scope="col" key={i}>{from + i + 1}</th>)}<th scope="col">{label}</th></tr>
        <tr className="quiet"><td>Par</td>{HOLE_PARS.slice(from, from + 9).map((p, i) => <td key={i}>{p}</td>)}<td>36</td></tr>
      </thead>
      <tbody>{rounds.map((r) => {
        const s = Array.from({ length: 9 }, (_, i) => strokesAt(g.player.holes[r], from + i));
        return <tr key={r}><th scope="row">R{r + 1}</th>{s.map((v, i) => {
          const d = v === null ? 0 : v - HOLE_PARS[from + i];
          return <td key={i}>{v !== null && <span className={`mark ${d <= -2 ? "eagle" : d === -1 ? "birdie" : d === 1 ? "bogey" : d >= 2 ? "double" : ""}`}>{v}</span>}</td>;
        })}<td>{s.every((v) => v !== null) ? s.reduce<number>((a, b) => a + b!, 0) : ""}</td></tr>;
      })}</tbody>
    </table>
  );
  return <div className="scorecard">{half(0, "Out")}{half(9, "In")}</div>;
}

export function Sheet({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => { const d = ref.current!; if (!d.open) d.showModal(); return () => d.close(); }, []);
  return (
    <dialog ref={ref} className="sheet" aria-label={title} onCancel={(e) => { e.preventDefault(); onClose(); }} onClick={(e) => { if (e.target === ref.current) onClose(); }}>
      <div className="sheet-in">
        <header><h2>{title}</h2><button className="btn" onClick={onClose}>Close</button></header>
        {children}
      </div>
    </dialog>
  );
}
