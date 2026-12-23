/**
 * Plays only the openings, between random league players of each level, and
 * reports how deep they know them and what they play: npm exec tsx src/cli/openingSim.ts 800 1500 2500
 */
import { Chess } from "chess.js";
import { bookChoice } from "../bots/repertoire";
import { bookMoves, openingName } from "../chess/openings";
import { createRng } from "../chess/rng";
import { createPool } from "../players/pool";
import { loadBookFile } from "./loadBook";

loadBookFile();
const pool = createPool(), rng = createRng(11);
for (const elo of process.argv.slice(2).map(Number)) {
  const near = pool.filter((p) => p.ratings.classical >= elo - (elo === 800 ? 0 : 25) && p.ratings.classical <= elo + 50 && (elo < 2450 || p.title === "GM"));
  const depths: number[] = [], first = new Map<string, number>(), families = new Map<string, number>(), N = 150;
  for (let g = 0; g < N; g++) {
    const sides = [near[Math.floor(rng() * near.length)]!, near[Math.floor(rng() * near.length)]!], c = new Chess();
    for (;;) { const p = sides[c.history().length % 2]!, m = bookChoice(c, p, p.ratings.classical, "classical", rng); if (!m) break; c.move(m); }
    const h = c.history(); depths.push(h.length / 2);
    first.set(h[0]!, (first.get(h[0]!) ?? 0) + 1);
    const f = openingName(h).split(":")[0]!; families.set(f, (families.get(f) ?? 0) + 1);
  }
  depths.sort((a, b) => a - b);
  const top = (m: Map<string, number>, n: number) => [...m].sort((a, b) => b[1] - a[1]).slice(0, n).map(([k, v]) => `${k} ${((100 * v) / N).toFixed(0)}%`).join(", ");
  console.log(`${elo}: moves known, middle ${depths[N / 2]} (${depths[N / 10]}-${depths[(N * 9) / 10]})  | ${top(first, 4)} | ${top(families, 6)}`);
}
const start = bookMoves(new Chess().fen()), sum = (k: number) => start.reduce((s, m) => s + (m.counts?.[k] ?? 0), 0);
[0, 1, 2, 3].forEach((k) => console.log("real, band", k, [...start].sort((a, b) => (b.counts?.[k] ?? 0) - (a.counts?.[k] ?? 0)).slice(0, 4).map((m) => `${m.san} ${((100 * m.counts![k]!) / sum(k)).toFixed(0)}%`).join(", ")));
