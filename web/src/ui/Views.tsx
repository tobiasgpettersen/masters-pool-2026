import { memo, useMemo, useState } from "react";
import { HOLE_PARS } from "../shared/course";
import { bonusSwing } from "../shared/fun";
import { nameKey } from "../shared/names";
import { PAID_PLACES, PAYOUTS, SALARY_CAP } from "../shared/seasons";
import type { SimResult } from "../shared/simulate";
import type { HoleEvent, SeasonData } from "../shared/types";
import type { ScoredEntry } from "../shared/engine";
import { eventPoints, golferStatus, holeLabel, money, par, percent, place, plural, scoreWord, signed, surname, type Model } from "./model";
import { Race } from "./Race";
import { RootFor } from "./Sheets";
import { Slat, tone } from "./parts";
import jacket from "./art/jacket.svg";

const Row = memo(function Row({ id, rank, name, points, payout, moved, mine, picks, chance, onEntry }: {
  id: string; rank: string; name: string; points: number; payout: number; moved: number; mine: boolean; /** "surname|points|on, out or blank" for each golfer, as text so unchanged rows are not redrawn. */ picks: string; chance: number | null; onEntry: (id: string) => void;
}) {
  return (
    <li className={mine ? "row mine" : "row"}>
      <button onClick={() => onEntry(id)}>
        <span className="rank">{rank}</span>
        <span className={`moved ${moved > 0 ? "up" : moved < 0 ? "down" : ""}`}>{moved !== 0 && <><span aria-hidden>{moved > 0 ? "▲" : "▼"}</span>{Math.abs(moved)}<span className="sr"> places {moved > 0 ? "up" : "down"} this round</span></>}</span>
        <span className="who"><b>{rank === "1" && <img src={jacket} alt="Wearing the jacket" />}{name}</b><span className="tiles">{picks.split(";").map((p, i) => { const [n, pts, state] = p.split("|"); return <i key={i} className={state}><span>{n} </span>{pts}</i>; })}</span></span>
        <span className="chance">{chance !== null && percent(chance)}</span>
        <span className="pay">{payout > 0 ? money(payout) : ""}</span>
        <span className="pts"><Slat value={signed(points)} /></span>
      </button>
    </li>
  );
});

const rowProps = (e: ScoredEntry, model: Model, odds: SimResult | null, mine: Set<string>) => ({
  id: e.entry.id, rank: place(e.rank, e.tied), name: e.entry.name, points: e.points, payout: e.payout, moved: model.moved.get(e.entry.id) ?? 0,
  mine: mine.has(e.entry.id), picks: e.picks.map((p) => `${surname(p.name)}|${signed(p.total)}|${p.golfer?.onCourse ? "on" : p.golfer?.active ? "" : "out"}`).join(";"), chance: !model.field.complete && odds ? odds.odds[e.entry.id]?.money ?? null : null,
});

const Head = ({ chance }: { chance: boolean }) => <div className="row head" aria-hidden><span className="rank">Rank</span><span className="moved" /><span className="who">Entry</span><span className="chance">{chance && "To cash"}</span><span className="pay">Prize</span><span className="pts">Points</span></div>;

