// Plain JSON fallback for networks that block streaming. The CDN absorbs the traffic.
import type { IncomingMessage, ServerResponse } from "node:http";
import { makeSource, seasonFrom } from "../src/server/source.js";
import type { Message } from "../src/shared/types.js";

export default async function handler(req: IncomingMessage, res: ServerResponse) {
  const season = seasonFrom(req.url);
  res.setHeader("content-type", "application/json; charset=utf-8");
  if (!season) { res.statusCode = 404; res.end('{"error":"Unknown season"}'); return; }
  try {
    const snapshot = await makeSource(season).read();
    const keep = snapshot.phase === "final" ? 3600 : 3;
    res.setHeader("cache-control", `public, max-age=0, s-maxage=${keep}, stale-while-revalidate=${keep * 3}`);
    const m: Message = { type: "snapshot", seq: 0, checkedAt: Date.now(), snapshot, events: [] };
    res.end(JSON.stringify(m));
  } catch (e) {
    res.statusCode = 502;
    res.setHeader("cache-control", "no-store");
    res.end(JSON.stringify({ error: e instanceof Error ? e.message : "Feed error" }));
  }
}
