/**
 * Thinking brings knowledge: turns an analysis into a timetable of what the
 * player comes to see, and when. No engine, no UI, no randomness beyond the seed,
 * so leaving a game and coming back shows the same things.
 *
 * Times are in milliseconds of *effective* thinking. Clock time counts in full
 * when you are fresh and has less effect when you are tired or in time trouble:
 * effective = integral of (clock time / slow factor). Nothing needs integrating
 * tick by tick: call effectiveMs() with the clock at the start of the turn and
 * the clock time spent on it so far, real or jumped. The three seconds before
 * obvious blunders are locked are the exception: those are plain clock time.
 */
import type { Skill, Skills } from "../career/types";
import { hash } from "../chess/bookData";
import type { MoveFacts, PositionAnalysis } from "./analyse";

/** All the numbers marked "tune" in the README, in minutes at a 110-minute budget unless noted. */
export const TUNE = {
  obviousMs: 3000,
  /** A bad move takes grow ^ (trick - 2) minutes. */
  grow: 1.3,
  /** [loses at least, minutes] */
  lesser: [[75, 7], [30, 14], [-Infinity, 22]] as readonly (readonly [number, number])[],
  /** [skill, times the base], straight lines in between. The README starts from 1.5 - skill / 99, which measured far too slow at 99. */
  pace: [[0, 1.2], [20, 1], [60, 0.45], [75, 0.2], [85, 0.11], [99, 0.09]] as readonly (readonly [number, number])[],
  /** A safe, simple move turns green after `base` minutes, and grow ^ sharp times as long for a sharp one. The colour starts to show `from` of the way there. */
  like: { base: 8, grow: 1.28, from: 0.35 },
  /** The move that starts a combination is fully green this many times as late as its signal. The moves after it take `followMs`, whatever your skill. */
  combo: { after: 1.3, from: 0.9, followMs: 1000 },
  reach: [4, 14] as const,
  signal: { danger: 1, mate: 1, onlyMove: 2, tactic: 4 },
  early: { depth: 4, times: 0.6 }, late: { depth: 14, times: 1.5 },
  buttons: [0.5, 2, 5, 15] as readonly number[],
};

export type SignalKind = "danger" | "mate" | "onlyMove" | "tactic";
export interface Crossing {
  readonly uci: string; readonly san: string; readonly at: number;
  /** An obvious blunder: cannot be played or premoved once crossed out. */
  readonly locked: boolean;
  /** `at` is clock time, not effective thinking. */
  readonly real: boolean;
}
/** A move you come to like: it turns green slowly, from nothing at `from` to fully at `at`. */
export interface Liking { readonly uci: string; readonly from: number; readonly at: number }
export interface Signal {
  readonly kind: SignalKind; readonly at: number;
  /** The skill that brought it, which is the one that learns from it. */
  readonly skill: Skill;
  /** Danger: the pieces about to be lost. Tactic: the piece that starts it. */
  readonly squares: readonly string[];
  readonly mateIn?: number; readonly side?: "you" | "them";
}
export interface Schedule {
  readonly moves: readonly { readonly san: string; readonly uci: string }[];
  readonly crossings: readonly Crossing[]; readonly signals: readonly Signal[]; readonly likings: readonly Liking[];
}
export interface InsightSetup {
  readonly skills: Skills;
  /** One per game. The position and the move are mixed in. */
  readonly seed: number;
  /** From budgetOf(). */
  readonly budgetMinutes: number;
  /** Only for a slowdown that is fixed for the whole move; normally left out in favour of effectiveMs(). */
  readonly slow?: number;
}

/** Minutes for the first 40 moves, bonus time included. */
export const budgetOf = (first40Minutes: number, incrementSeconds: number) => first40Minutes + (40 * incrementSeconds) / 60;

const FRIENDLY = [1, 2, 3, 5, 10, 15, 20, 25, 30, 45, 60, 90, 120, 180, 240, 300, 420, 600, 900, 1200, 1500, 1800];
/** What the four clock buttons add, in milliseconds: +30 s, +2, +5 and +15 min at a 110-minute budget, scaled and made friendly. */
export function jumpSizes(budgetMinutes: number): number[] {
  let above = 0;
  return TUNE.buttons.map((minutes) => {
    const want = (minutes * 60 * budgetMinutes) / 110;
    above = FRIENDLY.filter((s) => s > above).reduce((best, s) => (Math.abs(Math.log(s / want)) < Math.abs(Math.log(best / want)) ? s : best));
    return above * 1000;
  });
}

/**
 * Whether a position carries on a combination: you started a tactic or a mate last move, and this is the rest of it.
 * `played` is your last move and `reply` the answer to it, both in SAN.
 */
