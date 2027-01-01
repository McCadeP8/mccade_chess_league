/**
 * A career from the first placement game to retirement. It holds the world and
 * the player, and each method is something the player does: play a game, enter
 * an event, train, move on. No drawing and no engine here. Everything lives in
 * `data`, plain apart from the world, so `pack` turns it into a save.
 */
import { createRng } from "../chess/rng";
import { expectedScore, type Score } from "../game/elo";
import type { Played } from "../insight/afterGame";
import type { Scan } from "../insight/scan";
import { EMPTY_BAG, learnLine, playedLine, type Bag } from "../insight/bag";
import { soloStrength } from "../insight/solo";
import { SPEEDS, type Ratings, type Speed } from "../players/pool";
import { CATALOGUE, sectionsFor, sectionSpec, type CatalogueEvent } from "../tournament/catalogue";
import { createEvent, finished, games as gamesOf, pending, performance, prizeMoney, submit, table, teams, upcoming, type EventState } from "../tournament/event";
import { USER, type AnyTitle, type Row, type UserAction, type UserTurn } from "../tournament/types";
import { calendarFor, createWorld, cycleYear, dateOf, decline, entrants, eventsIn, EVENT_NAMES, nextWeek, noteGames, notePeak, packWorld, recordResult, runWeek, simulated, SPEC_ID, speedOf, unpackWorld, weekNumber, type CalendarEntry, type EventId, type PackedWorld, type World } from "./cycle";
import { chooseField, userEligible, type Eligibility } from "./fields";
import { addUser, ageIn, applyRated, chooseRival, createLeague, hash, milestones, rankings, recordHeadToHead } from "./league";
import { retire, type CareerGame, type CareerSummary, type HallEntry } from "./legacy";
import { bigSwiss, normEarned, normTracker, titlesEarned, type NormEvent, type NormGame, type NormOpponent } from "./norms";
import { nextOpponent, PLACEMENT_GAMES, startingRating } from "./placement";
import { afterAttempt, mergePuzzles } from "./puzzles";
import type { Review } from "./review";
import { addEnergy, applyAwards, COACH_COST, eventAwards, MAX_ENERGY, newSkills, overall, DRILL_NEEDS, effortOf, roundEnergy, TOO_TIRED, trainingDay, weekEnergy, type Activity, type Award, type SkillState } from "./skills";
import { SAVE_VERSION } from "./store";
import { bookSize, openingName } from "../chess/openings";
import { clockNumbers, NO_TRAINING, type ClockNumbers, type QualityNumbers, type TrainingTally } from "./stats";
import type { GameDate, LeaguePlayer, News, Norm, Puzzle, Skill } from "./types";

