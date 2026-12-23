import { expect, it } from "vitest";
import { nodeEngine } from "../../cli/nodeEngine";
import { ENDGAMES, goalReached } from "../../career/endgames";
import { bestMove, playLine, rateMoves, verdict } from "./train-lib";
import type { Move } from "chess.js";

it("asks the engine for moves, judges every move, and stops when told to", async () => {
  const engine = nodeEngine(), signal = new AbortController().signal;
  try {
    await engine.start();
    const fen = playLine("e4 e5 Nf3 Nc6 Bc4 Nd4".split(" ")).at(-1)!.after, rated = (await rateMoves(engine, fen, signal))!;
    expect(rated.size).toBeGreaterThan(25);
    expect(rated.get("Nxd4")!.loss).toBeLessThan(40);
    expect(rated.get("Ng5")!.loss).toBeGreaterThan(200);
    expect(rated.get("Ng5")!.line.slice(0, 2)).toEqual(["Ng5", "Qxg5"]);
    // The engine against itself, as in endgame practice: the easy mate is played out.
    const e = ENDGAMES.find((x) => x.id === "queen-mate")!, moves: Move[] = [];
    let end = null;
    while (!end && moves.length < 60) { const a = await bestMove(engine, moves.at(-1)?.after ?? e.fen, signal, 80); moves.push(playLine([a!.san], moves.at(-1)?.after ?? e.fen)[0]!); end = verdict(e.fen, moves, e.side); }
    expect(end && goalReached(e, end.result)).toBe(true);
    expect(await bestMove(engine, moves.at(-1)!.after, signal)).toBeNull();
    const gone = new AbortController();
    gone.abort();
    expect(await rateMoves(engine, fen, gone.signal)).toBeNull();
  } finally { engine.close(); }
}, 60_000);
