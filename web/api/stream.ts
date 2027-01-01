import type { IncomingMessage, ServerResponse } from "node:http";
import { hubFor } from "../src/server/hub.js";
import { seasonFrom } from "../src/server/source.js";

/** Hang up cleanly before the platform's 800 s limit; browsers reconnect. `&for=5` ends a test sooner. */
const LIFETIME_S = 780;

export default function handler(req: IncomingMessage, res: ServerResponse) {
  const season = seasonFrom(req.url);
  if (!season) { res.statusCode = 404; res.end("Unknown season"); return; }
  const asked = Number(new URL(req.url ?? "/", "http://x").searchParams.get("for")) || LIFETIME_S;
  res.writeHead(200, {
    "content-type": "text/event-stream; charset=utf-8",
    "cache-control": "no-cache, no-transform",
    connection: "keep-alive",
    "x-accel-buffering": "no",
  });
  res.write("retry: 1000\n\n");
  return new Promise<void>((done) => {
    const leave = hubFor(season).join((m) => { res.write(`data: ${JSON.stringify(m)}\n\n`); });
    const beat = setInterval(() => res.write(": still here\n\n"), 20_000);
    let closed = false;
    const close = () => {
      if (closed) return;
      closed = true;
      clearInterval(beat); clearTimeout(end); leave(); res.end(); done();
    };
    const end = setTimeout(close, Math.min(LIFETIME_S, Math.max(1, asked)) * 1000);
    req.on("close", close);
    res.on("close", close);
    res.on("error", close);
  });
}