export function PoolView({ model, data, odds, following, onEntry }: { model: Model; data: SeasonData; odds: SimResult | null; following: string[]; onEntry: (id: string) => void }) {
  const [q, setQ] = useState("");
  const [shown, setShown] = useState(60);
  const [copied, setCopied] = useState(false);
  const mine = useMemo(() => new Set(following), [following]);
  const group = model.pool.filter((e) => mine.has(e.entry.id));
  const needle = nameKey(q);
  const list = needle ? model.pool.filter((e) => nameKey(e.entry.name).includes(needle) || e.picks.some((p) => nameKey(p.name).includes(needle))) : model.pool;
  const share = async () => {
    const url = `${location.origin}${location.pathname}${location.search}#follow=${following.join(",")}`;
    if (navigator.share && matchMedia("(pointer: coarse)").matches) { await navigator.share({ title: "Our pool group", url }).catch(() => {}); return; }
    try { await navigator.clipboard.writeText(url); } catch { window.prompt("Copy this link", url); return; }
    setCopied(true); setTimeout(() => setCopied(false), 2000);
  };
  return (
    <>
      <section className="group">
        <header><h2>Following</h2>{group.length > 0 && <button className="btn" onClick={share}>{copied ? "Link copied" : "Share this group"}</button>}</header>
        {group.length === 0 ? <p className="hint">Find your name below, open it and tap Follow. Add friends too, then share the group and everyone gets the same mini leaderboard.</p> : <>
          <Head chance={!model.field.complete} /><ol>{group.map((e) => <Row key={e.entry.id} {...rowProps(e, model, odds, mine)} mine onEntry={onEntry} />)}</ol>
          <Race snap={model.snap} data={data} ids={following.filter((id) => model.byId.has(id))} />
          {!model.field.complete && <RootFor id={group[0].entry.id} odds={odds} model={model} />}
        </>}
      </section>
      <section>
        <header><h2>Standings</h2><input type="search" value={q} onChange={(e) => { setQ(e.target.value); setShown(60); }} placeholder="Find an entry or golfer" aria-label="Find an entry or golfer" /></header>
        {list.length === 0 ? <p className="hint">No entry or golfer matches "{q}".</p> : <>
          <Head chance={!model.field.complete} />
          <ol className="standings">{list.slice(0, shown).map((e, i) => <ListItem key={e.entry.id} line={!needle && e.rank > PAID_PLACES && (list[i - 1]?.rank ?? 0) <= PAID_PLACES}><Row {...rowProps(e, model, odds, mine)} onEntry={onEntry} /></ListItem>)}</ol>
          {list.length > shown && <button className="btn wide" onClick={() => setShown(list.length)}>Show all {list.length} entries</button>}
        </>}
      </section>
    </>
  );
}
const ListItem = ({ line, children }: { line: boolean; children: React.ReactNode }) => <>{line && <li className="moneyline">Last paid place is above this line</li>}{children}</>;

type SortKey = "pos" | "points" | "picked" | "value";
export function GolfersView({ model, data, onGolfer }: { model: Model; data: SeasonData; onGolfer: (k: string) => void }) {
  const [sort, setSort] = useState<SortKey>("pos");
  const salary = useMemo(() => new Map(Object.entries(data.salaries).map(([n, s]) => [nameKey(n), s])), [data]);
  const rows = model.golfers.map((g, i) => {
    const points = g.rounds.reduce((a, b) => a + b, 0) + g.finish + g.leader, sal = salary.get(g.key) ?? 0;
    return { g, i, points, picked: model.owners.get(g.key)?.length ?? 0, sal, value: sal ? points / sal : -Infinity };
  });
  rows.sort((a, b) => (sort === "pos" ? a.i - b.i : b[sort] - a[sort] || a.i - b.i));
  const r = model.field.round;
  return (
    <section>
      <header><h2>Golfers</h2><label className="field">Sort by <select value={sort} onChange={(e) => setSort(e.target.value as SortKey)}><option value="pos">Tournament place</option><option value="points">Pool points</option><option value="picked">Times picked</option><option value="value">Points per salary</option></select></label></header>
      <div className="scroll"><table className="golfers"><thead><tr><th scope="col">Place</th><th scope="col" className="l">Golfer</th><th scope="col">To par</th><th scope="col">Today</th><th scope="col" className="l">Status</th><th scope="col">Points</th><th scope="col">Picked</th><th scope="col">Salary</th></tr></thead>
        <tbody>{rows.map(({ g, points, picked, sal }) => <tr key={g.player.id} className={g.active ? "" : "out"} onClick={() => onGolfer(g.key)}>
          <td>{g.position ? place(g.position, g.tied) : g.outReason}</td><th scope="row" className="l"><button>{g.player.name}</button></th>
          <td><Slat value={par(g.total)} tone={tone(g.total)} /></td><td>{r > 0 && g.active && g.player.thru[r - 1] > 0 && <span className={tone(g.player.toPar[r - 1])}>{par(g.player.toPar[r - 1])}</span>}</td>
          <td className="l quiet">{golferStatus(g, r)}</td><td><Slat value={signed(points)} /></td><td>{picked}</td><td>{sal || "Bonus"}</td></tr>)}</tbody></table></div>
    </section>
  );
}

