/** Records the analyses the tests use: npm exec tsx src/insight/fixtures/record.ts [out.json]. Run it again after changing analyse.ts. */
import { Chess } from "chess.js";
import { writeFileSync } from "node:fs";
import { nodeEngine } from "../../cli/nodeEngine";
import { analysePosition, type PositionAnalysis } from "../analyse";

/** Moves from the start, or a FEN. */
const POSITIONS: Record<string, string> = {
  start: "",
  legal: "e4 e5 Nf3 d6 Bc4 Bg4 Nc3 g6 Nxe5",
  sacrifice: "e4 e5 Nf3 d6 Bc4 Bg4 Nc3 g6",
  attacked: "e4 e5 Nf3 Nc6 Bb5 a6 Ba4 b5",
  scholar: "e4 e5 Bc4 Nc6 Qh5",
  quiet: "e4 e5 Nf3 Nc6 Bb5 a6 Ba4 Nf6 O-O Be7 Re1 b5 Bb3 d6 c3 O-O",
  fork: "e4 e5 Nf3 Nc6 Bc4 Nf6 Ng5 d5 exd5 Nxd5 d4 Nxd4 c3",
  mate: "r1bq2r1/b4pk1/p1pp1p2/1p2pP2/1P2P1PB/3P4/1PPQ2P1/R3K2R w KQ - 0 1",
  mated: "7k/8/8/8/8/1r6/r7/6K1 w - - 0 1",
  tactic: "r3k3/ppp5/8/3N4/8/8/5PPP/6K1 w - - 0 1",
  endgame: "8/8/4k3/8/3PK3/8/8/8 w - - 0 1",
  recapture: "e4 d5 exd5 Qxd5 Nc3 Qa5 d4 Nf6 Nf3 Bg4 h3 Bxf3",
};
const engine = nodeEngine(), out: Record<string, PositionAnalysis> = {};
await engine.start();
for (const [name, at] of Object.entries(POSITIONS)) {
  const chess = new Chess(at.includes("/") ? at : undefined);
  if (!at.includes("/")) at.split(" ").filter(Boolean).forEach((m) => chess.move(m));
  const t = Date.now(), a = (await analysePosition(engine, chess.fen(), at.includes("/") ? null : chess.history({ verbose: true }).map((m) => m.lan)))!;
  out[name] = a;
  const { danger, mate, onlyMove, tactic, endgame } = a;
  console.log(`\n${name} ${Date.now() - t}ms depth ${a.depth} best ${a.best} ${JSON.stringify({ danger, mate, onlyMove, tactic, endgame })}`);
  console.log([...a.moves].sort((x, y) => x.loss - y.loss).map((m) => `${m.san}:${m.loss}${m.obvious ? "!" : m.looks ? "?" : ""}${m.trick === null ? "" : `t${m.trick}`}`).join(" "));
}
writeFileSync(process.argv[2] ?? "src/insight/fixtures/analyses.json", JSON.stringify(out).replace(/("\w+":\{"fen")/g, "\n$1") + "\n");
engine.close(); process.exit(0);
