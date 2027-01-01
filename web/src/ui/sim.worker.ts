import { simulate } from "../shared/simulate";
import type { Entry, Snapshot } from "../shared/types";
self.onmessage = (e: MessageEvent<{ id: number; snap: Snapshot; entries: Entry[]; salaries: Record<string, number>; bonus: string[]; mine: string[] }>) => {
  const { id, snap, entries, salaries, bonus, mine } = e.data;
  postMessage({ id, result: simulate(snap, entries, salaries, bonus, mine) });
};
