/** Your eight skills: what they cost, what earns them, and the numbers other players show. Numbers marked (tune) are starting points. */
import { createRng } from "../chess/rng";
import type { Player, Speed, Style } from "../players/pool";
import { SKILLS, type Skill, type Skills } from "./types";

export const START_LEVEL = 20, MAX_LEVEL = 99;
export interface SkillState { readonly levels: Skills; /** Points saved towards the next level. */ readonly progress: Skills }
const each = (f: (s: Skill) => number) => Object.fromEntries(SKILLS.map((s) => [s, f(s)])) as Skills;
export const newSkills = (): SkillState => ({ levels: each(() => START_LEVEL), progress: each(() => 0) });

/** Points from level n to the next: 8 at 20, 69 at 98. (tune) */
export const levelCost = (n: number) => 5 + (n * n) / 150;

export function addPoints(state: SkillState, skill: Skill, points: number): SkillState {
  let level = state.levels[skill], have = state.progress[skill] + Math.max(0, points);
  // The tiny margin forgives rounding in sums of fractions.
  while (level < MAX_LEVEL && have >= levelCost(level) - 1e-9) have = Math.max(0, have - levelCost(level++));
  return { levels: { ...state.levels, [skill]: level }, progress: { ...state.progress, [skill]: level >= MAX_LEVEL ? 0 : have } };
}
export interface Award { readonly skill: Skill; readonly points: number; readonly why: string }
export const applyAwards = (state: SkillState, awards: readonly Award[]) => awards.reduce((s, a) => addPoints(s, a.skill, a.points), state);
export const overall = (levels: Skills) => Math.round(SKILLS.reduce((s, k) => s + levels[k], 0) / SKILLS.length);

// ---- Other players: rating first, skills spread around it ----
export const botOverall = (classical: number) => Math.round(40 + (59 * (Math.min(2800, Math.max(800, classical)) - 800)) / 2000);
const LEAN: Record<Style, Partial<Skills>> = {
  Attacker: { Tactics: 6, Calculation: 5, Composure: 2, Endgame: -7, Positional: -6 },
  Tactician: { Tactics: 8, Calculation: 6, Positional: -6, Endgame: -5, Stamina: -3 },
  Positional: { Positional: 8, Endgame: 3, Openings: 3, Tactics: -7, Calculation: -4 },
  Solid: { Composure: 7, Positional: 4, Endgame: 2, Tactics: -5, Calculation: -4 },
  Grinder: { Endgame: 8, Stamina: 7, Composure: 2, Openings: -8, Tactics: -5 },
  Trickster: { "Time management": 7, Tactics: 5, Openings: -7, Positional: -4, Stamina: -2 },
};
/** The same player always gets the same skills, and they average out to the overall exactly. */
export function botSkills(player: Pick<Player, "id" | "style"> & { readonly ratings: Pick<Player["ratings"], "classical"> }): Skills {
  const rng = createRng(player.id * 7919 + 13), target = botOverall(player.ratings.classical);
  const clamp = (v: number) => Math.min(MAX_LEVEL, Math.max(1, v));
  const levels = each((s) => clamp(Math.round(target + (LEAN[player.style][s] ?? 0) + (rng() + rng() - 1) * 9)));
  let off = target * SKILLS.length - SKILLS.reduce((s, k) => s + levels[k], 0);
  // Hand out what is missing, or take what is too much, a point at a time to those with room.
  for (let i = Math.floor(rng() * SKILLS.length); off; i++) {
    const k = SKILLS[i % SKILLS.length]!, next = clamp(levels[k] + Math.sign(off));
    off -= next - levels[k];
    levels[k] = next;
  }
  return levels;
}

// ---- Points from games ----
export interface GameFacts {
  readonly speed: Speed;
  /** Your moves in order. share: thinking time as a part of the game's budget. signals: those that appeared, or whose right move you found before they did. */
  readonly moves: readonly { readonly share: number; readonly signals: readonly { readonly skill: Skill; readonly found: boolean }[] }[];
  /** Were you ever under 10% of your starting time? */
  readonly timeTrouble: boolean;
  /** You had to win and won, or had to draw and did not lose. */
  readonly heldMustResult?: boolean;
  /** None of your moves threw the game away. */
  readonly steady?: boolean;
}
/** A shorter game teaches less. `full` is for playing one out, `steady` for doing it without a blunder. (tune) */
const BY_SPEED: Record<Speed, { readonly clock: number; readonly full: number; readonly steady: number }> = { classical: { clock: 5, full: 2, steady: 3 }, rapid: { clock: 3, full: 2, steady: 2 }, blitz: { clock: 2, full: 1, steady: 1 } };
/** Your own moves before a game counts as played out. */
export const FULL_GAME = 20;
export const GAME_LIMIT = 30, LONG_THINK = 0.05;
export function gameAwards(facts: GameFacts): Award[] {
  const out: Award[] = [];
  let left = GAME_LIMIT;
  const limited = (skill: Skill, points: number, why: string) => { const p = Math.min(left, points); if (p > 0) { left -= p; out.push({ skill, points: p, why }); } };
  for (const m of facts.moves) {
    for (const s of m.signals) limited(s.skill, s.found ? 5 : 1, s.found ? "Found it before it was shown" : "Saw a signal");
    if (m.share > LONG_THINK) { limited("Calculation", 1, "Long think"); limited("Positional", 1, "Long think"); }
  }
  const worth = BY_SPEED[facts.speed];
  if (facts.moves.length >= FULL_GAME) {
    if (!facts.timeTrouble) out.push({ skill: "Time management", points: worth.clock, why: "No time trouble" });
    out.push({ skill: "Composure", points: worth.full, why: "Played a full game" });
    if (facts.steady) out.push({ skill: "Composure", points: worth.steady, why: "No blunders" });
  }
  if (facts.heldMustResult) out.push({ skill: "Composure", points: 10, why: "Got the result you had to" });
  return out;
}
/** A point a round, and 15 for a long event. */
export const eventAwards = (rounds: number): Award[] => (rounds >= 9 ? [{ skill: "Stamina", points: 15, why: "Finished a long event" }] : rounds >= 3 ? [{ skill: "Stamina", points: rounds, why: "Finished an event" }] : []);

