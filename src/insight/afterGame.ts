/**
 * Goes back over a finished game: the review, puzzles, points and corrections.
 * Positions already analysed during play are reused, the rest get a short search.
 */
import { Chess } from "chess.js";
import type { Engine } from "../bots/engine";
import { makePuzzles, type MoveReport } from "../career/puzzles";
import { buildReview, type Review, type ReviewMove, type ReviewSignal, type SignalKind } from "../career/review";
import { qualityNumbers, type QualityNumbers } from "../career/stats";
import { gameAwards, type Award, type GameFacts } from "../career/skills";
import type { Puzzle, Skill, Skills } from "../career/types";
import type { Speed } from "../players/pool";
import { bookMoves, openingName } from "../chess/openings";
import type { MoveTime } from "../game/session";
import { analysePosition, mateIn, worth, type PositionAnalysis } from "./analyse";
import { playedInOpening, type Bag } from "./bag";
import { effectiveMs, followsUp, insightAt, lastUsefulAt, schedule } from "./insight";
import { VALUE } from "./see";
import { soloLoss } from "./solo";
import { planAt } from "./thinker";

/** How you were thinking in a game: enough to work out again what you saw. */
export interface Played { readonly skills: Skills; readonly seed: number; readonly energy?: number; readonly startMs: number; readonly budgetMinutes: number; readonly elo: number; readonly heldMustResult?: boolean }
export interface FinishedGame { readonly moves: readonly string[]; readonly color: "w" | "b"; readonly times: readonly MoveTime[]; readonly speed: Speed; readonly insight: Played; readonly from: string; readonly today: number }
export interface After { readonly review: Review; readonly quality: QualityNumbers; readonly puzzles: Puzzle[]; readonly awards: Award[]; readonly solo: { loss: number; moves: number }; readonly bag: Bag }

/** Material won by the side to move along a line, counted where the captures stop. */
function gain(fen: string, line: readonly string[]): number {
  const chess = new Chess(fen), side = chess.turn();
  let net = 0, quiet = 0;
  try {
    for (const san of line) {
      const m = chess.move(san), v = (m.captured ? VALUE[m.captured] : 0) + (m.promotion ? VALUE[m.promotion] - 1 : 0);
      net += m.color === side ? v : -v;
      if (!v) quiet = net;
    }
  } catch { /* a cut-off line */ }
  return quiet;
}
const KIND = { onlyMove: "only", mate: "mate", tactic: "tactic", danger: "danger" } as const satisfies Record<string, SignalKind>;
/** A move that throws away this many centipawns is a blunder, for Composure. */
const BLUNDER = 250, TEMPTING = 8, MOST_TRAPS = 6;

