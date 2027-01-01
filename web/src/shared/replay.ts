import type { Player, Snapshot } from "./types.js";

/** Replay clock: each tournament day runs this many minutes from first tee shot to last putt. */
export const DAY_MINUTES = 660;
const PER_HOLE = 14;

/**
 * Plausible tee sheets, since feeds drop tee times once play ends: threesomes in the first two rounds,
 * leaders last at the weekend. Gives each player's holes finished at a replay minute.
 */
export function clockHoles(full: Snapshot, minute: number): (p: Player, i: number) => number {
  const day = Math.min(3, Math.floor(minute / DAY_MINUTES));
  const at = minute - day * DAY_MINUTES;
  const order = full.players.map((_, i) => i).filter((i) => day < 2 || full.players[i].thru[day] > 0);
  if (day < 2) order.sort((a, b) => ((a * 37) % 97) - ((b * 37) % 97));
  else {
    const sum = (i: number) => full.players[i].toPar.slice(0, day).reduce((x, y) => x + y, 0);
    order.sort((a, b) => sum(b) - sum(a));
  }
  if (day === 1) order.reverse();
  const size = day < 2 ? 3 : 2;
  const groups = Math.ceil(order.length / size);
  const gap = (DAY_MINUTES - PER_HOLE * 18 - 20) / Math.max(1, groups - 1);
  const slot = new Map(order.map((i, k) => [i, Math.floor(k / size) * gap]));
  return (_, i) => {
    const off = slot.get(i);
    return day * 18 + (off === undefined ? (at > 0 ? 18 : 0) : Math.max(0, Math.min(18, Math.floor((at - off) / PER_HOLE))));
  };
}
