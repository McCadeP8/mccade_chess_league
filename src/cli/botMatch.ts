/**
 * Measure the bots: npm run bot-match -- <elo> <elo> [seconds] [seed]
 * Real players from the league rated near each number play each other, and the
 * score is compared with the Elo formula. Also reports how accurately each
 * side plays (average centipawn loss, judged by a separate, deeper search)
 * when a fifth argument, "loss", is given.
 */
import { Chess, type Move } from "chess.js";
import { chooseMove, wantsToResign } from "../bots/bot";
import { createRng } from "../chess/rng";
import { expectedScore } from "../game/elo";
import { createPool } from "../players/pool";
import { loadBookFile } from "./loadBook";
import { nodeEngine } from "./nodeEngine";

const [a = "1600", b = "1200", seconds = "45", seed = "1", loss] = process.argv.slice(2);
loadBookFile();
const pool = createPool(), rng = createRng(Number(seed) * 7919);
const engine = nodeEngine(), judge = nodeEngine();
await Promise.all([engine.start(), judge.start()]);
const end = Date.now() + Number(seconds) * 1000;
const near = (elo: number) => { const c = pool.filter((p) => Math.abs(p.ratings.classical - elo) <= 25); return c[Math.floor(rng() * c.length)]!; };
const evaluate = async (chess: Chess) => { const r = await judge.analyse(chess.fen(), { depth: 13, multiPv: 1, ms: 80 }); return Math.max(-1000, Math.min(1000, [...r.byDepth[r.depth]!.values()][0]!)); };
let win = 0, draw = 0, lost = 0, plies = 0, book = 0, expected = 0;
const cpl: [number[], number[]] = [[], []];
for (let g = 0; Date.now() < end; g++) {
  const sides = [near(Number(a)), near(Number(b))], evals: [number[], number[]] = [[], []];
  const aWhite = g % 2 === 0, chess = new Chess(), moves: Move[] = [];
  let result: number | null = null, level = 0, theory = 0;
  while (result === null && !chess.isGameOver()) {
    if (Date.now() > end + 5000) break;
    const i = (chess.turn() === "w") === aWhite ? 0 : 1, p = sides[i]!;
    const c = await chooseMove({ chess, player: p, elo: p.ratings.classical, speed: "classical", clockMs: 600_000, incrementMs: 10_000, moves }, engine, rng);
    if (c.fromBook) theory++;
    const before = loss && !c.fromBook ? await evaluate(chess) : null;
    moves.push(chess.move(c.san));
    if (before !== null && Math.abs(before) < 500) cpl[i]!.push(chess.isGameOver() ? 0 : Math.max(0, before + (await evaluate(chess))));
    evals[i]!.push(c.evalCp);
    const n = moves.length;
    // Resign as in the game; agree draws once strong players have sat at level for a while, as people do.
    if (!c.fromBook && wantsToResign(p.ratings.classical, evals[i]!, 1e6)) result = 1 - i === 0 ? 1 : 0;
    level = !c.fromBook && Math.abs(c.evalCp) < 20 ? level + 1 : 0;
    if (p.ratings.classical > 1900 && n >= 70 && level >= 10) result = 0.5;
    if (n >= 300) result = 0.5;
  }
  if (result === null) { if (!chess.isGameOver()) break; result = chess.isCheckmate() ? ((chess.turn() === "b") === aWhite ? 1 : 0) : 0.5; }
  if (result === 1) win++; else if (result === 0) lost++; else draw++;
  plies += moves.length; book += theory;
  expected += expectedScore(sides[0]!.ratings.classical, sides[1]!.ratings.classical);
}
engine.close(); judge.close();
const n = win + draw + lost, mean = (x: number[]) => (x.length ? Math.round(x.reduce((p, q) => p + q, 0) / x.length) : null);
console.log(JSON.stringify({ a: +a, b: +b, n, win, draw, lost, expected: +expected.toFixed(2), plies, book, ...(loss ? { lossA: mean(cpl[0]), lossB: mean(cpl[1]), blundersA: cpl[0].filter((x) => x >= 200).length, blundersB: cpl[1].filter((x) => x >= 200).length } : {}) }));
process.exit(0);
