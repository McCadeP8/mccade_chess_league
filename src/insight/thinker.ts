/**
 * Runs the thinking during a game: gets each position analysed ahead of time,
 * and says what the player sees right now. The screen asks; nothing here draws.
 */
import { Chess } from "chess.js";
import type { Engine } from "../bots/engine";
import { planCard, type PlanCard } from "../career/plans";
import { SKILLS, type Skills } from "../career/types";
import { hash } from "../chess/bookData";
import type { Session } from "../game/session";
import { budgetMinutes } from "../game/timeControls";
import { analysePosition, BAD, type PositionAnalysis } from "./analyse";
import { effectiveMs, followsUp, insightAt, jumpSizes, paceOf, schedule, type Insight, type Schedule } from "./insight";

export interface ThinkSetup { readonly skills: Skills; readonly seed: number; /** 0 to 100. */ readonly energy?: number }
export const everySkill = (level: number) => Object.fromEntries(SKILLS.map((s) => [s, level])) as unknown as Skills;
/** Plan cards come after about ten minutes at a 110-minute budget. */
export function planAt(fen: string, { skills, seed }: ThinkSetup, budget: number): number {
  const luck = 0.75 + 0.5 * ((parseInt(hash(`${seed}|${fen}|plan`), 36) % 1_000_003) / 1_000_003);
  return 600_000 * (budget / 110) * paceOf(skills.Positional) * luck;
}
export interface Seen extends Insight { readonly plan: PlanCard | null; readonly schedule: Schedule }

/** Two moves from a position, in SAN. */
function lastTwo(fen: string, ucis: readonly string[]): [string, string] {
  const chess = new Chess(fen), [a, b] = ucis.map((u) => chess.move({ from: u.slice(0, 2), to: u.slice(2, 4), promotion: u[4] }).san);
  return [a ?? "", b ?? ""];
}
const JUMP_MS = 1500, UNFOLD_MS = 900;
/** Under this budget (10+0 has 10 minutes) every second counts. */
const FAST = 15;
export class Thinker {
  /** By how many half-moves had been played. */
  readonly analyses = new Map<number, PositionAnalysis>();
  readonly budget: number;
  readonly jumps: readonly number[];
  onReady: () => void = () => undefined;
  private job: { fen: string; abort: AbortController } | null = null;
  private made: { a: PositionAnalysis; s: Schedule; plan: PlanCard | null; planAt: number } | null = null;
  private jumped: { at: number; ms: number } | null = null;
  /** A first look at the position on the board, until the full one is in. */
  private early: PositionAnalysis | null = null;
  /** An analysis that came in after you had begun to think, when it came and how long you had been thinking: what it shows unfolds from there instead of all at once. */
  private landed: { at: number; ms: number } | null = null;
  private legal: { ply: number; moves: readonly { san: string; uci: string }[] } | null = null;

  constructor(private readonly engine: Engine, private readonly session: Session, readonly setup: ThinkSetup, private readonly animate = true) {
    this.budget = budgetMinutes(session);
    this.jumps = jumpSizes(this.budget);
  }
  get side() { return this.session.setup.color; }
  /** Blitz and the faster rapid games: what you see has to come quickly, and the list must not move about under your finger. */
  get fast() { return this.budget < FAST; }
  /** Short enough to be ready in time: about a quarter of an average move, at most 8 seconds, and less in fast games. */
  private get ms() { return Math.max(800, Math.min(8000, (this.budget * 60_000) / (this.fast ? 240 : 160))); }
  /** Every move you have, to list before anything is known about them. */
  get moves(): readonly { san: string; uci: string }[] {
    const ply = this.session.history.length;
    if (this.legal?.ply !== ply) this.legal = { ply, moves: this.session.chess.moves({ verbose: true }).map((m) => ({ san: m.san, uci: m.lan })).sort((a, b) => (a.san < b.san ? -1 : 1)) };
    return this.legal.moves;
  }

