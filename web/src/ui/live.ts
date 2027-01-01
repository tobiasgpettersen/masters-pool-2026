import { useEffect, useRef, useState } from "react";
import { applyPlayers } from "../shared/diff";
import type { HoleEvent, Message, Snapshot } from "../shared/types";

export type Link = "connecting" | "live" | "backup" | "offline";
export interface Live { snapshot: Snapshot | null; events: HoleEvent[]; link: Link; checkedAt: number }

const SILENCE_MS = 75_000; // the server speaks at least once a minute
const FIRST_WORD_MS = 12_000; // a new stream should speak almost at once; some proxies hold it back
const BACKUP_MS = 5_000;

/** Holds a stream open, patches state as changes arrive, and polls if the stream cannot be kept. */
export function useLive(year: number, enabled: boolean): Live {
  const [live, setLive] = useState<Live>({ snapshot: null, events: [], link: "connecting", checkedAt: 0 });
  const seq = useRef(-1);

  useEffect(() => {
    if (!enabled) return;
    let es: EventSource | null = null, dead = false, fails = 0, heard = Date.now(), spoke = false;
    let backup: ReturnType<typeof setInterval> | undefined, retry: ReturnType<typeof setTimeout> | undefined;
    let hide: ReturnType<typeof setTimeout> | undefined;

    const take = (m: Message, link: Link) => {
      setLive((was) => {
        switch (m.type) {
          case "snapshot": return { snapshot: m.snapshot, events: m.events.length ? m.events : was.events, link, checkedAt: m.checkedAt };
          case "delta": return was.snapshot
            ? { snapshot: applyPlayers(was.snapshot, m.meta, m.players), events: [...was.events, ...m.events].slice(-200), link, checkedAt: m.checkedAt }
            : was;
          case "tick": return { ...was, link, checkedAt: m.checkedAt };
          case "stale": return { ...was, link: "offline" };
        }
      });
    };
    const open = () => {
      if (dead || es) return;
      heard = Date.now(); spoke = false;
      es = new EventSource(`/api/stream?season=${year}`);
      es.onmessage = (ev) => {
        const m = JSON.parse(ev.data) as Message;
        heard = Date.now(); spoke = true;
        // A gap means we missed a change: reconnect for a fresh snapshot rather than patch a hole.
        if (m.type === "delta" && m.seq !== seq.current + 1) { shut(); open(); return; }
        seq.current = m.seq;
        fails = 0; stopBackup();
        take(m, "live");
      };
      es.onerror = () => {
        shut();
        if (++fails >= 2) startBackup();
        clearTimeout(retry);
        retry = setTimeout(open, Math.min(30_000, 500 * 2 ** fails));
      };
    };
    const shut = () => { es?.close(); es = null; };
    const pull = () => fetch(`/api/snapshot?season=${year}`)
      .then((r) => { if (!r.ok) throw new Error(String(r.status)); return r.json(); })
      .then((m: Message) => { if (!dead && backup) take(m, "backup"); })
      .catch(() => { if (!dead) setLive((w) => ({ ...w, link: "offline" })); });
    const startBackup = () => { if (!backup) { backup = setInterval(pull, BACKUP_MS); void pull(); } };
    const stopBackup = () => { clearInterval(backup); backup = undefined; };

    const watchdog = setInterval(() => {
      // Silence counts as a failure: poll while we keep trying for a stream that works.
      if (!es || Date.now() - heard < (spoke || fails ? SILENCE_MS : FIRST_WORD_MS)) return;
      fails++; startBackup(); shut(); open();
    }, 4_000);
    const onVisible = () => {
      clearTimeout(hide);
      if (document.hidden) hide = setTimeout(() => { clearTimeout(retry); shut(); stopBackup(); }, 60_000);
      else if (!es) { fails = 0; clearTimeout(retry); open(); }
    };
    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener("online", onVisible);
    open();
    return () => {
      dead = true; shut(); stopBackup(); clearInterval(watchdog); clearTimeout(retry); clearTimeout(hide);
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("online", onVisible);
    };
  }, [year, enabled]);
  return live;
}
