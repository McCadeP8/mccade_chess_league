/** The thinking behind the training, review and book screens. No drawing here, so it can be tested. */
import { Chess, type Move } from "chess.js";
import type { Analysis, Engine } from "../../bots/engine";
import { bookChoice } from "../../bots/repertoire";
import type { Career, StoredGame } from "../../career/career";
import type { FamousFile, FamousGame } from "../../career/famous";
import type { ClockItem, MissedItem, SignalKind } from "../../career/review";
import type { Award } from "../../career/skills";
import type { Skill } from "../../career/types";
import { bookMoves, bookSize, keyOf, nameAt, openingName, positionKey, type BookMove } from "../../chess/openings";
import { mateIn, worth } from "../../insight/analyse";
import { learnLine, type Bag, type BagMove } from "../../insight/bag";
import type { Player } from "../../players/pool";

export const START = new Chess().fen();
export type Side = "w" | "b";
export const sideName = (c: Side) => (c === "w" ? "White" : "Black");
export const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

// ---- Moves and lines ----
/** The moves one after another, as far as they are legal. */
export function playLine(sans: readonly string[], fen = START): Move[] {
  const chess = new Chess(fen), out: Move[] = [];
  for (const san of sans) { try { out.push(chess.move(san)); } catch { break; } }
  return out;
}
/** Half-moves played before a position, from its FEN. */
export const plyOfFen = (fen: string) => { const f = fen.split(" "); return (Number(f[5]) - 1) * 2 + (f[1] === "b" ? 1 : 0); };
/** "12. Nf3", or "12… Nf6" for Black. */
export const moveText = (ply: number, san: string) => `${Math.floor(ply / 2) + 1}${ply % 2 ? "…" : "."} ${san}`;
export function lineText(ply: number, sans: readonly string[]): string {
  return sans.map((s, i) => (i && (ply + i) % 2 ? s : moveText(ply + i, s))).join(" ");
}
/** Understands moves typed by hand: Nf3, nf3, e2e4, 0-0. */
export function readMove(fen: string, text: string): Move | null {
  const t = text.trim().replace(/^0-0-0/, "O-O-O").replace(/^0-0/, "O-O").replace(/^o-o-o/i, "O-O-O").replace(/^o-o$/i, "O-O");
  if (!t) return null;
  // As typed first, so that "bxc3" stays a pawn move when both are possible.
  for (const s of [t, t[0]!.toUpperCase() + t.slice(1)]) { try { return new Chess(fen).move(s); } catch { /* try the next reading */ } }
  return null;
}
/** The pieces in words, for people who cannot see the board. */
export function describe(fen: string): string {
  const chess = new Chess(fen), names = { k: "king", q: "queen", r: "rook", b: "bishop", n: "knight", p: "pawn" };
  const men = chess.board().flat().flatMap((p) => (p ? [p] : []));
  const side = (c: Side) => `${sideName(c)}: ${[..."kqrbnp"].flatMap((t) => men.filter((p) => p.color === c && p.type === t).map((p) => `${names[p.type]} ${p.square}`)).join(", ")}`;
  return `${sideName(chess.turn())} to move. ${side("w")}. ${side("b")}.`;
}

// ---- Scores and times in words ----
/** cp from your side. */
export function evalText(cp: number): string {
  const mate = mateIn(cp);
  if (mate !== null) return mate === 0 ? "Checkmate" : `Mate in ${Math.abs(mate)} for ${mate > 0 ? "you" : "them"}`;
  const p = Math.abs(cp) / 100;
  return p < 0.3 ? "About level" : `${p.toFixed(1)} pawns better for ${cp > 0 ? "you" : "them"}`;
}
export function lossText(loss: number): string { return loss >= 900 ? "it turned the game" : `it was about ${plural(Math.round(loss / 10) / 10, "pawn")} worse`; }
export function span(ms: number): string {
  const s = Math.round(ms / 1000), m = Math.floor(s / 60);
  return s < 60 ? `${s} s` : m >= 10 || s % 60 === 0 ? `${Math.round(s / 60)} min` : `${m} min ${s % 60} s`;
}
const SIGNAL: Record<SignalKind, string> = { only: "Only move", mate: "Mate", tactic: "Tactic", danger: "Danger", plan: "Plan" };
export function missedText(m: MissedItem): string {
  const what = m.kind === "mate" && m.detail ? m.detail : m.detail ? `${SIGNAL[m.kind]} (${m.detail})` : SIGNAL[m.kind];
  if (m.was === "alone") return `${what}: ${m.best} was the move, not ${m.played}.`;
  return m.was === "shown" ? `${what}: you saw the signal but played ${m.played}. ${m.best} was the move.` : `${what}: ${span(m.moreMs ?? 0)} more thought would have shown it. ${m.best} was the move, not ${m.played}.`;
}
export const VERDICT: Record<ClockItem["verdict"], string> = { paid: "Paid off", wasted: "Wasted", hurried: "Too quick", "": "" };
/** Points by skill, so two awards in one skill read as one. */
export function pointsBySkill(awards: readonly Award[]): { skill: Skill; points: number }[] {
  const sum = new Map<Skill, number>();
  for (const a of awards) sum.set(a.skill, (sum.get(a.skill) ?? 0) + a.points);
  return [...sum].map(([skill, points]) => ({ skill, points: Math.round(points * 10) / 10 }));
}

