import { useMemo, useState } from "react";
import type { SeasonData, Snapshot } from "../shared/types";
import { PAID_PLACES } from "../shared/seasons";
import { rankHistory } from "./model";
import { useMedia } from "./hooks";

const T = 14, B = 30;

/** Pool rank through the week, log scale so the top of the standings gets the room. */
export function Race({ snap, data, ids }: { snap: Snapshot; data: SeasonData; ids: string[] }) {
  const roomy = useMedia("(min-width: 760px)");
  const [W, H, L, R] = roomy ? [720, 300, 44, 150] : [370, 270, 34, 132];
  const shown = ids.slice(0, 6);
  const { holes, ranks } = useMemo(() => rankHistory(snap, data.entries, shown), [snap, data, shown.join()]); // eslint-disable-line
  const [at, setAt] = useState<number | null>(null);
  if (holes.length < 2) return null;
  const max = data.entries.length;
  const x = (h: number) => L + ((h - holes[0]) / (holes.at(-1)! - holes[0])) * (W - L - R);
  const y = (r: number) => T + (Math.log(r) / Math.log(max)) * (H - T - B);
  const names = new Map(data.entries.map((e) => [e.id, e.name]));
  const ends = shown.map((id, i) => ({ id, i, y: y(ranks.get(id)!.at(-1)!) })).sort((a, b) => a.y - b.y);
  for (let k = 1; k < ends.length; k++) ends[k].y = Math.max(ends[k].y, ends[k - 1].y + 16);
  const over = ends.length ? ends.at(-1)!.y - (H - B) : 0;
  if (over > 0) for (const e of ends) e.y -= over;
  const i = at ?? holes.length - 1;
  const where = (h: number) => `Round ${Math.ceil(h / 18)}, hole ${((h - 1) % 18) + 1}`;
  return (
    <figure className="race">
      <figcaption><h3>Rank through the week</h3>{ids.length > 6 && <span className="quiet">First six you follow</span>}</figcaption>
            <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`Pool rank by hole for ${shown.map((id) => names.get(id)).join(", ")}`}
        onPointerMove={(e) => { const b = e.currentTarget.getBoundingClientRect(); const px = ((e.clientX - b.left) / b.width) * W; let best = 0; holes.forEach((h, k) => { if (Math.abs(x(h) - px) < Math.abs(x(holes[best]) - px)) best = k; }); setAt(best); }}
        onPointerLeave={() => setAt(null)}>
        {[1, 5, 10, PAID_PLACES, 100, max].map((r) => <g key={r}><line x1={L} x2={W - R} y1={y(r)} y2={y(r)} className={r === PAID_PLACES ? "cash" : "grid"} /><text x={L - 8} y={y(r) + 4} textAnchor="end">{r}</text></g>)}
        <text x={L + 4} y={y(PAID_PLACES) - 5}>Last paid place</text>
        {[18, 36, 54, 72].filter((h) => h <= holes.at(-1)!).map((h) => <text key={h} x={x(h)} y={H - 8} textAnchor="middle">End R{h / 18}</text>)}
        {at !== null && <line x1={x(holes[at])} x2={x(holes[at])} y1={T} y2={H - B} className="cross" />}
        {shown.map((id, k) => <g key={id} className={`s${k}`}><path d={ranks.get(id)!.map((r, j) => `${j ? "L" : "M"}${x(holes[j])} ${y(r)}`).join("")} /><circle cx={x(holes[i])} cy={y(ranks.get(id)![i])} r={4.5} /></g>)}
        {ends.map((e) => <text key={e.id} x={W - R + 12} y={e.y + 4} className="end"><tspan className={`k${e.i}`}>● </tspan>{ranks.get(e.id)![i]} {names.get(e.id)!.slice(0, roomy ? 17 : 12)}</text>)}
      </svg>
      <p className="quiet" aria-live="off">{at === null ? "Latest positions. Move across the chart to look back." : where(holes[i])}</p>
    </figure>
  );
}
