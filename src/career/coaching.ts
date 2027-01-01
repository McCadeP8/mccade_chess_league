/**
 * What your coach knows: what each skill does for you in numbers, what to train
 * today and why, and what to say between games. Plain words and plain rules,
 * worked out from the same numbers the game itself uses. No drawing here.
 */
import { learningPace } from "../insight/bag";
import { budgetOf, paceOf, reachOf, tiredness, trouble, TUNE } from "../insight/insight";
import { stageOf, type Career, type StoredGame } from "./career";
import { PLACEMENT_GAMES } from "./placement";
import { pickDue } from "./puzzles";
import { COACH_COST, levelCost, MAX_LEVEL, roundEnergy, TOO_TIRED, type Activity } from "./skills";
import { SKILLS, type Skill } from "./types";

// ---- What a skill does ----
/** The examples are for the game you play most on the way up: 15 minutes and 10 seconds a move. */
const EXAMPLE = budgetOf(15, 10);
const after = (minutes: number, level: number) => (minutes * 60 * EXAMPLE * paceOf(level)) / 110;
export const seconds = (s: number) => (s < 9.5 ? `${Math.max(1, Math.round(s))} s` : s < 90 ? `${Math.round(s / 5) * 5} s` : `${Math.round(s / 30) / 2} min`);
const percent = (part: number) => `${Math.round(part * 100)}%`;
export const slower = (energy: number) => Math.round((tiredness(energy) - 1) * 100);

export interface SkillGuide { readonly skill: Skill; readonly does: string; /** What it gives you at a level, in a number. */ readonly at: (level: number) => string; readonly measure: string; readonly grows: string; readonly train: Activity }
export const SKILL_GUIDE: readonly SkillGuide[] = [
  { skill: "Openings", does: "How fast your opening bag fills up. The bag draws the arrows you see in the first moves, so you start the game from a good position and save time.", measure: "New half-moves in your bag after each game", at: (n) => String(learningPace(n)), grows: "Opening study, and puzzles from the opening", train: "opening" },
  { skill: "Calculation", does: "How deep you see. Bad moves that lose to a trick get crossed off your list, and mates are called out. The higher it is, the deeper the tricks and the sooner they go.", measure: "A bad move with a 4-step trick is crossed out after", at: (n) => seconds(after(TUNE.grow ** 2, n)), grows: "Long thinks in your games, mates you find, famous games and going over games", train: "famous" },
  { skill: "Tactics", does: "Spotting chances and threats. It brings the signals that say a winning tactic is on the board, or that one of your pieces is about to be lost.", measure: "A winning tactic is signalled after", at: (n) => seconds(after(TUNE.signal.tactic, n)), grows: "Your missed positions, and tactics you find before the signal (5 points each)", train: "puzzles" },
  { skill: "Positional", does: "Judging quiet moves. It crosses out moves that lose nothing at once but leave you slightly worse, and turns good quiet moves green.", measure: "A slightly worse quiet move is crossed out after", at: (n) => seconds(after(TUNE.lesser[0]![1], n)), grows: "Long thinks in your games, famous games and going over games", train: "famous" },
  { skill: "Endgame", does: "A stand-in for the others once few pieces are left. In an endgame it replaces any of Calculation, Tactics, Positional and Composure that is lower.", measure: "In endgames you see things as if your skills were at least", at: (n) => String(n), grows: "Endgame practice, and puzzles from your endgames", train: "endgame" },
  { skill: "Time management", does: "A clear head when the clock is low. Under a tenth of your starting time, everything takes longer to see. This takes that penalty away.", measure: "Slower to see things when short of time by", at: (n) => percent(trouble(n) - 1), grows: "Full games without getting short of time, and clock drills", train: "drill" },
  { skill: "Composure", does: "Holding on under pressure. When only one move keeps you in the game, it warns you.", measure: "The “only one move holds” warning comes after", at: (n) => seconds(after(TUNE.signal.onlyMove, n)), grows: "Full games, most of all without a blunder or when you had to get a result, and clock drills", train: "drill" },
  { skill: "Stamina", does: "How much a game takes out of you. The less you tire, the sharper you are in the last rounds, and the more days are left for training instead of resting.", measure: "Energy for a rapid game, and a classical one", at: (n) => `${roundEnergy(n, "rapid").toFixed(1)} and ${roundEnergy(n, "classical").toFixed(1)}`, grows: "Finishing events (1 point a round, 15 for nine rounds or more) and exercise", train: "fitness" },
];
export const guideTo = (skill: Skill) => SKILL_GUIDE.find((g) => g.skill === skill)!;
/** A few levels up from here, to show what the work is for. */
export const nextMark = (level: number) => Math.min(MAX_LEVEL, level < 40 ? 40 : level < 60 ? 60 : level < 75 ? 75 : level < 90 ? 90 : MAX_LEVEL);
/** One line on what a new level brought you, or null when the number has not moved. */
export function levelUp(skill: Skill, from: number, to: number): string | null {
  const g = guideTo(skill), a = g.at(from), b = g.at(to);
  return a === b ? null : `${g.measure}: ${b} (was ${a}).`;
}