// ---- Asking the engine ----
export interface Answer { readonly san: string; readonly uci: string; /** For the side to move. */ readonly cp: number; readonly line: readonly string[] }
/** What the engine would play, or null if it was stopped or the game is over. */
export async function bestMove(engine: Engine, fen: string, signal: AbortSignal, ms = 700): Promise<Answer | null> {
  if (!new Chess(fen).moves().length) return null;
  const a = await engine.analyse(fen, { depth: 30, multiPv: 1, ms, signal });
  return signal.aborted ? null : top(fen, a);
}
export function top(fen: string, a: Analysis): Answer | null {
  let best: [string, number] | undefined;
  for (const e of a.byDepth[a.depth] ?? []) if (!best || e[1] >= best[1]) best = e;
  if (!best) return null;
  const line = sansOf(fen, a.lines[a.depth]?.get(best[0]) ?? best[0]);
  return line.length ? { uci: best[0], san: line[0]!, cp: best[1], line } : null;
}
export function sansOf(fen: string, ucis: string, most = 10): string[] {
  const chess = new Chess(fen), out: string[] = [];
  for (const u of ucis.trim().split(/\s+/).slice(0, most)) { try { out.push(chess.move({ from: u.slice(0, 2), to: u.slice(2, 4), promotion: u[4] }).san); } catch { break; } }
  return out;
}
export interface Rated { readonly loss: number; readonly line: readonly string[] }
/** Every move judged at the same depth, by SAN. */
export async function rateMoves(engine: Engine, fen: string, signal: AbortSignal, ms = 1500): Promise<Map<string, Rated> | null> {
  const a = await engine.analyse(fen, { depth: 12, multiPv: new Chess(fen).moves().length, ms, signal });
  return signal.aborted ? null : judgeAll(fen, a);
}
export function judgeAll(fen: string, a: Analysis): Map<string, Rated> {
  const legal = new Chess(fen).moves({ verbose: true }), out = new Map<string, Rated>();
  let d = a.depth;
  while (d > 1 && (a.byDepth[d]?.size ?? 0) < legal.length) d--;
  const at = a.byDepth[d];
  if (!at?.size) return out;
  const best = Math.max(...[...at.values()].map(worth));
  for (const m of legal) { const cp = at.get(m.lan); if (cp !== undefined) out.set(m.san, { loss: best - worth(cp), line: sansOf(fen, a.lines[d]?.get(m.lan) ?? m.lan) }); }
  return out;
}

// ---- Long jobs in small pieces, so the page never stutters ----
/** Calls `step` until it says it is done, a few milliseconds at a time. Returns a way to stop it. */
export function inPieces(step: () => boolean, tick: (done: boolean) => void, slice = 8): () => void {
  let timer: ReturnType<typeof setTimeout> | undefined, stopped = false;
  const go = () => {
    const end = performance.now() + slice;
    let done = false;
    while (!done && performance.now() < end) done = step();
    if (stopped) return;
    tick(done);
    if (!done) timer = setTimeout(go, slice);
  };
  timer = setTimeout(go, 0);
  return () => { stopped = true; clearTimeout(timer); };
}

