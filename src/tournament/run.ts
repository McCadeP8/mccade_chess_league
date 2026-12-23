/**
 * Plays any event from start to finish as one long function that stops
 * whenever the user has something to do. Everyone else's games are decided
 * from their ratings. See event.ts for how a stopped event is saved.
 */
import { createRng, type Rng } from "../chess/rng";
import type { Score } from "../game/elo";
import { simulateArmageddon, simulateGame } from "../game/simulate";
import { enter, pairRound, record, type Standing } from "../game/swiss";
import type { Speed } from "../players/pool";
import { makeSheets, rankSheets } from "./tiebreaks";
import { USER, type ArmageddonRule, type Entrant, type EventSpec, type GameLog, type Row, type Stage, type UserAction, type UserTurn } from "./types";

export type Play<T> = Generator<UserTurn, T, UserAction>;
type Pair = readonly [white: number, black: number];
/** A decided game nobody has been shown yet. step: which game of its match. at: how far into the user's game it finishes, 0 to 1. */
export interface LiveGame extends GameLog { readonly step: number; readonly at: number }
/** One knockout pairing. steps: how many games it took. */
export interface Match { readonly round: number; readonly a: number; readonly b: number; readonly winner: number; readonly steps: number }
export interface Team { readonly country: string; readonly members: readonly Entrant[] }
export interface TeamMatch { readonly round: number; readonly white: number; readonly black: number; readonly whiteScore: number; readonly blackScore: number }
/** What a match in progress carries along: games so far, whose turn it is to be White, and what to call it. */
interface Ctx { readonly clock: { n: number }; readonly board: number; readonly name: string; white: number }
interface GameOptions { readonly tc: string; readonly kind: GameLog["kind"]; readonly label: string; readonly board: number; readonly hint?: { mustWin?: boolean; mustDraw?: boolean };
  readonly armageddon?: { whiteMs: number; blackMs: number; incrementMs: number; bids?: { mine: number; theirs: number } }; readonly match?: { remainingMs: number; mine: number; theirs: number } }

const CLASSICAL = ["wc", "norway", "grandswiss", "worldcup", "90+30", "60+30"];
export const speedOf = (tc: string): Speed => (CLASSICAL.includes(tc.replace(":quick", "")) ? "classical" : parseInt(tc) >= 10 ? "rapid" : "blitz");
/** The opponent's armageddon bid, as a share of White's time. */
export const BID = [0.6, 0.85] as const;
/** Medals need this many games on a main board, or as the reserve. */
export const MEDAL_GAMES = [7, 4] as const;

/**
 * Berger tables: rounds of [white, black] for numbers 1 to n. In round r the
 * numbers in each pair add up to r + 1, counting round the first n - 1; the
 * last number takes whoever is left. With an odd n, number n + 1 is a bye.
 */
export function berger(n: number, double = false): (readonly [number, number])[][] {
  const size = n + (n % 2), wrap = (x: number) => ((((x - 1) % (size - 1)) + size - 1) % (size - 1)) + 1, rounds: (readonly [number, number])[][] = [];
  for (let r = 1; r < size; r++) {
    const x = r % 2 ? (r + 1) / 2 : (r + size) / 2;
    const pairs: (readonly [number, number])[] = [r % 2 ? [x, size] : [size, x]];
    for (let k = 1; k < size / 2; k++) pairs.push([wrap(x + k), wrap(x - k)]);
    rounds.push(pairs.filter(([a, b]) => a <= n && b <= n));
  }
  return double ? [...rounds, ...rounds.map((p) => p.map(([a, b]) => [b, a] as const))] : rounds;
}
const roundName = (left: number) => (left === 2 ? "Final" : left === 4 ? "Semifinal" : left === 8 ? "Quarterfinal" : `Round of ${left}`);