// ---- What to do today ----
export interface Advice { readonly activity: Activity; readonly why: string }
/** The most useful thing to do with a day, or null if there is none left. */
export function adviseDay(c: Career): Advice | null {
  const d = c.data, can = (a: Activity) => c.blocked(a) === null, due = pickDue(d.puzzles, c.today).length, lv = d.skills.levels;
  if (c.days <= 0) return null;
  if (d.energy < 45) return { activity: "rest", why: `You are at ${Math.round(d.energy)} energy and see things ${slower(d.energy)}% slower. One day off helps every move of your next game` };
  const weakest = [...SKILLS].sort((a, b) => lv[a] - lv[b] || SKILLS.indexOf(a) - SKILLS.indexOf(b));
  if (due >= 3 && can("puzzles")) return { activity: "puzzles", why: `${due} positions you got wrong are due, worth 3 points each${due > 5 ? `. That is up to ${Math.min(30, 3 * due)} points in one day, more than any other training` : ", and no training fits your own game better"}` };
  if (d.phase === "event" && can("scout")) { const t = c.turn(); if (t?.kind === "game" && !d.scouted.includes(t.opponent)) return { activity: "scout", why: "It costs no energy, and you will know which openings to expect in your next game" }; }
  for (const s of weakest) {
    const a = guideTo(s).train;
    if (!can(a) || (a === "puzzles" && !due)) continue;
    const n = lv[s], need = Math.ceil(levelCost(n) - d.skills.progress[s]);
    return { activity: a, why: `${s} is your lowest skill at ${n}, and low skills grow fastest: ${need} ${need === 1 ? "point" : "points"} to ${n + 1}` };
  }
  return can("rest") ? { activity: "rest", why: "There is nothing better to do today" } : null;
}

// ---- The climb ----
/** How far along the present stage your rating is, 0 to 1, or null where it is not about rating. */
export function climb(c: Career): { readonly part: number; readonly left: number; readonly next: number } | null {
  const s = stageOf(c), elo = c.me.ratings.classical;
  if (s.from === undefined || s.to === undefined) return null;
  const from = s.from || 800;
  return { part: Math.max(0, Math.min(1, (elo - from) / (s.to - from))), left: Math.max(0, s.to - elo), next: s.to };
}

// ---- Between games ----
export type CoachStep = { readonly label: string; readonly to: "guide" | "training" | "calendar" | "event" | "stats" } | { readonly label: string; readonly to: "review"; readonly gameId: number };
export interface CoachNote { readonly id: string; readonly title: string; readonly text: readonly string[]; readonly step?: CoachStep }
const DAYS: CoachStep = { label: "Go to training", to: "training" };
const spent = (c: Career, ago: number) => c.data.games.filter((g) => g.event !== "placement").slice(0, ago);