  private look(fen: string, moves: readonly string[]) {
    if (this.analyses.get(moves.length)?.fen === fen || this.job?.fen === fen) return;
    this.job?.abort.abort();
    const job = { fen, abort: new AbortController() };
    this.job = job;
    analysePosition(this.engine, fen, moves, { ms: this.ms, signal: job.abort.signal, onEarly: (a) => { if (!job.abort.signal.aborted) this.early = a; } }).then((a) => {
      if (!a || job.abort.signal.aborted) return;
      // The last two moves may not be on the board yet when looking ahead, so they are read from the list.
      const before = this.analyses.get(moves.length - 2), follow = before && followsUp(before, ...lastTwo(before.fen, moves.slice(-2)), a);
      const { session } = this, spent = this.animate && session.userToMove && session.chess.fen() === fen ? session.thinkingMs() : 0;
      if (spent > 300) this.landed = { at: performance.now(), ms: spent };
      this.analyses.set(moves.length, follow ? { ...a, followUp: true } : a); this.onReady();
    }, (e) => console.error(e)).finally(() => { if (this.job === job) this.job = null; });
  }
  /** The bot has made up its mind: use the time it pretends to think. */
  ahead(san: string) {
    const next = new Chess(this.session.chess.fen()), m = next.move(san);
    this.look(next.fen(), [...this.session.history.map((x) => x.lan), m.lan]);
  }
  /** Call whenever the game moves on. */
  update() {
    this.jumped = null; this.landed = null;
    if (this.session.userToMove) this.look(this.session.chess.fen(), this.session.history.map((m) => m.lan));
  }
  stop() { this.job?.abort.abort(); this.job = null; }
  /** An analysis kept with a saved game, so that coming back shows the same things. */
  remember(a: PositionAnalysis | undefined | null) { if (a && a.fen === this.session.chess.fen()) this.analyses.set(this.session.history.length, a); }
  get current(): PositionAnalysis | null { const a = this.analyses.get(this.session.history.length); return a && a.fen === this.session.chess.fen() ? a : null; }

  /** What a jump still has to show, for the clock and the list to run through it. */
  get catchingUp(): number {
    if (!this.jumped) return 0;
    const t = (performance.now() - this.jumped.at) / JUMP_MS;
    return t >= 1 ? 0 : this.jumped.ms * (1 - t) ** 2;
  }
  /** What came in late and has yet to unfold. */
  private get unfolding(): number {
    if (!this.landed) return 0;
    const t = (performance.now() - this.landed.at) / UNFOLD_MS;
    return t >= 1 ? 0 : this.landed.ms * (1 - t) ** 2;
  }
  jump(ms: number): boolean {
    if (!this.session.advanceClock(ms)) return false;
    this.landed = null;
    this.jumped = this.animate ? { at: performance.now(), ms } : null;
    return true;
  }
  /** Null while there is nothing to go by: not your turn, or the analysis is late. */
  see(): Seen | null {
    const a = this.session.userToMove ? this.current : null;
    if (!a) return this.glance();
    if (this.made?.a !== a) this.made = { a, s: schedule(a, { ...this.setup, budgetMinutes: this.budget }), plan: planCard(a.fen), planAt: planAt(a.fen, this.setup, this.budget) };
    const { s, plan, planAt: due } = this.made, spent = this.session.thinkingMs(), shown = Math.max(0, spent - Math.max(this.catchingUp, this.unfolding));
    const think = this.effective(shown), now = insightAt(s, think, shown);
    if (this.unfolding && this.glanced?.a.fen === a.fen) return this.holding(now, s, spent, plan, think >= due);
    // The locks belong to the time really spent, even while a jump is still being shown.
    this.session.locked = insightAt(s, this.effective(spent), spent).locked;
    return { ...now, plan: think >= due ? plan : null, schedule: s };
  }
  /** Before the full analysis is in, only the moves that are plainly bad are crossed out. */
  private glance(): Seen | null {
    const { session, early: a } = this;
    if (!a || !session.userToMove || a.fen !== session.chess.fen()) return null;
    if (this.glanced?.a !== a) {
      const s = schedule(a, { ...this.setup, budgetMinutes: this.budget }), bad = new Set(a.moves.filter((m) => m.loss >= 2 * BAD).map((m) => m.uci));
      this.glanced = { a, s: { moves: s.moves, crossings: s.crossings.filter((c) => bad.has(c.uci)), signals: [], likings: [] } };
    }
    const { s } = this.glanced, spent = session.thinkingMs(), now = insightAt(s, this.effective(spent), spent);
    session.locked = now.locked;
    return { ...now, plan: null, schedule: s };
  }
  /** While a late analysis unfolds, what the first look crossed out stays crossed out if the full one agrees. */
  private holding(now: Insight, s: Schedule, spent: number, plan: PlanCard | null, planned: boolean): Seen {
    const full = insightAt(s, this.effective(spent), spent), held = new Set(this.glanced!.s.crossings.map((c) => c.uci)), out = new Map(full.list.filter((m) => m.crossed && held.has(m.uci)).map((m) => [m.uci, m]));
    this.session.locked = full.locked;
    const list = now.list.map((m) => out.get(m.uci) ?? m);
    return { ...now, list: [...list.filter((m) => !m.crossed), ...list.filter((m) => m.crossed)], left: now.left.filter((u) => !out.has(u)), locked: full.locked, plan: planned ? plan : null, schedule: s };
  }
  private glanced: { a: PositionAnalysis; s: Schedule } | null = null;
  private effective(spentMs: number) {
    const { session, setup } = this, me = session.setup.color;
    return effectiveMs({ clockMs: session.clock(me) + session.thinkingMs(), spentMs, startMs: startMs(session), energy: setup.energy, timeManagement: setup.skills["Time management"] });
  }
}
export const startMs = (s: Session) => s.periods[0]!.minutes * 60_000;
