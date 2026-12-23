import { describe, expect, it } from "vitest";
import { createRng, type Rng } from "../chess/rng";
import { simulateArmageddon } from "../game/simulate";
import { bracket, berger, boardMedals, captain, createEvent, crosstable, finished, games, pairings, pending, preludeTable, prizeMoney, roundView, simulateEvent, submit, table, teamMatches, teams, upcoming, winner, type EventState } from "./event";
import { CATALOGUE, EVENTS, sectionsFor } from "./catalogue";
import { USER, type Entrant, type EventSpec, type UserAction, type UserTurn } from "./types";

const COUNTRIES = Array.from({ length: 26 }, (_, i) => `Country ${i}`);
const person = (id: number, elo: number): Entrant => ({ id, name: `P${id}`, country: COUNTRIES[id % 26]!, title: "GM", elo, ratings: { classical: elo, rapid: elo, blitz: elo } });
/** n players, evenly spread; the user, if playing, takes a place in the middle. */
const field = (n: number, user = true, top = 2750, bottom = 2550) => Array.from({ length: n }, (_, i) => person(user && i === n >> 1 ? USER : i + 1, Math.round(top - ((top - bottom) * i) / n)));
const act = (turn: UserTurn, rng: Rng, score?: 0 | 0.5 | 1): UserAction => turn.kind === "bid" ? { kind: "bid", ms: Math.round(turn.maxMs * (0.5 + rng() / 2)) } : turn.kind === "number" ? { kind: "number", number: turn.free[Math.floor(rng() * turn.free.length)]! }
  : { kind: "game", score: score ?? ([0, 0.5, 1] as const)[Math.floor(rng() * 3)]!, ...(turn.match && { usedMs: 60_000 + rng() * 400_000 }) };
function drive(state: EventState, rng: Rng, choose: (t: UserTurn, s: EventState) => UserAction = (t) => act(t, rng), each?: (t: UserTurn, s: EventState) => void): EventState {
  for (let n = 0, t = pending(state); t; t = pending(state)) { if (++n > 3000) throw new Error("Never ends"); each?.(t, state); state = submit(state, choose(t, state)); }
  return state;
}
const draws = (rng: Rng) => (t: UserTurn) => act(t, rng, 0.5);
const noRematch = (s: EventState) => { const met = games(s).filter((g) => g.kind === "main").map((g) => [g.white, g.black].sort((a, b) => a - b).join()); expect(new Set(met).size).toBe(met.length); };

describe("every event", () => {
  for (const e of EVENTS) it(`${e.name}: with the user, saved and loaded at every turn, and replayed`, () => {
    for (let seed = 1; seed <= 3; seed++) {
      const f = field(e.fieldSize), rng = createRng(seed);
      let kept = createEvent(e.spec, f, seed, { quick: seed === 2 }), loaded = kept;
      for (let t = pending(kept); t; t = pending(kept)) {
        const a = act(t, rng);
        if (rng() < 0.15) { loaded = JSON.parse(JSON.stringify(loaded)) as EventState; expect(pending(loaded)).toEqual(t); expect(roundView(loaded, 0.5)).toEqual(roundView(kept, 0.5)); expect(table(loaded)).toEqual(table(kept)); }
        kept = submit(kept, a); loaded = submit(loaded, a);
      }
      const fresh = JSON.parse(JSON.stringify(kept)) as EventState;
      expect(games(fresh)).toEqual(games(kept)); expect(table(loaded)).toEqual(table(kept)); expect(bracket(fresh)).toEqual(bracket(kept)); expect(crosstable(fresh)).toEqual(crosstable(kept));
      expect(finished(kept)).toBe(true);
      expect(winner(kept)).toBe(table(kept)[0]!.id);
      if (e.spec.format === "swiss") { noRematch(kept); expect(games(kept).filter((g) => g.kind === "main")).toHaveLength((e.spec.rounds! * e.fieldSize) / 2); }
      const paid = Object.values(prizeMoney(kept, e.prizes)).reduce((a, b) => a + b, 0), listed = e.prizes.reduce((a, b) => a + b, 0);
      expect(paid).toBeLessThanOrEqual(listed); expect(paid).toBeGreaterThan(listed * 0.99 - 20);
    }
  });
  it("going back to an earlier state does not disturb it", () => {
    const first = createEvent(CATALOGUE.club.spec, field(24), 5), won = submit(first, { kind: "game", score: 1 }), lost = submit(first, { kind: "game", score: 0 });
    expect(pending(first)).toMatchObject({ round: 1 });
    expect(table(won).find((r) => r.id === USER)!.score).toBe(1); expect(table(lost).find((r) => r.id === USER)!.score).toBe(0);
  });
  it("refuses the wrong kind of action, and anything after the end", () => {
    const s = createEvent(CATALOGUE.club.spec, field(24), 5);
    expect(() => submit(s, { kind: "bid", ms: 5 })).toThrow(); expect(() => submit(drive(s, createRng(1)), { kind: "game", score: 1 })).toThrow();
  });
});

