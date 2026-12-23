import { renderToString } from "react-dom/server";
import { beforeAll, expect, it } from "vitest";
import { EVERYTHING, newCareer, playGame, playOut, playWeek, TESTER, type Robot } from "../../career/autoplay";
import { Career, type EventSummary } from "../../career/career";
import { createRng } from "../../chess/rng";
import { loadBookFile } from "../../cli/loadBook";
import { finished } from "../../tournament/event";
import { loadOptions } from "../store";
import { DEFAULT_LOOK } from "../themes";
import { Calendar } from "./Calendar";
import { CareerApp, CareerNav } from "./CareerApp";
import { optionsNow, ordinal, points } from "./career-parts";
import { CareerContext, type CareerView } from "./context";
import { EventPage, readTime } from "./EventPage";
import { Games } from "./Games";
import { Hall } from "./Hall";
import { Home } from "./Home";
import { MyPage } from "./MyPage";
import { News } from "./News";
import { PlayerPage } from "./PlayerPage";
import { Rankings } from "./Rankings";
import { Retire } from "./Retire";
import { NewCareer } from "./Slots";
import { StatsPage } from "../stats/StatsPage";
import { Summary } from "./Summary";

const nothing = () => undefined, robot = (strength: number): Robot => ({ strength: () => strength, likes: EVERYTHING, games: 45, train: true });
/** A screen as text, for a career as it stands. */
function show(career: Career, screen: JSX.Element, view: CareerView = { at: "home" }): string {
  const html = renderToString(<CareerContext.Provider value={{ career, act: (f) => f(career), view, go: nothing, back: nothing, look: DEFAULT_LOOK, options: loadOptions(), exit: nothing }}><CareerNav />{screen}</CareerContext.Provider>);
  const text = html.replace(/<!-- -->/g, "").replace(/<[^>]+>/g, " ").replace(/&#x27;/g, "'").replace(/\s+/g, " ");
  expect(text).not.toMatch(/undefined|NaN|\[object|null/);
  return text;
}
const everywhere = (c: Career) => { for (const s of [<Home />, <Calendar />, <EventPage />, <MyPage />, <News />, <Games />, <Hall />, <Rankings />, <Retire onSuccessor={nothing} />, <StatsPage />]) show(c, s); };
const until = (c: Career, event: string, r: Robot, rng: () => number) => { for (let i = 0; i < 160; i++) { const o = optionsNow(c).find((x) => x.entry.event === event && x.eligible.ok); if (o) return o; if (c.data.held && finished(c.data.held.state) && c.options().some((x) => x.entry.part === "finals")) c.advance(); else playWeek(c, r, rng); } throw new Error(`Never reached ${event}`); };
beforeAll(loadBookFile);

it("draws the save slots and the new career form", () => {
  expect(renderToString(<CareerApp look={DEFAULT_LOOK} options={loadOptions()} onExit={nothing} />)).toContain("Looking for your careers");
  expect(renderToString(<NewCareer onStart={nothing} onBack={nothing} />)).toContain("Quick");
});
it("reads bids and writes numbers", () => {
  expect([readTime("2:45"), readTime("0:09"), readTime("2:75"), readTime("two")]).toEqual([165_000, 9000, null, null]);
  expect([1, 2, 3, 11, 22, 113].map(ordinal)).toEqual(["1st", "2nd", "3rd", "11th", "22nd", "113th"]);
  expect([0, 0.5, 4.5, 13.25].map(points)).toEqual(["0", "½", "4½", "13.25"]);
});
it("draws placement, a week and a local open part way through", () => {
  const c = Career.create(TESTER, 3), rng = createRng(4);
  expect(show(c, <Home />)).toContain("Game 1 of 5");
  playOut(c, robot(1450), rng);
  everywhere(c);
  expect(show(c, <Calendar />)).toContain("Enter for $40");
  c.enter(optionsNow(c).find((o) => o.entry.event === "local-open")!.entry.key);
  for (let i = 0; i < 2; i++) c.finishGame({ score: playGame(c, 1450, rng), how: "checkmate", moves: ["e4", "e5"] });
  everywhere(c);
  expect(show(c, <EventPage />)).toContain("Round 3 of 5");
  const s = playOut(c, robot(1450), rng)!;
  expect(show(c, <Summary summary={s} />)).toContain("Final standings");
});
it("draws a strong career all the way: norms, World Cup, Olympiad and retirement", () => {
  const { career: c, rng } = newCareer(11, robot(2850)), r = robot(2850), seen: EventSummary[] = [];
  c.enter(until(c, "world-cup", r, rng).entry.key);
  expect(show(c, <EventPage />)).toContain("Your matches");
  for (let i = 0; i < 3 && c.turn()?.kind === "game"; i++) c.finishGame({ score: 0.5, how: "agreement", moves: ["d4", "d5"] });
  everywhere(c);
  seen.push(playOut(c, r, rng)!);
  everywhere(c);
  c.enter(until(c, "olympiad", r, rng).entry.key);
  c.finishGame({ score: 1, how: "checkmate", moves: ["d4", "d5"] });
  expect(show(c, <EventPage />)).toContain("Your team");
  seen.push(playOut(c, r, rng)!);
  expect(c.data.results.some((x) => x.norm)).toBe(true);
  for (const s of [...seen, ...c.data.results]) show(c, <Summary summary={s} />);
  for (const p of c.world.league.players.slice(1, 6)) show(c, <PlayerPage id={p.id} />);
  while (c.data.phase !== "week") playOut(c, r, rng);
  c.retire();
  for (const s of [<Retire onSuccessor={nothing} />, <Hall />, <Rankings />, <News />, <Games />]) show(c, s);
  expect(show(c, <Retire onSuccessor={nothing} />)).toContain("New career in this world");
  everywhere(c.successor({ ...TESTER, name: "Next One" }, 5));
}, 110_000);
it("draws every other kind of event at each stop: title match, Norway Chess, Candidates, Speed Chess, blitz finals", () => {
  const { career: c, rng } = newCareer(12, robot(3000)), r = robot(3000), kinds = new Set<string>(), seen = new Set<string>();
  while (c.world.year < 2029 && !(kinds.has("number") && kinds.has("bid") && seen.has("match"))) {
    const o = optionsNow(c).filter((x) => x.eligible.ok && x.affordable && EVERYTHING.includes(x.entry.event)).sort((a, b) => EVERYTHING.indexOf(a.entry.event) - EVERYTHING.indexOf(b.entry.event))[0];
    if (!o) { c.advance(); continue; }
    c.enter(o.entry.key);
    for (let t = c.turn(), n = 0; t; t = c.turn(), n++) {
      const key = t.kind === "game" ? `${o.entry.event}:${t.playoff}:${!!t.armageddon}:${!!t.match}` : t.kind;
      if (!seen.has(key)) { show(c, <EventPage />); seen.add(key); kinds.add(t.kind); if (c.data.active!.state.spec.format === "match") seen.add("match"); }
      const s = t.kind === "bid" ? c.answer({ kind: "bid", ms: 170_000 }) : t.kind === "number" ? c.answer({ kind: "number", number: t.free.at(-1)! }) : c.finishGame({ score: playGame(c, 3000, rng), how: "simulated", moves: ["e4"], usedMs: 600_000 }).summary;
      if (s) show(c, <Summary summary={s} />);
    }
    if (c.data.phase === "week" && !optionsNow(c).some((x) => x.eligible.ok && x.entry.event === "world-blitz")) c.advance();
  }
  expect(kinds).toContain("number");
}, 110_000);
