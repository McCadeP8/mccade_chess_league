/** The look back over quick games: made in the background, shared with the review screen, and kept for the latest few. */
import type { StoredGame } from "../career/career";
import { withoutInsight, type Review } from "../career/review";
import type { MoveTime } from "../game/session";
import { budgetMinutes, timeControl } from "../game/timeControls";
import { afterGame, type Played } from "../insight/afterGame";
import type { PositionAnalysis } from "../insight/analyse";
import { scanGame, type Scan } from "../insight/scan";
import { everySkill } from "../insight/thinker";
import type { Player } from "../players/pool";
import { inTurn } from "./reviewer";
import { addQuality, loadBag, loadReviews, saveBag, saveReviews, type GameRecord } from "./store";

/** What is known about one game so far. `insight` is there if it was played with Insight on. */
export interface Look { readonly date: string; readonly times?: readonly MoveTime[]; readonly insight?: Played; readonly scan?: Scan; readonly review?: Review }
const KEEP = 12;
const looks = new Map<string, Look>(), growing = new Map<string, Scan>(), underway = new Set<string>(), watching = new Set<() => void>();
const tell = () => watching.forEach((f) => f());
export const onLooks = (f: () => void) => { watching.add(f); return () => { watching.delete(f); }; };
export function lookAt(date: string): Look | undefined {
  if (!looks.has(date)) { const kept = loadReviews().find((l) => l.date === date); if (kept) looks.set(date, kept); }
  return looks.get(date);
}
export const scanOf = (date: string) => growing.get(date);
function keep(date: string, change: Partial<Look>) {
  const next: Look = { ...(lookAt(date) ?? { date }), ...change };
  looks.set(date, next);
  saveReviews([next, ...loadReviews().filter((l) => l.date !== date)].sort((a, b) => (a.date < b.date ? 1 : -1)).slice(0, KEEP));
  tell();
}
/** Without Insight nothing was shown to you, so the skills only matter for what there was to find. */
const plain = (g: GameRecord): Played => { const tc = timeControl(g.tc); return { skills: everySkill(99), seed: 1, startMs: tc.minutes * 60_000, budgetMinutes: budgetMinutes(tc), elo: g.rating - g.change }; };

/** Works out whatever is still missing. Safe to call again, and it carries on after a restart. */
export function reviewQuick(g: GameRecord, fresh: { times?: readonly MoveTime[]; insight?: Played; known?: ReadonlyMap<number, PositionAnalysis> } = {}): void {
  if (!g.moves.length || underway.has(g.date)) return;
  const { known, ...first } = fresh;
  if (first.times || first.insight) keep(g.date, first);
  const at = lookAt(g.date);
  if (at?.scan && at.review) return;
  underway.add(g.date);
  void inTurn(async (engine) => {
    if (!lookAt(g.date)?.scan) {
      const scan = await scanGame(engine, g.moves, { onPart: (s) => { growing.set(g.date, s); tell(); } });
      growing.delete(g.date);
      if (scan) keep(g.date, { scan });
    }
    const now = lookAt(g.date), helped = now?.insight;
    if (now?.review) return;
    const shape = (r: Review) => (helped ? r : withoutInsight(r));
    const r = await afterGame(engine, { moves: g.moves, color: g.color, times: now?.times ?? [], speed: g.speed, from: "", today: 0, insight: helped ?? plain(g) }, { known, bag: loadBag });
    if (!r) return;
    if (helped) saveBag(r.bag);
    addQuality(g.date, r.quality);
    keep(g.date, { review: shape(r.review) });
  }).finally(() => { underway.delete(g.date); growing.delete(g.date); tell(); });
}
/** A quick game in the shape the review screen reads. */
export function asStored(g: GameRecord, look: Look | undefined, player?: Player): StoredGame {
  return {
    id: 0, year: 0, week: 0, event: "quick", label: "Quick game", opponent: g.opponentId, opponentName: g.opponent, opponentElo: g.opponentElo, opponentTitle: player?.name === g.opponent ? player.title : "", score: g.score, speed: g.speed,
    color: g.color, how: g.how, tc: g.tc, moves: g.moves, awards: [], ...(look?.times && { times: look.times }), ...(look?.scan && { scan: look.scan }), ...(look?.review && { review: look.review }),
  };
}
