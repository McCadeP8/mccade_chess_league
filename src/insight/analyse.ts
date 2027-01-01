/**
 * Works out everything the player could come to see in a position: how bad
 * each move is, how hard that is to notice, and what there is to find. It is
 * all plain data, so it can be saved with the game; insight.ts then decides
 * when each thing is seen.
 */
import { Chess } from "chess.js";
import { MATE, type Analysis, type Engine } from "../bots/engine";
import { VALUE, boardOf, exchange, hangs, material, push, squareAt, swing, type Board, type Side } from "./see";

export interface MoveFacts {
  readonly san: string; readonly uci: string;
  /** Final score in centipawns for the player, mates as engine.ts codes them. */
  readonly cp: number;
  /** Centipawns worse than the best move. */
  readonly loss: number;
  /** The loss as it looked at each depth (index = depth), null where unknown. */
  readonly lossAt: readonly (number | null)[];
  /** What the opponent does about it, starting with their reply. Filled for moves that lose 30 or more. */
  readonly punish: readonly string[];
  /** Hangs the piece it moves, or allows mate in one, with its own doing. The loss decides whether it is a blunder. */
  readonly looks: "hangs" | "mate" | null;
  /** Both: it looks like a blunder and loses at least 150. */
  readonly obvious: boolean;
  /** How hard it is to see through. Only for moves that lose at least 150. */
  readonly trick: number | null;
  /**
   * How much there is to check before you can trust it: 0 for a safe, simple move, 10 or so for a
   * line where you must keep finding the only move. Only for the best few moves.
   */
  readonly sharp?: number;
  /** The depth you have to reach to like it. */
  readonly likedFrom?: number;
}
export interface PositionAnalysis {
  readonly fen: string; readonly depth: number;
  readonly best: string;
  /** How play goes on after the best move, starting with it: SAN, up to 8 half-moves. */
  readonly bestLine: readonly string[];
  /** Six pieces or fewer besides kings and pawns. */
  readonly endgame: boolean;
  readonly moves: readonly MoveFacts[];
  /** What there is to find, each with the depth at which it shows. */
  readonly danger: { readonly depth: number; readonly squares: readonly string[]; readonly points: number } | null;
  readonly mate: { readonly depth: number; readonly moves: number; readonly side: "you" | "them" } | null;
  readonly onlyMove: { readonly depth: number } | null;
  readonly tactic: { readonly depth: number; readonly square: string; readonly points: number } | null;
  /** You are in the middle of a combination you started last move, so its next move is already worked out. */
  readonly followUp?: boolean;
}

export const OBVIOUS_POINTS = 2, BAD = 150;
/** The moves worth liking: the best three at most, none more than this many centipawns behind. */
export const LIKED = { most: 3, within: 60 } as const;
/** Moves in a mate, positive for the side to move, or null. */
export const mateIn = (cp: number) => (Math.abs(cp) < MATE - 2000 ? null : ((MATE - Math.abs(cp)) / 10) * Math.sign(cp));
/** Being nineteen pawns up is no better than twelve; a mate is a little better, and quicker mates better still. */
export function worth(cp: number): number {
  const n = mateIn(cp);
  return n === null ? Math.max(-1200, Math.min(1200, cp)) : Math.sign(n) * (1400 - 5 * Math.min(20, Math.abs(n)));
}
/** The shallowest depth from which something stays true all the way down, or null if it does not hold at the end. */
export function showsFrom(seen: readonly (boolean | null)[]): number | null {
  let from: number | null = null;
  for (let d = seen.length - 1; d >= 1 && seen[d] !== false; d--) if (seen[d]) from = d;
  return from;
}

/** The position with the other side to move, or null in check. */
export function passed(chess: Chess): string | null {
  if (chess.inCheck()) return null;
  const f = chess.fen().split(" ");
  return [f[0], f[1] === "w" ? "b" : "w", f[2], "-", "0", f[5]].join(" ");
}
/** Every piece of `side` that simple captures win at least 2 points from. No engine needed. */
export const loose = (board: Board, side: Side): string[] => board.flatMap((m, i) => (m && m.color === side && exchange(board, i, side === "w" ? "b" : "w") >= OBVIOUS_POINTS ? [squareAt(i)] : []));