export interface Person { readonly name: string; readonly country: string; readonly age: number; readonly main: string; readonly accent: string; /** Classical games and Speed Chess at a quarter of the length. */ readonly quick: boolean }
/** One of your games. The review comes a little after the game. */
export interface StoredGame extends CareerGame {
  readonly id: number; readonly color: "w" | "b"; readonly how: string; readonly label: string; readonly tc: string; readonly moves: readonly string[]; readonly opponentTitle: AnyTitle;
  readonly times?: readonly { readonly ply: number; readonly spentMs: number; readonly clockMs: number }[]; review?: Review; readonly awards: readonly Award[]; readonly budgetMs?: number;
  /** For the statistics, and kept when the review is not: your rating as it began, the opening, the clock and how well you played. */ readonly elo?: number; readonly opening?: string; readonly clock?: ClockNumbers; readonly quality?: QualityNumbers;
  /** Every position of the game as the engine sees it, kept as long as the review. */ readonly scan?: Scan;
  /** How you were thinking, until the review has been made from it. */ readonly insight?: Played;
  /** Your energy before and after it. */ readonly energy?: readonly [number, number];
}
export interface GameReport {
  readonly score: Score; readonly how: string; readonly moves: readonly string[]; readonly times?: StoredGame["times"]; readonly usedMs?: number; readonly budgetMs?: number;
  readonly awards?: readonly Award[]; readonly bag?: Bag; readonly timeUsed?: number; readonly insight?: Played;
}
export interface Active {
  readonly entry: CalendarEntry; readonly section?: string; readonly sectionIndex: number; state: EventState;
  /** Rating of everyone in it when it began, for the changes at the end. */
  readonly start: Readonly<Record<number, Ratings>>;
  daysLeft: number; readonly before: { readonly elo: number; readonly rank: number; readonly best: number };
}
export interface EventSummary extends GameDate {
  readonly event: EventId; readonly name: string; readonly place: number; readonly of: number; readonly score: number; readonly games: number; readonly performance: number; readonly prize: number;
  readonly change: Ratings; readonly norm: Norm | null; readonly titles: readonly AnyTitle[]; readonly winner: number; readonly top: readonly { readonly id: number; readonly name: string; readonly score: number }[]; readonly notes: readonly string[];
  /** The final state, kept for the latest event only. */ state?: EventState;
}
export interface CareerData {
  readonly version: number; readonly seed: number;
  /** Counts everything random, so a career replays from its seed. */
  step: number;
  phase: "placement" | "week" | "event" | "retired";
  readonly person: Person; readonly began: GameDate;
  world: World;
  placement: { opponent: number; elo: number; score: Score | null; color: "w" | "b" }[];
  startElo: number; bestElo: number; reached2400: boolean;
  /** Best rating after an event. Placement cannot award a title, so it does not count here. */
  earnedElo: number;
  skills: SkillState; bag: Bag; /** The bag has every book move from your games so far. Missing in careers from before it kept them all. */ bagComplete?: boolean; puzzles: Puzzle[]; solvedEndgames: string[]; playedFamous: string[];
  money: number; energy: number; norms: Norm[]; titles: (GameDate & { readonly title: AnyTitle })[];
  /** Training days left this week, and used, so puzzles know the date. */
  daysLeft: number; dayOfWeek: number;
  active: Active | null;
  /** Speed Chess waits here from December to February if you reach the semifinals. */
  held: Active | null;
  /** Calendar keys of events that were yours, so the world does not play them again. */
  played: string[];
  games: StoredGame[]; results: EventSummary[]; news: News[]; hall: HallEntry[];
  /** Centipawns lost on moves you found alone: total and count. */
  solo: { loss: number; moves: number }; /** solo is a rating, or null while too few of your own moves are known. */ soloHistory: { year: number; week: number; elo: number; solo: number | null; /** Overall skill and world rank. */ ovr?: number; rank?: number }[];
  /** An event was just finished: training with your opponent is possible. */
  canReview: boolean;
  /** The week your last event ended in: there is no time for another. */
  busyWeek?: number;
  scouted: number[];
  /** Days trained and puzzles tried, for the statistics. */ training?: TrainingTally;
  /** What the coach has told you, and about which game last. */ coach?: CoachMemory;
  summary: CareerSummary | null;
}
/** `seen`: lessons already given. `game`: the last game talked about. `off`: you asked for quiet. */
export interface CoachMemory { readonly seen: readonly string[]; readonly game?: number; readonly off?: boolean }
export type CareerSave = Omit<CareerData, "world"> & { readonly world: PackedWorld };

/** 40 until you first reach 2400, then 20 for good. */
export const careerK = (reached2400: boolean) => (reached2400 ? 20 : 40);
const KEEP_REVIEWS = 40, KEEP_NEWS = 250;

export interface Option { readonly entry: CalendarEntry; readonly name: string; readonly listing: CatalogueEvent; readonly eligible: Eligibility; readonly sections: readonly { readonly index: number; readonly name: string; readonly first: number }[]; readonly fee: number; readonly days: number; readonly affordable: boolean }

export class Career {
  constructor(readonly data: CareerData) {}
  static create(person: Person, seed: number, from?: { world: World; hall: HallEntry[] }): Career {
    const league = from?.world.league ?? createLeague(seed, 2027), world = from?.world ?? createWorld(league);
    const user: LeaguePlayer = { id: USER, name: person.name, country: person.country, colors: { main: person.main, accent: person.accent }, style: "Solid", tempo: 1, title: "", ratings: { classical: 1200, rapid: 1200, blitz: 1200 }, birthYear: world.year - person.age };
    addUser(league, user);
    const c = new Career({
      version: SAVE_VERSION, seed, step: 0, phase: "placement", person, began: dateOf(world), world, placement: [], startElo: 1200, bestElo: 1200, reached2400: false, earnedElo: 0,
      skills: newSkills(), bag: EMPTY_BAG, bagComplete: true, puzzles: [], solvedEndgames: [], playedFamous: [], money: 500, energy: MAX_ENERGY, norms: [], titles: [], daysLeft: 6, dayOfWeek: 0,
      active: null, held: null, played: [], games: [], results: [], news: [], hall: from?.hall ?? [], solo: { loss: 0, moves: 0 }, soloHistory: [], canReview: false, scouted: [], summary: null,
    });
    c.nextPlacement();
    return c;
  }
  static unpack(save: CareerSave): Career { return new Career({ ...structuredClone({ ...save, world: null }), world: unpackWorld(save.world) } as unknown as CareerData); }
  pack(): CareerSave { return { ...this.data, world: packWorld(this.data.world) }; }

