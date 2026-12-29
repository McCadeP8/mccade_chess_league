/**
 * The moments of a game worth going back to. The review finds turning points,
 * traps and missed signals separately, and one move is often several of them,
 * so here each move becomes one moment that says everything about it.
 */
import type { MissedItem, Review } from "./review";

export type MomentKind = "turning" | "trap" | "missed" | "found" | "dodged";
/** What each kind means, in the words the player sees. */
export const MOMENT: Record<MomentKind, { readonly name: string; readonly means: string; readonly good: boolean }> = {
  turning: { name: "Turning point", means: "One of the moves, three at most, that cost you the most.", good: false },
  trap: { name: "Fell for a trap", means: "Your move looked good at first glance, and loses to a reply that is hard to see.", good: false },
  missed: { name: "Missed signal", means: "There was a tactic, a mate, a threat or an only move here, and playing something else cost you.", good: false },
  found: { name: "Good find", means: "You played the right move before any signal pointed to it.", good: true },
  dodged: { name: "Trap avoided", means: "A tempting move that loses was still on your list, and you left it alone.", good: true },
};
export interface GameMoment {
  readonly ply: number; readonly kinds: readonly MomentKind[]; readonly good: boolean;
  readonly played: string;
  /** Moves to find when trying it again. Empty when you played the right one. */ readonly best: string | null;
  /** Expected result, 0 to 100, for turning points. */ readonly before?: number; readonly after?: number;
  readonly why?: string; readonly missed: readonly MissedItem[]; readonly text?: string;
  /** The best line, and the line that shows what is wrong with the move played, or with the trap. */
  readonly line: readonly string[]; readonly punished: readonly string[];
  readonly trap?: { readonly san: string; readonly loss: number };
}
/** Avoided traps are only worth a few lines: the costliest ones. */
const MOST_DODGED = 3;

/** `cost`: what a move cost in points of expected result, where the scan has it. A signal missed at no real cost is not worth going back to, unless it was a mate. */
export function momentsOf(review: Review, moves: readonly string[], cost: (ply: number) => number | undefined = () => undefined): GameMoment[] {
  const walkedPast = review.walkedPast.filter((m) => m.kind === "mate" || (cost(m.ply) ?? Infinity) >= 5);
  const fell = review.traps.filter((t) => t.fellForIt), plies = new Set([...review.turningPoints, ...fell, ...walkedPast].map((x) => x.ply));
  const bad = [...plies].map((ply): GameMoment => {
    const turn = review.turningPoints.find((t) => t.ply === ply), trap = fell.find((t) => t.ply === ply), missed = walkedPast.filter((m) => m.ply === ply), best = turn?.better ?? missed[0]?.best ?? null;
    return {
      ply, good: false, played: moves[ply] ?? "", best, missed, kinds: [...(turn ? ["turning" as const] : []), ...(trap ? ["trap" as const] : []), ...(missed.length ? ["missed" as const] : [])],
      ...(turn && { before: turn.before, after: turn.after, why: turn.why }), ...(trap && { trap: { san: trap.san, loss: trap.loss } }), line: turn?.line ?? (best ? [best] : []), punished: turn?.punished ?? trap?.line ?? [],
    };
  });
  const found = review.found.map((f): GameMoment => ({ ply: f.ply, kinds: ["found"], good: true, played: f.san, best: null, missed: [], text: f.text, line: [f.san], punished: [] }));
  // Nothing to be proud of in steering round one trap and into something worse.
  const dodged = review.traps.filter((t) => !t.fellForIt && !plies.has(t.ply) && !found.some((f) => f.ply === t.ply)).slice(0, MOST_DODGED).map((t): GameMoment => ({ ply: t.ply, kinds: ["dodged"], good: true, played: moves[t.ply] ?? "", best: null, missed: [], line: [], punished: t.line, trap: { san: t.san, loss: t.loss } }));
  return [...bad, ...found, ...dodged].sort((a, b) => Number(a.good) - Number(b.good) || a.ply - b.ply);
}