export class Run {
  readonly rng: Rng; readonly byId: Map<number, Entrant>;
  /** Games everyone has seen; games of the current round still to be shown. */
  log: GameLog[] = []; live: LiveGame[] = [];
  /** Which game of the round the user is on. Infinity between rounds. */
  step = Infinity; round = 0; rounds = 0;
  pairs: Pair[] = []; schedule: Pair[][] = [];
  /** Every knockout round's pairings in bracket order, and which rounds were finals. */
  roundPairs = new Map<number, readonly Pair[]>(); finalRounds = new Set<number>();
  matches: Match[] = []; byes: { round: number; id: number }[] = [];
  teams: Team[] = []; teamMatches: TeamMatch[] = [];
  /** Places decided by a playoff or finals, best first. */
  order: number[] = [];
  /** Round each knocked-out player left in; third place is worth a little more. */
  out = new Map<number, number>();
  private used = 0;

  constructor(readonly spec: EventSpec, readonly field: readonly Entrant[], readonly seed: number, readonly quick: boolean) {
    this.rng = createRng(seed); this.byId = new Map(field.map((e) => [e.id, e]));
    if (this.byId.size !== field.length) throw new Error("The same player is entered twice");
  }

  *play(): Play<void> {
    const seeds = [...this.field].sort((a, b) => b.elo - a.elo || a.id - b.id).map((e) => e.id);
    switch (this.spec.format) {
      case "swiss": return yield* this.swiss();
      case "roundRobin": return yield* this.roundRobin(false);
      case "doubleRoundRobin": return yield* this.roundRobin(true);
      case "teamSwiss": return yield* this.teamSwiss();
      case "match": return yield* this.titleMatch();
      case "knockout": case "timedKnockout": return yield* this.knockout(seeds);
    }
  }

  // --- Building blocks ---

