/**
 * Every event in the league, as settings. Prizes below first place, and all
 * prizes and fees of the majors, are this game's own choices.
 */
import type { ArmageddonRule, EventSpec, Stage, Tiebreak } from "./types";

export interface Section { readonly name: string; /** Players must be rated below this. */ readonly maxElo?: number; readonly minElo?: number; readonly fieldSize: number; readonly prizes: readonly number[]; /** Where most of the field is rated. */ readonly typical: readonly [number, number] }
export interface CatalogueEvent {
  readonly id: string; readonly name: string; readonly spec: EventSpec;
  readonly fieldSize: number; readonly typical: readonly [number, number];
  /** Opens only: hardest first. Each is its own event with its own prizes: see sectionSpec. */
  readonly sections?: readonly Section[];
  readonly entryFee: number;
  /** First place downwards. Events with sections keep theirs there. */
  readonly prizes: readonly number[];
  readonly weeks: number; readonly trainingDays: number;
  readonly minElo?: number;
  /** Who can enter when it is not simply a matter of rating. */
  readonly entry: "open" | "country" | "invitation" | "titled";
}

const match = (tc: string, games = 2): Stage => ({ kind: "match", games, tc }), sudden = (tc: string, games?: number): Stage => ({ kind: "suddenDeath", tc, ...(games && { games }) }), armageddon = (tc: string): Stage => ({ kind: "armageddon", tc });
/** 4 minutes for White, 2 seconds a move, and the lower bid takes Black. */
const BIDDING: ArmageddonRule = { whiteMs: 240_000, blackMs: 240_000, incrementMs: 2000, bidding: true };
const SWISS_TIES: readonly Tiebreak[] = ["buchholzCut1", "buchholz", "direct", "wins", "lots"], ROBIN_TIES: readonly Tiebreak[] = ["direct", "sonneborn", "wins", "blacks", "lots"];

type Base = Pick<EventSpec, "id" | "name" | "format" | "tc" | "speed"> & Partial<EventSpec>;
const spec = (s: Base): EventSpec => ({ scoring: "standard", tiebreaks: s.format === "swiss" ? SWISS_TIES : ROBIN_TIES, playoff: null, norms: false, rated: true, ...s });
const event = (s: Base, rest: Omit<CatalogueEvent, "id" | "name" | "spec">): CatalogueEvent => ({ id: s.id, name: s.name, spec: spec(s), ...rest });

const speedChess = { playoff: [match("1+1", 4), armageddon("5+1")], armageddon: { whiteMs: 300_000, blackMs: 300_000, incrementMs: 0, bidding: true, rebid: true } } as const;

