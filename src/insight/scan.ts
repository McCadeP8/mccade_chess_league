/**
 * The whole game, position by position: how it stood, the best move and the
 * next best one. For the graph, the grades and "you played, best was".
 */
import { Chess } from "chess.js";
import type { Analysis, Engine } from "../bots/engine";
import { MATE } from "../bots/engine";

export interface ScanSpot {
  /** Centipawns for the side to move, mates near 10,000. */ readonly cp: number;
  /** The best line, starting with the best move. Empty once the game is over. */ readonly line: readonly string[];
  /** The score of the second-best move, if there is one. */ readonly second?: number;
}
/** One spot for every position, so one more than there are moves. Shorter while it is being worked out. */
export type Scan = readonly ScanSpot[];

const LINE = 8, ENOUGH = 8;
function spotOf(fen: string, a: Analysis, want: number): ScanSpot | null {
  for (let d = a.depth; d >= 1; d--) {
    const at = [...(a.byDepth[d] ?? [])].sort((x, y) => y[1] - x[1]);
    if (at.length < want) continue;
    const chess = new Chess(fen), line: string[] = [];
    for (const u of (a.lines[d]!.get(at[0]![0]) ?? at[0]![0]).split(" ").slice(0, LINE)) { try { line.push(chess.move({ from: u.slice(0, 2), to: u.slice(2, 4), promotion: u[4] }).san); } catch { break; } }
    return { cp: at[0]![1], line, ...(at[1] ? { second: at[1][1] } : {}) };
  }
  return null;
}
/** Runs behind everything else the engine is asked, so a game or a try on the board never waits for it. Null if given up. */
export async function scanGame(engine: Engine, sans: readonly string[], o: { ms?: number; signal?: AbortSignal; onPart?: (s: Scan) => void } = {}): Promise<Scan | null> {
  const chess = new Chess(), ucis: string[] = [], out: ScanSpot[] = [];
  for (let ply = 0; ply <= sans.length; ply++) {
    const fen = chess.fen(), legal = chess.moves().length;
    if (!legal || chess.isInsufficientMaterial()) out.push({ cp: chess.isCheckmate() ? -MATE : 0, line: [] });
    else {
      const want = Math.min(2, legal);
      let spot: ScanSpot | null = null;
      for (let tries = 0; !spot; tries++) {
        const a = await engine.analyse(fen, { depth: 18, multiPv: want, ms: o.ms ?? 130, history: { moves: [...ucis] }, background: true, signal: o.signal });
        if (o.signal?.aborted) return null;
        if (!a.stopped || a.depth >= ENOUGH || tries >= 200) spot = spotOf(fen, a, want) ?? (tries >= 200 ? { cp: 0, line: [] } : null);
      }
      out.push(spot);
    }
    if (ply < sans.length) ucis.push(chess.move(sans[ply]!).lan);
    if (ply % 4 === 3) o.onPart?.([...out]);
  }
  return out;
}
