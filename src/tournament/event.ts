/**
 * One system runs every tournament. An event saves as its settings, field,
 * seed and what the user has done so far; everything else is worked out again
 * by replaying it (a few milliseconds, and only after loading a save).
 */
import { performanceRating } from "./tiebreaks";
import { Run, MEDAL_GAMES, type LiveGame, type Match, type Play, type Team, type TeamMatch } from "./run";
import { USER, type Entrant, type EventSpec, type GameLog, type Row, type UserAction, type UserTurn } from "./types";
export { performanceRating } from "./tiebreaks";
export { berger, speedOf } from "./run";

export interface EventOptions { /** Quick careers: classical time controls and Speed Chess segments at a quarter of the length. */ readonly quick?: boolean }
export interface EventState { readonly v: 1; readonly spec: EventSpec; readonly field: readonly Entrant[]; readonly seed: number; readonly quick: boolean; readonly actions: readonly UserAction[] }

interface Live { readonly run: Run; readonly play: Play<void>; turn: UserTurn | null; used: number; table?: Row[] }
const lives = new WeakMap<EventState, Live>();
function advance(live: Live, action?: UserAction): void {
  const next = action ? live.play.next(action) : live.play.next();
  live.turn = next.done ? null : next.value;
  live.table = undefined;
  if (action) live.used++;
}
/** The event as it stands. Moving on from the newest state is quick; an older or loaded one is replayed. */
function open(state: EventState): Live {
  const known = lives.get(state);
  if (known?.used === state.actions.length) return known;
  const run = new Run(state.spec, state.field, state.seed, state.quick), live: Live = { run, play: run.play(), turn: null, used: 0 };
  advance(live);
  for (const a of state.actions) advance(live, a);
  lives.set(state, live);
  return live;
}

export function createEvent(spec: EventSpec, field: readonly Entrant[], seed: number, opts: EventOptions = {}): EventState {
  const state: EventState = { v: 1, spec, field, seed, quick: opts.quick ?? false, actions: [] };
  open(state);
  return state;
}
/** What the user has to do next. Null when the event is over, which includes everything after the user is knocked out. */
export const pending = (state: EventState): UserTurn | null => open(state).turn;
export const finished = (state: EventState): boolean => open(state).turn === null;
export function submit(state: EventState, action: UserAction): EventState {
  const live = open(state), turn = live.turn;
  if (!turn) throw new Error("The event is over");
  if (turn.kind !== action.kind) throw new Error(`Expected a ${turn.kind}, not a ${action.kind}`);
  if (action.kind === "game" && ![0, 0.5, 1].includes(action.score)) throw new Error("A game's score is 0, 0.5 or 1");
  if (turn.kind === "number" && action.kind === "number" && !turn.free.includes(action.number)) throw new Error("That number is taken");
  const next: EventState = { ...state, actions: [...state.actions, action] };
  advance(live, action);
  lives.set(next, live);
  return next;
}
/** A whole event without the user. */
export function simulateEvent(spec: EventSpec, field: readonly Entrant[], seed: number): EventState {
  const state = createEvent(spec, field, seed);
  if (!finished(state)) throw new Error("The user is in this event");
  return state;
}

/** Every game shown so far, in order. The current round's results stay out until they are due. */
export const games = (state: EventState): readonly GameLog[] => open(state).run.log;
const knockout = (s: EventSpec) => s.format === "knockout" || s.format === "timedKnockout";
const shown = (run: Run): Match[] => run.matches.filter((m) => m.round < run.round || m.steps <= run.step);

/**
 * Standings now, or the final ones. In a knockout, score is matches won and
 * players who went out in the same round share a place. The Olympiad ranks teams.
 */
export function table(state: EventState): Row[] {
  const live = open(state), { run } = live, { spec } = state;
  if (live.table) return live.table;
  let rows: Row[];
  if (spec.format === "teamSwiss") rows = run.teamRows();
  else if (knockout(spec)) {
    const won = new Map<number, number>(), played = new Map<number, number>(), add = (m: Map<number, number>, id: number) => m.set(id, (m.get(id) ?? 0) + 1);
    for (const m of shown(run)) add(won, m.winner);
    for (const g of run.log) { add(played, g.white); add(played, g.black); }
    const place = (id: number) => (run.order[0] === id ? Infinity : run.out.get(id) ?? Infinity);
    const sorted = [...state.field].sort((a, b) => (place(a.id) === place(b.id) ? b.elo - a.elo || a.id - b.id : place(b.id) - place(a.id)));
    rows = [];
    sorted.forEach((e, i) => rows.push({ id: e.id, rank: i && place(e.id) === place(sorted[i - 1]!.id) ? rows[i - 1]!.rank : i + 1, score: won.get(e.id) ?? 0, games: played.get(e.id) ?? 0, tiebreaks: [] }));
  } else {
    const all = run.standings(), by = new Map(all.map((r) => [r.id, r]));
    rows = [...run.order.map((id, i) => ({ ...by.get(id)!, rank: i + 1 })), ...all.filter((r) => !run.order.includes(r.id))];
  }
  return (live.table = rows);
}
/** The winner's id, once the event is over. For the Olympiad, the winning team's number: see teams. */
export const winner = (state: EventState): number | null => (finished(state) ? table(state)[0]!.id : null);
/** Norway Chess: the blitz standings that decide who chooses their number first. */
export const preludeTable = (state: EventState): Row[] => (state.spec.prelude ? open(state).run.standings("prelude") : []);