describe("round robin", () => {
  it("matches the published Berger table for 8", () => {
    expect(berger(8).slice(0, 3)).toEqual([[[1, 8], [2, 7], [3, 6], [4, 5]], [[8, 5], [6, 4], [7, 3], [1, 2]], [[2, 8], [3, 1], [4, 7], [5, 6]]]);
  });
  it("gives 14 players 13 rounds, everyone meeting once", () => {
    const s = simulateEvent(CATALOGUE.tataMasters.spec, field(14, false), 3), main = games(s).filter((g) => g.kind === "main");
    expect(new Set(main.map((g) => g.round)).size).toBe(13); expect(main).toHaveLength(91); noRematch(s);
    for (const p of s.field) { const w = main.filter((g) => g.white === p.id).length; expect([6, 7]).toContain(w); }
  });
  it("repeats with colours reversed in a double", () => {
    const main = games(simulateEvent(CATALOGUE.candidates.spec, field(8, false), 3)).filter((g) => g.kind === "main");
    expect(main).toHaveLength(56); expect(new Set(main.map((g) => `${g.white}-${g.black}`)).size).toBe(56);
    for (const g of main.filter((x) => x.round <= 7)) expect(main.some((x) => x.round === g.round + 7 && x.white === g.black && x.black === g.white)).toBe(true);
  });
  it("previews every opponent to come, and they turn up as promised", () => {
    let s = createEvent(CATALOGUE.imNorm.spec, field(10), 8); const plan = upcoming(s);
    expect(plan).toHaveLength(9); expect(new Set(plan.map((p) => p.opponent)).size).toBe(9);
    for (const p of plan) { expect(pending(s)).toMatchObject(p); s = submit(s, { kind: "game", score: 0.5 }); }
    expect(upcoming(s)).toEqual([]);
  });
});

describe("rounds", () => {
  it("lets other games finish while the user plays, and keeps them off the table until then", () => {
    let s = createEvent(CATALOGUE.club.spec, field(24), 2);
    expect(table(s).every((r) => r.score === 0)).toBe(true); expect(games(s)).toHaveLength(0); expect(pairings(s).pairs).toHaveLength(12);
    const done = [0, 0.3, 0.6, 1].map((f) => roundView(s, f).filter((g) => g.score !== null).length);
    expect(done[0]).toBe(0); expect(done[3]).toBe(11); expect([...done].sort((a, b) => a - b)).toEqual(done); expect(done[2]).toBeGreaterThan(0); expect(done[2]).toBeLessThan(11);
    const early = roundView(s, 1); s = submit(s, { kind: "game", score: 1 });
    expect(games(s)).toHaveLength(12); for (const g of early) expect(games(s).some((x) => x.white === g.white && x.black === g.black && x.score === g.score)).toBe(true);
  });
  it("gives byes only to odd fields, and marks them", () => {
    const s = simulateEvent(CATALOGUE.club.spec, field(23, false), 2);
    expect(crosstable(s).flatMap((r) => r.rounds).filter((c) => c === "bye")).toHaveLength(4);
  });
});

