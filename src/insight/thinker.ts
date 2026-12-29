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
import { analysePosition, type PositionAnalysis } from "./analyse";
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
const JUMP_MS = 1500;
export class Thinker {
  /** By how many half-moves had been played. */
  readonly analyses = new Map<number, PositionAnalysis>();
  readonly budget: number;
  readonly jumps: readonly number[];
  onReady: () => void = () => undefined;
  private job: { fen: string; abort: AbortController } | null = null;
  private made: { a: PositionAnalysis; s: Schedule; plan: PlanCard | null; planAt: number } | null = null;
  private jumped: { at: number; ms: number } | null = null;

  constructor(private readonly engine: Engine, private readonly session: Session, readonly setup: ThinkSetup, private readonly animate = true) {
    this.budget = budgetMinutes(session);
    this.jumps = jumpSizes(this.budget);
  }
  get side() { return this.session.setup.color; }
  /** Short enough to be ready in time: about a quarter of an average move, at most 8 seconds. */
  private get ms() { return Math.max(700, Math.min(8000, (this.budget * 60_000) / 160)); }

  private look(fen: string, moves: readonly string[]) {
    if (this.analyses.get(moves.length)?.fen === fen || this.job?.fen === fen) return;
    this.job?.abort.abort();
    const job = { fen, abort: new AbortController() };
    this.job = job;
    analysePosition(this.engine, fen, moves, { ms: this.ms, signal: job.abort.signal }).then((a) => {
      if (!a || job.abort.signal.aborted) return;
      // The last two moves may not be on the board yet when looking ahead, so they are read from the list.
      const before = this.analyses.get(moves.length - 2), follow = before && followsUp(before, ...lastTwo(before.fen, moves.slice(-2)), a);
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
    this.jumped = null;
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
  jump(ms: number): boolean {
    if (!this.session.advanceClock(ms)) return false;
    this.jumped = this.animate ? { at: performance.now(), ms } : null;
    return true;
  }
  /** Null while there is nothing to go by: not your turn, or the analysis is late. */
  see(): Seen | null {
    const a = this.session.userToMove ? this.current : null;
    if (!a) return null;
    if (this.made?.a !== a) this.made = { a, s: schedule(a, { ...this.setup, budgetMinutes: this.budget }), plan: planCard(a.fen), planAt: planAt(a.fen, this.setup, this.budget) };
    const { s, plan, planAt: due } = this.made, spent = this.session.thinkingMs(), shown = Math.max(0, spent - this.catchingUp);
    const think = this.effective(shown), now = insightAt(s, think, shown);
    // The locks belong to the time really spent, even while a jump is still being shown.
    this.session.locked = insightAt(s, this.effective(spent), spent).locked;
    return { ...now, plan: think >= due ? plan : null, schedule: s };
  }
  private effective(spentMs: number) {
    const { session, setup } = this, me = session.setup.color;
    return effectiveMs({ clockMs: session.clock(me) + session.thinkingMs(), spentMs, startMs: startMs(session), energy: setup.energy, timeManagement: setup.skills["Time management"] });
  }
}
export const startMs = (s: Session) => s.periods[0]!.minutes * 60_000;