export function FeedView({ model, events, following, onGolfer }: { model: Model; events: HoleEvent[]; following: string[]; onGolfer: (k: string) => void }) {
  const [only, setOnly] = useState(false);
  const golfer = useMemo(() => new Map(model.golfers.map((g) => [g.player.id, g])), [model]);
  const mine = new Set(following);
  const r = model.field.round;
  // Until something happens while you watch, show the last hole each player on the course finished.
  const seed: HoleEvent[] = events.length ? [] : model.golfers.filter((g) => g.active && r > 0 && g.player.thru[r - 1] > 0 && g.player.holes[r - 1].replace(/\./g, "").length)
    .slice(0, 25).map((g) => { const h = g.player.holes[r - 1]; let k = 17; while (h[k] === ".") k--; return { at: 0, playerId: g.player.id, round: r, hole: k + 1, strokes: parseInt(h[k], 36) }; });
  const list = (events.length ? [...events].reverse() : seed).flatMap((e) => {
    const g = golfer.get(e.playerId);
    if (!g) return [];
    const owners = model.owners.get(g.key) ?? [];
    const yours = owners.filter((o) => mine.has(o.entry.entry.id));
    const d = e.strokes - HOLE_PARS[e.hole - 1];
    if (only ? !yours.length : events.length > 0 && d === 0) return [];
    return [{ e, g, owners, yours }];
  }).slice(0, 60);
  return (
    <section className="feed">
      <header><h2>{events.length ? "As it happens" : "Latest holes"}</h2>{following.length > 0 && <label className="field"><input type="checkbox" checked={only} onChange={(x) => setOnly(x.target.checked)} /> Only golfers I follow</label>}</header>
      {list.length === 0 ? <p className="hint">{only ? "None of your golfers have finished a hole yet. New scores land here on their own." : "Birdies and bogeys land here as they are posted. Pars are left out."}</p> :
        <ol aria-live="off">{list.map(({ e, g, owners, yours }) => {
          const w = scoreWord(e.strokes, e.hole), p = eventPoints(e);
          const bonus = bonusSwing(g.player.holes[e.round - 1], e) !== 0, hit = owners.filter((o) => bonus || !o.bonus).length;
          return <li key={`${e.playerId}-${e.round}-${e.hole}`} className={`${w.tone} ${yours.length ? "mine" : ""}`}><button onClick={() => onGolfer(g.key)}>
            <span className="what"><strong>{g.player.name}</strong> {w.verb} {holeLabel(e.hole)}.</span>
            <span className={`score ${tone(g.total)}`}>{par(g.total)}</span>
            <span className="impact">{p !== 0 && hit > 0 ? `${signed(p)} for ${plural(hit, "entry", "entries")}` : ""}{yours.length > 0 && <b>{p !== 0 && hit > 0 ? ". " : ""}{yours.map((o) => o.entry.entry.name).slice(0, 3).join(", ")}</b>}</span>
            {e.at > 0 && <time>{new Date(e.at).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}</time>}
          </button></li>;
        })}</ol>}
    </section>
  );
}

