/**
 * Everything the profile page counts. A small summary of each game is worked out
 * once, when it ends and after its review, and kept for good: reviews themselves
 * are only kept for the latest games. The rest comes from results and move lists.
 */
import type { Score } from "../game/elo";
import type { Speed } from "../players/pool";
import type { AnyTitle } from "../tournament/types";
import { winPercent, type Review, type ReviewMove } from "./review";

// ---- Kept with every game ----
export interface ClockNumbers { /** On your own moves, by the clock. */ readonly thinkMs: number; readonly timed: number; readonly longestMs: number; readonly longestSan: string; /** Your lowest clock. */ readonly lowMs: number }
/** [moves, accuracy added up, centipawns lost] */
export type Phase = readonly [number, number, number];
export interface QualityNumbers {
  /** Opening (first 12 moves), middlegame, endgame (six or fewer pieces besides kings and pawns). Book moves are left out. */
  readonly phases: readonly [Phase, Phase, Phase];
  readonly best: number; readonly blunders: number; readonly mistakes: number; readonly inaccuracies: number;
  /** Best moves where everything else was at least 1.5 pawns worse. */ readonly onlyMoves: number;
  readonly found: number; readonly missed: number; readonly trapsMet: number; readonly trapsFell: number;
  /** Your worst and best expected result on your move, 0 to 100. */ readonly low: number; readonly high: number;
  readonly idleMs: number;
}
export function clockNumbers(times: readonly { readonly ply: number; readonly spentMs: number; readonly clockMs: number }[], moves: readonly string[]): ClockNumbers | undefined {
  if (!times.length) return undefined;
  const long = times.reduce((a, b) => (b.spentMs > a.spentMs ? b : a));
  return { thinkMs: Math.round(times.reduce((s, t) => s + t.spentMs, 0)), timed: times.length, longestMs: Math.round(long.spentMs), longestSan: moves[long.ply] ?? "", lowMs: Math.round(Math.min(...times.map((t) => t.clockMs))) };
}
/** One move's accuracy from 0 to 100, by the curve Lichess publishes: how much of your expected result the move kept. */
export const moveAccuracy = (before: number, after: number) => Math.max(0, Math.min(100, 103.1668 * Math.exp(-0.04354 * Math.max(0, before - after)) - 3.1669));
const pieces = (fen: string) => fen.split(" ")[0]!.replace(/[^nbrqNBRQ]/g, "").length;
export function qualityNumbers(moves: readonly ReviewMove[], review: Pick<Review, "found" | "walkedPast" | "traps" | "clock">): QualityNumbers {
  const phases = [[0, 0, 0], [0, 0, 0], [0, 0, 0]] as [number, number, number][], own = moves.filter((m) => !m.book);
  let best = 0, blunders = 0, mistakes = 0, inaccuracies = 0, onlyMoves = 0, low = 100, high = 0;
  for (const m of own) {
    const before = winPercent(m.bestCp), after = winPercent(m.playedCp), drop = before - after, p = phases[pieces(m.fen) <= 6 ? 2 : m.ply < 24 ? 0 : 1]!;
    p[0]++; p[1] += moveAccuracy(before, after); p[2] += Math.min(1000, Math.max(0, m.bestCp - m.playedCp));
    const right = m.played === m.best || m.also.includes(m.played);
    if (right) { best++; if (m.played === m.best && (m.gap ?? 0) >= 150) onlyMoves++; }
    if (drop >= 30) blunders++; else if (drop >= 20) mistakes++; else if (drop >= 10) inaccuracies++;
    low = Math.min(low, before); high = Math.max(high, before);
  }
  const r = (n: number) => Math.round(n * 10) / 10;
  return {
    phases: phases.map(([n, a, l]) => [n, r(a), Math.round(l)] as const) as unknown as QualityNumbers["phases"], best, blunders, mistakes, inaccuracies, onlyMoves,
    found: review.found.filter((f) => f.kind !== "best").length, missed: review.walkedPast.length, trapsMet: review.traps.length, trapsFell: review.traps.filter((t) => t.fellForIt).length,
    low: own.length ? r(low) : 50, high: own.length ? r(high) : 50, idleMs: Math.round(review.clock.wastedMs),
  };
}

