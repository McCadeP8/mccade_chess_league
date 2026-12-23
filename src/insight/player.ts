/**
 * A pretend user, for measuring how much the move list is worth: judges moves
 * like a bot of some rating (see src/bots/bot.ts), but never plays a crossed-out
 * one, follows the signals, and decides for itself how long to think.
 */
import { misjudge, overlook, vision } from "../bots/bot";
import type { Rng } from "../chess/rng";
import type { PositionAnalysis } from "./analyse";
import { insightAt, type Schedule } from "./insight";

const normal = (rng: Rng) => Math.sqrt(-2 * Math.log(Math.max(1e-9, rng()))) * Math.cos(2 * Math.PI * rng());
export interface Decision { readonly uci: string; readonly thinkMs: number }

/** The time a move deserves: an even share of the clock, a little more early on. */
export const fairShare = (clockMs: number, incrementMs: number, move: number) => clockMs / Math.max(16, 42 - move) + incrementMs * 0.9;

/**
 * Think in small steps until the choice is clear, the list is short, or time is up.
 * `s` null means no help at all, which should play like a bot of the same rating.
 */
export function decide(a: PositionAnalysis, s: Schedule | null, elo: number, shareMs: number, clockMs: number, rng: Rng, effective: (spentMs: number) => number = (t) => t): Decision {
  const sees = Math.max(1, Math.min(a.depth, Math.round(vision(elo) + normal(rng) * 0.8))), noise = misjudge(elo), skip = overlook(elo);
  const best = a.moves.find((m) => m.uci === a.best)!, level = 1 + Math.min(2, Math.abs(best.cp) / 500);
  // One impression of each move, which does not change with time: only the list does.
  const views = a.moves.map((m) => {
    const look = (depth: number) => { let d = Math.min(depth, m.lossAt.length - 1); while (d > 1 && (m.lossAt[d] ?? null) === null) d--; return -(m.lossAt[d] ?? m.loss); };
    const error = normal(rng) * noise * level;
    // Told where to look, people look harder: a few half-moves deeper, and not so carelessly.
    return { m, view: look(sees) + error, hard: look(sees + 4) + error * 0.6, noticed: rng(), forcing: /[x+#]/.test(m.san) };
  });
  const choose = (thinkMs: number) => {
    const seen = s && insightAt(s, effective(thinkMs), thinkMs), left = seen ? new Set(seen.left) : null;
    const tactic = seen?.signals.find((x) => x.kind === "tactic")?.squares[0], mate = seen?.signals.some((x) => x.kind === "mate" && x.side === "you");
    // With only a few moves left on the list, none of them gets overlooked.
    // Green moves are the ones you trust, the more the greener.
    const green = new Map(seen?.list.filter((m) => m.liked > 0).map((m) => [m.uci, m.liked]));
    const miss = left ? skip * Math.min(1, left.size / 12) : skip;
    const open = views.filter((v) => !left || left.has(v.m.uci)), noticed = open.filter((v) => v.noticed >= miss * (v.forcing ? 0.3 : 1) || v.m.uci.startsWith(tactic ?? "-") || (green.get(v.m.uci) ?? 0) > 0.3);
    const ranked = (noticed.length ? noticed : open).map((v) => ({ v, value: (tactic === v.m.uci.slice(0, 2) || (mate && v.forcing) ? v.hard + 75 : v.view) + 150 * (green.get(v.m.uci) ?? 0) })).sort((x, y) => y.value - x.value);
    return { pick: ranked[0]!.v.m, gap: ranked[1] ? ranked[0]!.value - ranked[1].value : Infinity, left: open.length, urgent: !!seen?.signals.some((x) => x.kind === "onlyMove" || (x.kind === "mate" && x.side === "you")) };
  };
  if (!s) return { uci: choose(0).pick.uci, thinkMs: shareMs };
  const step = shareMs / 10, most = Math.min(clockMs * 0.25, shareMs * 3);
  let t = Math.min(Math.max(3100, step), most), now = choose(t);
  while (now.left > 1) {
    // Worth going on? A clear favourite is played soon; a throbbing panel or several close moves deserve longer.
    const limit = shareMs * (now.gap > 250 ? 0.35 : now.gap > 120 ? 0.7 : 1.25) * (now.urgent ? 2 : 1);
    if (t >= Math.min(limit, most)) break;
    t += step; now = choose(t);
  }
  return { uci: now.pick.uci, thinkMs: t };
}
