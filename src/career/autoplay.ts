/** Plays a career without a board, for tests and balance checks: your games are decided from a strength, not played. */
import { createRng, type Rng } from "../chess/rng";
import type { Score } from "../game/elo";
import { odds } from "../game/simulate";
import { Career, type EventSummary, type Person } from "./career";
import type { EventId } from "./cycle";
import { pickDue } from "./puzzles";
import { SKILLS, type Puzzle, type Skill } from "./types";

export interface Robot { /** True playing strength in each game, whatever the rating says. */ strength(c: Career): number; /** Which events it likes, best first. */ readonly likes: readonly EventId[]; /** Classical games wanted a year. */ readonly games: number; readonly train: boolean }
export const EVERYTHING: readonly EventId[] = ["world-championship", "candidates", "world-cup", "grand-swiss", "norway", "tata-masters", "speed-chess", "olympiad", "tata-challengers", "national-championship", "world-rapid", "world-blitz", "speed-qualifier", "gm-invitational", "im-invitational", "international-open", "national-open", "state-championship", "local-open", "club-night"];
const TOP = EVERYTHING.slice(0, 13);

export function playGame(c: Career, strength: number, rng: Rng): Score {
  const t = c.turn();
  if (t?.kind !== "game") throw new Error("No game to play");
  const them = c.person(t.opponent)!.ratings[t.speed], o = odds(t.color === "w" ? strength : them, t.color === "w" ? them : strength, t.speed), u = rng(), white = u < o.win ? 1 : u < o.win + o.draw ? 0.5 : 0;
  return (t.color === "w" ? white : 1 - white) as Score;
}
/** Everything until the event (or placement) is over. */
export function playOut(c: Career, robot: Robot, rng: Rng): EventSummary | null {
  let last: EventSummary | null = null;
  for (let t = c.turn(); t; t = c.turn()) {
    if (t.kind === "bid") last = c.answer({ kind: "bid", ms: Math.round(t.maxMs * 0.7) });
    else if (t.kind === "number") last = c.answer({ kind: "number", number: t.free[0]! });
    else {
      const score = playGame(c, robot.strength(c), rng), classical = t.speed === "classical";
      // A typical game teaches something: about 25 points from signals, long thinks and a tidy clock.
      const awards = robot.train && classical ? [{ skill: "Tactics" as const, points: 8, why: "" }, { skill: "Calculation" as const, points: 8, why: "" }, { skill: "Positional" as const, points: 6, why: "" }, { skill: "Composure" as const, points: 5, why: "" }, { skill: "Time management" as const, points: 5, why: "" }] : [];
      last = c.finishGame({ score, how: "simulated", moves: ["e4", "e5", "Nf3", "Nc6"], usedMs: 480_000, awards }).summary;
      if (robot.train && classical) missed(c, rng);
    }
  }
  return last;
}
/** What kinds of mistakes turn up in games, roughly. */
const MISTAKES: readonly Skill[] = ["Tactics", "Tactics", "Tactics", "Tactics", "Endgame", "Endgame", "Positional", "Calculation"];
/** Two mistakes a game to learn from. */
function missed(c: Career, rng: Rng): void {
  const fresh = [0, 1].map((): Puzzle => ({ id: `robot ${c.today} ${rng()}`, fen: "", best: "", also: [], line: [], skill: MISTAKES[Math.floor(rng() * MISTAKES.length)]!, played: "", loss: 200, from: "", due: c.today, solved: 0 }));
  c.data.puzzles = [...c.data.puzzles, ...fresh].slice(-400);
}
export function trainAll(c: Career, rng: Rng): void {
  while (c.days > 0) {
    if (c.data.energy < 45) { c.train("rest"); continue; }
    const due = pickDue(c.data.puzzles, c.today);
    if (due.length >= 6) { c.train("puzzles", { tried: due, solved: due.filter(() => rng() < 0.7), coach: c.data.money > 1500 }); continue; }
    const lv = c.data.skills.levels, weakest = [...SKILLS].sort((a, b) => lv[a] - lv[b])[0]!, coach = c.data.money > 1500;
    if (weakest === "Openings") c.train("opening", { coach });
    else if (weakest === "Stamina") c.train("fitness", { coach });
    else if ((weakest === "Time management" || weakest === "Composure") && !c.blocked("drill")) c.train("drill", { coach, solved: c.data.puzzles.slice(0, 7) });
    else if (weakest === "Endgame") c.train("endgame", { coach });
    else if (c.data.canReview) c.train("review", { coach });
    else c.train("famous", { coach });
  }
}
/** One week: the best event on offer if it is time for one, training, and on. */
export function playWeek(c: Career, robot: Robot, rng: Rng, seen: (s: EventSummary) => void = () => undefined): void {
  const played = c.world.activity.filter((a) => a.year === c.world.year).reduce((n, a) => n + a.games, 0), due = (robot.games * c.world.week) / 52;
  for (let first = true; ; first = false) {
    const wanted = c.options().filter((o) => o.eligible.ok && o.affordable && robot.likes.includes(o.entry.event) && (TOP.includes(o.entry.event) || (first && played < due + 4)) && !(o.entry.event === "club-night" && c.me.ratings.classical > 1500 && c.data.money > 150))
      .sort((a, b) => robot.likes.indexOf(a.entry.event) - robot.likes.indexOf(b.entry.event))[0];
    if (!wanted) break;
    c.enter(wanted.entry.key);
    const s = playOut(c, robot, rng);
    if (s) seen(s);
    if (wanted.entry.event !== "world-rapid") break;
  }
  if (robot.train) trainAll(c, rng);
  c.advance();
}
export const TESTER: Person = { name: "Test Player", country: "United States", age: 16, main: "#2a62b4", accent: "#8fbcf5", quick: false };
export function newCareer(seed: number, robot: Robot, person: Person = TESTER): { career: Career; rng: Rng } {
  const career = Career.create(person, seed), rng = createRng(seed + 1);
  playOut(career, robot, rng);
  return { career, rng };
}
