export interface Season {
  year: number;
  /** ESPN event id, once known. Until then the event is found by name and date. */
  espnId?: string;
  /** First and last competition day, YYYYMMDD. */
  start: string;
  end: string;
  /** First tee shot, used for the countdown. */
  firstTee: string;
  /** False until the entries file has been imported. */
  ready: boolean;
}

export const SEASONS: Record<number, Season> = {
  2026: { year: 2026, espnId: "401811941", start: "20260409", end: "20260412", firstTee: "2026-04-09T07:40:00-04:00", ready: true },
  2027: { year: 2027, start: "20270408", end: "20270411", firstTee: "2027-04-08T07:40:00-04:00", ready: false },
};
export const CURRENT = 2027;

export const PAYOUTS: [from: number, to: number, dollars: number][] = [
  [1, 1, 1200], [2, 2, 800], [3, 3, 500], [4, 4, 400], [5, 5, 250], [6, 10, 100],
  [11, 15, 75], [16, 25, 50], [26, 35, 35], [36, 40, 25], [41, 41, 10],
];
export const PAID_PLACES = 41;
export const SALARY_CAP = 500;
export const payoutFor = (place: number): number => PAYOUTS.find(([a, b]) => place >= a && place <= b)?.[2] ?? 0;