describe("knockouts", () => {
  it("206 players leave one winner after 8 rounds", () => {
    const f = field(206, false, 2800, 2400), s = simulateEvent(CATALOGUE.worldCup.spec, f, 4), b = bracket(s), seed = (id: number) => f.findIndex((e) => e.id === id) + 1;
    expect(b).toHaveLength(8); expect(b[0]!.matches.filter((m) => m.b === null)).toHaveLength(50);
    const first = b[0]!.matches.filter((m) => m.b !== null).map((m) => [seed(m.a), seed(m.b!)]);
    expect(first).toHaveLength(78); expect(first[0]).toEqual([51, 206]); expect(first[1]).toEqual([52, 205]); expect(first[77]).toEqual([128, 129]);
    expect(b.map((r) => r.matches.length)).toEqual([128, 64, 32, 16, 8, 4, 2, 2]);
    // Seed 1 meets whoever came through 128 v 129, and 50 meets whoever took 79's place.
    expect(b[1]!.matches[0]!.a).toBe(f[0]!.id); expect([128, 129]).toContain(seed(b[1]!.matches[0]!.b!)); expect([79, 178]).toContain(seed(b[1]!.matches[49]!.b!));
    expect(table(s).slice(0, 9).map((r) => r.rank)).toEqual([1, 2, 3, 4, 5, 5, 5, 5, 9]);
    expect(b[7]!.matches.map((m) => m.third)).toEqual([false, true]);
  });
  it("a user who draws everything plays two classical games, eight faster ones, then bids", () => {
    const seen: string[] = [], s = createEvent(CATALOGUE.worldCup.spec, field(206), 4);
    let st = s; for (let t = pending(st)!; t.kind === "game" && !t.armageddon; t = pending(st)!) { seen.push(t.tc); st = submit(st, { kind: "game", score: 0.5 }); }
    expect(seen).toEqual(["worldcup", "worldcup", "15+10", "15+10", "10+10", "10+10", "5+3", "5+3", "3+2", "3+2"]);
    expect(pending(st)).toMatchObject({ kind: "bid", maxMs: 240_000 });
  });
  it("tells the user when only a win, or only a draw, will do", () => {
    const s = createEvent(CATALOGUE.worldCup.spec, field(206), 4), t = (x: EventState) => { const p = pending(x); return p?.kind === "game" ? [p.mustWin ?? false, p.mustDraw ?? false] : null; };
    expect(t(s)).toEqual([false, false]); expect(t(submit(s, { kind: "game", score: 0 }))).toEqual([true, false]); expect(t(submit(s, { kind: "game", score: 1 }))).toEqual([false, true]);
  });
});

describe("armageddon", () => {
  const cup = (spec: EventSpec) => { let s = createEvent(spec, field(spec.format === "knockout" ? 206 : 16), 4); for (let t = pending(s)!; t.kind === "game"; t = pending(s)!) s = submit(s, { kind: "game", score: 0.5, usedMs: 2_000_000 }); return s; };
  const game = (s: EventState) => { const t = pending(s); return t?.kind === "game" ? t : null; };
  it("gives Black, and the time bid, to the lower bidder", () => {
    const s = cup(CATALOGUE.worldCup.spec), low = game(submit(s, { kind: "bid", ms: 100_000 }))!, high = game(submit(s, { kind: "bid", ms: 240_000 }))!;
    expect(low.color).toBe("b"); expect(low.armageddon).toMatchObject({ whiteMs: 240_000, blackMs: 100_000, incrementMs: 2000 });
    expect(high.color).toBe("w"); const theirs = high.armageddon!.bids!.theirs;
    expect(high.armageddon!.blackMs).toBe(theirs); expect(theirs).toBeGreaterThanOrEqual(144_000); expect(theirs).toBeLessThanOrEqual(204_000);
    // A draw wins for Black: the user goes through with one, and out with the other.
    expect(pending(submit(submit(s, { kind: "bid", ms: 100_000 }), { kind: "game", score: 0.5 }))).toMatchObject({ round: 3 - Number(low.round === 1) });
    expect(pending(submit(submit(s, { kind: "bid", ms: 240_000 }), { kind: "game", score: 0.5 }))).toBeNull();
  });
  it("draws lots after equal bids, but bids again in Speed Chess", () => {
    const s = cup(CATALOGUE.worldCup.spec), same = game(submit(s, { kind: "bid", ms: 240_000 }))!.armageddon!.bids!.theirs;
    expect(game(submit(s, { kind: "bid", ms: same }))!.armageddon).toMatchObject({ blackMs: same, bids: { mine: same, theirs: same } });
    const f = cup(CATALOGUE.speedChess.spec), equal = game(submit(f, { kind: "bid", ms: 300_000 }))!.armageddon!.bids!.theirs;
    expect(pending(f)).toMatchObject({ maxMs: 300_000 }); expect(pending(submit(f, { kind: "bid", ms: equal }))).toMatchObject({ kind: "bid", again: true });
  });
  it("is close to fair when simulated at typical bids", () => {
    const rng = createRng(3); let white = 0; for (let i = 0; i < 20_000; i++) if (simulateArmageddon(2700, 2700, 240_000, 174_000, rng) === 1) white++;
    expect(white / 20_000).toBeGreaterThan(0.38); expect(white / 20_000).toBeLessThan(0.52);
  });
});

