/** One game against a bot: the board, both clocks, the bot's turns and the result. No drawing here. */
import { Chess, type Color, type Move, type PieceSymbol, type Square } from "chess.js";
import { acceptsDraw, chooseMove, wantsToResign, type BotChoice, type Prep } from "../bots/bot";
import type { Engine } from "../bots/engine";
import { hash } from "../chess/openings";
import { createRng, type Rng } from "../chess/rng";
import type { Player } from "../players/pool";
import type { Score } from "./elo";
import { gainMs, nextPeriod, periodAt, type Period, type TimeControl } from "./timeControls";

/** score is always the chess result. armageddon: whether the user won the tie, when a draw wins for Black. */
export interface Result { readonly score: Score; readonly how: string; readonly armageddon?: "win" | "loss" }
/** One of the user's moves: how many half-moves came before it, the clock time it took, and the clock after it. */
export interface MoveTime { readonly ply: number; readonly spentMs: number; readonly clockMs: number }
export interface SessionSetup {
  readonly player: Player; readonly elo: number; readonly userElo: number; readonly tc: TimeControl; readonly color: Color; readonly prep?: Prep;
  readonly moves?: readonly string[]; readonly clocks?: { readonly w: number; readonly b: number }; readonly evals?: readonly number[];
  /** Different starting times or increment, as in armageddon. Any of these makes the game a single period. */
  readonly whiteMs?: number; readonly blackMs?: number; readonly incrementMs?: number;
  readonly drawWinsForBlack?: boolean;
  /** Draws may not be offered, by either side, before Black's move of this number. */
  readonly drawFrom?: number;
  /** Bots offer draws in career games. One that must win never offers or accepts. */
  readonly botOffersDraws?: boolean; readonly botMustWin?: boolean;
  /** The least time a bot takes over a move, in ms, so that there is time to look at what comes next. Dropped when its clock is low. */
  readonly settleMs?: number;
  /** From a save: thinkingMs(), times and drawOffers as they were. */
  readonly thinkingMs?: number; readonly times?: readonly MoveTime[]; readonly drawOffers?: { readonly user: number; readonly bot: number };
}
/** With fast-forward on, the longest you really wait for a bot. Its clock still pays for the whole think. */
const LONGEST_WAIT = { blitz: Infinity, rapid: 5000, classical: 7000 };

export class Session {
  readonly chess = new Chess();
  readonly clocks: { w: number; b: number };
  readonly evals: number[];
  history: Move[] = [];
  result: Result | null = null;
  premove: { from: Square; to: Square } | null = null;
  drawAnswer: "declined" | null = null;
  engineError = false;
  fastThink = true;
  /** The user's moves so far, for the review. Missing any played before saves kept them. */
  readonly times: MoveTime[];
  /** The half-move at which each side last offered a draw. */
  readonly drawOffers: { user: number; bot: number };
  onChange: () => void = () => undefined;
  onMove: (m: Move, byUser: boolean) => void = () => undefined;
  onEnd: (r: Result) => void = () => undefined;
  /** The bot has decided, but will pretend to think a while longer: time to look at the position to come. It may still resign or lose on time instead. */
  onBotChosen: (san: string) => void = () => undefined;

  private turn = 0;
  private running = false;
  private since = 0;
  private atTurnStart = 0;
  /** While a bot waits out its think: the real time it started and ends, and the clock at each. */
  private spend: { t0: number; t1: number; c0: number; c1: number } | null = null;
  private timers: ReturnType<typeof setTimeout>[] = [];
  /** Time already spent on the user's move before `since`: jumps, and visits before this one. */
  private thought: number;
  private lockedMoves: ReadonlySet<string> = new Set();
  /** What this game is really played at, for the user: budgetMinutes(session) times the insight. */
  readonly periods: readonly Period[];
  private readonly startMs: { readonly w: number; readonly b: number };