/** Told once each, in this order, as soon as they make sense. */
const LESSONS: readonly { readonly id: string; readonly when: (c: Career) => boolean; readonly note: (c: Career) => Omit<CoachNote, "id"> }[] = [
  { id: "placement", when: (c) => c.data.phase === "placement" && c.data.games.length === 0, note: () => ({ title: "Hello. I am your coach", text: [
    `First, ${PLACEMENT_GAMES} games to find your level. In these you are on your own: no crossed-out moves, no signals and no arrows. Win or lose, the next opponent is chosen to match.`,
    "After that your career begins, and the game starts helping you see things. I will look in between games to explain how it works."] }) },
  { id: "loop", when: (c) => c.data.phase !== "placement", note: (c) => ({ title: "How your career works", text: [
    "It is a circle. You play, and the moves you got wrong become puzzles. Solving them raises your skills. With higher skills the game crosses out bad moves and points out chances sooner, so you win more, your rating climbs, and bigger events open up.",
    `So training is not a side job. At skill 20 a winning tactic is signalled about ${guideTo("Tactics").at(20)} into a move. At 60 it takes ${guideTo("Tactics").at(60)}, and at 85 only ${guideTo("Tactics").at(85)}. You are at ${c.data.skills.levels.Tactics}.`,
    "Each week: one event, then six days to train or rest. Days you do not use are lost."], step: { label: "See how it all works", to: "guide" } }) },
  { id: "puzzles", when: (c) => c.data.puzzles.length > 0 && c.days > 0, note: (c) => ({ title: "Your mistakes are worth something", text: [
    `I have kept ${c.data.puzzles.length === 1 ? "a position" : `${c.data.puzzles.length} positions`} from your games where there was a much better move. Solve them in training, 3 points each.`,
    "One you solve comes back later and later. One you miss is back tomorrow. This is the best training there is, because it is made from your own games."], step: DAYS }) },
  { id: "energy", when: (c) => c.data.phase !== "placement" && c.data.energy < 80, note: (c) => ({ title: "Keep an eye on your energy", text: [
    `You are at ${Math.round(c.data.energy)} of 100. Every game costs some, long ones most, and so does a day of work. When you are tired you see things more slowly: ${slower(c.data.energy)}% slower right now, and 50% at zero.`,
    "A day of rest brings back the most, and a little returns by itself each week. Most weeks one day of rest is enough. Before a big event, go in fresh."], step: DAYS }) },
  { id: "rating", when: (c) => c.data.results.length > 0, note: (c) => ({ title: "What your rating is for", text: [
    `Your career rating is your classical rating, ${c.me.ratings.classical} now. It moves at the end of a rated event, not after each game, and it decides what you may enter and who you meet.`,
    `You are in stage ${stageOf(c).n} of 9, ${stageOf(c).name}. Next: ${stageOf(c).goal.charAt(0).toLowerCase()}${stageOf(c).goal.slice(1)}. Club nights are rapid, so to lift your career rating you need classical events such as the local open.`], step: { label: "See what is on", to: "calendar" } }) },
  { id: "quiet", when: (c) => spent(c, 6).length >= 6, note: (c) => ({ title: "The three that are easy to forget", text: [
    `Time management (${c.data.skills.levels["Time management"]}), Composure (${c.data.skills.levels.Composure}) and Stamina (${c.data.skills.levels.Stamina}) do not come from puzzles.`,
    "Time management and Composure grow when you play a game to the end without running short of time and without a blunder, and from clock drills. Stamina grows by finishing events, and from exercise. All of it is under training."], step: DAYS }) },
  { id: "money", when: (c) => c.data.results.length >= 2, note: (c) => ({ title: "What money buys", text: [
    `You have $${c.data.money.toLocaleString("en-US")}. It is for two things. The better events cost money to enter: $40 for a local open, $120 for a national open, and $400 to $500 for the small tournaments where titles are made.`,
    `And $${COACH_COST} brings in a trainer for a day, which doubles every point you earn that day. The best time is a day with many puzzles due: up to 60 points instead of 30. Club nights are free and pay a little, so you can never be stuck.`], step: DAYS }) },
  { id: "solo", when: (c) => c.soloStrength !== null, note: (c) => ({ title: `Your solo strength is ${c.soloStrength}`, text: [
    "This is how well you play on your own. I only count moves you chose before the game had shown you anything, leave out opening moves you already knew, and measure how much worse they were than the best move. Then I look up which rating usually loses that much.",
    `Your rating of ${c.me.ratings.classical} is you with your skills helping. Solo strength is just you. If it goes up over the months, you are really getting better at chess.`], step: { label: "See your progress", to: "stats" } }) },
  { id: "norms", when: (c) => c.me.ratings.classical >= 2150, note: () => ({ title: "Titles come next", text: [
    "At 2200 you become a National Master. After that a rating is not enough: an International Master needs 2400 and a Grandmaster 2500, and both need norms. A norm is one very strong result in a long classical event against titled players.",
    "While you play such an event, its page says what you still need."], step: { label: "See what is on", to: "calendar" } }) },
];
/** Said again when it is true again, but not soon after the last time. */
const TIPS: readonly { readonly id: string; readonly when: (c: Career, last: StoredGame) => boolean; readonly note: (c: Career, last: StoredGame) => Omit<CoachNote, "id"> }[] = [
  { id: "tired", when: (c) => c.data.energy < 40, note: (c) => ({ title: "You need a rest", text: [`You are down to ${Math.round(c.data.energy)} energy, and you see everything ${slower(c.data.energy)}% slower.${c.data.energy < TOO_TIRED ? " You are too tired to train at all." : ""} ${c.days ? "Take a day off before the next game." : "You have no days left now, so rest first thing next week."}`], ...(c.days ? { step: DAYS } : {}) }) },
  { id: "clock", when: (_, g) => !!g.clock && !!g.budgetMs && g.clock.lowMs < g.budgetMs * 0.06, note: (c, g) => ({ title: "You ran short of time", text: [
    `Your clock went down to ${seconds(g.clock!.lowMs / 1000)}. Under a tenth of your time, you see things ${guideTo("Time management").at(c.data.skills.levels["Time management"])} slower, and that game brought no Time management points.`,
    "When nothing new has appeared for a while, trust what you have and move. A clock drill is good practice."], step: DAYS }) },
  { id: "wasted", when: (_, g) => !!g.review && g.review.clock.totalMs > 0 && g.review.clock.wastedMs > g.review.clock.totalMs * 0.3, note: (_, g) => ({ title: "You waited when there was nothing more to see", text: [
    `In your last game ${Math.round((100 * g.review!.clock.wastedMs) / g.review!.clock.totalMs)}% of your thinking came after the last useful thing had appeared. That time would have helped more on a harder move.`, "The review shows where it went, move by move."], step: { label: "Open the review", to: "review", gameId: g.id } }) },
  { id: "blunder", when: (_, g) => g.score < 1 && (g.quality?.blunders ?? 0) >= 2, note: (_, g) => ({ title: "A few big mistakes decided it", text: [`There were ${g.quality!.blunders} blunders in your last game. Before you move, ask what your opponent can take or check next. If you have time, wait a moment longer: the worst moves are crossed out first.`, "Those positions are in your puzzles now, so they will pay you back."], step: { label: "Open the review", to: "review", gameId: g.id } }) },
  { id: "due", when: (c) => c.days > 0 && pickDue(c.data.puzzles, c.today).length >= 8 && c.data.energy >= 45, note: (c) => ({ title: "A good day for puzzles", text: [`${pickDue(c.data.puzzles, c.today).length} of your positions are due, so one day is worth up to 30 points.${c.data.money >= COACH_COST * 3 ? ` You can afford a trainer too, which doubles it.` : ""}`], step: DAYS }) },
  { id: "rich", when: (c) => c.days > 0 && c.data.money >= 1500 && !(c.data.training?.coach), note: (c) => ({ title: "Your money could be working", text: [`You have $${c.data.money.toLocaleString("en-US")} and have never hired a trainer. For $${COACH_COST} a day, every point counts double. Keep enough for your next entry fee and use the rest.`], step: DAYS }) },
  { id: "slump", when: (c) => { const g = spent(c, 3); return g.length === 3 && g.every((x) => x.score === 0); }, note: () => ({ title: "Three losses in a row happen to everyone", text: ["It says less than it feels like. Look at one of the games, rest if you are tired, and do the puzzles they left you. A club night costs nothing and is a good place to find your feet again."], step: DAYS }) },
  { id: "streak", when: (c) => { const g = spent(c, 4); return g.length === 4 && g.every((x) => x.score === 1); }, note: (c) => ({ title: "Four wins in a row", text: [`You are playing well. When it is going like this, aim higher: try a section or an event one step up. Losing to better players costs little rating, and beating one gains a lot.${c.data.energy > 75 ? " You are fresh, too." : ""}`], step: { label: "See what is on", to: "calendar" } }) },
];
const AGAIN = 8;
const KEEP = 60;

