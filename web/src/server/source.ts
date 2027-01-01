import { espnUrls, mastersUrl, parseEspn, parseMasters, progress } from "./feeds.js";
import { SEASONS, type Season } from "../shared/seasons.js";
import type { Snapshot } from "../shared/types.js";

export interface Source { read(): Promise<Snapshot> }

async function getJson(url: string): Promise<unknown> {
  const res = await fetch(url, { signal: AbortSignal.timeout(4000), headers: { accept: "application/json" }, cache: "no-store" });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.json();
}

/**
 * Asks both feeds at once and uses whichever has recorded more golf. Level, a feed that has called the
 * result wins; otherwise we stay with the one already in use.
 */
export function upstream(season: Season): Source {
  let espnUrl: string | null = null;
  let using: string | null = null;
  const rest = new Map<string, number>(); // feeds that are failing sit out for a while

  const espn = async (): Promise<Snapshot | null> => {
    for (const url of espnUrl ? [espnUrl] : espnUrls(season)) {
      const snap = await getJson(url).then((d) => parseEspn(d, season)).catch(() => null);
      if (snap) { espnUrl = url; return snap; }
    }
    espnUrl = null;
    return null;
  };
  const masters = () => getJson(mastersUrl(season)).then((d) => parseMasters(d, season));

  const attempt = async (name: string, f: () => Promise<Snapshot | null>) => {
    if ((rest.get(name) ?? 0) > Date.now()) return null;
    const snap = await f().catch(() => null);
    if (!snap) rest.set(name, Date.now() + 30_000);
    return snap;
  };

  return {
    async read() {
      const [a, b] = await Promise.all([attempt("ESPN", espn), attempt("Masters.com", masters)]);
      const found = [a, b].filter((s): s is Snapshot => s !== null);
      if (!found.length) { rest.clear(); throw new Error("No scoring feed answered"); }
      found.sort((x, y) => progress(y) - progress(x) || Number(y.phase === "final") - Number(x.phase === "final") || (x.source === using ? -1 : y.source === using ? 1 : 0));
      using = found[0].source;
      return found[0];
    },
  };
}

export function seasonFrom(url: string | undefined): Season | null {
  const year = Number(new URL(url ?? "/", "http://x").searchParams.get("season"));
  return SEASONS[year] ?? null;
}

let override: ((season: Season) => Source) | null = null;
export const setSourceFactory = (f: typeof override) => { override = f; };
export const makeSource = (season: Season): Source => (override ?? upstream)(season);

export async function checkFeeds(season: Season) {
  const feeds = [...espnUrls(season).map((url) => ({ url, parse: parseEspn })), { url: mastersUrl(season), parse: parseMasters }];
  const names = new Map<string, string[]>();
  const report = await Promise.all(feeds.map(async ({ url, parse }) => {
    const t = Date.now();
    try {
      const snap = parse(await getJson(url), season);
      if (snap) names.set(url, snap.players.map((p) => p.id));
      return { url, ms: Date.now() - t, ok: !!snap, ...(snap ? { phase: snap.phase, players: snap.players.length, holes: progress(snap) } : { problem: "Answered, but without this tournament" }) };
    } catch (e) { return { url, ms: Date.now() - t, ok: false, problem: e instanceof Error ? e.message : "Failed" }; }
  }));
  // Spelling differences between feeds belong in src/shared/names.ts.
  const everyone = new Set([...names.values()].flat());
  return report.map((r) => ({ ...r, missing: names.has(r.url) ? [...everyone].filter((n) => !names.get(r.url)!.includes(n)) : undefined }));
}
