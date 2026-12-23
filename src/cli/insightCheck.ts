/**
 * Check "obvious" against real people: npm exec tsx src/cli/insightCheck.ts <games.txt> [low] [high] [seconds] [seed]
 * Games as written by extractGames.ts. Two questions about players rated low to high:
 * 1. How often do they play a move we would lock? (looks counted on every move, then checked by the engine)
 * 2. How hard to see through are the blunders they do play? (a sample, analysed in full)
 */
import { Chess } from "chess.js";
import { readFileSync } from "node:fs";
import { createRng } from "../chess/rng";
import { MATE } from "../bots/engine";
import { analysePosition, passed, worth } from "../insight/analyse";
import { boardOf, hangs } from "../insight/see";
import { nodeEngine } from "./nodeEngine";

const [file = "", low = "1400", high = "1800", seconds = "100", seed = "1"] = process.argv.slice(2);
const rng = createRng(Number(seed)), end = Date.now() + Number(seconds) * 1000, engine = nodeEngine();
await engine.start();
const games = readFileSync(file, "utf8").split("\n").filter(Boolean).map((l) => { const [head, moves] = l.split("\t"), [w, b] = head!.split(" ").map(Number); return { elos: [w!, b!], sans: moves!.split(" ") }; })
  .filter((g) => g.elos.some((e) => e >= Number(low) && e <= Number(high))).sort(() => rng() - 0.5);
const score = async (chess: Chess) => { if (chess.isCheckmate()) return -MATE; if (chess.isGameOver()) return 0; const a = await engine.analyse(chess.fen(), { depth: 12, multiPv: 1, ms: 400 }); return [...a.byDepth[a.depth]!.values()][0]!; };
let moves = 0, looks = 0, obvious = 0, sampled = 0;
const blunders: { trick: number; obvious: boolean }[] = [], offered = { obvious: 0, bad: 0, legal: 0, positions: 0 }, played: string[] = [];
const half = Date.now() + (end - Date.now()) / 2;
for (const g of games) {
  if (Date.now() > end) break;
  const chess = new Chess(), history: string[] = [];
  for (const [ply, san] of g.sans.entries()) {
    const elo = g.elos[ply % 2]!, before = chess.fen(), threat = passed(chess);
    let m; try { m = chess.move(san); } catch { break; }
    if (ply >= 12 && elo >= Number(low) && elo <= Number(high)) {
      moves++;
      const hung = hangs(boardOf(before), m.lan) >= 2, mated = !chess.isGameOver() && chess.moves().some((x) => x.endsWith("#")) && !(threat && new Chess(threat).moves().some((x) => x.endsWith("#")));
      // Every suspicious move is judged; of the others, a few are, looking for blunders of the harder kind.
      if (hung || mated || (Date.now() < half ? false : rng() < 0.35)) {
        const after = await score(chess); chess.undo();
        const loss = worth(await score(chess)) + worth(after);
        if (hung || mated) { looks++; if (loss >= 150) { obvious++; played.push(`${elo} ${before} ${san} ${loss}`); } } else sampled++;
        if (Date.now() > half && loss >= 150) {
          const a = await analysePosition(engine, before, history, { ms: 6000 }), f = a?.moves.find((x) => x.uci === m.lan);
          if (a && f?.trick != null) {
            blunders.push({ trick: f.trick, obvious: f.obvious });
            offered.positions++; offered.legal += a.moves.length; offered.bad += a.moves.filter((x) => x.trick !== null).length; offered.obvious += a.moves.filter((x) => x.obvious).length;
          }
        }
        chess.move(san);
      }
    }
    history.push(m.lan);
  }
}
engine.close();
console.log(JSON.stringify({ low: +low, high: +high, moves, looks, obvious, sampled, hidden: blunders.filter((b) => !b.obvious).length, tricks: blunders.filter((b) => !b.obvious).map((b) => b.trick).sort((a, b) => a - b), offered }));
console.error(played.slice(0, 12).join("\n"));
process.exit(0);