  private tc(id: string) { return this.quick && speedOf(id) === "classical" ? `${id}:quick` : id; }
  private rating(id: number, speed: Speed) { return this.byId.get(id)!.ratings[speed]; }
  private shuffle<T>(xs: readonly T[]): T[] { const c = [...xs]; for (let i = c.length - 1; i > 0; i--) { const j = Math.floor(this.rng() * (i + 1)); [c[i], c[j]] = [c[j]!, c[i]!]; } return c; }
  private lots<T>(a: T, b: T) { return this.rng() < 0.5 ? a : b; }
  /** Moves games before this step from the live round into the record. */
  private commit(step: number) {
    this.step = step;
    const ready = this.live.filter((g) => g.step < step).sort((a, b) => a.step - b.step || a.board! - b.board!);
    for (const { step: _, at: __, ...g } of ready) this.log.push(g);
    this.live = this.live.filter((g) => g.step >= step);
  }
  /** Plays pairings side by side: everyone else's first, then the user's, then all go on the record. */
  private *session<T>(pairs: readonly Pair[], play: (a: number, b: number, board: number) => Play<T>): Play<T[]> {
    this.pairs = [...pairs];
    const out: T[] = [], mine = pairs.findIndex((p) => p.includes(USER));
    for (let i = 0; i < pairs.length; i++) if (i !== mine) out[i] = yield* play(pairs[i]![0], pairs[i]![1], i + 1);
    if (mine >= 0) out[mine] = yield* play(pairs[mine]![0], pairs[mine]![1], mine + 1);
    this.commit(Infinity);
    return out;
  }
  /** One game: asks the user, or simulates it. Returns White's score. */
  private *game(white: number, black: number, clock: { n: number }, o: GameOptions): Play<Score> {
    const step = clock.n++, speed = speedOf(o.tc), tc = this.tc(o.tc), a = o.armageddon;
    const log = { round: this.round, white, black, tc, speed, kind: o.kind, board: o.board, ...(a && { armageddon: true }), step };
    this.used = 0;
    if (white !== USER && black !== USER) {
      const w = this.rating(white, speed), b = this.rating(black, speed);
      const score = a ? simulateArmageddon(w, b, a.whiteMs, a.blackMs, this.rng, speed) : simulateGame(w, b, this.rng, speed);
      // Draws tend to finish sooner; a few games go on as long as the user's.
      this.live.push({ ...log, score, at: Math.min(1, (score === 0.5 ? 0.15 : 0.25) + 0.8 * this.rng()) });
      return score;
    }
    this.commit(step);
    const action = yield { kind: "game", opponent: white === USER ? black : white, color: white === USER ? "w" : "b", tc, speed, label: o.label, round: this.round, playoff: o.kind === "playoff", ...o.hint,
      ...(o.kind === "main" && !a && this.spec.drawFrom && { drawFrom: this.spec.drawFrom }), ...(a && { armageddon: a }), ...(o.match && { match: o.match }) };
    if (action.kind !== "game") throw new Error("A game result was expected");
    this.used = action.usedMs === undefined ? 0 : Math.max(1, action.usedMs); // 0 means unknown
    const score = (white === USER ? action.score : 1 - action.score) as Score;
    this.live.push({ ...log, score, at: 1 });
    return score;
  }
  /** Several games between two players, colours alternating, until one is past half. Returns both scores. */
  private *series(a: number, b: number, games: number, tc: string, kind: GameLog["kind"], ctx: Ctx, name: string, newRounds = false): Play<[number, number]> {
    const s: [number, number] = [0, 0], half = games / 2;
    for (let g = 1; g <= games && Math.max(...s) <= half; g++) {
      if (newRounds) { this.round = g; this.pairs = [[ctx.white, ctx.white === a ? b : a]]; }
      const [mine, theirs] = a === USER ? s : [s[1], s[0]], white = ctx.white;
      const hint = theirs + 0.5 > half ? { mustWin: true } : mine + 0.5 > half ? { mustDraw: true } : undefined;
      const score = yield* this.game(white, white === a ? b : a, ctx.clock, { tc, kind, board: ctx.board, label: `${name}, game ${g} of ${games}`, ...(games > 1 && hint && { hint }) });
      s[white === a ? 0 : 1] += score; s[white === a ? 1 : 0] += 1 - score;
      ctx.white = white === a ? b : a;
    }
    return s;
  }
  /** Works down a list of faster games until someone wins. */
  private *ladder(a: number, b: number, stages: readonly Stage[], ctx: Ctx): Play<number> {
    for (const st of stages) {
      if (st.kind === "armageddon") return yield* this.armageddon(a, b, st.tc, ctx);
      if (st.kind === "match") {
        const [x, y] = yield* this.series(a, b, st.games ?? 2, st.tc, "playoff", ctx, `${ctx.name}, ${st.tc} playoff`);
        if (x !== y) return x > y ? a : b;
      } else for (let g = 1; g <= (st.games ?? 1000); g++) {
        const white = ctx.white, black = white === a ? b : a;
        const s = yield* this.game(white, black, ctx.clock, { tc: st.tc, kind: "playoff", board: ctx.board, label: `${ctx.name}, sudden death, game ${g}` });
        ctx.white = black;
        if (s !== 0.5) return s === 1 ? white : black;
      }
    }
    return this.lots(a, b);
  }
  /** One game that cannot be drawn. The lower bid takes Black and starts with the time it bid. Without bidding, colours are given or drawn. */
  private *armageddon(a: number, b: number, tc: string, ctx: Ctx, givenWhite?: number): Play<number> {
    const rule: ArmageddonRule = this.spec.armageddon ?? { whiteMs: 240_000, blackMs: 240_000, incrementMs: 2000, bidding: true };
    const name = `${ctx.name}, armageddon`;
    let white = givenWhite ?? this.lots(a, b), blackMs = rule.blackMs, bids: { mine: number; theirs: number } | undefined;
    for (let again = false; rule.bidding; again = true) {
      const bid: number[] = [];
      for (const [me, other] of [[a, b], [b, a]] as const) {
        if (me !== USER) { bid.push(Math.round((rule.whiteMs * (BID[0] + (BID[1] - BID[0]) * this.rng())) / 1000) * 1000); continue; }
        this.commit(ctx.clock.n);
        const action = yield { kind: "bid", opponent: other, maxMs: rule.whiteMs, label: name, ...(again && { again }) };
        if (action.kind !== "bid") throw new Error("A bid was expected");
        bid.push(Math.min(rule.whiteMs, Math.max(1000, Math.round(action.ms) || 0)));
      }
      const [x, y] = bid as [number, number];
      if (x === y && rule.rebid) continue;
      if (x !== y) white = x < y ? b : a;
      blackMs = Math.min(x, y);
      if (a === USER || b === USER) bids = a === USER ? { mine: x, theirs: y } : { mine: y, theirs: x };
      break;
    }
    const black = white === a ? b : a;
    const s = yield* this.game(white, black, ctx.clock, { tc, kind: "playoff", board: ctx.board, label: name, armageddon: { whiteMs: rule.whiteMs, blackMs, incrementMs: rule.incrementMs, ...(bids && { bids }) } });
    return s === 1 ? white : black;
  }
  private ctx(a: number, b: number, board: number, name: string, white = this.lots(a, b)): Ctx { return { clock: { n: 0 }, board, name, white }; }