  /** Careers from before the bag kept every book move you play get them from their old games, once. */
  completeBag(): void {
    const d = this.data;
    if (d.bagComplete || !bookSize().positions) return;
    for (const g of [...d.games].reverse()) d.bag = playedLine(d.bag, g.moves, g.color);
    d.bagComplete = true;
  }
  private rng() { return createRng(hash(this.data.seed, this.data.step++)); }
  get world() { return this.data.world; }
  get me(): LeaguePlayer { return this.world.league.byId.get(USER)!; }
  get age() { return ageIn(this.me, this.world.year); }
  /** Days since the career began. */
  get today() { return (weekNumber(this.world) - weekNumber(this.data.began)) * 7 + this.data.dayOfWeek; }
  person(id: number): LeaguePlayer | undefined { return this.world.league.byId.get(id); }
  get rank() { return rankings(this.world.league).findIndex((p) => p.id === USER) + 1; }
  private tell(...news: News[]) { this.data.news = [...news.reverse(), ...this.data.news].slice(0, KEEP_NEWS); }

  // ---- Placement ----
  private nextPlacement() {
    const d = this.data, scores = d.placement.map((p) => p.score!), rng = this.rng();
    const target = nextOpponent(scores), used = new Set(d.placement.map((p) => p.opponent));
    const near = this.world.league.players.filter((p) => p.id !== USER && !used.has(p.id)).sort((a, b) => Math.abs(a.ratings.rapid - target) - Math.abs(b.ratings.rapid - target)).slice(0, 12);
    const who = near[Math.floor(rng() * near.length)]!, last = d.placement.at(-1)?.color;
    d.placement.push({ opponent: who.id, elo: who.ratings.rapid, score: null, color: last ? (last === "w" ? "b" : "w") : rng() < 0.5 ? "w" : "b" });
  }
  private placed(score: Score) {
    const d = this.data;
    d.placement.at(-1)!.score = score;
    if (d.placement.length < PLACEMENT_GAMES) { this.nextPlacement(); return; }
    const elo = startingRating(d.placement.map((p) => ({ opponent: p.elo, score: p.score! })));
    this.me.ratings = { classical: elo, rapid: elo, blitz: elo };
    d.startElo = d.bestElo = elo; d.reached2400 = false; d.phase = "week";
    d.soloHistory.push({ ...dateOf(this.world), elo, solo: null });
    const rival = chooseRival(this.world.league, this.rng());
    this.tell({ ...dateOf(this.world), kind: "you", players: [USER], text: `${d.person.name} starts out rated ${elo}` }, { ...dateOf(this.world), kind: "you", players: [rival.id], text: `${rival.name}, ${ageIn(rival, this.world.year)}, rated ${rival.ratings.classical}, joins your club on the same day` });
  }

