// Scoring feeds and entry sheets spell golfers differently. Left is the feed, right is the pool sheet.
const ALIASES: Record<string, string> = {
  "sam stevens": "samuel stevens",
  "johnny keefer": "john keefer",
  "nico echavarria": "nicolas echavarria",
};

export function nameKey(name: string): string {
  const n = name
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/ø/g, "o").replace(/æ/g, "ae").replace(/ð/g, "d").replace(/ł/g, "l").replace(/đ/g, "d")
    .replace(/\s+/g, " ")
    .trim();
  return ALIASES[n] ?? n;
}