/** What the searches found. Kept apart from running them, so tests can use recorded ones. */
export interface Searches { readonly all: Analysis; readonly top: Analysis | null; readonly pass: Analysis | null; /** For the best few moves: whether only one move was good enough at your next turns. */ readonly follow?: Readonly<Record<string, readonly boolean[]>> }

export async function analysePosition(engine: Engine, fen: string, history: readonly string[] | null, opts: { ms?: number; depth?: number; topDepth?: number; signal?: AbortSignal; /** A first judgement, as soon as every move has been looked at: good enough to tell bad moves, not for signals. */ onEarly?: (a: PositionAnalysis) => void } = {}): Promise<PositionAnalysis | null> {
  const s = await search(engine, fen, history, { ...opts, ...(opts.onEarly && { onAll: (all: Analysis) => { const a = judge(fen, history, { all, top: null, pass: null }); if (a) opts.onEarly!(a); } }) });
  return s && judge(fen, history, s);
}
/**
 * Three searches: every move, the best six more deeply, and what the opponent
 * would do if you passed. They run in the background, so a bot's move always
 * goes first; one that was interrupted is started again. Null if cancelled.
 */
export async function search(engine: Engine, fen: string, history: readonly string[] | null, { ms = 8000, depth = 12, topDepth = 16, signal, onAll }: { ms?: number; depth?: number; topDepth?: number; signal?: AbortSignal; onAll?: (all: Analysis) => void } = {}): Promise<Searches | null> {
  const chess = new Chess(fen), legal = chess.moves().length;
  if (!legal) return null;
  const run = async (at: string, moves: readonly string[] | null, o: { depth: number; multiPv: number; ms: number; fresh?: boolean }) => {
    for (;;) {
      const a = await engine.analyse(at, { ...o, ms: Math.round(o.ms), background: true, signal, ...(moves ? { history: { moves: [...moves] } } : {}) });
      if (signal?.aborted) return null;
      if (!a.stopped) return a;
    }
  };
  // Shallow depths only mean anything to a search that has not been here before.
  const all = await run(fen, history, { depth, multiPv: legal, ms: ms * 0.6, fresh: true });
  if (!all) return null;
  onAll?.(all);
  const top = legal > 1 ? await run(fen, history, { depth: topDepth, multiPv: Math.min(6, legal), ms: ms * 0.35 }) : null;
  if (signal?.aborted) return null;
  const skip = passed(chess);
  const pass = skip && new Chess(skip).moves().length ? await run(skip, null, { depth: 10, multiPv: 1, ms: ms * 0.05 + 100, fresh: true }) : null;
  if (signal?.aborted) return null;

  // Down the lines you would like: is there one good answer at your next two turns, or several?
  const from = top && complete(top, Math.min(6, legal)) ? top : all, deepest = complete(from, from === top ? Math.min(6, legal) : legal), follow: Record<string, boolean[]> = {};
  const scores = [...(from.byDepth[deepest] ?? [])].map(([uci, cp]) => [uci, worth(cp)] as const).sort((a, b) => b[1] - a[1]);
  for (const [uci] of scores.filter(([, v]) => v >= scores[0]![1] - LIKED.within).slice(0, LIKED.most)) {
    const at = new Chess(fen), turns: boolean[] = (follow[uci] = []);
    let line = lineIn(from, deepest, uci);
    for (let turn = 0; turn < 2 && line.length > 1; turn++) {
      const reply = play(at, line[0]!) && play(at, line[1]!);
      if (!reply || at.isGameOver()) break;
      const n = Math.min(2, at.moves().length), a = await run(at.fen(), null, { depth: Math.min(10, depth), multiPv: n, ms: (ms * 0.2) / 6 });
      if (!a) return null;
      const d = complete(a, n), two = [...(a.byDepth[d] ?? [])].map(([u, cp]) => [u, worth(cp)] as const).sort((x, y) => y[1] - x[1]);
      if (!two.length) break;
      // A forced move or a plain recapture is easy to find, and nothing is sharp when everything still wins.
      const easy = two.length < 2 || (!!reply.captured && two[0]![0].slice(2, 4) === reply.to);
      turns.push(!easy && two[0]![1] - two[1]![1] >= 100 && two[1]![1] < 300);
      line = lineIn(a, d, two[0]![0]);
    }
  }
  return { all, top, pass, follow };
}
const play = (chess: Chess, uci: string) => { try { return chess.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] }); } catch { return null; } };
/** A move's line from one search. The engine sometimes reports only the first move, so take the last with a reply. */
function lineIn(a: Analysis, from: number, uci: string): string[] {
  for (let d = from; d >= Math.max(1, from - 4); d--) { const line = a.lines[d]?.get(uci); if (line?.includes(" ")) return line.split(" "); }
  return [uci];
}