  // ---- What you are asked to do next ----
  /** The game, bid or choice waiting for you, or null between events. */
  turn(): UserTurn | null {
    const d = this.data;
    if (d.phase === "placement") { const p = d.placement.at(-1)!; return { kind: "game", opponent: p.opponent, color: p.color, tc: "15+10", speed: "rapid", label: `Placement game ${d.placement.length} of ${PLACEMENT_GAMES}`, round: d.placement.length, playoff: false }; }
    return d.phase === "event" && d.active ? pending(d.active.state) : null;
  }
  /** Bids and starting numbers. */
  answer(action: Exclude<UserAction, { kind: "game" }>): EventSummary | null {
    const a = this.data.active;
    if (!a) throw new Error("There is no event to answer");
    a.state = submit(a.state, action);
    return this.settle();
  }
  /** Your game is over. Returns the event's summary if that finished it. */
  finishGame(r: GameReport): { game: StoredGame; summary: EventSummary | null } {
    const d = this.data, turn = this.turn();
    if (turn?.kind !== "game") throw new Error("No game was being played");
    const them = this.person(turn.opponent)!, placement = d.phase === "placement", a = d.active, clock = clockNumbers(r.times ?? [], r.moves);
    const game: StoredGame = {
      id: (d.games[0]?.id ?? 0) + 1, ...dateOf(this.world), event: placement ? "placement" : a!.entry.event, label: placement ? turn.label : `${a!.state.spec.name}, ${turn.label}`, opponent: them.id, opponentName: them.name, opponentTitle: them.title,
      opponentElo: (a?.start[them.id] ?? them.ratings)[turn.speed], elo: (placement ? this.me.ratings : a!.start[USER] ?? this.me.ratings)[turn.speed], opening: openingName(r.moves), ...(clock && { clock }), speed: turn.speed, tc: turn.tc, color: turn.color, score: r.score, how: r.how, moves: r.moves, awards: placement ? [] : r.awards ?? [], ...(r.times && { times: r.times }), ...(r.timeUsed !== undefined && { timeUsed: r.timeUsed }), ...(r.budgetMs && { budgetMs: r.budgetMs }), ...(r.insight && { insight: r.insight }),
    };
    d.games = [game, ...d.games].map((g, i) => { if (i < KEEP_REVIEWS || (!g.review && !g.times && !g.scan)) return g; const { review: _r, times: _t, insight: _i, scan: _s, ...rest } = g; return rest as StoredGame; });
    d.bag = playedLine(r.bag ?? d.bag, r.moves, turn.color);
    if (placement) { this.placed(r.score); return { game, summary: null }; }
    d.skills = applyAwards(d.skills, r.awards ?? []);
    d.bag = learnLine(d.bag, r.moves, turn.color, { elo: this.me.ratings[turn.speed], speed: turn.speed, openings: d.skills.levels.Openings }).bag;
    const fresh = d.energy;
    d.energy = addEnergy(fresh, -roundEnergy(d.skills.levels.Stamina, turn.speed));
    const told: StoredGame = { ...game, energy: [fresh, d.energy] };
    d.games = d.games.map((g) => (g.id === game.id ? told : g));
    a!.state = submit(a!.state, { kind: "game", score: r.score, ...(r.usedMs !== undefined && { usedMs: r.usedMs }) });
    return { game: told, summary: this.settle() };
  }
  /** Games still waiting for their review, the latest first. */
  get unreviewed(): StoredGame[] { return this.data.games.filter((g) => g.insight); }
  attachScan(gameId: number, scan: Scan): void { this.data.games = this.data.games.map((g) => (g.id === gameId ? { ...g, scan } : g)); }
  /** Part of a review, to show while the rest is worked out. */
  previewReview(gameId: number, review: Review): void { this.data.games = this.data.games.map((g) => (g.id === gameId ? { ...g, review } : g)); }
  /** What the analysis after a game found: the review, new puzzles, points, and your moves without help. Counts once. */
  attachReview(gameId: number, review: Review, more: { puzzles?: readonly Puzzle[]; bag?: Bag; solo?: { loss: number; moves: number }; awards?: readonly Award[]; quality?: QualityNumbers } = {}): void {
    const d = this.data;
    d.games = d.games.map((g) => { if (g.id !== gameId) return g; const { insight: _, ...rest } = g; return { ...rest, review, ...(more.quality && { quality: more.quality }), awards: [...g.awards, ...(more.awards ?? [])] }; });
    if (more.awards) d.skills = applyAwards(d.skills, more.awards);
    if (more.puzzles) d.puzzles = mergePuzzles(d.puzzles, more.puzzles);
    if (more.bag) d.bag = more.bag;
    // Older games count for less, so the number follows you as you improve.
    if (more.solo) d.solo = { loss: d.solo.loss * 0.9 + more.solo.loss, moves: d.solo.moves * 0.9 + more.solo.moves };
  }

  /** How strong you play before the game has shown you anything, or null while there is too little to go on. */
  get soloStrength(): number | null { return soloStrength({ moves: this.data.solo.moves, total: this.data.solo.loss }); }