/** What the coach has to say now, or null. At most one thing for each game you finish. */
export function coachSays(c: Career): CoachNote | null {
  const d = c.data, m = d.coach ?? { seen: [] }, last = d.games[0], game = last?.id ?? 0;
  if (m.off || d.phase === "retired" || m.game === game) return null;
  const lesson = LESSONS.find((l) => !m.seen.includes(l.id) && l.when(c));
  if (lesson) return { id: lesson.id, ...lesson.note(c) };
  if (!last || last.event === "placement") return null;
  const lately = (id: string) => m.seen.some((s) => { const [name, at] = s.split("#"); return name === id && game - Number(at) < AGAIN; });
  const tip = TIPS.find((t) => !lately(t.id) && t.when(c, last));
  return tip ? { id: `${tip.id}#${game}`, ...tip.note(c, last) } : null;
}
/** Call when a note has been read. */
export function coachHeard(c: Career, id: string): void {
  const m = c.data.coach ?? { seen: [] };
  const lessons = new Set(LESSONS.map((l) => l.id));
  const seen = [...m.seen.filter((s) => s !== id), id];
  c.data.coach = { ...m, seen: [...seen.filter((s) => lessons.has(s)), ...seen.filter((s) => !lessons.has(s)).slice(-KEEP)], game: c.data.games[0]?.id ?? 0 };
}
export function coachQuiet(c: Career, off: boolean): void { c.data.coach = { seen: [], ...c.data.coach, off }; }