/** Training so far, counted from when this was added. */
export interface TrainingTally { readonly days: Readonly<Record<string, number>>; readonly tried: number; readonly solved: number; readonly coach: number }
export const NO_TRAINING: TrainingTally = { days: {}, tried: 0, solved: 0, coach: 0 };

// ---- A game, wherever it was played ----
export interface StatGame {
  readonly speed: Speed; readonly color: "w" | "b"; readonly score: Score; readonly how: string; readonly moves: readonly string[];
  readonly opponent: number; readonly name: string; readonly theirs: number; readonly title?: AnyTitle; readonly country?: string; readonly style?: string;
  /** Your rating when it began, where known. */ readonly mine?: number;
  readonly when: string; /** Real date, for single games. */ readonly date?: string;
  readonly opening?: string; readonly clock?: ClockNumbers; readonly quality?: QualityNumbers;
}
export interface Tally { n: number; w: number; d: number; l: number }
const none = (): Tally => ({ n: 0, w: 0, d: 0, l: 0 });
const count = (t: Tally, s: Score) => { t.n++; if (s === 1) t.w++; else if (s === 0) t.l++; else t.d++; return t; };
export const percent = (t: Tally) => (t.n ? (100 * (t.w + t.d / 2)) / t.n : 0);
export interface Row extends Tally { readonly key: string }
const group = (games: readonly StatGame[], key: (g: StatGame) => string | undefined): Row[] => {
  const by = new Map<string, Row>();
  for (const g of games) { const k = key(g); if (k) count(by.get(k) ?? by.set(k, { key: k, ...none() }).get(k)!, g.score); }
  return [...by.values()];
};
const most = (rows: readonly Row[]) => [...rows].sort((a, b) => b.n - a.n || percent(b) - percent(a));
const ordered = (rows: readonly Row[], keys: readonly string[]) => keys.flatMap((k) => rows.filter((r) => r.key === k));
const ofMoves = (g: StatGame) => g.moves.filter((_, i) => (i % 2 ? "b" : "w") === g.color);
const fullMoves = (g: StatGame) => Math.ceil(g.moves.length / 2);
export type PieceKey = "P" | "N" | "B" | "R" | "Q" | "K";
export const PIECES: readonly PieceKey[] = ["P", "N", "B", "R", "Q", "K"];
/** The piece a move is written with. Castling is the king's move. */
const pieceOf = (san: string): PieceKey => (san[0] === "O" ? "K" : /^[NBRQK]/.test(san) ? (san[0] as PieceKey) : "P");
function landsOn(san: string, color: "w" | "b"): string { return san.startsWith("O-O") ? `${san.startsWith("O-O-O") ? "c" : "g"}${color === "w" ? 1 : 8}` : /([a-h][1-8])(?:=[NBRQ])?[+#]?$/.exec(san)?.[1] ?? ""; }

export const GAPS = ["200+ above you", "50 to 200 above", "Within 50 of you", "50 to 200 below", "200+ below you"] as const;
const gapOf = (g: StatGame) => { if (g.mine === undefined) return undefined; const d = g.theirs - g.mine; return GAPS[d >= 200 ? 0 : d > 50 ? 1 : d >= -50 ? 2 : d > -200 ? 3 : 4]; };
export const LENGTHS = ["Under 25 moves", "25 to 39 moves", "40 to 59 moves", "60 moves or more"] as const;
const lengthOf = (g: StatGame) => { const n = fullMoves(g); return LENGTHS[n < 25 ? 0 : n < 40 ? 1 : n < 60 ? 2 : 3]; };
export const WEEKDAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"] as const;
export const HOURS = ["Night, 12 to 6", "Morning, 6 to 12", "Afternoon, 12 to 6", "Evening, 6 to 12"] as const;

export interface Opponent extends Row { readonly id: number; readonly theirs: number; readonly title?: AnyTitle }
export interface Badge { readonly name: string; readonly what: string; readonly have: number; readonly need: number }
export type Stats = ReturnType<typeof statsOf>;

/** All of it, from games with the latest first. */
export function statsOf(games: readonly StatGame[]) {
  const all = games.reduce((t, g) => count(t, g.score), none()), time = [...games].reverse(), played = games.filter((g) => g.moves.length > 0), wins = games.filter((g) => g.score === 1), losses = games.filter((g) => g.score === 0);
  const top = <T,>(xs: readonly T[], f: (x: T) => number): T | null => xs.reduce<T | null>((a, b) => (a === null || f(b) > f(a) ? b : a), null);

  // Streaks
  let run = 0, unbeaten = 0, losing = 0, winless = 0;
  const streaks = { wins: 0, unbeaten: 0, losses: 0, winless: 0 };
  for (const g of time) {
    run = g.score === 1 ? run + 1 : 0; unbeaten = g.score > 0 ? unbeaten + 1 : 0; losing = g.score === 0 ? losing + 1 : 0; winless = g.score < 1 ? winless + 1 : 0;
    streaks.wins = Math.max(streaks.wins, run); streaks.unbeaten = Math.max(streaks.unbeaten, unbeaten); streaks.losses = Math.max(streaks.losses, losing); streaks.winless = Math.max(streaks.winless, winless);
  }
  const now = !time.length ? null : run ? { kind: "wins", n: run } : losing ? { kind: "losses", n: losing } : { kind: "unbeaten", n: unbeaten };

  // The moves themselves
  const piece = Object.fromEntries(PIECES.map((p) => [p, 0])) as Record<PieceKey, number>, mates = { ...piece }, squares: Record<string, number> = {}, first: Record<string, number> = {};
  let own = 0, captures = 0, checks = 0, promotions = 0, under = 0, castleMoves = 0;
  const castled = { king: { key: "Kingside", ...none() } as Row, queen: { key: "Queenside", ...none() } as Row, never: { key: "Never castled", ...none() } as Row }, busy = { captures: 0, checks: 0 };
  let mostCaptures: StatGame | null = null, mostChecks: StatGame | null = null, quickQueen = 0;
  for (const g of played) {
    const mine = ofMoves(g), takes = mine.filter((m) => m.includes("x")).length, gives = mine.filter((m) => /[+#]$/.test(m)).length;
    own += mine.length; captures += takes; checks += gives;
    if (takes > busy.captures) { busy.captures = takes; mostCaptures = g; }
    if (gives > busy.checks) { busy.checks = gives; mostChecks = g; }
    mine.forEach((m) => { piece[pieceOf(m)]++; const at = landsOn(m, g.color); if (at) squares[at] = (squares[at] ?? 0) + 1; if (m.includes("=")) { promotions++; if (!m.includes("=Q")) under++; } });
    const c = mine.findIndex((m) => m.startsWith("O-O")), q = mine.slice(0, 5).some((m) => m[0] === "Q");
    if (q) quickQueen++;
    if (c >= 0) castleMoves += c + 1;
    count(c < 0 ? castled.never : mine[c]!.startsWith("O-O-O") ? castled.queen : castled.king, g.score);
    if (g.color === "w") first[mine[0]!] = (first[mine[0]!] ?? 0) + 1;
    if (g.score === 1 && g.how === "checkmate") mates[pieceOf(g.moves.at(-1)!)]++;
  }

  // People
  const people = new Map<number, Opponent>();
  let revenge = 0; const last = new Map<number, Score>();
  for (const g of time) {
    const was = people.get(g.opponent);
    const p: Opponent = was ? { ...was, theirs: g.theirs, title: g.title ?? was.title } : { key: g.name, id: g.opponent, theirs: g.theirs, title: g.title, ...none() };
    count(p, g.score); people.set(g.opponent, p);
    if (g.score === 1 && last.get(g.opponent) === 0) revenge++;
    last.set(g.opponent, g.score);
  }
  const met = [...people.values()], regular = met.filter((p) => p.n >= 3), balance = (p: Tally) => p.w - p.l;
  const rated = games.filter((g) => g.mine !== undefined), gap = (g: StatGame) => g.theirs - g.mine!;
  const average = games.length ? games.reduce((s, g) => s + g.theirs, 0) / games.length : 0, share = Math.min(0.99, Math.max(0.01, percent(all) / 100));

  // Quality and the clock, where they are known
  const judged = games.filter((g) => g.quality && accuracyOf(g.quality) !== null), quality = judged.map((g) => g.quality!), sum = (f: (q: QualityNumbers) => number) => quality.reduce((s, q) => s + f(q), 0);
  const moves = sum((q) => q.phases.reduce((s, p) => s + p[0], 0)), accuracy = (qs: readonly QualityNumbers[]) => { const n = qs.reduce((s, q) => s + q.phases.reduce((t, p) => t + p[0], 0), 0); return n ? qs.reduce((s, q) => s + q.phases.reduce((t, p) => t + p[1], 0), 0) / n : null; };
  const phase = (i: 0 | 1 | 2) => { const n = sum((q) => q.phases[i][0]); return { moves: n, accuracy: n ? sum((q) => q.phases[i][1]) / n : null, loss: n ? sum((q) => q.phases[i][2]) / n : null }; };
  // A very short game proves nothing about accuracy.
  const fair = judged.filter((g) => g.quality!.phases.reduce((s, p) => s + p[0], 0) >= 10), timed = games.filter((g) => g.clock);
  const comebacks = judged.filter((g) => g.score === 1 && g.quality!.low <= 20), thrown = judged.filter((g) => g.score === 0 && g.quality!.high >= 80), low = timed.filter((g) => g.clock!.lowMs < 60_000);
  const thinkMs = timed.reduce((s, g) => s + g.clock!.thinkMs, 0), timedMoves = timed.reduce((s, g) => s + g.clock!.timed, 0);

  const openings = (color: "w" | "b") => most(group(games.filter((g) => g.color === color), (g) => g.opening?.split(":")[0]));
  const days = [...new Set(games.flatMap((g) => (g.date ? [dayNumber(g.date)] : [])))].sort((a, b) => a - b);
  let dayRun = 0, bestDays = 0; days.forEach((d, i) => { dayRun = i && d === days[i - 1]! + 1 ? dayRun + 1 : 1; bestDays = Math.max(bestDays, dayRun); });
  const mateWins = wins.filter((g) => g.how === "checkmate" && g.moves.length > 0), upset = top(rated.filter((g) => g.score === 1), gap), gms = wins.filter((g) => g.title === "GM");
  const badge = (name: string, what: string, have: number, need = 1): Badge => ({ name, what, have: Math.min(have, need), need });
  const s = {
    all, percent: percent(all), average, performance: games.length ? Math.round(average + 400 * Math.log10(share / (1 - share))) : null,
    form: games.slice(0, 20).reverse().map((g) => g.score), streaks, now,
    colors: ordered(group(games, (g) => (g.color === "w" ? "White" : "Black")), ["White", "Black"]), speeds: ordered(group(games, (g) => g.speed), ["classical", "rapid", "blitz"]), gaps: ordered(group(games, gapOf), GAPS), lengths: ordered(group(played, lengthOf), LENGTHS),
    ends: { won: most(group(wins, (g) => g.how)), lost: most(group(losses, (g) => g.how)), drawn: most(group(games.filter((g) => g.score === 0.5), (g) => g.how)) },
    moves: { own, average: played.length ? played.reduce((t, g) => t + fullMoves(g), 0) / played.length : 0, captures, checks, promotions, under, piece, mates, squares, first: Object.entries(first).sort((a, b) => b[1] - a[1]), castled: [castled.king, castled.queen, castled.never].filter((r) => r.n), castleMove: castled.king.n + castled.queen.n ? castleMoves / (castled.king.n + castled.queen.n) : null, quickQueen, busy, mostCaptures, mostChecks },
    games: { longest: top(played, (g) => g.moves.length), quickest: top(wins.filter((g) => g.moves.length > 0), (g) => -g.moves.length), quickestMate: top(mateWins, (g) => -g.moves.length), upset, slip: top(rated.filter((g) => g.score === 0), (g) => -gap(g)), strongest: top(wins, (g) => g.theirs) },
    people: { met: met.length, most: [...met].sort((a, b) => b.n - a.n || b.theirs - a.theirs).slice(0, 8), nemesis: top(regular.filter((p) => balance(p) < 0), (p) => -balance(p) + p.n / 1000), favourite: top(regular.filter((p) => balance(p) > 0), (p) => balance(p) + p.n / 1000), revenge, titles: ordered(group(games, (g) => g.title || "Untitled"), ["GM", "IM", "FM", "CM", "NM", "Untitled"]), styles: most(group(games, (g) => g.style)), countries: most(group(games, (g) => g.country)) },
    openings: { white: openings("w"), black: openings("b"), kinds: new Set(games.map((g) => g.opening).filter(Boolean)).size },
    quality: judged.length ? {
      games: judged.length, moves, accuracy: accuracy(quality)!, loss: sum((q) => q.phases.reduce((t, p) => t + p[2], 0)) / moves, best: (100 * sum((q) => q.best)) / moves, blunders: sum((q) => q.blunders), mistakes: sum((q) => q.mistakes), inaccuracies: sum((q) => q.inaccuracies), clean: quality.filter((q) => !q.blunders && !q.mistakes).length,
      onlyMoves: sum((q) => q.onlyMoves), found: sum((q) => q.found), missed: sum((q) => q.missed), trapsMet: sum((q) => q.trapsMet), trapsFell: sum((q) => q.trapsFell), idleMs: sum((q) => q.idleMs), phases: [phase(0), phase(1), phase(2)] as const,
      colors: (["w", "b"] as const).map((c) => accuracy(judged.filter((g) => g.color === c).map((g) => g.quality!))), trend: fair.slice(0, 40).reverse().map((g) => ({ accuracy: accuracyOf(g.quality!)!, game: g })), finest: top(fair, (g) => accuracyOf(g.quality!)!), comebacks: comebacks.length, comeback: top(comebacks, (g) => -g.quality!.low), thrown: thrown.length,
    } : null,
    clock: timed.length ? { games: timed.length, thinkMs, perMove: thinkMs / Math.max(1, timedMoves), longest: top(timed, (g) => g.clock!.longestMs)!, low: low.reduce((t, g) => count(t, g.score), none()), closest: top(timed.filter((g) => g.score > 0), (g) => -g.clock!.lowMs) } : null,
    calendar: days.length ? { days: days.length, streak: bestDays, weekdays: ordered(group(games, (g) => (g.date ? WEEKDAYS[(new Date(g.date).getDay() + 6) % 7] : undefined)), WEEKDAYS), hours: ordered(group(games, (g) => (g.date ? HOURS[Math.floor(new Date(g.date).getHours() / 6)] : undefined)), HOURS) } : null,
  };
  const badges: Badge[] = [
    badge("First blood", "Win a game", all.w), badge("Regular", "Play 100 games", all.n, 100), badge("Veteran", "Play 500 games", all.n, 500), badge("On fire", "Win 5 in a row", streaks.wins, 5), badge("Unstoppable", "Win 10 in a row", streaks.wins, 10), badge("Rock solid", "Go 20 games without losing", streaks.unbeaten, 20),
    badge("Giant killer", "Beat someone rated 300 above you", Math.max(0, upset ? gap(upset) : 0), 300), badge("Grandmaster scalp", "Beat a grandmaster", gms.length), badge("Headhunter", "Beat 25 grandmasters", gms.length, 25), badge("Payback", "Beat 10 players who won your last game", revenge, 10),
    badge("Finisher", "Win 10 games by checkmate", mateWins.length, 10), badge("Miniature", "Checkmate within 20 moves", mateWins.filter((g) => fullMoves(g) <= 20).length), badge("Pawn power", "Give mate with a pawn", mates.P), badge("Horse play", "Give mate with a knight", mates.N), badge("Full set", "Give mate with every piece that can: pawn, knight, bishop, rook, queen", (["P", "N", "B", "R", "Q"] as const).filter((p) => mates[p]).length, 5),
    badge("Marathon", "Play a game of 100 moves", played.reduce((m, g) => Math.max(m, fullMoves(g)), 0), 100), badge("Humble promotion", "Promote to something other than a queen", under), badge("The long way", "Win 10 games after castling queenside", castled.queen.w, 10), badge("Explorer", "Play 50 different openings", s.openings.kinds, 50), badge("World tour", "Play people from 20 countries", s.people.countries.length, 20),
    badge("Sharp", "Play a game at 95% accuracy", s.quality?.finest ? Math.floor(accuracyOf(s.quality.finest.quality!)!) : 0, 95), badge("Houdini", "Win from an expected result of 20% or less", comebacks.length), badge("Tightrope", "Find 25 only moves", s.quality?.onlyMoves ?? 0, 25), badge("Sixth sense", "Find 25 things before you were shown them", s.quality?.found ?? 0, 25), badge("Nerves of steel", "Win 5 games after falling under a minute", low.filter((g) => g.score === 1).length, 5),
  ];
  return { ...s, badges };
}
const dayNumber = (iso: string) => { const d = new Date(iso); return Math.round(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / 86_400_000); };
export function accuracyOf(q: QualityNumbers): number | null { const n = q.phases.reduce((s, p) => s + p[0], 0); return n ? q.phases.reduce((s, p) => s + p[1], 0) / n : null; }