  // ---- The calendar ----
  private option(entry: CalendarEntry): Option {
    const listing: CatalogueEvent = CATALOGUE[SPEC_ID[entry.event]], elo = this.me.ratings.classical, held = this.data.held;
    const eligible = entry.part === "finals" ? (held && !finished(held.state) ? { ok: true, reason: "You are in the semifinals", via: "qualification" as const } : { ok: false, reason: "Only the last four are left" }) : userEligible(entry.event, this.world);
    const sections = listing.sections ? sectionsFor(listing, elo).map((index) => ({ index, name: listing.sections![index]!.name, first: listing.sections![index]!.prizes[0]! })) : [];
    return { entry, name: EVENT_NAMES[entry.event], listing, eligible, sections, fee: listing.entryFee, days: listing.trainingDays, affordable: this.data.money >= listing.entryFee };
  }
  /** What you could enter this week. */
  options(): Option[] {
    const d = this.data;
    const busy = d.busyWeek === weekNumber(this.world), rapid = d.played.some((k) => k.startsWith(`world-rapid:${this.world.year}:`));
    if (d.phase !== "week" || (busy && !rapid)) return [];
    const all = eventsIn(this.world.year, this.world.week).filter((e) => !d.played.includes(e.key)).map((e) => this.option(e));
    // The semifinals are live: nothing else can be played that week.
    const finals = all.filter((o) => o.entry.part === "finals" && o.eligible.ok);
    if (finals.length) return finals;
    // After the World Rapid there is only time for the World Blitz.
    return busy ? all.filter((o) => o.entry.event === "world-blitz") : all;
  }
  /** The weeks ahead, without the club nights. */
  agenda(weeks = 16): Option[] {
    const now = weekNumber(this.world);
    return [...calendarFor(this.world.year), ...calendarFor(this.world.year + 1)].filter((e) => { const w = weekNumber(e); return w >= now && w < now + weeks && e.event !== "club-night"; }).map((e) => this.option(e));
  }
  decline(event: EventId) { decline(this.world, event); }
  enter(key: string, section?: number): void {
    const d = this.data, o = this.options().find((x) => x.entry.key === key);
    if (!o || !o.eligible.ok) throw new Error(o?.eligible.reason ?? "That event is not on this week");
    if (!o.affordable) throw new Error("You cannot afford the entry fee");
    const { entry, listing } = o, before = { elo: this.me.ratings.classical, rank: this.rank, best: d.bestElo };
    d.canReview = false; d.scouted = [];
    if (entry.part === "finals") { d.active = { ...d.held!, entry, daysLeft: Math.min(d.daysLeft, o.days) }; d.held = null; d.phase = "event"; d.daysLeft = 0; return; }
    const index = section ?? o.sections.at(-1)?.index ?? 0, name = listing.sections?.[index]?.name;
    if (listing.sections && !o.sections.some((s) => s.index === index)) throw new Error("You cannot enter that section");
    const ids = chooseField(entry.event, this.world, this.rng(), { user: true, ...(name ? { section: name } : {}), ...(entry.event === "national-championship" || entry.event === "state-championship" ? { country: this.me.country } : {}) });
    const field = entrants(this.world, entry.event, ids);
    d.money -= listing.entryFee;
    d.active = {
      entry, ...(name ? { section: name } : {}), sectionIndex: index, before, daysLeft: Math.min(d.daysLeft, o.days), start: Object.fromEntries(field.map((f) => [f.id, { ...f.ratings }])),
      state: createEvent(listing.sections ? sectionSpec(listing, index) : listing.spec, field, Math.floor(this.rng()() * 2 ** 32), { quick: d.person.quick }),
    };
    d.daysLeft = 0; d.phase = "event";
    this.settle();
  }
  /** Finishes the event if there is nothing left for you to do in it. */
  private settle(): EventSummary | null {
    const d = this.data, a = d.active!, turn = pending(a.state);
    // Speed Chess stops after the quarterfinals and goes on in February.
    if (a.entry.part === "opening") {
      if (turn?.kind === "game" && !/semi|final|third/i.test(turn.label.replace(/quarter-?finals?/i, ""))) return null;
      if (turn?.kind === "bid" && !/semi|final|third/i.test(turn.label.replace(/quarter-?finals?/i, ""))) return null;
      d.played.push(a.entry.key); d.phase = "week"; d.active = null; d.busyWeek = weekNumber(this.world); d.daysLeft = a.daysLeft;
      d.held = a;
      if (turn) { this.tell({ ...dateOf(this.world), kind: "you", players: [USER], text: "You are through to the Speed Chess semifinals, live in February" }); return null; }
      return this.finishEvent(a, true);
    }
    return finished(a.state) ? this.finishEvent(a) : null;
  }
  /** Prizes, ratings, norms and titles. `early`: out of the Speed Chess before its finals, which the world hears about in February. */
  private finishEvent(a: Active, early = false): EventSummary {
    const d = this.data, { state, entry } = a, { spec } = state, rows = table(state), log = gamesOf(state), me = this.me, team = spec.format === "teamSwiss";
    const mine = log.filter((g) => g.white === USER || g.black === USER), start = new Map(Object.entries(a.start).map(([id, r]) => [Number(id), r])), old = { ...me.ratings };
    const myTeam = team ? teams(state).findIndex((t) => t.members.some((m) => m.id === USER)) : -1;
    const row = rows.find((r) => r.id === (team ? myTeam : USER))!, listing: CatalogueEvent = CATALOGUE[SPEC_ID[entry.event]];
    const order = team ? rows.flatMap((r) => teams(state)[r.id]!.members.map((m) => m.id)) : rows.map((r) => r.id);
    const news: News[] = [];
    if (!early) news.push(...recordResult(this.world, entry.event, order, { ...(a.section ? { section: a.section } : {}), ...(/national-championship|state-/.test(entry.event) ? { country: me.country } : {}), start }));
    const prize = prizeMoney(state, listing.sections?.[a.sectionIndex]?.prizes ?? listing.prizes)[USER] ?? 0;
    d.money += prize;
    // Ratings: everything is worked out from the start of the event and applied at the end.
    const change: Record<Speed, number> = { classical: 0, rapid: 0, blitz: 0 };
    if (spec.rated) {
      for (const g of mine) { const them = g.white === USER ? g.black : g.white; change[g.speed] += careerK(d.reached2400) * ((g.white === USER ? g.score : 1 - g.score) - expectedScore(old[g.speed], start.get(them)![g.speed])); }
      applyRated(this.world.league, log, this.world.year, start);
      for (const s of SPEEDS) { change[s] = Math.round(change[s]); me.ratings = { ...me.ratings, [s]: Math.max(100, old[s] + change[s]) }; }
      noteGames(this.world, mine.filter((g) => g.speed === "classical").length);
      notePeak(this.world, USER, me.ratings.classical);
    }
    recordHeadToHead(this.world.league, mine);
    d.bestElo = Math.max(d.bestElo, me.ratings.classical);
    if (change.classical || mine.some((g) => g.speed === "classical")) d.earnedElo = Math.max(d.earnedElo, me.ratings.classical);
    if (d.bestElo >= 2400) d.reached2400 = true;
    const rounds = new Set(mine.filter((g) => g.kind === "main").map((g) => g.round)).size;
    d.skills = applyAwards(d.skills, eventAwards(rounds));
    const norm = me.title === "GM" ? null : normEarned(this.normEvent(a), this.normGames(a), me.country);
    if (norm) { d.norms.push(norm); news.push({ ...dateOf(this.world), kind: "you", players: [USER], text: `${me.name} makes ${norm.title === "IM" ? "an" : "a"} ${norm.title} norm in the ${spec.name}` }); }
    const titles = this.claimTitles();
    news.push(...milestones(me, a.before, this.rank, dateOf(this.world)));
    const perf = performance(state, USER), notes: string[] = [];
    if (prize) notes.push(`$${prize.toLocaleString("en-US")} in prize money`);
    for (const x of eventAwards(rounds)) notes.push(`${x.points} Stamina points for ${rounds >= 9 ? "a long event" : "going the distance"}`);
    const summary: EventSummary = {
      ...dateOf(this.world), event: entry.event, name: spec.name, place: row.rank, of: rows.length, score: team ? perf.score : row.score, games: team ? perf.games : row.games, performance: perf.performance, prize, change, norm, titles, winner: order[0]!, notes, state,
      top: rows.slice(0, 5).map((r) => ({ id: r.id, score: r.score, name: team ? r.team ?? teams(state)[r.id]!.country : this.person(r.id)?.name ?? "" })),
    };
    d.results = [summary, ...d.results.map(({ state: _, ...r }) => r)];
    this.tell(...news);
    if (!early) { if (!d.played.includes(entry.key)) d.played.push(entry.key); d.active = null; d.phase = "week"; }
    // The weeks of a long event have been used up; what is left of its rest days still counts.
    d.daysLeft = a.daysLeft; d.canReview = true;
    // Going out of the World Cup early gives you the rest of it back: two rounds are played a week.
    const weeks = entry.event === "world-cup" ? Math.min(entry.weeks, Math.max(1, Math.ceil(Math.max(0, ...mine.map((g) => g.round)) / 2))) : entry.weeks;
    for (let w = 1; w < weeks; w++) this.passWeek();
    d.busyWeek = weekNumber(this.world);
    return summary;
  }
  private claimTitles(): AnyTitle[] {
    const d = this.data, earned = titlesEarned(d.earnedElo, d.norms, this.me.title);
    for (const title of earned) {
      this.me.title = title;
      d.titles.push({ title, ...dateOf(this.world) });
      this.tell({ ...dateOf(this.world), kind: "you", players: [USER], text: `${this.me.name} becomes ${title === "NM" ? "a National Master" : title === "IM" ? "an International Master" : "a Grandmaster"}` });
    }
    return earned;
  }

