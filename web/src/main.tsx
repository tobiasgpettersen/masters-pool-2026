import { StrictMode, useEffect, useMemo, useState } from "react";
import { createRoot } from "react-dom/client";
import "@fontsource-variable/archivo/wdth.css";
import "./ui/style.css";
import { CURRENT, SEASONS, type Season } from "./shared/seasons";
import { DAY_MINUTES } from "./shared/replay";
import type { HoleEvent, SeasonData, Snapshot } from "./shared/types";
import { useLive, type Link } from "./ui/live";
import { REPLAY_END, useFollowing, useMedia, useNow, useOdds, useReplay, type Replay } from "./ui/hooks";
import { buildModel } from "./ui/model";
import { Board } from "./ui/parts";
import { EntrySheet, GolferSheet } from "./ui/Sheets";
import { FeedView, GolfersView, OddsView, PoolView, RulesView } from "./ui/Views";

const LOADERS: Record<number, () => Promise<{ default: unknown }>> = { 2026: () => import("./data/2026.json"), 2027: () => import("./data/2027.json") };

function useSeason(year: number) {
  const [data, set] = useState<SeasonData | null>(null);
  useEffect(() => { void LOADERS[year]?.().then((m) => set(m.default as SeasonData)); }, [year]);
  return data;
}

function Freshness({ link, checkedAt }: { link: Link; checkedAt: number }) {
  const now = useNow(1000);
  const s = Math.max(0, Math.round((now - checkedAt) / 1000));
  const age = s < 2 ? "just now" : s < 90 ? `${s}s ago` : `${Math.round(s / 60)} min ago`;
  const text = link === "offline" ? `Lost the scoring feed. Retrying${checkedAt ? `, last checked ${age}` : ""}.` : link === "connecting" ? "Connecting" : `${link === "live" ? "Live" : "Backup feed"}, checked ${age}`;
  return <span className={`fresh ${link}`} role="status" aria-live="off">{text}</span>;
}

const DAYS = ["Thursday", "Friday", "Saturday", "Sunday"];
function ReplayBar({ r }: { r: Replay }) {
  const day = Math.min(3, Math.floor(r.minute / DAY_MINUTES));
  const clock = new Date(2026, 3, 9, 7, 40 + (r.minute - day * DAY_MINUTES)).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
  return (
    <div className="replay">
      <button className="btn primary" onClick={() => { if (r.minute >= REPLAY_END) r.seek(0); r.setPlaying(!r.playing); }}>{r.playing ? "Pause" : r.minute >= REPLAY_END ? "Replay from Thursday" : "Play"}</button>
      <input type="range" min={0} max={REPLAY_END} step={2} value={r.minute} aria-label="Replay time" aria-valuetext={r.minute >= REPLAY_END ? "Final" : `${DAYS[day]} ${clock}`} onChange={(e) => r.seek(Number(e.target.value))} />
      <output>{r.minute >= REPLAY_END ? "Final" : `${DAYS[day]}, about ${clock}`}</output>
      <label className="field">Speed <select value={r.speed} onChange={(e) => r.setSpeed(Number(e.target.value))}><option value={1}>1 min a second</option><option value={4}>4 min a second</option><option value={15}>15 min a second</option></select></label>
    </div>
  );
}

function Lobby({ season }: { season: Season }) {
  const now = useNow(1000);
  const ms = Math.max(0, +new Date(season.firstTee) - now);
  const parts: [number, string][] = [[Math.floor(ms / 864e5), "days"], [Math.floor(ms / 36e5) % 24, "hours"], [Math.floor(ms / 6e4) % 60, "minutes"], [Math.floor(ms / 1000) % 60, "seconds"]];
  return (
    <main className="lobby">
      <h1>The {season.year} Masters Pool</h1>
      <div className="count">{parts.map(([n, l]) => <div key={l}><span aria-hidden>{String(n).padStart(2, "0")}</span><small>{l}</small></div>)}</div>
      <p>Round one is Thursday, April 8. Salaries and entries are not out yet. When play starts, scores reach this page within seconds, with no refresh.</p>
      <p><a className="btn primary" href="?year=2026">Replay the 2026 pool</a></p>
      <RulesView year={season.year} entries={0} />
    </main>
  );
}

const TABS = ["Pool", "Golfers", "Feed", "Odds", "Rules"] as const;
type Tab = (typeof TABS)[number];