// ---- Training days ----
export const ACTIVITIES = ["puzzles", "drill", "opening", "endgame", "famous", "review", "fitness", "scout", "rest"] as const;
export type Activity = (typeof ACTIVITIES)[number];
export const COACH_COST = 200, PUZZLES_A_DAY = 10;
/** Positions in a clock drill, the fewest it can be made from, and the seconds for each. */
export const DRILL_A_DAY = 10, DRILL_NEEDS = 3, DRILL_SECONDS = 20;
/** Work costs energy, and exercise the most. Scouting is only reading. (tune) */
const EFFORT: Record<Activity, number> = { puzzles: 3, drill: 3, opening: 3, endgame: 3, famous: 3, review: 3, fitness: 5, scout: 0, rest: 0 };
/** Below this you are too tired to learn anything. */
export const TOO_TIRED = 10;
export const effortOf = (a: Activity) => EFFORT[a];
/** solved: the skill of each puzzle you solved, for "puzzles" and "drill". Only opening study adds lines to the bag; the caller does that. */
export function trainingDay(activity: Activity, opts: { readonly solved?: readonly Skill[]; readonly coach?: boolean; readonly age?: number } = {}): { readonly awards: Award[]; readonly energy: number; readonly cost: number } {
  const split = (why: string): Award[] => [{ skill: "Positional", points: 7.5, why }, { skill: "Calculation", points: 7.5, why }];
  const awards: Award[] =
    activity === "puzzles" ? SKILLS.flatMap((skill) => { const n = (opts.solved ?? []).slice(0, PUZZLES_A_DAY).filter((s) => s === skill).length; return n ? [{ skill, points: 3 * n, why: "Puzzles" }] : []; })
    : activity === "drill" ? (["Time management", "Composure"] as const).flatMap((skill) => { const n = Math.min(DRILL_A_DAY, opts.solved?.length ?? 0); return n ? [{ skill, points: 0.75 * n, why: "Clock drill" }] : []; })
    : activity === "fitness" ? [{ skill: "Stamina", points: 15, why: "Exercise" }]
    : activity === "opening" ? [{ skill: "Openings", points: 10, why: "Opening study" }]
    : activity === "endgame" ? [{ skill: "Endgame", points: 15, why: "Endgame practice" }]
    : activity === "famous" ? split("Famous game") : activity === "review" ? split("Review with opponent") : [];
  // A coach has nothing to teach about resting or scouting.
  const coached = !!opts.coach && activity !== "rest" && activity !== "scout";
  return { awards: coached ? awards.map((a) => ({ ...a, points: a.points * 2 })) : awards, energy: activity === "rest" ? restEnergy(opts.age ?? 16) : -EFFORT[activity], cost: coached ? COACH_COST : 0 };
}
/** Half-moves a new opening, game or study day adds to the bag. */
export const bagHalfMoves = (openings: number) => Math.round(2 + (6 * openings) / 99);

// ---- Energy and slowing down: multiply the time until something appears by these ----
export const MAX_ENERGY = 100;
/** What a game takes out of you before Stamina, which halves it at 99. (tune) */
export const GAME_ENERGY: Record<Speed, number> = { classical: 6, rapid: 4, blitz: 1.5 };
export const roundEnergy = (stamina: number, speed: Speed = "classical") => GAME_ENERGY[speed] * (1 - stamina / 198);
export const restEnergy = (age: number) => (age >= 40 ? 14 : 20);
/** What comes back by itself when a week ends. */
export const weekEnergy = (age: number) => (age >= 40 ? 8 : 12);
export const addEnergy = (energy: number, change: number) => Math.min(MAX_ENERGY, Math.max(0, energy + change));
/** Under 10% of your starting time everything takes up to twice as long, and no longer at all at 99. */
export const timeTroubleSlowdown = (timeManagement: number, leftMs: number, startMs: number) => (leftMs < startMs * 0.1 ? 1 + Math.max(0, 1 - timeManagement / 99) : 1);
