// One poller per server instance, shared by every connected phone. Viewers never touch the scoring feed:
// 500 people watching costs the feed the same as one.
import { diff } from "../shared/diff.js";
import type { HoleEvent, Message, Snapshot } from "../shared/types.js";
import type { Season } from "../shared/seasons.js";
import { makeSource, type Source } from "./source.js";

const LIVE_MS = 3_000, QUIET_MS = 15_000, IDLE_MS = 60_000;
const KEEP_EVENTS = 120;

const roster = (s: Snapshot) => s.players.map((p) => p.id).sort().join();

export class Hub {
  /** Each viewer, and whether they hold a snapshot that changes can be applied to. */
  private clients = new Map<(m: Message) => void, boolean>();
  private snapshot: Snapshot | null = null;
  private events: HoleEvent[] = [];
  private seq = 0;
  private checkedAt = 0;
  private timer: ReturnType<typeof setTimeout> | null = null;
  private polling = false;
  private lastChange = 0;
  constructor(private source: Source, private liveMs = LIVE_MS) {}

  join(send: (m: Message) => void): () => void {
    const fresh = this.snapshot && Date.now() - this.checkedAt < IDLE_MS * 2 ? this.snapshot : null;
    this.clients.set(send, !!fresh); // otherwise the next poll brings them up to date
    if (fresh) send(this.full(fresh));
    if (!this.timer && !this.polling) void this.poll();
    return () => {
      this.clients.delete(send);
      if (!this.clients.size && this.timer) { clearTimeout(this.timer); this.timer = null; }
    };
  }

  private full(snapshot: Snapshot): Message {
    return { type: "snapshot", seq: this.seq, checkedAt: this.checkedAt, snapshot, events: this.events };
  }
  private broadcast(m: Message) {
    for (const [send, ready] of this.clients) {
      if (ready || m.type === "stale" || !this.snapshot) send(m);
      else { send(this.full(this.snapshot)); this.clients.set(send, true); }
    }
  }

  private interval(): number {
    const s = this.snapshot;
    if (!s) return 5_000;
    if (s.phase === "final" || s.phase === "pre") return IDLE_MS;
    return Date.now() - this.lastChange < 20 * 60_000 ? this.liveMs : QUIET_MS; // overnight and delays
  }

  private async poll() {
    this.polling = true;
    this.timer = null;
    try {
      const next = await this.source.read();
      const now = Date.now();
      this.checkedAt = now;
      const prev = this.snapshot;
      if (!prev || prev.eventId !== next.eventId || roster(prev) !== roster(next)) {
        this.snapshot = next; this.seq++; this.lastChange = now;
        this.broadcast(this.full(next));
      } else {
        const d = diff(prev, next, now);
        this.snapshot = next;
        if (d.changed) {
          this.seq++; this.lastChange = now;
          this.events = [...this.events, ...d.events].slice(-KEEP_EVENTS);
          const { players: _, ...meta } = next;
          this.broadcast({ type: "delta", seq: this.seq, checkedAt: now, meta, players: d.players, events: d.events });
        } else this.broadcast({ type: "tick", seq: this.seq, checkedAt: now });
      }
    } catch (e) {
      this.broadcast({ type: "stale", seq: this.seq, checkedAt: this.checkedAt, reason: e instanceof Error ? e.message : "Feed error" });
    } finally {
      this.polling = false;
      if (this.clients.size) this.timer = setTimeout(() => void this.poll(), this.interval());
    }
  }
}

const hubs = new Map<number, Hub>();
export function hubFor(season: Season): Hub {
  let h = hubs.get(season.year);
  if (!h) hubs.set(season.year, (h = new Hub(makeSource(season))));
  return h;
}