export interface RoundGame { readonly white: number; readonly black: number; readonly board: number; readonly tc: string; readonly kind: GameLog["kind"]; readonly armageddon: boolean; /** White's score, or null while it is going on. */ readonly score: GameLog["score"] | null }
/** The other games going on beside the user's, when the user's is this far along (0 to 1). In matches, the same game of each match. */
export function roundView(state: EventState, fraction: number): RoundGame[] {
  const { run } = open(state);
  return run.live.filter((g) => g.step === run.step && g.white !== USER && g.black !== USER)
    .map((g) => ({ white: g.white, black: g.black, board: g.board ?? 1, tc: g.tc, kind: g.kind, armageddon: !!g.armageddon, score: g.at <= fraction ? g.score : null }));
}
/** A game beside the user's with its result, decided but perhaps not shown yet, and how far into the user's game it ends: what a board to watch is made from. Never show the score before then. */
export interface RoundScript { readonly white: number; readonly black: number; readonly board: number; readonly score: GameLog["score"]; readonly at: number; readonly seed: string }
export function roundScripts(state: EventState): RoundScript[] {
  const { run } = open(state);
  return run.live.filter((g) => g.step === run.step && g.white !== USER && g.black !== USER)
    .map((g) => ({ white: g.white, black: g.black, board: g.board ?? 1, score: g.score, at: g.at, seed: `${state.seed}|${state.actions.length}|${g.white}|${g.black}|${g.board ?? 1}` }));
}
export interface RoundPairings { readonly round: number; readonly pairs: readonly (readonly [white: number, black: number])[] }
/** The round about to be played (or the last one, once it is over). In matches, the first name is the better seed. Round robins can also show later rounds. */
export function pairings(state: EventState, round?: number): RoundPairings {
  const { run } = open(state);
  if (round === undefined || round === run.round) return { round: run.round, pairs: run.pairs };
  return { round, pairs: run.schedule[round - 1] ?? run.log.filter((g) => g.round === round && g.kind === "main" && !g.armageddon).map((g) => [g.white, g.black] as const) };
}
/** The user's fixed opponents still to come, this round included: round robins only. */
export function upcoming(state: EventState, id = USER): { round: number; opponent: number; color: "w" | "b" }[] {
  const { run, turn } = open(state);
  if (!run.schedule.length || !turn) return [];
  return run.schedule.flatMap((pairs, i) => { const p = i + 1 >= run.round && pairs.find((x) => x.includes(id)); return p ? [{ round: i + 1, opponent: p[0] === id ? p[1] : p[0], color: p[0] === id ? "w" as const : "b" as const }] : []; });
}

export type Cell = { readonly opponent: number; readonly color: "w" | "b"; readonly score: number; /** Norway Chess: whether the player won the armageddon game. */ readonly armageddon?: boolean } | "bye" | null;
export interface CrossRow { readonly id: number; readonly rank: number; readonly score: number; /** One cell a round; null means not played yet. */ readonly rounds: readonly Cell[] }
/** Everyone's results round by round, in table order. To draw a square crosstable, look opponents up in the rows. */
export function crosstable(state: EventState): CrossRow[] {
  const { run } = open(state), team = state.spec.format === "teamSwiss";
  if (knockout(state.spec)) return [];
  const cells = new Map(table(state).map((r) => [r.id, Array<Cell>(run.rounds).fill(null)]));
  if (team) for (const m of run.teamMatches) {
    cells.get(m.white)![m.round - 1] = { opponent: m.black, color: "w", score: m.whiteScore }; cells.get(m.black)![m.round - 1] = { opponent: m.white, color: "b", score: m.blackScore };
  } else for (const g of run.log) {
    if (g.round > run.rounds || g.kind === "prelude") continue;
    const w = cells.get(g.white)!, b = cells.get(g.black)!, i = g.round - 1;
    if (g.armageddon) { w[i] = { ...(w[i] as object), armageddon: g.score === 1 } as Cell; b[i] = { ...(b[i] as object), armageddon: g.score !== 1 } as Cell; continue; }
    w[i] = { opponent: g.black, color: "w", score: g.score }; b[i] = { opponent: g.white, color: "b", score: 1 - g.score };
  }
  for (const b of run.byes) cells.get(b.id)![b.round - 1] = "bye";
  return table(state).map((r) => ({ id: r.id, rank: r.rank, score: r.score, rounds: cells.get(r.id)! }));
}

