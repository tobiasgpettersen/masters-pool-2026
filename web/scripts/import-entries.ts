// Turns two spreadsheets (saved as CSV) into the season file, and refuses to write it if anything is off.
//   npm run import-entries -- 2027 salaries.csv entries.csv
// salaries.csv: golfer, salary      ("bonus" or 0 marks a bonus player)
// entries.csv:  name, golfer 1, golfer 2, golfer 3, golfer 4, bonus player, predicted winning score
import { readFileSync, writeFileSync } from "node:fs";

function parseCsv(text: string): string[][] {
  const rows: string[][] = [[]];
  let cell = "", quoted = false;
  const t = text.replace(/^\uFEFF/, "").replace(/\r\n?/g, "\n");
  for (let i = 0; i < t.length; i++) {
    const c = t[i];
    if (quoted) { if (c === '"') { if (t[i + 1] === '"') { cell += '"'; i++; } else quoted = false; } else cell += c; }
    else if (c === '"') quoted = true;
    else if (c === "," || c === "\n") { rows.at(-1)!.push(cell.trim()); cell = ""; if (c === "\n") rows.push([]); }
    else cell += c;
  }
  rows.at(-1)!.push(cell.trim());
  return rows.filter((r) => r.some(Boolean));
}
const plain = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/ø/g, "o").replace(/æ/g, "ae").replace(/[^a-z]/g, "");
function distance(a: string, b: string): number {
  let row = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) { const next = [i]; for (let j = 1; j <= b.length; j++) next[j] = Math.min(row[j] + 1, next[j - 1] + 1, row[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)); row = next; }
  return row[b.length];
}
function entryId(name: string, used: Set<string>): string {
  let h = 2166136261;
  for (const c of name.toLowerCase()) h = Math.imul(h ^ c.charCodeAt(0), 16777619) >>> 0;
  let s = h.toString(36).slice(-5);
  while (used.has(s)) s += "x";
  used.add(s);
  return s;
}

const [year, salaryFile, entryFile] = process.argv.slice(2);
if (!/^\d{4}$/.test(year ?? "") || !salaryFile || !entryFile) { console.error("Usage: npm run import-entries -- 2027 salaries.csv entries.csv"); process.exit(1); }

const salaries: Record<string, number> = {}, bonusPlayers: string[] = [], problems: string[] = [];
for (const [name, value] of parseCsv(readFileSync(salaryFile, "utf8"))) {
  const bonus = /^(bonus|0)$/i.test(value ?? ""), n = Number(String(value).replace(/[$,]/g, ""));
  if (!bonus && !Number.isFinite(n)) { if (Object.keys(salaries).length) problems.push(`Salary for "${name}" is not a number: "${value}"`); continue; } // header
  salaries[name] = bonus ? 0 : n;
  if (bonus) bonusPlayers.push(name);
}
const known = new Map(Object.keys(salaries).map((n) => [plain(n), n]));
const resolve = (raw: string, who: string): string => {
  const hit = known.get(plain(raw));
  if (hit) return hit;
  const near = [...known].map(([k, n]) => [distance(plain(raw), k), n] as const).sort((a, b) => a[0] - b[0])[0];
  problems.push(`${who}: "${raw}" is not in the field${near && near[0] <= 4 ? `. Did they mean ${near[1]}?` : ""}`);
  return raw;
};

const used = new Set<string>(), names = new Map<string, number>();
const rows = parseCsv(readFileSync(entryFile, "utf8")).filter((r, i) => !(i === 0 && !Number.isFinite(Number(r[6] || NaN))));
const entries = rows.map((r, i) => {
  const [name = "", a = "", b = "", c = "", d = "", bonusRaw = "", w = ""] = r;
  const who = name || `Row ${i + 1}`;
  if (!name) problems.push(`${who}: no name`);
  names.set(name.toLowerCase(), (names.get(name.toLowerCase()) ?? 0) + 1);
  const picks = [a, b, c, d].map((p) => resolve(p, who)), bonus = resolve(bonusRaw, who);
  const spent = picks.reduce((t, p) => t + (salaries[p] ?? 0), 0);
  if (spent > 500) problems.push(`${who}: spent ${spent}, over the 500 cap`);
  if (new Set(picks).size < 4) problems.push(`${who}: picked the same golfer twice`);
  if (known.has(plain(bonus)) && !bonusPlayers.includes(bonus)) problems.push(`${who}: ${bonus} is not a bonus player`);
  const winning = Number(w);
  if (!(winning >= 240 && winning <= 330)) problems.push(`${who}: winning score "${w}" does not look right`);
  return { id: entryId(name, used), name, picks, bonus, winning };
});
for (const [n, k] of names) if (k > 1) problems.push(`${k} entries are named "${n}"`);
if (!entries.length) problems.push("No entries found");

if (problems.length) { console.error(`Nothing written. ${problems.length} to fix:\n` + problems.map((p) => `  ${p}`).join("\n")); process.exit(1); }
writeFileSync(new URL(`../src/data/${year}.json`, import.meta.url), JSON.stringify({ entries, salaries, bonusPlayers }));
console.log(`Wrote ${entries.length} entries and ${Object.keys(salaries).length} golfers. Set ready: true for ${year} in src/shared/seasons.ts to open the pool.`);