  /** Separates tied players, given best tiebreak first. Two play each other; more play a round robin; if that fails, a knockout. */
  private *settle(tied: readonly number[], stages: readonly Stage[]): Play<number[]> {
    if (tied.length < 2) return [...tied];
    const stage = stages[0], name = "Playoff";
    if (tied.length > 2 && stage?.kind === "match") {
      const numbers = this.shuffle(tied), score = new Map(tied.map((id) => [id, 0])), rounds = berger(tied.length);
      for (const [r, round] of rounds.entries()) {
        this.round++;
        const pairs = round.map(([a, b]) => [numbers[a - 1]!, numbers[b - 1]!] as const), clock = () => ({ n: 0 }), one = this.game.bind(this);
        const results = yield* this.session(pairs, (w, b, board) => one(w, b, clock(), { tc: stage.tc, kind: "playoff", board, label: `${name}, ${stage.tc} round ${r + 1} of ${rounds.length}` }));
        pairs.forEach(([w, b], i) => { score.set(w, score.get(w)! + results[i]!); score.set(b, score.get(b)! + 1 - results[i]!); });
      }
      const sorted = [...tied].sort((a, b) => score.get(b)! - score.get(a)!), top = sorted.filter((id) => score.get(id) === score.get(sorted[0]!));
      return [...(yield* this.settle(top, stages.slice(1))), ...sorted.slice(top.length)];
    }
    const drawn = tied.length > 2 ? this.shuffle(tied) : [...tied], pairs = Array.from({ length: drawn.length >> 1 }, (_, i) => [drawn[2 * i]!, drawn[2 * i + 1]!] as const);
    this.round++;
    const won = yield* this.session(pairs, (a, b, board) => this.ladder(a, b, stages, this.ctx(a, b, board, name)));
    const through = tied.filter((id) => won.includes(id) || (drawn.length % 2 === 1 && id === drawn[drawn.length - 1]));
    return [...(yield* this.settle(through, stages)), ...tied.filter((id) => !through.includes(id))];
  }

  // --- Formats ---