export interface BracketMatch { readonly a: number; /** Null for a first-round bye. */ readonly b: number | null; readonly scoreA: number; readonly scoreB: number; readonly winner: number | null; readonly third: boolean }
/** Knockout rounds so far, the current one included, each in bracket order (first meets last in the next round). Also the World Blitz finals. */
export function bracket(state: EventState): { round: number; matches: BracketMatch[] }[] {
  const { run } = open(state), done = shown(run), out: { round: number; matches: BracketMatch[] }[] = [], finals = !!state.spec.finals && run.round > run.rounds;
  if (!knockout(state.spec) && !finals) return [];
  const start = finals ? run.rounds + 1 : 1, key = (a: number, b: number) => (a < b ? `${a}-${b}` : `${b}-${a}`), score = new Map<string, Map<number, number>>();
  for (const g of run.log) {
    if (g.round < start) continue;
    const k = `${g.round}:${key(g.white, g.black)}`, s = score.get(k) ?? new Map<number, number>(), w = g.armageddon ? Number(g.score === 1) : g.score;
    s.set(g.white, (s.get(g.white) ?? 0) + w); s.set(g.black, (s.get(g.black) ?? 0) + 1 - w); score.set(k, s);
  }
  const seeds = [...state.field].sort((a, b) => b.elo - a.elo || a.id - b.id).map((e) => e.id);
  for (let r = start; r <= run.round; r++) {
    const matches = run.roundPairs.get(r)!.map(([a, b], i): BracketMatch => {
      const m = done.find((x) => x.round === r && x.a === a), s = score.get(`${r}:${key(a, b)}`);
      return { a, b, scoreA: s?.get(a) ?? 0, scoreB: s?.get(b) ?? 0, winner: m?.winner ?? null, third: i > 0 && run.finalRounds.has(r) };
    });
    if (r === 1 && state.spec.byes) matches.unshift(...seeds.slice(0, state.spec.byes).map((a) => ({ a, b: null, scoreA: 0, scoreB: 0, winner: a, third: false })));
    out.push({ round: r, matches });
  }
  return out;
}

/** Olympiad teams, by the numbers used in table(). Members are in board order, the reserve last. */
export const teams = (state: EventState): readonly Team[] => open(state).run.teams;
export const teamMatches = (state: EventState): readonly TeamMatch[] => open(state).run.teamMatches;
/** What the captain says, once the user's teammates have finished: the team's score so far and what it needs from the user. */
export function captain(state: EventState, fraction: number): { readonly score: number; readonly need: "win" | "draw" | null } | null {
  const { run, turn } = open(state);
  if (state.spec.format !== "teamSwiss" || turn?.kind !== "game") return null;
  const team = run.teams.find((t) => t.members.some((e) => e.id === USER))!, mine = new Set(team.members.map((e) => e.id));
  const mates: LiveGame[] = run.live.filter((g) => mine.has(g.white) || mine.has(g.black));
  if (mates.some((g) => g.at > fraction)) return null;
  return { score: mates.reduce((s, g) => s + (mine.has(g.white) ? g.score : 1 - g.score), 0), need: turn.mustWin ? "win" : turn.mustDraw ? "draw" : null };
}
export interface Performance { readonly id: number; readonly games: number; readonly score: number; readonly performance: number }
/** A player's performance in the main event's games. */
export function performance(state: EventState, id: number): Performance {
  const { run } = open(state), mine = run.log.filter((g) => g.kind === "main" && (g.white === id || g.black === id));
  const score = mine.reduce((s, g) => s + (g.white === id ? g.score : 1 - g.score), 0);
  return { id, games: mine.length, score, performance: performanceRating(mine.map((g) => run.byId.get(g.white === id ? g.black : g.white)!.elo), score) };
}
/** The Olympiad's three best performances on each board (5 is the reserve). */
export const boardMedals = (state: EventState): Performance[][] => [0, 1, 2, 3, 4].map((board) =>
  teams(state).flatMap((t) => { const e = t.members[board], p = e && performance(state, e.id); return p && p.games >= MEDAL_GAMES[board === 4 ? 1 : 0] ? [p] : []; })
    .sort((a, b) => b.performance - a.performance || b.games - a.games || a.id - b.id).slice(0, 3));

/** Prize money by player. Level scores share the prizes for their places; a playoff or finals win keeps its own. */
export function prizeMoney(state: EventState, prizes: readonly number[]): Record<number, number> {
  const { run } = open(state), rows = table(state), out: Record<number, number> = {};
  if (state.spec.format === "teamSwiss") return out;
  // Places won outright: a match or knockout's own ranks, both finalists, or the winner of a playoff.
  const outright = state.spec.format === "match" || state.spec.finals ? 2 : run.order.length ? 1 : 0;
  const same = (a: number, b: number) => (knockout(state.spec) ? rows[a]!.rank === rows[b]!.rank : a >= outright && rows[a]!.score === rows[b]!.score);
  for (let i = 0; i < rows.length && i < prizes.length; ) {
    let j = i + 1;
    while (j < rows.length && same(i, j)) j++;
    let pot = 0;
    for (let k = i; k < j; k++) pot += prizes[k] ?? 0;
    for (let k = i; k < j; k++) out[rows[k]!.id] = Math.floor(pot / (j - i));
    i = j;
  }
  return out;
}