  constructor(readonly setup: SessionSetup, private readonly engine: Engine, private readonly rng: Rng = Math.random) {
    for (const san of setup.moves ?? []) this.chess.move(san);
    this.history = this.chess.history({ verbose: true });
    const { tc, whiteMs, blackMs, incrementMs } = setup, start = tc.minutes * 60_000;
    const special = whiteMs !== undefined || blackMs !== undefined || incrementMs !== undefined;
    this.periods = special ? [{ moves: null, minutes: (setup.color === "w" ? whiteMs ?? start : blackMs ?? start) / 60_000, increment: incrementMs === undefined ? tc.increment : incrementMs / 1000 }] : tc.periods;
    this.startMs = { w: whiteMs ?? start, b: blackMs ?? start };
    this.clocks = { ...(setup.clocks ?? this.startMs) };
    this.evals = [...(setup.evals ?? [])];
    this.times = [...(setup.times ?? [])];
    this.drawOffers = { ...(setup.drawOffers ?? { user: -99, bot: -99 }) };
    this.thought = setup.thinkingMs ?? 0;
  }
  get bot(): Color { return this.setup.color === "w" ? "b" : "w"; }
  get userToMove() { return !this.result && this.chess.turn() === this.setup.color; }
  /** How many moves a side has played. Its period follows from this, so saves need not keep it. */
  movesPlayed(c: Color) { return c === "w" ? Math.ceil(this.history.length / 2) : Math.floor(this.history.length / 2); }
  /** Moves a side still has to play before its next period starts, or null in the last one. */
  movesToNextPeriod(c: Color): number | null { return periodAt(this.periods, this.movesPlayed(c)).movesLeft; }

  /** Moves the user may not play, as SAN or from-to ("e2e4"). They hold for the user's next move only, and never cover every legal move. */
  get locked(): ReadonlySet<string> { return this.lockedMoves; }
  set locked(moves: Iterable<string>) { this.lockedMoves = new Set(moves); }
  private isLocked(m: Move) {
    const locked = (x: Move) => this.lockedMoves.has(x.san) || this.lockedMoves.has(x.lan);
    return locked(m) && !this.chess.moves({ verbose: true }).every(locked);
  }

  start() { if (this.running || this.result) return; this.running = true; this.beginTurn(); }
  /** Stops the clocks, keeping what they show (leaving the board, or React remounting it). */
  stop() {
    if (this.running) { const c = this.chess.turn(); this.thought = this.thinkingMs(); this.clocks[c] = this.clock(c); }
    this.running = false; this.turn++; this.spend = null;
    this.timers.forEach(clearTimeout); this.timers = [];
  }

  /** What a clock shows now. Each side's first move is free. */
  clock(c: Color): number {
    if (!this.running || this.result || this.chess.turn() !== c || this.history.length < 2) return this.clocks[c];
    const now = performance.now();
    if (this.spend) {
      const { t0, t1, c0, c1 } = this.spend;
      return c0 + (c1 - c0) * Math.min(1, (now - t0) / Math.max(1, t1 - t0));
    }
    return Math.max(0, this.atTurnStart - (now - this.since));
  }
  /** Time spent on the user's current move, in real time and by jumps. 0 when it is not their turn. */
  thinkingMs(): number { return !this.userToMove ? 0 : this.thought + (this.running ? performance.now() - this.since : 0); }
  /** A jump must leave 10 seconds, and waits until each side has moved. */
  canAdvance(ms: number): boolean { return this.running && this.userToMove && ms > 0 && this.history.length >= 2 && this.clock(this.setup.color) - ms >= 10_000; }
  /** Skip the user's clock forward by exactly this much, or not at all. */
  advanceClock(ms: number): boolean {
    if (!this.canAdvance(ms)) return false;
    this.atTurnStart -= ms;
    this.thought += ms;
    this.onChange();
    return true;
  }
  /** Time used on both clocks so far: what each side was given, less what it has left. */
  usedMs(): number {
    const used = (c: Color) => {
      let given = this.startMs[c];
      for (let n = 2; n <= this.movesPlayed(c); n++) given += gainMs(this.periods, n);
      return Math.max(0, given - this.clock(c));
    };
    return used("w") + used("b");
  }
  /** Called often by the screen: ends the game when a flag falls. */
  tick() {
    const c = this.chess.turn();
    if (this.running && !this.result && this.clock(c) <= 0) { this.clocks[c] = 0; this.flag(c); }
  }