function Pool({ season, data, snap, events, bar }: { season: Season; data: SeasonData; snap: Snapshot; events: HoleEvent[]; bar: React.ReactNode }) {
  const wide = useMedia("(min-width: 1080px)"), boardWide = useMedia("(min-width: 760px)");
  const [tab, setTab] = useState<Tab>("Pool");
  const [entry, setEntry] = useState<string | null>(null);
  const [golfer, setGolfer] = useState<string | null>(null);
  const { ids, toggle } = useFollowing(season.year, data);
  const model = useMemo(() => buildModel(snap, data), [snap, data]);
  // Work out rooting interest for everyone followed, plus whoever is open.
  const mine = useMemo(() => [...new Set([...(entry ? [entry] : []), ...ids])].slice(0, 12), [ids, entry]);
  const odds = useOdds(snap, data, mine);
  const openEntry = (id: string) => { setGolfer(null); setEntry(id); };
  const openGolfer = (k: string) => { setEntry(null); setGolfer(k); };
  const f = model.field;
  const stage = f.complete ? "Final" : f.playoff ? "Playoff" : !f.round ? "Before round 1" : snap.phase === "suspended" ? `Round ${f.round}, play suspended` : f.roundComplete ? `Round ${f.round} complete` : `Round ${f.round}`;
  const shown = entry ? model.byId.get(entry) : undefined;
  const view: Tab = wide && tab === "Feed" ? "Pool" : tab;
  const feed = <FeedView model={model} events={events} following={ids} onGolfer={openGolfer} />;
  return (
    <>
      <header className="top">
        <div className="top-in"><h1>Masters Pool {season.year}</h1><span className="stage">{stage}</span>{bar}</div>
        <Board model={model} wide={boardWide} onGolfer={openGolfer} />
      </header>
      <nav aria-label="Sections">{TABS.filter((t) => !(wide && t === "Feed")).map((t) => <button key={t} aria-current={view === t ? "page" : undefined} onClick={() => { setTab(t); }}>{t}</button>)}</nav>
      <div className="cols">
        <main>
          {view === "Pool" && <PoolView model={model} data={data} odds={odds} following={ids} onEntry={openEntry} />}
          {view === "Golfers" && <GolfersView model={model} data={data} onGolfer={openGolfer} />}
          {view === "Feed" && feed}
          {view === "Odds" && <OddsView model={model} odds={odds} following={ids} onEntry={openEntry} />}
          {view === "Rules" && <RulesView year={season.year} entries={data.entries.length} />}
        </main>
        {wide && <aside>{feed}</aside>}
      </div>
      {shown && <EntrySheet key={shown.entry.id} e={shown} model={model} odds={odds} following={ids} toggle={toggle} onClose={() => setEntry(null)} />}
      {golfer && <GolferSheet key={golfer} gkey={golfer} model={model} data={data} odds={odds} following={ids} onEntry={openEntry} onClose={() => setGolfer(null)} />}
      <footer>{season.year === 2026 && "Pool run by Jeremy Freyman. "}Scores from {snap.source}. Not affiliated with Augusta National or the Masters Tournament.</footer>
    </>
  );
}

const Wait = ({ text }: { text: string }) => <main className="lobby"><h1>Masters Pool</h1><p>{text}</p></main>;

function LiveSeason({ season, data }: { season: Season; data: SeasonData }) {
  const live = useLive(season.year, true);
  if (!live.snapshot) return <Wait text={live.link === "offline" ? "The scoring feed is not answering. This page keeps trying, so leave it open." : "Connecting to live scoring."} />;
  return <Pool season={season} data={data} snap={live.snapshot} events={live.events} bar={<Freshness link={live.link} checkedAt={live.checkedAt} />} />;
}
function ReplaySeason({ season, data }: { season: Season; data: SeasonData }) {
  const r = useReplay(season.year, true);
  if (!r.snapshot) return <Wait text={r.error ? `The ${season.year} scores could not be loaded. Reload to try again.` : `Loading the ${season.year} scores.`} />;
  return <Pool season={season} data={data} snap={r.snapshot} events={r.events} bar={<ReplayBar r={r} />} />;
}

function App() {
  const params = new URLSearchParams(location.search);
  const year = Number(params.get("year")) || CURRENT;
  const season = SEASONS[year] ?? SEASONS[CURRENT];
  const data = useSeason(season.year);
  if (!season.ready) return <Lobby season={season} />;
  if (!data) return <Wait text="Loading entries." />;
  return season.year < CURRENT && !params.has("live") ? <ReplaySeason season={season} data={data} /> : <LiveSeason season={season} data={data} />;
}
createRoot(document.getElementById("root")!).render(<StrictMode><App /></StrictMode>);