  // ---- Norms ----
  private normEvent(a: Active): NormEvent {
    const { spec, field } = a.state, e = a.entry.event;
    return {
      name: spec.name, year: a.entry.year, classical: spec.norms && spec.speed === "classical", doubleRoundRobin: spec.format === "doubleRoundRobin", worldCup: e === "world-cup",
      foreignExempt: e === "national-championship" || e === "grand-swiss" || e === "olympiad" || (spec.format === "swiss" && this.foreigners(a) >= 20),
      qualifying: ["national-championship", "grand-swiss", "world-cup", "candidates", "olympiad"].includes(e) || (spec.format === "swiss" && bigSwiss(field.map((f) => f.elo))),
    };
  }
  /** FIDE exempts a Swiss with at least 20 rated foreigners from three countries, ten of them titled. */
  private foreigners(a: Active): number {
    const away = a.state.field.filter((f) => f.country !== this.me.country);
    return new Set(away.map((f) => f.country)).size >= 3 && away.filter((f) => ["GM", "IM"].includes(f.title)).length >= 10 ? away.length : 0;
  }
  private normOpponent(a: Active, id: number): NormOpponent { const f = a.state.field.find((x) => x.id === id)!; return { id, rating: a.start[id]!.classical, title: f.title, country: f.country }; }
  private normGames(a: Active): NormGame[] {
    return gamesOf(a.state).filter((g) => g.kind === "main" && g.speed === "classical" && (g.white === USER || g.black === USER)).map((g) => ({ ...this.normOpponent(a, g.white === USER ? g.black : g.white), score: (g.white === USER ? g.score : 1 - g.score) as Score }));
  }
  /** "GM norm: 1½ from your last 2 games", for the next norm you need, or null where there are none. */
  tracker(): string | null {
    const d = this.data, a = d.active;
    if (!a?.state.spec.norms || this.me.title === "GM") return null;
    const games = this.normGames(a), turn = pending(a.state), { spec, field } = a.state;
    const known = upcoming(a.state).map((u) => this.normOpponent(a, u.opponent));
    const total = spec.format === "swiss" || spec.format === "teamSwiss" ? spec.rounds! : spec.format === "roundRobin" ? field.length - 1 : spec.format === "doubleRoundRobin" ? 2 * (field.length - 1) : 0;
    if (!total) return null;
    // Later Swiss opponents are not known yet, so expect more like the ones so far.
    const next = !known.length && turn?.kind === "game" ? [this.normOpponent(a, turn.opponent)] : [], like = [...games, ...next].slice(-4);
    const remaining: NormOpponent[] = known.length ? known : Array.from({ length: Math.max(0, total - games.length) }, (_, i) => next[i] ?? { ...like[i % Math.max(1, like.length)]!, id: -1 - i });
    const title = this.me.title === "IM" || d.norms.filter((n) => n.title === "IM").length >= 3 ? "GM" : "IM";
    return normTracker({ event: this.normEvent(a), games, userCountry: this.me.country, title, remaining }).text;
  }

