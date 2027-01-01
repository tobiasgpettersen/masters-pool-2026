// Wire format shared by the server and the browser.

/** One golfer. Scores use golf convention: negative is under par. */
export interface Player {
  id: string;
  name: string;
  country?: string;
  status: "active" | "cut" | "wd" | "dq";
  /** Strokes per hole for each round: 18 base-36 characters, "." when not played. May be all dots. */
  holes: [string, string, string, string];
  /** Holes finished per round (reliable even when hole detail is missing). */
  thru: [number, number, number, number];
  /** Score to par per round so far. */
  toPar: [number, number, number, number];
  /** Next or current tee time, ISO 8601. */
  tee?: string;
}

export type Phase = "pre" | "live" | "suspended" | "final";

export interface Snapshot {
  eventId: string;
  eventName: string;
  phase: Phase;
  source: string;
  /** Set when the source has named a champion (settles a playoff). */
  winnerId?: string;
  players: Player[];
}

export interface HoleEvent {
  /** Epoch ms when our server first saw it. */
  at: number;
  playerId: string;
  round: number;
  hole: number;
  strokes: number;
}

export type Message =
  | { type: "snapshot"; seq: number; checkedAt: number; snapshot: Snapshot; events: HoleEvent[] }
  | { type: "delta"; seq: number; checkedAt: number; meta: Omit<Snapshot, "players">; players: Player[]; events: HoleEvent[] }
  | { type: "tick"; seq: number; checkedAt: number }
  | { type: "stale"; seq: number; checkedAt: number; reason: string };

export interface Entry {
  id: string;
  name: string;
  /** Four salary-cap golfers. */
  picks: string[];
  bonus: string;
  /** Predicted winning score, in strokes. Breaks ties. */
  winning: number;
  /**
   * Points the official results sheet added or took away from what the rules give. Applied at the final.
   * Set (even to 0) only for a season with a published sheet, where entries level on points also share a place.
   */
  sheet?: number;
  /** A place typed into the sheet by hand, which keeps the entry apart from others level on points. */
  sheetRank?: number;
}

export interface SeasonData {
  entries: Entry[];
  salaries: Record<string, number>;
  bonusPlayers: string[];
}