describe("playoffs", () => {
  /** An event with no rounds, so everyone is tied for first and the playoff begins at once. */
  const allTied = (spec: EventSpec, n: number, seed = 1) => createEvent({ ...spec, format: "swiss", rounds: 0, tiebreaks: ["lots"], prelude: undefined }, field(n), seed);
  const run = (s: EventState, score: 0.5 | 1) => { const seen: string[] = []; for (let t = pending(s); t; t = pending(s)) { seen.push(t.kind !== "game" ? t.kind : t.armageddon ? "armageddon" : `${t.tc}${t.label.includes("sudden") ? "!" : ""}`); s = submit(s, act(t, createRng(1), score)); } return { s, seen }; };
  it("Candidates: two tied play two 15+10 games, then 3+2, sudden death and armageddon", () => {
    expect(run(allTied(CATALOGUE.candidates.spec, 2), 0.5).seen).toEqual(["15+10", "15+10", "3+2", "3+2", "3+2!", "3+2!", "bid", "armageddon"]);
  });
  it("Candidates: three to six tied play a 15+10 round robin, seven or eight one at 10+5, and winning it wins the event", () => {
    for (let n = 3; n <= 8; n++) { const { s, seen } = run(allTied(CATALOGUE.candidates.spec, n), 1); expect(seen).toEqual(Array(n - 1).fill(n < 7 ? "15+10" : "10+5")); expect(winner(s)).toBe(USER); }
  });
  it("every ladder ends with one winner however many tie and whatever the user does", () => {
    for (const e of EVENTS.filter((x) => x.spec.playoff && !x.spec.finals && ["swiss", "roundRobin", "doubleRoundRobin"].includes(x.spec.format))) for (let n = 2; n <= 9; n++) for (let seed = 1; seed <= 20; seed++) {
      const s = drive(allTied(e.spec, n, seed), createRng(seed), seed % 2 ? draws(createRng(seed)) : undefined);
      expect(table(s).map((r) => r.rank)).toEqual(Array.from({ length: n }, (_, i) => i + 1)); expect(new Set(table(s).map((r) => r.id)).size).toBe(n);
    }
  });
  it("a 7-7 title match goes 4 at 15+10, 2 at 10+5, 2 at 3+2, then single games until a win", () => {
    let s = createEvent(CATALOGUE.worldChampionship.spec, field(2), 1); const seen: string[] = [];
    for (let i = 0; i < 27; i++) { const t = pending(s)!; seen.push((t as { tc: string }).tc); if (i < 14) expect(t).toMatchObject({ drawFrom: 40, round: i + 1 }); s = submit(s, { kind: "game", score: 0.5 }); }
    expect(seen).toEqual([...Array(14).fill("wc"), ...Array(4).fill("15+10"), ...Array(2).fill("10+5"), ...Array(7).fill("3+2")]);
    s = submit(s, { kind: "game", score: 1 }); expect(winner(s)).toBe(USER);
  });
  it("a title match stops at 7½", () => { let s = createEvent(CATALOGUE.worldChampionship.spec, field(2), 1), n = 0; while (pending(s)) { s = submit(s, { kind: "game", score: 1 }); n++; } expect(n).toBe(8); });
  it("World Blitz: the top four play 4-game matches", () => {
    const s = simulateEvent(CATALOGUE.worldBlitz.spec, field(230, false), 6), b = bracket(s);
    expect(b.map((r) => r.matches.length)).toEqual([2, 1]); expect(table(s).slice(0, 4).map((r) => r.rank)).toEqual([1, 2, 3, 4]);
    expect([b[1]!.matches[0]!.a, b[1]!.matches[0]!.b]).toContain(winner(s)); expect(games(s).filter((g) => g.kind === "main")).toHaveLength(19 * 115);
  });
});

it("Norway Chess: blitz, number choice, then armageddon with the same colours after every draw", () => {
  const rng = createRng(2); let s = createEvent(CATALOGUE.norway.spec, field(6), 2);
  for (let i = 0; i < 5; i++) { expect(pending(s)).toMatchObject({ kind: "game", tc: "3+2" }); s = submit(s, { kind: "game", score: 1 }); }
  expect(preludeTable(s)[0]).toMatchObject({ id: USER, score: 5 }); expect(pending(s)).toEqual({ kind: "number", free: [1, 2, 3, 4, 5, 6], label: "Choose your starting number" });
  s = submit(s, { kind: "number", number: 6 });
  expect(pending(s)).toMatchObject({ tc: "norway", color: "b", drawFrom: 30 });
  s = submit(s, { kind: "game", score: 0.5 });
  expect(pending(s)).toMatchObject({ color: "b", round: 1, armageddon: { whiteMs: 600_000, blackMs: 420_000 } });
  s = submit(s, { kind: "game", score: 0.5 });
  expect(table(s).find((r) => r.id === USER)!.score).toBe(1.5);
  s = drive(s, rng, draws(rng));
  const main = games(s).filter((g) => g.kind === "main"), after = games(s).filter((g) => g.armageddon && g.round <= 10);
  expect(main).toHaveLength(30); expect(after.map((g) => `${g.round}:${g.white}-${g.black}`).sort()).toEqual(main.filter((g) => g.score === 0.5).map((g) => `${g.round}:${g.white}-${g.black}`).sort());
});