  private beginTurn() {
    this.turn++;
    this.spend = null;
    this.since = performance.now();
    this.atTurnStart = this.clocks[this.chess.turn()];
    if (this.chess.turn() === this.bot) void this.botTurn(this.turn);
    else if (this.premove) {
      const { from, to } = this.premove;
      this.premove = null;
      this.move(from, to, "q");
    }
  }

  private async botTurn(turn: number) {
    const { player, elo, tc, prep } = this.setup, played = this.movesPlayed(this.bot);
    let choice: BotChoice;
    try {
      choice = await chooseMove({ chess: copyOf(this.chess), player, elo, speed: tc.speed, clockMs: this.atTurnStart, incrementMs: periodAt(this.periods, played).period.increment * 1000, prep, nextPeriod: nextPeriod(this.periods, played) }, this.engine, this.rng);
    } catch (e) {
      console.error(e);
      if (turn === this.turn) { this.engineError = true; this.onChange(); }
      return;
    }
    if (turn !== this.turn || !this.running) return;
    const now = performance.now(), spent = now - this.since;
    const free = this.history.length < 2, settle = this.atTurnStart > 20_000 ? this.setup.settleMs ?? 0 : 0;
    const think = free ? 500 + this.rng() * 700 : Math.max(choice.thinkMs, spent + settle);
    const wait = Math.min(think, this.fastThink ? LONGEST_WAIT[tc.speed] : Infinity);
    const left = Math.max(120, settle, wait - spent);
    if (!free) this.spend = { t0: now, t1: now + left, c0: Math.max(0, this.atTurnStart - spent), c1: Math.max(0, this.atTurnStart - think) };
    this.timers = [setTimeout(() => {
      if (turn !== this.turn || !this.running) return;
      if (!free && this.atTurnStart - think <= 0) { this.clocks[this.bot] = 0; this.flag(this.bot); return; }
      this.evals.push(choice.evalCp);
      if (!choice.fromBook && wantsToResign(elo, this.evals, this.clocks[this.setup.color])) { this.end({ score: 1, how: "resignation" }); return; }
      this.play(choice.san, free ? 0 : think);
    }, left)];
    this.lockedMoves = new Set();
    this.onBotChosen(choice.san);
  }

  move(from: Square, to: Square, promotion?: PieceSymbol): boolean {
    if (!this.running || !this.userToMove) return false;
    const legal = this.chess.moves({ square: from, verbose: true }).find((m) => m.to === to && (!m.promotion || m.promotion === (promotion ?? "q")));
    if (!legal || this.isLocked(legal)) return false;
    this.play(legal.san, this.history.length < 2 ? 0 : performance.now() - this.since);
    return true;
  }

  private play(san: string, spent: number) {
    const side = this.chess.turn(), byUser = side === this.setup.color, free = this.history.length < 2;
    const left = this.atTurnStart - spent;
    if (left <= 0) { this.clocks[side] = 0; this.flag(side); return; }
    this.clocks[side] = left + (free ? 0 : gainMs(this.periods, this.movesPlayed(side) + 1));
    if (byUser) {
      this.times.push({ ply: this.history.length, spentMs: free ? 0 : this.thinkingMs(), clockMs: this.clocks[side] });
      this.lockedMoves = new Set();
    }
    const m = this.chess.move(san);
    this.history = [...this.history, m];
    this.drawAnswer = null;
    // The other clock starts now, even if the game turns out to be over.
    this.thought = 0; this.spend = null; this.since = performance.now(); this.atTurnStart = this.clocks[this.chess.turn()];
    this.onMove(m, byUser);
    const c = this.chess;
    if (c.isCheckmate()) this.end({ score: side === this.setup.color ? 1 : 0, how: "checkmate" });
    else if (c.isStalemate()) this.end({ score: 0.5, how: "stalemate" });
    else if (c.isInsufficientMaterial()) this.end({ score: 0.5, how: "insufficient material" });
    else if (c.isThreefoldRepetition()) this.end({ score: 0.5, how: "threefold repetition" });
    else if (c.isDrawByFiftyMoves()) this.end({ score: 0.5, how: "the fifty-move rule" });
    else { if (!byUser && this.botOffers()) this.drawOffers.bot = this.history.length; this.beginTurn(); this.onChange(); }
  }