export function followsUp(before: PositionAnalysis | null | undefined, played: string, reply: string, now: PositionAnalysis): boolean {
  if (!before) return false;
  if (before.mate?.side === "you" && now.mate?.side === "you" && now.mate.moves < before.mate.moves) return true;
  const move = before.moves.find((m) => m.san === played);
  if (!move || move.loss >= 5) return false;
  // A quick search can miss that a combination has begun, but not that it ends in mate.
  if (now.mate?.side === "you" && /[x+]/.test(played)) return true;
  if ((!before.tactic && !before.followUp && before.mate?.side !== "you")) return false;
  if (now.tactic || now.mate?.side === "you") return true;
  // Collecting what was won, just as planned.
  const next = now.moves.find((m) => m.uci === now.best)!.san;
  return /[x+#]/.test(next) && before.bestLine[0] === played && before.bestLine[1] === reply && before.bestLine[2] === next;
}

const share = (skill: number) => Math.max(0, Math.min(99, skill)) / 99;
export const reachOf = (skill: number) => TUNE.reach[0] + TUNE.reach[1] * share(skill);
/** How long things take at a skill, as a multiple of their base time. */
export function paceOf(skill: number): number {
  const at = Math.max(0, Math.min(99, skill)), i = Math.max(1, TUNE.pace.findIndex(([s]) => s >= at)), [x0, y0] = TUNE.pace[i - 1]!, [x1, y1] = TUNE.pace[i]!;
  return y0 + ((at - x0) / (x1 - x0)) * (y1 - y0);
}
/** The shortest the list of moves can get. */
export const shortest = (skill: number) => Math.max(1, Math.ceil(1 + (99 - skill) / 20 - 1e-9));

export function schedule(a: PositionAnalysis, { skills, seed, budgetMinutes, slow = 1 }: InsightSetup): Schedule {
  // In an endgame, Endgame stands in for any skill it beats.
  const use = (skill: Skill): Skill => (a.endgame && skills.Endgame > skills[skill] ? "Endgame" : skill);
  const position = a.fen.split(" ").slice(0, 4).join(" ");
  const luck = (what: string) => 0.75 + 0.5 * ((parseInt(hash(`${seed}|${position}|${what}`), 36) % 1_000_003) / 1_000_003);
  const when = (minutes: number, skill: number, what: string) => ((minutes * 60_000 * budgetMinutes) / 110) * paceOf(skill) * luck(what) * slow;

  const signals: Signal[] = [];
  const signal = (kind: SignalKind, named: Skill, depth: number, squares: readonly string[], more: Partial<Signal> = {}) => {
    const skill = use(named);
    if (depth > reachOf(skills[skill])) return;
    const pace = depth <= TUNE.early.depth ? TUNE.early.times : depth >= TUNE.late.depth ? TUNE.late.times : 1;
    signals.push({ kind, at: when(TUNE.signal[kind] * pace, skills[skill], kind), skill, squares, ...more });
  };
  if (a.danger) signal("danger", "Tactics", a.danger.depth, a.danger.squares);
  if (a.mate) signal("mate", "Calculation", a.mate.depth, [], { mateIn: a.mate.moves, side: a.mate.side });
  if (a.onlyMove) signal("onlyMove", "Composure", a.onlyMove.depth, []);
  if (a.tactic) signal("tactic", "Tactics", a.tactic.depth, [a.tactic.square]);
  signals.sort((x, y) => x.at - y.at);

  const calculation = skills[use("Calculation")], positional = skills[use("Positional")], top = Math.max(calculation, positional);
  const best = a.moves.find((m) => m.uci === a.best)!;
  // A sound sacrifice must not be the one "blunder" left standing, so the others like it stay until its tactic is due.
  const type = (m: MoveFacts) => (/^[NBRQK]/.test(m.san) ? m.san[0] : "P");
  const release = best.looks === "hangs" ? (a.tactic ? (signals.find((s) => s.kind === "tactic")?.at ?? Infinity) : when(TUNE.signal.tactic, skills[use("Tactics")], "tactic")) : 0;

  const due: (Crossing & { last: boolean })[] = [];
  for (const m of a.moves) {
    if (m === best) continue;
    const held = release > 0 && m.obvious && type(m) === type(best), equal = m.loss < 5;
    let at: number, locked = false, real = false;
    if (m.obvious) { locked = true; real = !held; at = held ? release : TUNE.obviousMs; }
    else if (m.trick !== null) {
      // At 99 nothing stays hidden for ever: the last move left is always the best one.
      if (m.trick > reachOf(calculation) && top < 99) continue;
      at = when(TUNE.grow ** (Math.min(m.trick, reachOf(99)) - 2), calculation, m.uci);
    } else at = when(TUNE.lesser.find(([loss]) => m.loss >= loss)![1], positional, m.uci);
    if (at < Infinity) due.push({ uci: m.uci, san: m.san, at, locked, real, last: equal });
  }
  // Moves as good as the best one only go in the final cut, after everything else.
  const rest = Math.max(0, ...due.filter((d) => !d.last).map((d) => d.at));
  // Locks come first when counting, so that nothing else depends on whether three seconds have passed.
  const order = due.map((d) => (d.last ? { ...d, at: Math.max(d.at, rest + 1) } : d)).sort((x, y) => Number(y.locked) - Number(x.locked) || x.at - y.at);
  // Judgement is enough for a calm move; a sharp one has to be calculated, and may be beyond you.
  const likings: Liking[] = [];
  for (const m of a.moves) {
    if (m.sharp === undefined || (m.likedFrom ?? 0) > reachOf(calculation)) continue;
    const at = Math.max(when(TUNE.like.base * TUNE.like.grow ** m.sharp, m.sharp >= 3 ? calculation : top, `like ${m.uci}`), m === best ? release * 1.2 : 0);
    if (at < Infinity) likings.push({ uci: m.uci, from: at * TUNE.like.from, at });
  }
  // Once you see that there is a combination, you soon see its first move; and its later moves were part of the plan.
  const shown = signals.find((s) => s.kind === "tactic" || (s.kind === "mate" && s.side === "you")), soon = a.followUp ? TUNE.combo.followMs : shown ? shown.at * TUNE.combo.after : Infinity;
  const own = likings.findIndex((l) => l.uci === a.best);
  if (soon < (likings[own]?.at ?? Infinity)) {
    if (own >= 0) likings.splice(own, 1);
    likings.push({ uci: a.best, from: a.followUp ? 0 : shown!.at * TUNE.combo.from, at: soon });
  }
  likings.sort((x, y) => x.at - y.at);
  const least = shortest(top), crossings: Crossing[] = [];
  let left = a.moves.length;
  for (const { last: _, ...c } of order) if (c.locked || left > least) { crossings.push(c); left--; }
  crossings.sort((x, y) => x.at - y.at);
  return { moves: a.moves.map(({ san, uci }) => ({ san, uci })).sort((x, y) => (x.san < y.san ? -1 : 1)), crossings, signals, likings };
}

export interface Insight {
  /** The move list as shown: moves still standing in alphabetical order, then crossed-out ones, the newest first. */
  readonly list: readonly { readonly san: string; readonly uci: string; readonly crossed: boolean; readonly locked: boolean; /** How green it is, 0 to 1. */ readonly liked: number }[];
  readonly left: readonly string[]; readonly locked: ReadonlySet<string>;
  readonly signals: readonly Signal[];
}
/** What the player sees after this much thinking. clockMs is the plain clock time spent, for the locks. */
export function insightAt(s: Schedule, thinkMs: number, clockMs = thinkMs): Insight {
  const gone = s.crossings.filter((c) => c.at <= (c.real ? clockMs : thinkMs)), out = new Set(gone.map((c) => c.uci));
  const liked = (uci: string) => { const l = s.likings.find((x) => x.uci === uci); return l ? Math.max(0, Math.min(1, (thinkMs - l.from) / (l.at - l.from))) : 0; };
  const standing = s.moves.filter((m) => !out.has(m.uci));
  return {
    list: [...standing.map((m) => ({ ...m, crossed: false, locked: false, liked: liked(m.uci) })), ...[...gone].sort((x, y) => Number(x.locked) - Number(y.locked) || y.at - x.at).map((c) => ({ san: c.san, uci: c.uci, crossed: true, locked: c.locked, liked: 0 }))],
    left: standing.map((m) => m.uci), locked: new Set(gone.filter((c) => c.locked).map((c) => c.uci)),
    signals: s.signals.filter((x) => x.at <= thinkMs),
  };
}
/** When the last useful thing appeared, up to a moment: 0 if nothing has. Without a moment, when the position has nothing more to give. */
export const lastUsefulAt = (s: Schedule, thinkMs = Infinity) => Math.max(0, ...[...s.crossings, ...s.signals, ...s.likings].map((x) => x.at).filter((at) => at <= thinkMs));
/** Whether anything beyond the locked blunders had appeared. Moves played before that count towards solo strength. */
export const helpedBy = (s: Schedule, thinkMs: number) => s.signals.some((x) => x.at <= thinkMs) || s.crossings.some((c) => !c.locked && c.at <= thinkMs) || s.likings.some((l) => l.from < thinkMs);

export interface Thinking {
  /** Clock at the start of the turn, clock time spent on the move so far, and the time the game started with. */
  readonly clockMs: number; readonly spentMs: number; readonly startMs: number;
  /** 0..100, 100 if left out. */
  readonly energy?: number;
  /** The Time management skill. */
  readonly timeManagement: number;
}
/** An exhausted player sees things up to 50% more slowly. */
export const tiredness = (energy = 100) => 1 + 0.5 * (1 - Math.max(0, Math.min(100, energy)) / 100);
/** Under 10% of the starting time everything takes twice as long, or no longer at all at 99. */
export const trouble = (timeManagement: number) => 2 - share(timeManagement);
/** Clock time spent on a move as effective thinking. It slows down part way through if the clock runs low during the move. */
export function effectiveMs({ clockMs, spentMs, startMs, energy, timeManagement }: Thinking): number {
  const easy = Math.min(spentMs, Math.max(0, clockMs - startMs * 0.1));
  return (easy + (spentMs - easy) / trouble(timeManagement)) / tiredness(energy);
}