describe("Speed Chess", () => {
  it("counts the clock time used: a game started in time counts, and the colours carry on", () => {
    let s = createEvent(CATALOGUE.speedChess.spec, field(16), 3); const seen: [string, string][] = [];
    // Ten minutes a game: 75 minutes fit eight 5+1 games, the last starting with 5 left. Then 50 fit five, and 25 fit three.
    while (true) { const t = pending(s); if (t?.kind !== "game" || t.round > 1 || !t.match) break; seen.push([t.tc, t.color]); s = submit(s, { kind: "game", score: seen.length % 2 ? 1 : 0, usedMs: 600_000 }); }
    expect(seen.map((x) => x[0])).toEqual([...Array(8).fill("5+1"), ...Array(5).fill("3+1"), ...Array(3).fill("1+1")]);
    for (let i = 1; i < seen.length; i++) expect(seen[i]![1]).not.toBe(seen[i - 1]![1]);
    expect(pending(s)).toMatchObject({ tc: "1+1", playoff: true });
  });
  it("starts the higher seed with White and quarters the segments in quick careers", () => {
    const f = field(16), s = createEvent(CATALOGUE.speedChess.spec, f, 3, { quick: true }), t = pending(s)!;
    expect(t).toMatchObject({ color: "b", tc: "5+1", match: { remainingMs: 75 * 15_000 } });
  });
  it("plays about 30 games a match when simulated", () => {
    const g = games(simulateEvent(CATALOGUE.speedChess.spec, field(16, false), 3)).filter((x) => x.kind === "main" && x.round === 1).length / 8;
    expect(g).toBeGreaterThan(25); expect(g).toBeLessThan(34);
  });
});

describe("Olympiad", () => {
  it("adds up teams, and the captain's hint matches the match", () => {
    for (let seed = 1; seed <= 6; seed++) {
      const rng = createRng(seed); let hints = 0;
      const s = drive(createEvent(CATALOGUE.olympiad.spec, field(130), seed), rng, undefined, (t, x) => {
        expect(roundView(x, 0)).toHaveLength(51);
        const c = captain(x, 1)!; if (t.kind !== "game") return;
        const after = (v: number) => Math.sign(c.score + v - 2);
        expect(c.need).toBe(after(1) > after(0.5) ? "win" : after(0.5) > after(0) ? "draw" : null); if (c.need) hints++;
      });
      expect(hints).toBeGreaterThan(0); expect(teams(s)).toHaveLength(26);
      const m = teamMatches(s), rows = table(s); expect(m).toHaveLength(143); expect(new Set(m.map((x) => [x.white, x.black].sort((a, b) => a - b).join())).size).toBe(143);
      expect(rows.reduce((a, r) => a + r.score, 0)).toBe(286); expect(rows.reduce((a, r) => a + r.tiebreaks[0]!, 0)).toBe(572);
      expect(games(s)).toHaveLength(572); expect(boardMedals(s)).toHaveLength(5); expect(boardMedals(s)[0]).toHaveLength(3);
      for (const r of rows) expect(teams(s)[r.id]!.country).toBe(r.team);
    }
  });
});

it("Olympiad: a user who is the reserve plays some rounds and never sits out for a teammate", () => {
  const f = field(130).filter((e) => e.id !== USER), home = f.filter((e) => e.country === COUNTRIES[0]).slice(0, 4), away = f.filter((e) => e.country !== COUNTRIES[0]);
  const s = drive(createEvent(CATALOGUE.olympiad.spec, [...home, ...away, person(USER, 2000)], 3), createRng(3)), played = games(s).filter((g) => g.white === USER || g.black === USER);
  expect(played.length).toBeGreaterThan(1); expect(played.length).toBeLessThan(11); expect(played.every((g) => g.board === 4)).toBe(true);
});

it("offers the section for your rating and the one above", () => {
  const n = CATALOGUE.national; expect(sectionsFor(n, 1500)).toEqual([2, 3]); expect(sectionsFor(n, 1900)).toEqual([1, 2]); expect(sectionsFor(n, 2050)).toEqual([0, 1]); expect(sectionsFor(n, 2400)).toEqual([0]);
  expect(sectionsFor(CATALOGUE.local, 1300)).toEqual([1, 2]);
});