export const CATALOGUE = {
  club: event({ id: "club", name: "Club night", format: "swiss", rounds: 4, tc: "15+10", speed: "rapid" },
    { fieldSize: 24, typical: [800, 1600], entryFee: 0, prizes: [50, 25, 15], weeks: 1, trainingDays: 5, entry: "open" }),
  local: event({ id: "local", name: "Local open", format: "swiss", rounds: 5, tc: "60+30", speed: "classical" },
    { fieldSize: 100, typical: [1000, 2000], entryFee: 40, prizes: [], weeks: 1, trainingDays: 4, entry: "open", sections: [
      { name: "Open", fieldSize: 32, typical: [1600, 2100], prizes: [400, 200, 100, 60] }, { name: "Under 1800", maxElo: 1800, fieldSize: 34, typical: [1400, 1800], prizes: [200, 100, 50] }, { name: "Under 1400", maxElo: 1400, fieldSize: 34, typical: [1000, 1400], prizes: [200, 100, 50] }] }),
  state: event({ id: "state", name: "State championship", format: "swiss", rounds: 7, tc: "90+30", speed: "classical" },
    { fieldSize: 90, typical: [1200, 2300], entryFee: 60, prizes: [], weeks: 1, trainingDays: 4, entry: "country", sections: [
      { name: "Championship", fieldSize: 40, typical: [1600, 2300], prizes: [1000, 500, 300, 200, 100] }, { name: "Under 1600", maxElo: 1600, fieldSize: 50, typical: [1200, 1600], prizes: [300, 150, 75] }] }),
  national: event({ id: "national", name: "National open", format: "swiss", rounds: 9, tc: "worldcup", speed: "classical", norms: true },
    { fieldSize: 400, typical: [1400, 2600], entryFee: 120, prizes: [], weeks: 2, trainingDays: 2, entry: "open", sections: [
      { name: "Open", minElo: 2000, fieldSize: 100, typical: [2100, 2600], prizes: [4000, 2500, 1500, 1000, 800, 600, 500, 400, 300, 200] }, { name: "Under 2200", maxElo: 2200, fieldSize: 100, typical: [1900, 2200], prizes: [1500, 800, 500, 300, 200] },
      { name: "Under 2000", maxElo: 2000, fieldSize: 100, typical: [1700, 2000], prizes: [1500, 800, 500, 300, 200] }, { name: "Under 1800", maxElo: 1800, fieldSize: 100, typical: [1400, 1800], prizes: [1500, 800, 500, 300, 200] }] }),
  international: event({ id: "international", name: "International open", format: "swiss", rounds: 9, tc: "worldcup", speed: "classical", norms: true },
    { fieldSize: 200, typical: [2000, 2700], minElo: 2000, entryFee: 250, prizes: [10_000, 7000, 5000, 3500, 2500, 2000, 1500, 1200, 1000, 800, 600, 500, 400, 300, 200], weeks: 2, trainingDays: 2, entry: "open" }),
  imNorm: event({ id: "imNorm", name: "IM norm invitational", format: "roundRobin", tc: "90+30", speed: "classical", norms: true },
    { fieldSize: 10, typical: [2200, 2450], minElo: 2200, entryFee: 400, prizes: [1500, 800, 400], weeks: 2, trainingDays: 2, entry: "open" }),
  gmNorm: event({ id: "gmNorm", name: "GM norm invitational", format: "roundRobin", tc: "90+30", speed: "classical", norms: true },
    { fieldSize: 10, typical: [2350, 2600], minElo: 2350, entryFee: 500, prizes: [2500, 1500, 800], weeks: 2, trainingDays: 2, entry: "open" }),
  nationalChampionship: event({ id: "nationalChampionship", name: "National championship", format: "roundRobin", tc: "worldcup", speed: "classical", norms: true, tiebreaks: ["sonneborn", "direct", "wins", "blacks", "lots"], playoff: [match("15+10"), match("3+2"), armageddon("3+2")], armageddon: BIDDING },
    { fieldSize: 12, typical: [2300, 2750], entryFee: 0, prizes: [15_000, 10_000, 7000, 5000, 4000, 3000, 2500, 2000, 1500, 1200, 1000, 800], weeks: 2, trainingDays: 2, entry: "invitation" }),
  tataMasters: event({ id: "tataMasters", name: "Tata Steel Masters", format: "roundRobin", tc: "wc", speed: "classical", norms: true, tiebreaks: ["sonneborn", "direct", "wins", "blacks", "lots"], playoff: [match("3+2"), sudden("3+2")] },
    { fieldSize: 14, typical: [2680, 2800], entryFee: 0, prizes: [40_000, 25_000, 15_000, 10_000, 8000, 7000, 6000, 5000, 4000, 3500, 3000, 2500, 2000, 1500], weeks: 3, trainingDays: 3, entry: "invitation" }),
  tataChallengers: event({ id: "tataChallengers", name: "Tata Steel Challengers", format: "roundRobin", tc: "wc", speed: "classical", norms: true, tiebreaks: ["direct", "sonneborn", "blacks", "lots"] },
    { fieldSize: 14, typical: [2550, 2680], entryFee: 0, prizes: [10_000, 6000, 4000, 3000, 2500, 2000, 1500, 1200, 1000, 900, 800, 700, 600, 500], weeks: 3, trainingDays: 3, entry: "invitation" }),
  norway: event({ id: "norway", name: "Norway Chess", format: "doubleRoundRobin", tc: "norway", speed: "classical", norms: true, scoring: "norway", prelude: { tc: "3+2" }, tiebreaks: ["sonneborn", "direct", "wins", "lots"], drawFrom: 30,
    playoff: [match("3+2"), armageddon("10+5")], armageddon: { whiteMs: 600_000, blackMs: 420_000, incrementMs: 0, bidding: false } },
    { fieldSize: 6, typical: [2740, 2800], entryFee: 0, prizes: [70_000, 40_000, 25_000, 17_000, 15_000, 13_000], weeks: 2, trainingDays: 2, entry: "invitation" }),
  grandSwiss: event({ id: "grandSwiss", name: "Grand Swiss", format: "swiss", rounds: 11, tc: "grandswiss", speed: "classical", norms: true, tiebreaks: ["aroCut1", "buchholzCut1", "direct", "lots"] },
    { fieldSize: 116, typical: [2550, 2800], entryFee: 0, prizes: [90_000, 65_000, 45_000, 35_000, 30_000, 25_000, 20_000, 16_000, 13_000, 11_000, 10_000, 9000, 8000, 7000, 6000, 5000, 4000, 3000, 2500, 2000], weeks: 2, trainingDays: 2, entry: "invitation" }),
  worldCup: event({ id: "worldCup", name: "World Cup", format: "knockout", games: 2, byes: 50, thirdPlace: true, tc: "worldcup", speed: "classical", norms: true, tiebreaks: [], playoff: [match("15+10"), match("10+10"), match("5+3"), match("3+2"), armageddon("3+2")], armageddon: BIDDING },
    { fieldSize: 206, typical: [2400, 2800], entryFee: 0, weeks: 4, trainingDays: 4, entry: "invitation",
      // By the round a player goes out in: 1, 2, 3 and 4, 5-8, 9-16, 17-32, 33-64, 65-128, 129-206.
      prizes: [120_000, 85_000, 60_000, 50_000, ...Array<number>(4).fill(35_000), ...Array<number>(8).fill(25_000), ...Array<number>(16).fill(17_000), ...Array<number>(32).fill(11_000), ...Array<number>(64).fill(7000), ...Array<number>(78).fill(3500)] }),
  candidates: event({ id: "candidates", name: "Candidates", format: "doubleRoundRobin", tc: "wc", speed: "classical", norms: true, tiebreaks: ["sonneborn", "wins", "direct", "lots"], armageddon: BIDDING,
    playoff: [match("15+10"), match("3+2"), sudden("3+2", 2), armageddon("3+2")], playoffMany: { from: 7, stages: [match("10+5"), match("3+2"), sudden("3+2", 2), armageddon("3+2")] } },
    { fieldSize: 8, typical: [2720, 2800], entryFee: 0, prizes: [70_000, 50_000, 35_000, 25_000, 20_000, 16_000, 13_000, 10_000], weeks: 3, trainingDays: 3, entry: "invitation" }),
  worldChampionship: event({ id: "worldChampionship", name: "World Championship", format: "match", games: 14, tc: "wc", speed: "classical", norms: true, tiebreaks: [], drawFrom: 40, playoff: [match("15+10", 4), match("10+5"), match("3+2"), sudden("3+2")] },
    { fieldSize: 2, typical: [2750, 2800], entryFee: 0, prizes: [1_300_000, 1_000_000], weeks: 3, trainingDays: 3, entry: "invitation" }),
  worldRapid: event({ id: "worldRapid", name: "World Rapid Championship", format: "swiss", rounds: 13, tc: "15+10", speed: "rapid", tiebreaks: ["buchholzCut1", "buchholz", "aroCut1", "direct", "lots"], playoff: [match("3+2"), armageddon("3+2")], armageddon: BIDDING },
    { fieldSize: 230, typical: [2450, 2800], minElo: 2550, entryFee: 0, prizes: [70_000, 50_000, 40_000, 30_000, 22_000, 17_000, 14_000, 12_000, 10_000, 9000, 8000, 7000, 6000, 5000, 4000, 3000, 2500, 2000, 1500, 1000], weeks: 1, trainingDays: 0, entry: "invitation" }),
  worldBlitz: event({ id: "worldBlitz", name: "World Blitz Championship", format: "swiss", rounds: 19, tc: "3+2", speed: "blitz", tiebreaks: ["buchholzCut1", "buchholz", "aroCut1", "direct", "lots"], finals: { players: 4, games: 4 }, playoff: [armageddon("3+2")], armageddon: BIDDING },
    { fieldSize: 230, typical: [2450, 2800], minElo: 2550, entryFee: 0, prizes: [70_000, 50_000, 35_000, 35_000, 22_000, 17_000, 14_000, 12_000, 10_000, 9000, 8000, 7000, 6000, 5000, 4000, 3000, 2500, 2000, 1500, 1000], weeks: 1, trainingDays: 0, entry: "invitation" }),
  speedChess: event({ id: "speedChess", name: "Speed Chess Championship", format: "timedKnockout", thirdPlace: true, tc: "5+1", speed: "blitz", rated: false, tiebreaks: [], ...speedChess,
    segments: [{ tc: "5+1", minutes: 75, lateMinutes: 90, gameMinutes: 8 }, { tc: "3+1", minutes: 50, lateMinutes: 60, gameMinutes: 5.5 }, { tc: "1+1", minutes: 25, lateMinutes: 30, gameMinutes: 2.75 }] },
    { fieldSize: 16, typical: [2600, 2800], entryFee: 0, prizes: [40_000, 25_000, 15_000, 12_000, ...Array<number>(4).fill(8000), ...Array<number>(8).fill(4000)], weeks: 0, trainingDays: 5, entry: "invitation" }),
  speedQualifier: event({ id: "speedQualifier", name: "Speed Chess qualifier", format: "swiss", rounds: 11, tc: "3+1", speed: "blitz", rated: false },
    { fieldSize: 200, typical: [2200, 2800], entryFee: 0, prizes: [], weeks: 0, trainingDays: 5, entry: "titled" }),
  olympiad: event({ id: "olympiad", name: "Olympiad", format: "teamSwiss", rounds: 11, tc: "worldcup", speed: "classical", norms: true, tiebreaks: [] },
    { fieldSize: 130, typical: [2000, 2800], entryFee: 0, prizes: [], weeks: 2, trainingDays: 2, entry: "invitation" }),
} as const satisfies Record<string, CatalogueEvent>;
export type EventId = keyof typeof CATALOGUE;
export const EVENTS: readonly CatalogueEvent[] = Object.values(CATALOGUE);
export const eventById = (id: string): CatalogueEvent | undefined => EVENTS.find((e) => e.id === id);

/** One section's own event. Only the top section can give norms. */
export function sectionSpec(e: CatalogueEvent, section: number): EventSpec {
  const s = e.sections?.[section];
  return s ? { ...e.spec, name: `${e.name}: ${s.name}`, norms: e.spec.norms && section === 0 } : e.spec;
}
/** The sections a player may enter: the one for their rating, or one higher if its minimum allows. */
export function sectionsFor(e: CatalogueEvent, elo: number): number[] {
  const s = e.sections ?? [], own = s.findLastIndex((x) => elo < (x.maxElo ?? Infinity));
  return [own - 1, own].filter((i) => i >= 0 && elo >= (s[i]!.minElo ?? 0));
}