  /** Out of time loses, unless the other side has nothing to mate with. */
  private flag(c: Color) {
    const other = this.chess.board().flat().filter((p) => p && p.color !== c && p.type !== "k");
    const bare = other.length === 0 || (other.length === 1 && "nb".includes(other[0]!.type));
    this.end(bare ? { score: 0.5, how: "time out against bare material" } : { score: c === this.setup.color ? 0 : 1, how: "time" });
  }
  resign() { if (!this.result) this.end({ score: 0, how: "resignation" }); }
  /** Whether this event lets draws be offered yet. */
  private get drawsOpen() { return this.history.length >= 2 * (this.setup.drawFrom ?? 0) - 1; }
  canOfferDraw() { return !this.result && this.drawsOpen && this.history.length - this.drawOffers.user >= 10 && this.history.length > 1; }
  offerDraw() {
    if (this.acceptDraw() || !this.canOfferDraw()) return;
    this.drawOffers.user = this.history.length;
    const { elo, userElo, player, botMustWin, drawWinsForBlack } = this.setup;
    // In armageddon a draw is a win for Black and a loss for White.
    const yes = !botMustWin && (drawWinsForBlack ? this.bot === "b" : acceptsDraw(elo, userElo, this.evals, this.history.length, player.style));
    if (yes) this.end({ score: 0.5, how: "agreement" });
    else { this.drawAnswer = "declined"; this.onChange(); }
  }
  /** The bot has offered a draw with its last move. Any move declines it. */
  get drawOffer(): boolean { return !this.result && this.history.length === this.drawOffers.bot; }
  acceptDraw(): boolean {
    if (!this.drawOffer) return false;
    this.end({ score: 0.5, how: "agreement" });
    return true;
  }
  /** Whether the bot offers a draw with the move it has just played: a level game for a while, at most every ten moves. */
  private botOffers(): boolean {
    const { botOffersDraws, botMustWin, drawWinsForBlack, elo, userElo, player } = this.setup, ply = this.history.length;
    if (!botOffersDraws || botMustWin || drawWinsForBlack || !this.drawsOpen || ply < 60 || ply - this.drawOffers.bot < 20) return false;
    const recent = this.evals.slice(-6);
    if (recent.length < 6 || recent.some((e) => Math.abs(e) > 25) || !acceptsDraw(elo, userElo, this.evals, ply, player.style)) return false;
    // Less often against lower-rated players. The luck comes from the game itself, so the moves' own generator is untouched and a replay agrees.
    const luck = createRng(parseInt(hash(`${player.id}|${this.history.map((m) => m.san).join(" ")}`), 36))();
    return luck < 0.4 * Math.max(0.1, Math.min(1, 1 + (userElo - elo) / 200));
  }
  private end(r: Result) {
    this.stop();
    this.premove = null;
    const won = r.score === 1 || (r.score === 0.5 && this.setup.color === "b");
    if (this.setup.drawWinsForBlack) r = { ...r, armageddon: won ? "win" : "loss" };
    this.result = r;
    this.onEnd(r);
    this.onChange();
  }
}

/** A copy of the game for the bot to think about, with its history (it needs repetitions and the opening). */
function copyOf(game: Chess): Chess {
  const copy = new Chess();
  for (const san of game.history()) copy.move(san);
  return copy;
}
