/**
 * A bank of analysed positions, so timings can be tuned without playing thousands of games.
 * npm exec tsx src/insight/tools/bank.ts <seconds> <seed> >> bank.jsonl
 * Bots of 1400 to 2800 play each other; about one middlegame or endgame position in four is analysed.
 */
import { Chess, type Move } from "chess.js";
import { chooseMove } from "../../bots/bot";
import { createRng } from "../../chess/rng";
import { loadBookFile } from "../../cli/loadBook";
import { nodeEngine } from "../../cli/nodeEngine";
import { createPool } from "../../players/pool";
import { analysePosition, type PositionAnalysis } from "../analyse";

export interface Banked { readonly a: PositionAnalysis; readonly history: readonly string[] }

const [seconds = "60", seed = "1"] = process.argv.slice(2);
loadBookFile();
const pool = createPool().filter((p) => p.ratings.classical >= 1400), rng = createRng(Number(seed) * 104729), engine = nodeEngine(), end = Date.now() + Number(seconds) * 1000;
await engine.start();
while (Date.now() < end) {
  // Two players of about the same strength, of any level.
  const target = 1400 + rng() * 1400, near = pool.filter((p) => Math.abs(p.ratings.classical - target) < 80), pick = () => near[Math.floor(rng() * near.length)]!;
  if (!near.length) continue;
  const sides = [pick(), pick()], chess = new Chess(), moves: Move[] = [];
  while (!chess.isGameOver() && moves.length < 140 && Date.now() < end) {
    const p = sides[moves.length % 2]!;
    const c = await chooseMove({ chess, player: p, elo: p.ratings.classical, speed: "classical", clockMs: 600_000, incrementMs: 10_000, moves }, engine, rng);
    if (!c.fromBook && Math.abs(c.evalCp) > 700) break;
    if (!c.fromBook && rng() < 1 / 4) {
      const history = moves.map((m) => m.lan), a = await analysePosition(engine, chess.fen(), history, { ms: 5000 });
      if (a) process.stdout.write(`${JSON.stringify({ a, history } satisfies Banked)}\n`);
    }
    moves.push(chess.move(c.san));
  }
}
engine.close(); process.exit(0);