  // ---- Training ----
  get days() { return this.data.phase === "event" ? this.data.active?.daysLeft ?? 0 : this.data.phase === "week" ? this.data.daysLeft : 0; }
  /** Why an activity cannot be done today, or null. */
  blocked(activity: Activity, coach = false): string | null {
    if (this.days <= 0) return "No days left";
    if (coach && this.data.money < COACH_COST) return `A coach costs $${COACH_COST} a day`;
    if (effortOf(activity) && this.data.energy < TOO_TIRED) return "You are too tired. Rest first";
    if (activity === "drill" && this.data.puzzles.length < DRILL_NEEDS) return `Needs ${DRILL_NEEDS} positions you missed in your games`;
    if (activity === "review" && !this.data.canReview) return "Only just after an event";
    if (activity === "scout" && this.turn()?.kind !== "game") return "You have no opponent to scout yet";
    return null;
  }
  /** Uses up a day. For puzzles, `solved` lists the ones got right and `tried` everything attempted. */
  train(activity: Activity, r: { coach?: boolean; tried?: readonly Puzzle[]; solved?: readonly Puzzle[]; line?: { sans: readonly string[]; color: "w" | "b" }; done?: string } = {}): Award[] {
    const why = this.blocked(activity, r.coach);
    if (why) throw new Error(why);
    const d = this.data, solved = r.solved ?? [], out = trainingDay(activity, { solved: solved.map((p) => p.skill), coach: r.coach ?? false, age: this.age });
    d.skills = applyAwards(d.skills, out.awards);
    d.energy = addEnergy(d.energy, out.energy); d.money -= out.cost;
    const t = d.training ?? NO_TRAINING;
    d.training = { days: { ...t.days, [activity]: (t.days[activity] ?? 0) + 1 }, tried: t.tried + (activity === "puzzles" ? r.tried?.length ?? 0 : 0), solved: t.solved + (activity === "puzzles" ? solved.length : 0), coach: t.coach + out.cost };
    if (activity === "puzzles") for (const p of r.tried ?? []) d.puzzles = d.puzzles.map((q) => (q.id === p.id ? afterAttempt(q, solved.some((s) => s.id === p.id), this.today) : q));
    if (activity === "opening" && r.line) d.bag = learnLine(d.bag, r.line.sans, r.line.color, { elo: this.me.ratings.classical, speed: "classical", openings: d.skills.levels.Openings, halfMoves: 4 }).bag;
    if (activity === "scout") { const t = this.turn(); if (t?.kind === "game") d.scouted.push(t.opponent); }
    if (activity === "review") d.canReview = false;
    if (activity === "endgame" && r.done) d.solvedEndgames = [...new Set([...d.solvedEndgames, r.done])];
    if (activity === "famous" && r.done) d.playedFamous = [...new Set([...d.playedFamous, r.done])];
    if (d.phase === "event") d.active!.daysLeft--; else d.daysLeft--;
    d.dayOfWeek = Math.min(6, d.dayOfWeek + 1);
    return out.awards;
  }