export async function afterGame(engine: Engine, g: FinishedGame, o: { known?: ReadonlyMap<number, PositionAnalysis>; bag: () => Bag; ms?: number; signal?: AbortSignal; onPart?: (r: Review) => void }): Promise<After | null> {
  const chess = new Chess(), mine: { ply: number; fen: string; san: string; uci: string; before: string[]; book: boolean }[] = [], ucis: string[] = [];
  g.moves.forEach((san, ply) => {
    const fen = chess.fen(), yours = chess.turn() === g.color, book = yours && ply < 40 && bookMoves(fen).some((m) => m.san === san), m = chess.move(san);
    if (yours) mine.push({ ply, fen, san, uci: m.lan, before: [...ucis], book });
    ucis.push(m.lan);
  });
  const found = new Map<number, PositionAnalysis>();
  for (const m of mine) { const a = o.known?.get(m.ply); if (a?.fen === m.fen) found.set(m.ply, a); }
  const missing = mine.filter((m) => !m.book && !found.has(m.ply));
  if (missing.length && found.size > mine.length / 3) o.onPart?.(build().review);
  // Everything is done within about 25 seconds, however much is missing.
  const ms = o.ms ?? Math.max(250, Math.min(1500, 24_000 / Math.max(1, missing.length)));
  for (const m of missing) {
    const a = await analysePosition(engine, m.fen, m.before, { ms, signal: o.signal });
    if (o.signal?.aborted) return null;
    if (a) found.set(m.ply, followsUp(found.get(m.ply - 2), g.moves[m.ply - 2] ?? "", g.moves[m.ply - 1] ?? "", a) ? { ...a, followUp: true } : a);
  }
  return build();

  function build(): After {
    const { insight: how } = g, budgetMs = how.budgetMinutes * 60_000, times = new Map(g.times.map((t) => [t.ply, t]));
    const moves: ReviewMove[] = [], reports: MoveReport[] = [], facts: GameFacts["moves"][number][] = [], corrections: { fen: string; played: string; correct: string }[] = [], solo = { loss: 0, moves: 0 };
    let bag = o.bag();
    for (const m of mine) {
      const a = found.get(m.ply), t = times.get(m.ply), spent = t?.spentMs ?? 0;
      const note = playedInOpening(bag, new Chess(m.fen), m.san, a ?? null, { elo: how.elo, learn: false });
      bag = note.bag;
      if (note.note.kind === "mistake" && corrections.length < 3) corrections.push({ fen: m.fen, played: m.san, correct: note.note.correct! });
      if (!a) { facts.push({ share: spent / budgetMs, signals: [] }); if (m.book) moves.push({ ply: m.ply, fen: m.fen, played: m.san, best: m.san, also: [], bestCp: 0, playedCp: 0, bestLine: [m.san], playedLine: [m.san], book: true, thinkMs: spent, lastUsefulMs: null, signals: [], traps: [] }); continue; }
      const s = schedule(a, { skills: how.skills, seed: how.seed, budgetMinutes: how.budgetMinutes });
      const think = effectiveMs({ clockMs: (t?.clockMs ?? how.startMs) + spent, spentMs: spent, startMs: how.startMs, energy: how.energy, timeManagement: how.skills["Time management"] });
      // Everything the review says is in clock time, as the player saw it.
      const clock = think > 0 ? spent / think : 1, best = a.moves.find((x) => x.uci === a.best)!, played = a.moves.find((x) => x.uci === m.uci)!;
      const others = a.moves.filter((x) => x !== best), right = played.loss < 5, seen = insightAt(s, think, spent), useful = lastUsefulAt(s, think);
      const signals: ReviewSignal[] = (["danger", "mate", "onlyMove", "tactic"] as const).filter((k) => a[k]).map((k) => {
        const due = s.signals.find((x) => x.kind === k);
        return { kind: KIND[k], dueMs: due ? due.at * clock : null, ...(k === "mate" ? { detail: a.mate!.side === "you" ? `Mate in ${a.mate!.moves}` : `Mate in ${a.mate!.moves} against you` } : k === "tactic" ? { detail: a.tactic!.square } : k === "danger" ? { detail: a.danger!.squares.join(", ") } : {}) };
      });
      const left = new Set(seen.left), traps = a.moves.filter((x) => x.trick !== null && !x.obvious && (x === played ? x.trick >= TEMPTING / 2 : left.has(x.uci) && x.trick >= TEMPTING))
        .sort((x, y) => Number(y === played) - Number(x === played) || y.trick! - x.trick!).slice(0, 1).map((x) => ({ san: x.san, loss: Math.min(x.loss, 2800), line: [x.san, ...x.punish] }));
      const playedLine = [played.san, ...played.punish], loses = gain(m.fen, playedLine), wins = gain(m.fen, a.bestLine);
      moves.push({
        ply: m.ply, fen: m.fen, played: m.san, best: best.san, also: others.filter((x) => x.loss < 5).map((x) => x.san), bestCp: worth(best.cp), playedCp: worth(played.cp), gap: others.length ? Math.min(...others.map((x) => x.loss)) : 0,
        bestLine: a.bestLine, playedLine, ...(wins > 0 ? { wins } : {}), ...(loses < 0 ? { loses: -loses } : {}), book: m.book, thinkMs: spent, lastUsefulMs: useful > 0 ? useful * clock : null, signals, traps,
      });
      facts.push({ share: spent / budgetMs, signals: s.signals.flatMap((x): { skill: Skill; found: boolean }[] => { const solved = right || (x.kind === "danger" && played.loss < 30); return x.at <= think ? [{ skill: x.skill, found: false }] : solved && !m.book ? [{ skill: x.skill, found: true }] : []; }) });
      const loss = soloLoss(a, s, m.uci, think, m.book || planAt(m.fen, how, how.budgetMinutes) <= think);
      if (loss !== null) { solo.loss += loss; solo.moves++; }
      const mates = mateIn(best.cp);
      reports.push({ fen: m.fen, played: m.san, best: best.san, also: others.filter((x) => x.loss < 20).map((x) => x.san), loss: played.loss, line: a.bestLine, winsMaterialOrMates: wins >= 2 || !!a.tactic || (mates !== null && mates > 0), onlyMove: !!a.onlyMove, missedShownTactic: !right && s.signals.some((x) => x.kind === "tactic" && x.at <= think) });
    }
    const trickiest = new Set(moves.flatMap((m) => m.traps.map((t) => ({ m, t }))).sort((x, y) => Number(y.t.san === y.m.played) - Number(x.t.san === x.m.played) || y.t.loss - x.t.loss).slice(0, MOST_TRAPS).map((x) => x.t));
    const puzzles = makePuzzles(reports, g.from, g.today), name = openingName([...g.moves]);
    const awards = gameAwards({ speed: g.speed, moves: facts, steady: !reports.some((r) => r.loss >= BLUNDER), timeTrouble: g.times.some((t) => t.clockMs < how.startMs * 0.1), ...(how.heldMustResult ? { heldMustResult: true } : {}) });
    const review = buildReview({ moves: moves.map((m) => ({ ...m, traps: m.traps.filter((t) => trickiest.has(t)) })), budgetMs, openings: name ? [name] : [], corrections, puzzles });
    return { review, quality: qualityNumbers(moves, review), puzzles, awards, solo, bag };
  }
}
