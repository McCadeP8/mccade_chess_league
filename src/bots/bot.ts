/**
 * A human-like player on top of Stockfish.
 *
 * Stockfish reports what every candidate move looks like at every depth. A bot
 * only "sees" to the depth its rating allows, judges each move with an error
 * that shrinks as the rating rises, sometimes misses a move altogether
 * (quiet and backward moves more than checks and captures), and leans toward
 * the moves its style likes. So weak players fall for tactics a few moves
 * deep, and grandmasters rarely put a foot wrong.
 */
import { Chess, type Move } from "chess.js";
import type { Rng } from "../chess/rng";
import type { Player, Speed, Style } from "../players/pool";
import type { Analysis, Engine } from "./engine";
import { plyOf } from "../chess/openings";
import { bookChoice, type Prep } from "./repertoire";

export type { Prep };

export interface BotChoice {
  readonly san: string;
  /** How long a person would have spent, in milliseconds of clock. */
  readonly thinkMs: number;
  /** What the bot thinks of its position after the move, in centipawns. */
  readonly evalCp: number;
  readonly fromBook: boolean;
}
export interface Situation {
  readonly chess: Chess;
  readonly player: Pick<Player, "id" | "style" | "tempo"> & Partial<Pick<Player, "title">>;
  readonly elo: number;
  readonly speed: Speed;
  readonly clockMs: number;
  readonly incrementMs: number;
  readonly prep?: Prep;
  /** When more time comes later: the moves until it does, and how much it brings (see nextPeriod in game/timeControls). */
  readonly nextPeriod?: { readonly movesLeft: number; readonly bonusMs: number };
  /** The moves so far, if the caller keeps them: saves replaying the game. */
  readonly moves?: readonly Move[];
}

const lerp = (x: number, points: readonly (readonly [number, number])[]) => {
  if (x <= points[0]![0]) return points[0]![1];
  for (let i = 1; i < points.length; i++) {
    const [x1, y1] = points[i]!, [x0, y0] = points[i - 1]!;
    if (x <= x1) return y0 + ((x - x0) / (x1 - x0)) * (y1 - y0);
  }
  return points[points.length - 1]![1];
};
const normal = (rng: Rng) => Math.sqrt(-2 * Math.log(Math.max(1e-9, rng()))) * Math.cos(2 * Math.PI * rng());