/** The deepest depth at which every line was finished. */
function complete(a: Analysis, lines: number): number {
  for (let d = a.depth; d >= 1; d--) if ((a.byDepth[d]?.size ?? 0) >= lines) return d;
  return 0;
}

export function judge(fen: string, history: readonly string[] | null, { all, top, pass, follow }: Searches): PositionAnalysis | null {
  const chess = new Chess(fen), side = chess.turn() as Side, board = boardOf(fen);
  const legal = chess.moves({ verbose: true }), wide = complete(all, legal.length);
  if (!wide) return null;
  const six = Math.min(6, legal.length), deep = top ? complete(top, six) : 0;
  const further = top && deep > wide ? top : null, depth = further ? deep : wide;
  const at = (d: number) => (d <= wide ? all.byDepth[d] : further?.byDepth[d]);
  const bestAt = Array.from({ length: depth + 1 }, (_, d) => { const v = at(d); return v && d && (d > wide || v.size >= legal.length) ? Math.max(...[...v.values()].map(worth)) : null; });

  // The last move, to tell a recapture from a real gain.
  let last: { to: string; points: number } | null = null;
  if (history?.length) { const b = boardOf("rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w"); history.forEach((m, i) => { const t = push(b, m); if (i === history.length - 1) last = { to: m.slice(2, 4), points: t ? VALUE[t.type] : 0 }; }); }
  // If mate in one is threatened already, allowing one is not the move's own doing.
  const skip = passed(chess), threatened = !!skip && new Chess(skip).moves().some((m) => m.endsWith("#"));

  /** The deepest line known for a move. The engine sometimes reports only the first move of one, so take the last with a reply. */
  const lineOf = (uci: string) => {
    for (const [a, from] of further?.byDepth[deep]?.has(uci) ? ([[further, deep], [all, wide]] as const) : ([[all, wide]] as const))
      for (let d = from; d >= Math.max(1, from - 4); d--) { const line = a.lines[d]?.get(uci); if (line?.includes(" ")) return line.split(" "); }
    return [uci];
  };
  const inWords = (line: readonly string[]) => {
    const sans: string[] = [];
    try { for (const u of line) sans.push(chess.move({ from: u.slice(0, 2), to: u.slice(2, 4), promotion: u[4] }).san); } catch { /* a cut-off line */ }
    sans.forEach(() => chess.undo());
    return sans;
  };
  const moves = legal.map((m): MoveFacts => {
    const uci = m.lan, inTop = further?.byDepth[deep]?.has(uci), final = inTop ? deep : wide;
    const cp = at(final)!.get(uci)!;
    const lossAt = bestAt.map((best, d) => { const v = at(d)?.get(uci); return best === null || v === undefined ? null : best - worth(v); });
    const loss = lossAt[final]!;
    const line = lineOf(uci).slice(1, 9);
    let looks: MoveFacts["looks"] = null, trick: number | null = null;
    if (hangs(board, uci) >= OBVIOUS_POINTS) looks = "hangs";
    const punish = loss >= 30 || looks ? inWords([uci, ...line]).slice(1) : [];
    if (loss >= BAD) {
      if (mateIn(cp) === -1 && !threatened) looks = "mate";
      trick = showsFrom(lossAt.map((l) => (l === null ? null : l >= loss / 2)))! + (punish[0] && /[x+#]/.test(punish[0]) ? 0 : 2) + (/[x+#]/.test(m.san) ? 2 : 0);
    }
    const turns = follow?.[uci];
    if (!turns || loss > LIKED.within) return { san: m.san, uci, cp, loss, lossAt, punish, looks, obvious: !!looks && loss >= BAD, trick };
    // Looking bad at first, giving something up and leaving yourself one way through all take checking.
    const settles = showsFrom(lossAt.map((l) => (l === null ? null : l <= LIKED.within))) ?? final, only = turns.lastIndexOf(true);
    const sharp = Math.min(4, (settles - 1) / 2) + (looks ? 3 : 0) + (turns[0] ? 3 : 0) + (turns[1] ? 2 : 0);
    return { san: m.san, uci, cp, loss, lossAt, punish, looks, obvious: false, trick, sharp, likedFrom: Math.max(settles, only < 0 ? 1 : 2 * only + 5) };
  });
  const ranked = [...moves].sort((a, b) => a.loss - b.loss || b.cp - a.cp), best = ranked[0]!, next = ranked[1];
  const recaptures = (uci: string) => last !== null && last.points > 0 && last.to === uci.slice(2, 4);
  const mate = mateIn(best.cp);

  // Only move: the rest really do spoil something. When everything wins or everything loses, nothing hangs on it.
  let onlyMove: PositionAnalysis["onlyMove"] = null;
  if (next && next.loss >= BAD && worth(next.cp) < 500 && worth(best.cp) > -600 && !recaptures(best.uci)) {
    const from = showsFrom(bestAt.map((b, d) => (b === null ? null : best.lossAt[d] === 0 && moves.every((m) => m === best || (m.lossAt[d] ?? Infinity) >= next.loss / 2))));
    if (from) onlyMove = { depth: from };
  }
  // Tactic: the best line wins material for good, and the score agrees that it was worth winning.
  let tactic: PositionAnalysis["tactic"] = null;
  const line = lineOf(best.uci);
  const won = swing(board, line, side);
  if (won && won.gain - (recaptures(best.uci) ? last!.points : 0) >= 2 && worth(best.cp) >= 100 * material(board, side) + 100) {
    const from = showsFrom(best.lossAt.map((l, d) => { const v = at(d)?.get(best.uci); return l === null || v === undefined ? null : l <= 30 && (worth(v) >= worth(best.cp) - 100 || (swing(board, (d <= wide ? all : further!).lines[d]!.get(best.uci)!.split(" "), side)?.gain ?? 0) >= 2); }));
    if (from) tactic = { depth: from, square: best.uci.slice(0, 2), points: won.gain };
  }
  // Danger: what the opponent would win if you did nothing about it.
  let danger: PositionAnalysis["danger"] = null;
  if (pass?.depth) {
    const threat = [...pass.lines[pass.depth]!.values()][0]!.split(" "), lost = swing(board, threat, side === "w" ? "b" : "w");
    const drop = pass.byDepth.map((v) => (v ? worth(best.cp) + worth([...v.values()][0]!) : null));
    if (lost?.takes.length && drop[pass.depth]! >= BAD) {
      const from = showsFrom(drop.map((x) => (x === null ? null : x >= BAD / 2)));
      if (from) danger = { depth: Math.max(from, lost.ply), squares: lost.takes, points: lost.gain };
    }
  }
  return {
    fen, depth, best: best.uci, bestLine: inWords(line.slice(0, 8)), moves, danger, onlyMove, tactic,
    endgame: board.filter((m) => m && m.type !== "k" && m.type !== "p").length <= 6,
    mate: mate === null ? null : { moves: Math.abs(mate), side: mate > 0 ? "you" : "them", depth: mate > 0 ? 2 * mate - 1 : -2 * mate },
  };
}