  /** The main event's games and standings, without playoffs. */
  standings(kind: "main" | "prelude" = "main"): Row[] {
    const { spec } = this, norway = kind === "main" && spec.scoring === "norway";
    const games = this.log.filter((g) => g.kind === kind || (norway && g.armageddon && g.round <= this.rounds));
    return rankSheets(makeSheets(this.field, games, norway, this.byes.map((b) => b.id)), kind === "main" ? spec.tiebreaks : ["direct", "sonneborn", "wins", "lots"], this.seed);
  }
  private *afterwards(): Play<void> {
    const { spec } = this, rows = this.standings();
    if (spec.finals) {
      const { players, games } = spec.finals;
      this.order = yield* this.bracket(rows.slice(0, players).map((r) => r.id), (a, b, board, name) => this.duel(a, b, games, "playoff", this.ctx(a, b, board, name)));
    } else if (spec.playoff) {
      const tied = rows.filter((r) => r.score === rows[0]!.score).map((r) => r.id), many = spec.playoffMany;
      if (tied.length > 1) this.order = yield* this.settle(tied, many && tied.length >= many.from ? many.stages : spec.playoff);
    }
  }
  private *swiss(): Play<void> {
    const table = enter(this.field), byId = new Map(table.map((s) => [s.id, s])), rounds = (this.rounds = this.spec.rounds!);
    for (let r = 1; r <= rounds; r++) {
      this.round = r;
      const { pairs, bye } = pairRound(table, this.rng);
      const results = yield* this.session(pairs.map((p) => [p.white.id, p.black.id] as const), (w, b, board) => this.game(w, b, { n: 0 }, { tc: this.spec.tc, kind: "main", board, label: `Round ${r} of ${rounds}` }));
      pairs.forEach((p, i) => record(p, results[i]!));
      if (bye) { const s = byId.get(bye.id)!; s.score++; s.bye = true; this.byes.push({ round: r, id: bye.id }); }
    }
    yield* this.afterwards();
  }
  private *roundRobin(double: boolean): Play<void> {
    const n = this.field.length, { spec } = this;
    let numbers = this.shuffle(this.field.map((e) => e.id));
    if (spec.prelude) {
      const rounds = berger(n), tc = spec.prelude.tc;
      for (const [r, pairs] of rounds.entries()) {
        this.round = r + 1;
        yield* this.session(pairs.map(([a, b]) => [numbers[a - 1]!, numbers[b - 1]!] as const), (w, b, board) => this.game(w, b, { n: 0 }, { tc, kind: "prelude", board, label: `Blitz, round ${r + 1} of ${rounds.length}` }));
      }
      // Best blitz score chooses first. Everyone else takes the lowest number left.
      const chosen: number[] = [], free = Array.from({ length: n }, (_, i) => i + 1);
      for (const { id } of this.standings("prelude")) {
        let pick = free[0]!;
        if (id === USER && free.length > 1) {
          const action = yield { kind: "number", free: [...free], label: "Choose your starting number" };
          if (action.kind !== "number" || !free.includes(action.number)) throw new Error("A free starting number was expected");
          pick = action.number;
        }
        free.splice(free.indexOf(pick), 1); chosen[pick - 1] = id;
      }
      numbers = chosen;
    }
    this.schedule = berger(n, double).map((round) => round.map(([a, b]) => [numbers[a - 1]!, numbers[b - 1]!] as const));
    this.rounds = this.schedule.length;
    for (const [r, pairs] of this.schedule.entries()) {
      this.round = r + 1;
      const name = `Round ${r + 1} of ${this.rounds}`, run = this;
      yield* this.session(pairs, function* (w, b, board): Play<void> {
        const ctx: Ctx = { clock: { n: 0 }, board, name, white: w };
        const s = yield* run.game(w, b, ctx.clock, { tc: spec.tc, kind: "main", board, label: name });
        // Norway Chess: every draw is played off at once, with the same colours.
        if (s === 0.5 && spec.scoring === "norway") yield* run.armageddon(w, b, "10+5", ctx, w);
      });
    }
    yield* this.afterwards();
  }
  private *duel(a: number, b: number, games: number, kind: GameLog["kind"], ctx: Ctx): Play<number> {
    const [x, y] = yield* this.series(a, b, games, this.spec.tc, kind, ctx, ctx.name);
    return x !== y ? (x > y ? a : b) : yield* this.ladder(a, b, this.spec.playoff ?? [], ctx);
  }
  private *titleMatch(): Play<void> {
    const [a, b] = this.field.map((e) => e.id) as [number, number], { spec } = this, games = (this.rounds = spec.games!);
    if (this.field.length !== 2) throw new Error("A match needs two players");
    const ctx = this.ctx(a, b, 1, spec.name), [x, y] = yield* this.series(a, b, games, spec.tc, "main", ctx, "Match", true);
    if (x === y) this.round = games + 1;
    const won = x !== y ? (x > y ? a : b) : yield* this.ladder(a, b, spec.playoff ?? [], { ...ctx, name: "Tiebreak" });
    this.commit(Infinity);
    this.order = won === a ? [a, b] : [b, a];
  }
  /** Speed Chess: as many games as fit in each segment, counted on the players' own clocks. The higher seed starts with White. */
  private *timed(a: number, b: number, late: boolean, ctx: Ctx): Play<number> {
    let x = 0, y = 0;
    for (const seg of this.spec.segments!) {
      let left = (late ? seg.lateMinutes : seg.minutes) * 60_000 * (this.quick ? 0.25 : 1);
      for (let g = 1; left > 0; g++) {
        const white = ctx.white, black = white === a ? b : a, [mine, theirs] = a === USER ? [x, y] : [y, x], usual = seg.gameMinutes * 60_000 * (0.6 + 0.8 * this.rng());
        const s = yield* this.game(white, black, ctx.clock, { tc: seg.tc, kind: "main", board: ctx.board, label: `${ctx.name}, ${seg.tc} segment, game ${g}`, match: { remainingMs: left, mine, theirs } });
        if (white === a) { x += s; y += 1 - s; } else { y += s; x += 1 - s; }
        ctx.white = black;
        left -= this.used > 0 ? Math.max(1000, this.used) : usual;
      }
    }
    return x !== y ? (x > y ? a : b) : yield* this.ladder(a, b, this.spec.playoff ?? [], ctx);
  }
  private *knockout(seeds: readonly number[]): Play<void> {
    const { spec } = this, byes = spec.byes ?? 0, timed = spec.format === "timedKnockout";
    const play = (a: number, b: number, board: number, name: string, left: number) =>
      timed ? this.timed(a, b, left <= 4, this.ctx(a, b, board, name, a)) : this.duel(a, b, spec.games ?? 2, "main", this.ctx(a, b, board, name));
    let slots = [...seeds];
    if (byes) {
      const rest = seeds.slice(byes);
      this.round++;
      const won = yield* this.pairOff(rest, (a, b, board) => play(a, b, board, "Round 1", rest.length));
      slots = [...seeds.slice(0, byes), ...won];
    }
    this.order = yield* this.bracket(slots, play);
  }
  /** First plays last, second plays second last. Each winner takes the better seed's place. */
  private *pairOff(slots: readonly number[], play: (a: number, b: number, board: number) => Play<number>, extra: readonly Pair[] = []): Play<number[]> {
    const half = slots.length / 2, pairs = [...Array.from({ length: half }, (_, i) => [slots[i]!, slots[slots.length - 1 - i]!] as const), ...extra], round = this.round, found: Match[] = [], run = this;
    this.roundPairs.set(round, pairs); if (half === 1) this.finalRounds.add(round);
    const won = yield* this.session(pairs, function* (a, b, board): Play<number> {
      const winner = yield* play(a, b, board);
      const steps = 1 + Math.max(...run.live.filter((g) => g.board === board).map((g) => g.step));
      const match = { round, a, b, winner, steps };
      if (a === USER || b === USER) found[board - 1] = match; else run.matches.push(match);
      return winner;
    });
    this.matches.push(...found.filter(Boolean));
    pairs.forEach(([a, b], i) => this.out.set(won[i] === a ? b : a, i < half ? round : round - 0.6));
    pairs.slice(half).forEach((_, i) => this.out.set(won[half + i]!, round - 0.5));
    return won;
  }
  /** A clean knockout bracket, seeded best first. Returns the winner, the finalist, then the semifinalists. */
  private *bracket(seeds: readonly number[], play: (a: number, b: number, board: number, name: string, left: number) => Play<number>): Play<number[]> {
    if (seeds.length & (seeds.length - 1)) throw new Error(`A bracket cannot start with ${seeds.length} players`);
    let slots = [...seeds], beaten: number[] = [];
    while (slots.length > 1) {
      this.round++;
      const left = slots.length, third = left === 2 && beaten.length === 2 && this.spec.thirdPlace ? [[beaten[0]!, beaten[1]!] as const] : [];
      const won = yield* this.pairOff(slots, (a, b, board) => play(a, b, board, board > left / 2 ? "Third place" : roundName(left), left), third);
      const lost = slots.filter((id) => !won.includes(id));
      if (left === 2) return [won[0]!, lost[0]!, ...(third.length ? [won[1]!, beaten.find((id) => id !== won[1])!] : beaten)];
      beaten = lost; slots = won;
    }
    return slots;
  }

