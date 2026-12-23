/** Scores, tiebreaks and performance ratings, worked out from the games played. */
import { createRng } from "../chess/rng";
import type { Score } from "../game/elo";
import type { GameLog, Row, Tiebreak } from "./types";

/** One player's event so far. A bye scores a point but is not a game. */
export interface Sheet { readonly id: number; readonly elo: number; score: number; wins: number; blacks: number; games: number; byes: number;
  /** Every opponent met: the result, and the points it earned. */
  readonly met: { readonly id: number; readonly color: "w" | "b"; readonly round: number; readonly result: Score; points: number }[] }

/**
 * Adds up the games. Norway Chess gives 3 for a win and 1 for a draw, plus half
 * a point for winning the armageddon game that follows every draw.
 */
export function makeSheets(field: readonly { readonly id: number; readonly elo: number }[], games: readonly GameLog[], norway = false, byes: readonly number[] = []): Map<number, Sheet> {
  const out = new Map<number, Sheet>(field.map((e) => [e.id, { id: e.id, elo: e.elo, score: 0, wins: 0, blacks: 0, games: 0, byes: 0, met: [] }]));
  const points = (s: Score) => (norway ? (s === 1 ? 3 : s === 0.5 ? 1 : 0) : s);
  for (const g of games) {
    const w = out.get(g.white)!, b = out.get(g.black)!;
    if (g.armageddon) {
      const s = g.score === 1 ? w : b, o = s === w ? b : w;
      s.score += 0.5; s.met.findLast((m) => m.id === o.id && m.round === g.round)!.points += 0.5;
      continue;
    }
    const other = (1 - g.score) as Score;
    w.met.push({ id: b.id, color: "w", round: g.round, result: g.score, points: points(g.score) }); b.met.push({ id: w.id, color: "b", round: g.round, result: other, points: points(other) });
    w.score += points(g.score); b.score += points(other);
    w.games++; b.games++; b.blacks++;
    if (g.score === 1) w.wins++; else if (g.score === 0) b.wins++;
  }
  for (const id of byes) { const s = out.get(id)!; s.byes++; s.score++; }
  return out;
}

const sum = (x: readonly number[]) => x.reduce((a, b) => a + b, 0);
/** Direct encounter: points against the others tied. If they have not all met, it only separates a player nobody could have caught. */
function direct(group: readonly Sheet[]): number[] {
  const ids = new Set(group.map((s) => s.id)), games = group.map((s) => s.met.filter((m) => ids.has(m.id))), own = games.map((g) => sum(g.map((m) => m.points)));
  const missing = games.map((g) => group.length - 1 - new Set(g.map((m) => m.id)).size);
  if (missing.every((m) => m === 0)) return own;
  return own.map((v, i) => (own.every((o, j) => j === i || v > o + missing[j]!) ? v : 0));
}
/** Orders everyone by score, then the event's tiebreaks. Players nothing separates share a rank. */
export function rankSheets(sheets: ReadonlyMap<number, Sheet>, tiebreaks: readonly Tiebreak[], seed: number): Row[] {
  const all = [...sheets.values()], values = new Map(all.map((s) => [s.id, tiebreaks.map(() => 0)])), rows: Row[] = [];
  const opponents = (s: Sheet) => s.met.map((m) => sheets.get(m.id)!);
  // A bye counts as meeting someone who finished on your own score.
  const buchholz = (s: Sheet) => [...opponents(s).map((o) => o.score), ...Array<number>(s.byes).fill(s.score)];
  const less = (x: number[]) => (x.length > 1 ? sum(x) - Math.min(...x) : 0);
  const single: Record<Exclude<Tiebreak, "direct">, (s: Sheet) => number> = {
    sonneborn: (s) => sum(s.met.map((m) => sheets.get(m.id)!.score * m.result)) + s.byes * s.score,
    buchholz: (s) => sum(buchholz(s)), buchholzCut1: (s) => less(buchholz(s)),
    aroCut1: (s) => { const o = opponents(s).map((x) => x.elo); return o.length > 1 ? Math.round(less(o) / (o.length - 1)) : 0; },
    wins: (s) => s.wins + s.byes, blacks: (s) => s.blacks, lots: (s) => Math.floor(createRng(seed ^ Math.imul(s.id + 1, 0x9e3779b1))() * 1e9),
  };
  const place = (group: Sheet[], k: number): void => {
    const t = tiebreaks[k];
    if (group.length === 1 || !t) {
      const rank = rows.length + 1;
      for (const s of group.sort((a, b) => b.elo - a.elo || a.id - b.id)) rows.push({ id: s.id, rank, score: s.score, games: s.games, tiebreaks: values.get(s.id)! });
      return;
    }
    const v = t === "direct" ? direct(group) : group.map(single[t]);
    group.forEach((s, i) => (values.get(s.id)![k] = v[i]!));
    const parts = new Map<number, Sheet[]>();
    group.forEach((s, i) => parts.set(v[i]!, [...(parts.get(v[i]!) ?? []), s]));
    // Once direct encounter has split a tie, it is asked again about those still level.
    for (const key of [...parts.keys()].sort((a, b) => b - a)) place(parts.get(key)!, t === "direct" && parts.size > 1 ? k : k + 1);
  };
  const scores = new Map<number, Sheet[]>();
  for (const s of all) { const g = scores.get(s.score); if (g) g.push(s); else scores.set(s.score, [s]); }
  for (const key of [...scores.keys()].sort((a, b) => b - a)) place(scores.get(key)!, 0);
  // Tiebreaks nobody needed are still worth showing.
  tiebreaks.forEach((t, k) => { if (t !== "direct") for (const s of all) values.get(s.id)![k] = single[t](s); });
  return rows;
}

/** FIDE's table (regulations 1.4.9): how far a score of 50%, 51% ... 100% puts your performance above your opponents' average. */
export const FIDE_DP: readonly number[] = [0, 7, 14, 21, 29, 36, 43, 50, 57, 65, 72, 80, 87, 95, 102, 110, 117, 125, 133, 141, 149, 158, 166, 175, 184, 193, 202, 211, 220, 230, 240, 251, 262, 273, 284, 296, 309, 322, 336, 351, 366, 383, 401, 422, 444, 470, 501, 538, 589, 677, 800];
export function performanceRating(opponents: readonly number[], score: number): number {
  if (!opponents.length) return 0;
  const p = Math.round((100 * score) / opponents.length), dp = p >= 50 ? FIDE_DP[Math.min(100, p) - 50]! : -FIDE_DP[50 - Math.max(0, p)]!;
  return Math.round(sum(opponents) / opponents.length) + dp;
}