export function OddsView({ model, odds, following, onEntry }: { model: Model; odds: SimResult | null; following: string[]; onEntry: (id: string) => void }) {
  if (model.field.complete) return <section><header><h2>Odds</h2></header><p className="hint">The tournament is over, so the standings are final. In a replay, drag the clock back to see the odds as they stood.</p></section>;
  if (!odds) return <section><header><h2>Odds</h2></header><p className="hint">Playing out the rest of the tournament…</p></section>;
  const mine = new Set(following);
  const ranked = [...model.pool].sort((a, b) => odds.odds[b.entry.id].win - odds.odds[a.entry.id].win || odds.odds[b.entry.id].money - odds.odds[a.entry.id].money);
  const list = [...ranked.filter((e) => mine.has(e.entry.id)), ...ranked.filter((e) => !mine.has(e.entry.id)).slice(0, 25)];
  const champs = model.golfers.map((g) => ({ g, p: odds.champion[g.player.id] ?? 0 })).filter((x) => x.p >= 0.005).sort((a, b) => b.p - a.p).slice(0, 8);
  const top = champs[0]?.p ?? 1;
  return (
    <section>
      <header><h2>Odds</h2></header>
      <p className="quiet lede">We play out the remaining holes {odds.runs.toLocaleString("en-US")} times after every change. It is an estimate from a simple model, built on salary and scoring this week. It knows nothing about weather or swing.</p>
      <h3>To win the Masters</h3>
      <ol className="bars">{champs.map(({ g, p }) => <li key={g.player.id}><span>{surname(g.player.name)}</span><i style={{ width: `${(p / top) * 100}%` }} /><b>{percent(p)}</b></li>)}</ol>
      <h3>To win the pool</h3>
      <div className="scroll"><table className="golfers"><thead><tr><th scope="col" className="l">Entry</th><th scope="col">Now</th><th scope="col">Win</th><th scope="col">Top 5</th><th scope="col">Cash</th><th scope="col">Average prize</th></tr></thead>
        <tbody>{list.map((e) => { const o = odds.odds[e.entry.id]; return <tr key={e.entry.id} className={mine.has(e.entry.id) ? "mine" : ""} onClick={() => onEntry(e.entry.id)}><th scope="row" className="l"><button>{e.entry.name}</button></th><td>{place(e.rank, e.tied)}</td><td>{percent(o.win)}</td><td>{percent(o.top5)}</td><td>{percent(o.money)}</td><td>{money(Math.round(o.payout))}</td></tr>; })}</tbody></table></div>
    </section>
  );
}

export function RulesView({ year, entries }: { year: number; entries: number }) {
  return (
    <section className="rules">
      <header><h2>Rules and prizes</h2></header>
      {year !== 2026 && <p className="hint">These are the 2026 rules. They will be updated when the {year} rules are out.</p>}
      <h3>Your team</h3><p>Pick four golfers within a {SALARY_CAP} point salary cap, plus one bonus player. Entry is $10, one per person.</p>
      <h3>Scoring</h3><p>Each stroke under par earns points and each stroke over par costs the same: 1 point in round one, 2 in round two, 3 in round three and 4 in round four. Your bonus player can never cost you points in a round.</p>
      <h3>Bonuses</h3><p>Leading the tournament after round one, two or three is worth 5 points, and co-leaders all get it. Finishing places pay 15 for the win, 10 for 2nd to 5th, 7 for 6th to 10th, 5 for 11th to 20th and 2 for 21st to 30th. During the last round these count as if play ended now.</p>
      <h3>Missed cuts and withdrawals</h3><p>A golfer who misses the cut, withdraws after starting or is disqualified takes the highest score of the day for each round he does not play.</p>
      <h3>Ties</h3><p>Ties are broken by the closest prediction of the winning score. Entries still level split the prizes for the places they cover.{year === 2026 && " The final 2026 standings follow the official results: entries level on points share a place, and the prediction only decided the prizes."}</p>
      <h3>Prizes{entries ? ` for ${entries} entries` : ""}</h3>
      <table className="golfers prizes"><tbody>{PAYOUTS.map(([a, b, d]) => <tr key={a}><th scope="row" className="l">{a === b ? a : `${a} to ${b}`}</th><td>{money(d)}</td></tr>)}</tbody></table>
    </section>
  );
}
