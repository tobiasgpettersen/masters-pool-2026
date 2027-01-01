# Masters Pool

Live pool site. Runs on Vercel with this folder (`web`) as the project root. The 2026 page at the top of the repository is untouched.

## How live scoring works

1. Each phone opens `/api/stream` and keeps it open.
2. One poller per server instance reads ESPN and the Masters.com scoreboard every 3 seconds while golf is being played, every 15 during overnight and weather breaks, and every 60 before and after the tournament. It uses whichever feed has recorded more golf.
3. When a hole is posted, only the players who changed are pushed to every phone. Standings, prizes and odds are worked out on the phone.
4. If a network blocks streaming, the page falls back to `/api/snapshot` every 5 seconds.

Both feeds are public but undocumented, so they can change without notice. Parsers live in `src/server/feeds.ts` and reject anything that looks wrong.

## Screens

- **Course** is the home screen: your golfers on the hole they are playing, and a roar sized by how much of the pool a score helps. `src/shared/fun.ts` holds the thresholds.
- **Recap** and **Bouquet** open from the Course screen or any entry. A recap exists for each finished round.
- **Jacket** shows who has led the pool, the daily crystal and the final-round pairings. Hole-by-hole history counts every golfer as playing each hole together, because the feeds do not say when a hole was played.
- Add `&tv=1` to the address for the clubhouse screen, which fills a TV and keeps it awake.
- Page colors follow the time of day in Augusta (`src/shared/light.ts`).

The course map is traced from OpenStreetMap (ODbL). Keep the credit in the footer.

## Commands

- `npm run dev` runs the site against the real feeds.
- `npm run mock` plays a simulated tournament. Open `/?year=2026&live`.
- `npm test` checks scoring against the 2026 page's own code.
- `npm run import-entries -- 2027 salaries.csv entries.csv` validates and loads a season.

## Opening a season

1. Import the entries. The script lists misspelled golfers, entries over the cap and duplicate names, and writes nothing until they are fixed.
2. In `src/shared/seasons.ts`, check the prizes and first tee time, then set `ready: true`.
