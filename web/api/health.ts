// Which feeds are answering right now, and how much golf each one has. Handy on tournament mornings.
import type { IncomingMessage, ServerResponse } from "node:http";
import { checkFeeds, seasonFrom } from "../src/server/source.js";

export default async function handler(req: IncomingMessage, res: ServerResponse) {
  const season = seasonFrom(req.url);
  res.setHeader("content-type", "application/json; charset=utf-8");
  res.setHeader("cache-control", "public, max-age=0, s-maxage=10");
  if (!season) { res.statusCode = 404; res.end('{"error":"Unknown season"}'); return; }
  res.end(JSON.stringify(await checkFeeds(season), null, 2));
}