  /** The Olympiad: four boards a match, one player resting each round when the reserve plays. */
  private *teamSwiss(): Play<void> {
    const by = new Map<string, Entrant[]>(), rounds = (this.rounds = this.spec.rounds!);
    for (const e of [...this.field].sort((a, b) => b.elo - a.elo || a.id - b.id)) by.set(e.country, [...(by.get(e.country) ?? []), e]);
    const strength = (m: readonly Entrant[]) => m.slice(0, 4).reduce((s, e) => s + e.elo, 0) / 4;
    this.teams = [...by].map(([country, m]) => ({ country, members: m.slice(0, 5) })).sort((a, b) => strength(b.members) - strength(a.members));
    for (const t of this.teams) if (t.members.length < 4) throw new Error(`${t.country} has fewer than four players`);
    const table = enter(this.teams.map((t, id) => ({ id, elo: strength(t.members) })));
    // Boards keep their order when someone rests. The user only ever rests as the reserve.
    const lineup = (t: Team) => {
      if (t.members.length === 4) return t.members;
      const reserve = t.members[4]!, rest = this.rng() < 0.5 ? reserve : t.members[Math.floor(this.rng() * 4)]!;
      return t.members.filter((e) => e !== (rest.id === USER && rest !== reserve ? reserve : rest));
    };
    for (let r = 1; r <= rounds; r++) {
      this.round = r;
      const { pairs, bye } = pairRound(table, this.rng), boards: Pair[] = [], of: { white: Standing; black: Standing }[] = [];
      for (const p of pairs) {
        const w = lineup(this.teams[p.white.id]!), b = lineup(this.teams[p.black.id]!);
        for (let i = 0; i < 4; i++) { boards.push(i % 2 ? [b[i]!.id, w[i]!.id] : [w[i]!.id, b[i]!.id]); of.push(p); }
      }
      const scores: number[] = [], run = this;
      yield* this.session(boards, function* (w, b, n): Play<void> {
        const i = n - 1, first = i - (i % 4), own = w === USER || b === USER, home = own && (w === USER) === (i % 2 === 0);
        let hint = {};
        if (own) {
          // The rest of the team's score decides what the captain asks for.
          let team = 0;
          for (let k = first; k < first + 4; k++) if (k !== i) team += home === (k % 2 === 0) ? scores[k]! : 1 - scores[k]!;
          const points = (s: number) => Math.sign(team + s - 2);
          hint = points(1) > points(0.5) ? { mustWin: true } : points(0.5) > points(0) ? { mustDraw: true } : {};
        }
        const against = own ? of[i]![home ? "black" : "white"].id : 0;
        scores[i] = yield* run.game(w, b, { n: 0 }, { tc: run.spec.tc, kind: "main", board: (i % 4) + 1, label: own ? `Round ${r} of ${rounds}, board ${(i % 4) + 1} against ${run.teams[against]!.country}` : "", hint });
      });
      pairs.forEach((p, k) => {
        const whiteScore = [0, 1, 2, 3].reduce((s, i) => s + (i % 2 ? 1 - scores[4 * k + i]! : scores[4 * k + i]!), 0), blackScore = 4 - whiteScore;
        record(p, whiteScore > 2 ? 1 : whiteScore === 2 ? 0.5 : 0);
        this.teamMatches.push({ round: r, white: p.white.id, black: p.black.id, whiteScore, blackScore });
      });
      if (bye) { bye.score++; bye.bye = true; this.byes.push({ round: r, id: bye.id }); }
    }
  }
  /** Teams by match points (2 for a win, 1 for a tie), then board points, then opponents' match points. */
  teamRows(): Row[] {
    const mp = this.teams.map(() => 0), bp = this.teams.map(() => 0), met: number[][] = this.teams.map(() => []), games = this.teams.map(() => 0);
    for (const m of this.teamMatches) {
      bp[m.white]! += m.whiteScore; bp[m.black]! += m.blackScore; games[m.white]!++; games[m.black]!++;
      mp[m.white]! += Math.sign(m.whiteScore - 2) + 1; mp[m.black]! += Math.sign(m.blackScore - 2) + 1;
      met[m.white]!.push(m.black); met[m.black]!.push(m.white);
    }
    for (const b of this.byes) { mp[b.id]! += 2; bp[b.id]! += 2; }
    const rows = this.teams.map((t, id) => ({ id, rank: 0, score: mp[id]!, games: games[id]!, tiebreaks: [bp[id]!, met[id]!.reduce((s, o) => s + mp[o]!, 0)], team: t.country }));
    rows.sort((a, b) => b.score - a.score || b.tiebreaks[0]! - a.tiebreaks[0]! || b.tiebreaks[1]! - a.tiebreaks[1]! || a.id - b.id);
    return rows.map((r, i) => ({ ...r, rank: i + 1 }));
  }
}