/** How far ahead a rating sees, in plies of search. */
export const vision = (elo: number) => lerp(elo, [[800, 1], [1200, 2], [1600, 3.7], [1800, 5.3], [2000, 6.4], [2200, 7.7], [2400, 10], [2500, 11.2], [2600, 13], [2800, 16]]);
/** Error in judging a move, in centipawns. */
export const misjudge = (elo: number) => lerp(elo, [[800, 150], [1200, 88], [1600, 58], [1800, 45], [2000, 37], [2200, 33], [2400, 26], [2500, 21.5], [2600, 14], [2700, 6], [2800, 2]]);
/** Chance of overlooking a move that isn't obvious. */
export const overlook = (elo: number) => lerp(elo, [[800, 0.42], [1200, 0.27], [1600, 0.16], [2000, 0.087], [2200, 0.07], [2400, 0.046], [2500, 0.036], [2600, 0.018], [2700, 0.004], [2800, 0]]);
/** Nudges for the moves a style likes, in centipawns. */
function styleBonus(style: Style, move: Move, evalCp: number, enemyKing: string, pieces: number): number {
  const near = Math.max(Math.abs(move.to.charCodeAt(0) - enemyKing.charCodeAt(0)), Math.abs(Number(move.to[1]) - Number(enemyKing[1])));
  const check = /[+#]/.test(move.san), capture = !!move.captured;
  const trade = capture && move.captured === move.piece;
  switch (style) {
    case "Attacker": return (check ? 14 : 0) + (near <= 2 ? 14 : 0) - (move.piece === "q" && trade ? 18 : 0);
    case "Tactician": return (check ? 14 : 0) + (capture ? 10 : 0);
    case "Positional": return !capture && !check ? 8 : 0;
    case "Solid": return (trade ? 16 : 0) + (evalCp > -20 && evalCp < 20 ? 4 : 0);
    case "Grinder": return trade && pieces > 10 ? 14 : 0;
    case "Trickster": return (check ? 10 : 0) + (near <= 2 ? 8 : 0);
  }
}

/** Thinking time for a move, spent the way people spend it: quick in the opening, long when it is difficult. */
export function thinkTime(s: Situation, difficulty: number, rng: Rng): number {
  const ply = plyOf(s.chess);
  const movesLeft = Math.max(16, 42 - ply / 2), next = s.nextPeriod;
  // With more time on the way, make this last until then, and keep some if what is coming is small.
  const base = next ? Math.min(s.clockMs / (next.movesLeft + 3), (s.clockMs + next.bonusMs) / (next.movesLeft + 20)) : s.clockMs / movesLeft;
  const share = base + s.incrementMs * 0.7;
  const opening = ply < 10 ? 0.35 : ply < 20 ? 0.8 : 1.15;
  const t = share * opening * s.player.tempo * difficulty * Math.exp(normal(rng) * 0.45);
  return Math.max(next ? Math.min(250, s.clockMs / 2) : 250, Math.min(t, s.clockMs * 0.18, s.clockMs - 150));
}

/**
 * What each move looks like at the depth a bot sees. Only a depth where every
 * reported line was finished counts: a move that was refuted and fell off the
 * list must not be judged by the flattering score it had at a shallower depth.
 */
export function scoresAt(a: Pick<Analysis, "byDepth" | "depth">, depth: number, lines: number): ReadonlyMap<string, number> {
  let fullest: ReadonlyMap<string, number> = new Map();
  for (let d = Math.min(depth, a.depth); d >= 1; d--) {
    const at = a.byDepth[d];
    if (at && at.size >= lines) return at;
    if (at && at.size > fullest.size) fullest = at;
  }
  return fullest;
}

export async function chooseMove(s: Situation, engine: Engine, rng: Rng): Promise<BotChoice> {
  const legal = s.chess.moves({ verbose: true });
  if (!legal.length) throw new Error("No legal moves");
  const book = bookChoice(s.chess, s.player, s.elo, s.speed, rng, s.prep);
  if (book) return { san: book, thinkMs: thinkTime(s, 0.3, rng), evalCp: 0, fromBook: true };
  if (legal.length === 1) return { san: legal[0]!.san, thinkMs: Math.min(s.clockMs * 0.05, 400 + rng() * 900), evalCp: 0, fromBook: false };

  // Short of time, everyone plays below their rating.
  const perMove = s.clockMs / (s.nextPeriod ? Math.min(25, s.nextPeriod.movesLeft + 1) : 25) + s.incrementMs;
  const elo = s.elo - (perMove < 1500 ? 260 * (1 - perMove / 1500) : 0);
  const sees = Math.max(1, Math.round(vision(elo) + normal(rng) * 0.8));
  const history = s.moves ?? s.chess.history({ verbose: true });
  const lines = Math.min(legal.length, sees <= 7 ? legal.length : sees <= 11 ? 10 : 6);
  const analysis = await engine.analyse(s.chess.fen(), {
    depth: Math.max(sees, 2),
    multiPv: lines,
    // Only the elite gain from longer searches; and never search longer than the clock can afford.
    ms: Math.round(Math.max(60, Math.min(lerp(elo, [[2500, 350], [2700, 700]]), s.clockMs / 40 + s.incrementMs * 0.3))),
    history: { moves: history.map((m) => m.lan) },
  });

  const last = history[history.length - 1];
  const board = s.chess.board().flat().filter((x) => x);
  const enemyKing = board.find((p) => p!.type === "k" && p!.color !== s.chess.turn())!.square;
  const scores = scoresAt(analysis, sees, lines);
  const rated = legal
    .map((move) => ({ move, cp: scores.get(move.lan) }))
    .filter((m): m is { move: Move; cp: number } => m.cp !== undefined);
  if (!rated.length) return { san: legal[Math.floor(rng() * legal.length)]!.san, thinkMs: s.nextPeriod ? Math.min(500, s.clockMs / 5) : 500, evalCp: 0, fromBook: false };
  const best = Math.max(...rated.map((m) => m.cp));
  const scaled = misjudge(elo);
  const skip = overlook(elo);
  let pick = rated[0]!, pickValue = -Infinity;
  for (const m of rated) {
    const { move, cp } = m;
    const recapture = !!move.captured && last?.captured && last.to === move.to;
    const obvious = recapture || /[+#]/.test(move.san) || !!move.captured;
    const backward = s.chess.turn() === "w" ? move.to[1]! < move.from[1]! : move.to[1]! > move.from[1]!;
    if (!recapture && rng() < skip * (obvious ? 0.3 : backward ? 1.3 : 1)) continue;
    // Far ahead or behind, a pawn either way matters less, so errors grow.
    const noise = normal(rng) * scaled * (1 + Math.min(2, Math.abs(best) / 500));
    const value = cp + noise + styleBonus(s.player.style, move, cp, enemyKing, board.length) * Math.min(1, scaled / 20) + (recapture ? scaled * 0.5 : 0);
    if (value > pickValue) { pickValue = value; pick = m; }
  }

  const sorted = rated.map((m) => m.cp).sort((a, b) => b - a);
  const gap = (sorted[0] ?? 0) - (sorted[1] ?? 0);
  const difficulty = (last?.captured && pick.move.to === last.to) || gap > 200 ? 0.35 : gap < 25 ? 1.3 : 0.95;
  return { san: pick.move.san, thinkMs: thinkTime(s, Math.abs(best) > 600 ? difficulty * 0.5 : difficulty, rng), evalCp: pick.cp, fromBook: false };
}

/** Stronger players resign lost games; beginners play to mate. evals: the bot's last few, newest last. */
export function wantsToResign(elo: number, evals: readonly number[], clockOfOpponentMs: number): boolean {
  if (elo < 1300 || clockOfOpponentMs < 15_000 || evals.length < 3) return false;
  const limit = elo >= 2300 ? -650 : elo >= 1800 ? -850 : -1100;
  return evals.slice(-3).every((e) => e < limit);
}

/** Whether the bot takes a draw: only once the game has settled, and more readily against a stronger player. */
export function acceptsDraw(elo: number, theirElo: number, evals: readonly number[], ply: number, style: Style): boolean {
  if (!evals.length || ply < 40) return false;
  const now = evals[evals.length - 1]!;
  const wants = 15 + Math.max(-40, Math.min(60, (theirElo - elo) / 8)) + (style === "Solid" ? 15 : style === "Grinder" || style === "Attacker" ? -15 : 0);
  return now < wants;
}
