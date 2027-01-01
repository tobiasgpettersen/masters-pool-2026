// Daylight at Augusta in tournament week: the sun is up from about 7:04 AM to 7:55 PM Eastern.
type Rgb = [number, number, number];
interface Key { at: number; page: Rgb; sky: Rgb; strength: number }
const KEYS: Key[] = [
  { at: 5.5, page: [217, 225, 230], sky: [8, 20, 48], strength: 0.5 },
  { at: 7.1, page: [247, 229, 228], sky: [224, 112, 128], strength: 0.24 },
  { at: 9, page: [233, 240, 232], sky: [224, 190, 128], strength: 0 },
  { at: 17, page: [233, 240, 232], sky: [255, 176, 64], strength: 0 },
  { at: 19.2, page: [250, 234, 204], sky: [255, 150, 40], strength: 0.22 },
  { at: 20, page: [232, 222, 236], sky: [96, 48, 120], strength: 0.36 },
  { at: 21.5, page: [217, 225, 230], sky: [8, 20, 48], strength: 0.5 },
];

/** Page color and the tint laid over the course, for an hour of the day (0 to 24, Eastern). */
export function daylight(hour: number): { page: string; sky: string } {
  const h = ((hour % 24) + 24) % 24;
  const first = KEYS[0], last = KEYS[KEYS.length - 1];
  let a = last, b = last, t = 0;
  if (h > first.at && h < last.at) { const i = KEYS.findIndex((k) => k.at >= h); a = KEYS[i - 1]; b = KEYS[i]; t = (h - a.at) / (b.at - a.at); }
  const mix = (x: Rgb, y: Rgb) => x.map((v, i) => Math.round(v + (y[i] - v) * t)).join(" ");
  return { page: `rgb(${mix(a.page, b.page)})`, sky: `rgb(${mix(a.sky, b.sky)} / ${(a.strength + (b.strength - a.strength) * t).toFixed(3)})` };
}

const ET = new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", hour: "numeric", minute: "numeric", hourCycle: "h23" });
export function easternHour(now: number): number {
  const part = (t: string) => Number(ET.formatToParts(now).find((p) => p.type === t)?.value ?? 0);
  return part("hour") + part("minute") / 60;
}