// ---- Opening names ----
export interface NamedLine { readonly name: string; readonly sans: readonly string[] }
const played = (m: BookMove) => m.counts?.reduce((a, b) => a + b, 0) ?? 0;
export const byPopularity = (options: readonly BookMove[]) => [...options].sort((a, b) => played(b) - played(a));
interface Node { readonly fen: string; readonly san: string; readonly up: Node | null; readonly ply: number }
const pathTo = (n: Node): string[] => { const out: string[] = []; for (let x: Node | null = n; x?.up; x = x.up) out.push(x.san); return out.reverse(); };
/** The shortest line to every named opening, found by walking the whole book outward from the start. */
export class NameIndex {
  readonly found: NamedLine[] = [];
  private readonly queue: Node[] = [{ fen: START, san: "", up: null, ply: 0 }];
  private at = 0;
  private readonly seen = new Set([keyOf(START)]);
  private readonly named = new Set<string>();
  /** Almost no new names come after 11 moves, and there are tens of thousands of positions there. */
  constructor(private readonly deepest = 22) {}
  get done() { return this.at >= this.queue.length; }
  /** Looks at one more position. True once there are none left. */
  step(): boolean {
    const node = this.queue[this.at];
    if (!node) return true;
    // Let go of positions already looked at: there are a great many.
    this.queue[this.at++] = undefined as unknown as Node;
    const chess = new Chess(node.fen);
    for (const m of byPopularity(bookMoves(node.fen))) {
      chess.move(m.san);
      const fen = chess.fen(), key = keyOf(fen);
      chess.undo();
      if (this.seen.has(key)) continue;
      this.seen.add(key);
      const next: Node = { fen, san: m.san, up: node, ply: node.ply + 1 }, name = nameAt(fen);
      if (name && !this.named.has(name)) { this.named.add(name); this.found.push({ name, sans: pathTo(next) }); }
      if (next.ply < this.deepest) this.queue.push(next);
    }
    return this.done;
  }
  search(text: string, most = 30): NamedLine[] { return searchNames(this.found, text, most); }
}
const plain = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[’']/g, "").toLowerCase();
/** Every word has to be there, accents and apostrophes or not. The shortest names come first. */
export function searchNames(lines: readonly NamedLine[], text: string, most = 30): NamedLine[] {
  const words = plain(text).split(/\s+/).filter(Boolean);
  if (!words.length) return [];
  return lines.filter((l) => { const n = plain(l.name); return words.every((w) => n.includes(w)); }).sort((a, b) => a.name.length - b.name.length || a.sans.length - b.sans.length).slice(0, most);
}
let index: NameIndex | null = null;
/** One index for the whole visit. */
export const nameIndex = () => (index && (index.found.length || !index.done) ? index : (index = new NameIndex()));

/** Looks for the best-known way to reach each opening in a scouting report ("Sicilian Defense: Najdorf Variation"), the most played moves first. */
export class LineFinder {
  readonly found = new Map<string, readonly string[]>();
  private readonly open: { fen: string; sans: string[]; n: number }[];
  private readonly seen: Set<string>;
  private looked = 0;
  constructor(private readonly labels: readonly string[], start: readonly string[] = [], private readonly most = 1500) {
    const fen = playLine(start).at(-1)?.after ?? START;
    this.open = [{ fen, sans: [...start], n: Infinity }];
    this.seen = new Set([keyOf(fen)]);
    this.check(fen, start);
  }
  private check(fen: string, sans: readonly string[]) { const label = nameAt(fen)?.split(",")[0]; if (label && this.labels.includes(label) && !this.found.has(label)) this.found.set(label, [...sans]); }
  /** Looks at one more position. True once there is nothing left to find. */
  step(): boolean {
    if (!this.open.length || this.looked++ >= this.most || this.found.size === new Set(this.labels).size) return true;
    let b = 0;
    for (let i = 1; i < this.open.length; i++) if (this.open[i]!.n > this.open[b]!.n) b = i;
    const node = this.open.splice(b, 1)[0]!, chess = new Chess(node.fen);
    if (node.sans.length < 12) for (const m of bookMoves(node.fen)) {
      chess.move(m.san);
      const fen = chess.fen(), key = keyOf(fen), sans = [...node.sans, m.san];
      chess.undo();
      if (this.seen.has(key)) continue;
      this.seen.add(key); this.check(fen, sans); this.open.push({ fen, sans, n: played(m) });
    }
    return false;
  }
}

// ---- The bag ----
const keyAt = (fen: string) => positionKey(fen);
export const bagAt = (bag: Bag, fen: string): readonly BagMove[] => bag.moves[keyAt(fen)] ?? [];
export function addToBag(bag: Bag, fen: string, san: string): Bag {
  const have = bagAt(bag, fen), m = have.some((x) => x.san === san) ? null : readMove(fen, san);
  return m ? { moves: { ...bag.moves, [keyAt(fen)]: [...have, { san: m.san, from: m.from, to: m.to }] } } : bag;
}
export function removeFromBag(bag: Bag, fen: string, san: string): Bag {
  const rest = bagAt(bag, fen).filter((m) => m.san !== san), { [keyAt(fen)]: _, ...others } = bag.moves;
  return { moves: rest.length ? { ...others, [keyAt(fen)]: rest } : others };
}
export function makeMain(bag: Bag, fen: string, san: string): Bag {
  const have = bagAt(bag, fen), m = have.find((x) => x.san === san);
  return m ? { moves: { ...bag.moves, [keyAt(fen)]: [m, ...have.filter((x) => x !== m)] } } : bag;
}
/** The lines your bag holds for one color, main moves first. */
export function bagLines(bag: Bag, color: Side, most = 8): string[][] {
  const out: string[][] = [], seen = new Set<string>();
  let looked = 0;
  const walk = (chess: Chess, sans: string[]) => {
    const key = keyAt(chess.fen());
    if (out.length >= most || looked++ > 500 || seen.has(key)) return;
    seen.add(key);
    let on = false;
    const mine = chess.turn() === color;
    for (const san of mine ? bagAt(bag, chess.fen()).map((m) => m.san) : byPopularity(bookMoves(chess.fen())).map((m) => m.san)) {
      try { chess.move(san); } catch { continue; }
      if (mine || bag.moves[keyAt(chess.fen())]) { on = true; walk(chess, [...sans, san]); }
      chess.undo();
    }
    if (!on && sans.length) out.push(sans);
  };
  walk(new Chess(), []);
  return out;
}

// ---- Opening study ----
export interface StudyChoice { readonly name: string; readonly sans: readonly string[]; readonly color: Side; readonly from: string }
/** Lines you already play or have just met, once each. */
export function studyChoices(c: Career, most = 14): StudyChoice[] {
  const out: StudyChoice[] = [], had = new Set<string>();
  const add = (sans: readonly string[], color: Side, from: string) => {
    const name = openingName(sans) || (sans.length ? lineText(0, sans.slice(0, 4)) : ""), key = color + name;
    if (!name || had.has(key) || out.length >= most) return;
    had.add(key); out.push({ name, sans, color, from });
  };
  for (const g of c.data.games.slice(0, 8)) if (g.moves.length) add(bookPart(g.moves), g.color, `Against ${g.opponentName}`);
  for (const color of ["w", "b"] as const) for (const sans of bagLines(c.data.bag, color)) add(sans, color, "In your bag");
  return out;
}
/** A game's moves as far as the book follows them. */
export function bookPart(sans: readonly string[]): string[] {
  let fen = START;
  const out: string[] = [];
  for (const m of playLine(sans.slice(0, 40))) { if (!bookMoves(fen).some((o) => o.san === m.san)) break; out.push(m.san); fen = m.after; }
  return out;
}
export interface Lesson { readonly sans: readonly string[]; /** Where today's part starts. */ readonly from: number; /** False when it only goes over what you know. */ readonly fresh: boolean }
/** Today's four half-moves of a line: exactly what the day will add to the bag. Null if the line has nothing for you. */
export function lessonOf(c: Career, sans: readonly string[], color: Side): Lesson | null {
  const { line, added } = learnLine(c.data.bag, sans, color, { elo: c.me.ratings.classical, speed: "classical", openings: c.data.skills.levels.Openings, halfMoves: 4 });
  if (line.length < 2) return null;
  return { sans: line, from: added ? line.length - added : Math.max(0, line.length - 4), fresh: added > 0 };
}

// ---- Review with your opponent ----
export interface Moment { readonly gameId: number; readonly opponent: string; readonly color: Side; readonly ply: number; readonly answer: string; readonly played: string; readonly line: readonly string[]; readonly why: string; /** A good move you found, to find again. */ readonly good: boolean; readonly before: readonly string[] }
/** Your games in the event you have just finished, in order. */
export function eventGames(c: Career): StoredGame[] {
  const last = c.data.results[0];
  return last ? c.data.games.filter((g) => g.event === last.event && g.year === last.year && g.week === last.week).reverse() : [];
}
/** The moments worth going over: what swung your games most, then the good moves you found. */
export function keyMoments(games: readonly StoredGame[], most = 3): { moments: Moment[]; waiting: number } {
  const all = games.flatMap((g) => {
    const base = { gameId: g.id, opponent: g.opponentName, color: g.color };
    const turns = (g.review?.turningPoints ?? []).map((t) => ({ m: { ...base, ply: t.ply, answer: t.better, played: t.played, line: t.line, why: t.why, good: false, before: g.moves.slice(0, t.ply) } as Moment, weight: t.before - t.after }));
    const found = (g.review?.found ?? []).map((f) => ({ m: { ...base, ply: f.ply, answer: f.san, played: f.san, line: [f.san], why: f.text, good: true, before: g.moves.slice(0, f.ply) } as Moment, weight: 0 }));
    return [...turns, ...found];
  });
  const best = [...all].sort((a, b) => b.weight - a.weight).slice(0, most);
  return { moments: games.flatMap((g) => best.filter((x) => x.m.gameId === g.id).map((x) => x.m).sort((a, b) => a.ply - b.ply)), waiting: games.filter((g) => g.insight).length };
}

// ---- Famous games ----
export const GUESSES = 15;
/** One you have not played, or any once you have been through them all. `turn` moves on to the next. */
export function pickFamous(file: FamousFile, done: readonly string[], turn: number): FamousGame | null {
  const left = file.games.filter((g) => !done.includes(g.id)), from = left.length ? left : file.games;
  return from.length ? from[((turn % from.length) + from.length) % from.length]! : null;
}

// ---- Endgames ----
/** Whether the engine agrees to a draw: you have held for a while, and it is not getting anywhere. cp from its side. */
export const agreesToDraw = (yourMoves: number, cp: number) => (yourMoves >= 10 && cp <= 80) || (yourMoves >= 25 && cp <= 500);
/** The result for `side` if the game is over, with how. */
export function verdict(start: string, moves: readonly Move[], side: Side): { result: 0 | 0.5 | 1; how: string } | null {
  const chess = new Chess(start);
  for (const m of moves) chess.move(m.san);
  if (chess.isCheckmate()) return { result: chess.turn() === side ? 0 : 1, how: "checkmate" };
  if (chess.isStalemate()) return { result: 0.5, how: "stalemate" };
  if (chess.isInsufficientMaterial()) return { result: 0.5, how: "too little material to mate" };
  if (chess.isThreefoldRepetition()) return { result: 0.5, how: "the same position three times" };
  return chess.isDrawByFiftyMoves() ? { result: 0.5, how: "the fifty-move rule" } : null;
}

// ---- Who plays a line, and how you have done in it ----
type Who = Pick<Player, "id" | "style" | "title" | "name" | "country" | "ratings">;
export type Fan = Who;
const favorites = new Map<string, string | null>(), half = () => 0.5;
/** Whether this player's usual moves follow the line for one color. `line` holds the position before each move. */
export function plays(who: Who, line: readonly { readonly before: string; readonly san: string; readonly color: Side }[], color: Side): boolean {
  const elo = who.ratings.classical;
  return line.every((m) => {
    if (m.color !== color) return true;
    const key = `${who.id}|${elo}|${who.style}|${positionKey(m.before)}`;
    let usual = favorites.get(key);
    if (usual === undefined) {
      if (favorites.size > 60_000) favorites.clear();
      favorites.set(key, (usual = bookChoice(new Chess(m.before), who, elo, "classical", half)));
    }
    return usual === m.san;
  });
}
/** The best players, and some around your own level. */
export function sampleOf<T extends Who>(players: readonly T[], elo: number, each = 150): T[] {
  const best = [...players].sort((a, b) => b.ratings.classical - a.ratings.classical), top = best.slice(0, each), had = new Set(top);
  const near = best.filter((p) => !had.has(p)).sort((a, b) => Math.abs(a.ratings.classical - elo) - Math.abs(b.ratings.classical - elo)).slice(0, each);
  return [...top, ...near.sort((a, b) => b.ratings.classical - a.ratings.classical)];
}
export interface OwnGame { readonly moves: readonly string[]; readonly color: Side; readonly score: number; readonly opponent: string }
const visited = new WeakMap<readonly string[], ReadonlySet<string>>();
/** The positions a game went through in its first 20 moves. Remembered, since replaying is slow. */
export function positionsOf(moves: readonly string[]): ReadonlySet<string> {
  let s = visited.get(moves);
  if (!s) visited.set(moves, (s = new Set([positionKey(START), ...playLine(moves.slice(0, 40)).map((m) => positionKey(m.after))])));
  return s;
}
export interface Tally { readonly games: number; readonly wins: number; readonly draws: number; readonly losses: number }
export function tally(games: readonly OwnGame[]): Tally {
  const n = (s: number) => games.filter((g) => g.score === s).length;
  return { games: games.length, wins: n(1), draws: n(0.5), losses: n(0) };
}
/** How often each rating band chooses each move here, in percent. Null for a band with no games, and for moves nobody has played. */
export function shares(options: readonly BookMove[]): { move: BookMove; percent: readonly (number | null)[] | null }[] {
  const total = [0, 1, 2, 3].map((b) => options.reduce((s, o) => s + (o.counts?.[b] ?? 0), 0));
  return byPopularity(options).map((move) => ({ move, percent: move.counts && total.map((t, b) => (t ? (100 * move.counts![b]!) / t : null)) }));
}