  // ---- Time ----
  private passWeek(): void {
    const d = this.data, w = this.world, rng = this.rng(), mine = new Set(d.played);
    // If you are in the Speed Chess, its field is yours to finish.
    const finals = eventsIn(w.year, w.week).find((e) => e.part === "finals");
    if (finals && d.held) { mine.add(finals.key); if (!d.played.includes(finals.key)) this.finishHeld(finals); }
    const news = runWeek(w, simulated(rng), rng, mine);
    const next = nextWeek(w, rng);
    d.dayOfWeek = 0;
    d.energy = addEnergy(d.energy, weekEnergy(this.age));
    if (next.newMonth) d.soloHistory.push({ ...dateOf(w), elo: this.me.ratings.classical, solo: this.soloStrength, ovr: overall(d.skills.levels), rank: this.rank });
    if (next.newYear) d.played = d.played.filter((k) => Number(k.split(":")[1]) >= w.year - 1);
    this.tell(...news, ...next.news);
  }
  /** The end of a Speed Chess you were knocked out of in December. */
  private finishHeld(entry: CalendarEntry) {
    const d = this.data, a = d.held!;
    if (finished(a.state)) this.tell(...recordResult(this.world, "speed-chess", table(a.state).map((r) => r.id), { start: new Map(Object.entries(a.start).map(([id, r]) => [Number(id), r])) }));
    else this.world.speedField = null;
    d.played.push(entry.key); d.held = null;
  }
  /** Ends the week. */
  advance(): void {
    const d = this.data;
    if (d.phase !== "week") throw new Error("Finish what you are doing first");
    if (d.held && !finished(d.held.state) && this.options().some((o) => o.entry.part === "finals")) throw new Error("Your Speed Chess semifinal is this week");
    this.passWeek();
    d.daysLeft = 6; d.canReview = false;
  }

  // ---- The end, and what comes after ----
  /** After any season: whenever no event is being played. */
  retire(): CareerSummary {
    const d = this.data;
    if (d.phase !== "week") throw new Error("Finish what you are doing first");
    const { summary, hall } = retire(this.world, { start: d.began, startElo: d.startElo, peakElo: d.bestElo, titles: d.titles, games: d.games });
    d.summary = summary; d.hall = [...d.hall, hall]; d.phase = "retired"; d.held = null;
    return summary;
  }
  /** A new career in the same world. */
  successor(person: Person, seed: number): Career {
    if (this.data.phase !== "retired") throw new Error("Retire first");
    return Career.create(person, seed, { world: this.world, hall: this.data.hall });
  }
}

export interface Stage { readonly n: number; readonly name: string; readonly goal: string; /** The ratings it runs between, where it is a matter of rating. */ readonly from?: number; readonly to?: number }
const STAGES: readonly (readonly [number, string, string])[] = [
  [0, "Local", "Win a club night, then a section prize at the local open"], [1600, "State", "Contend for the state championship"], [2000, "National", "Reach 2200 and become a National Master"],
  [2200, "International", "Make your norms and become an International Master"], [2400, "Road to GM", "Make your norms and become a Grandmaster"], [2500, "Elite", "Reach Tata Steel, the Grand Swiss and the World Cup"], [2700, "Contender", "Play Norway Chess, Speed Chess and the Candidates"],
];
/** Where you are on the climb: a guide, not a lock. */
export function stageOf(c: Career): Stage {
  const { world } = c;
  if (world.champions.classical === USER) return { n: 9, name: "Legacy", goal: "Defend your title, win the triple crown and chase the records" };
  if (world.challenger === USER) return { n: 8, name: "The match", goal: "Beat the champion over 14 games" };
  const i = STAGES.findLastIndex(([elo]) => c.me.ratings.classical >= elo), [, name, goal] = STAGES[i]!;
  const to = STAGES[i + 1]?.[0];
  return { n: i + 1, name, goal, from: STAGES[i]![0], ...(to ? { to } : {}) };
}
export const skillOf = (c: Career, s: Skill) => c.data.skills.levels[s];
export { cycleYear, speedOf };
export type { Row };
