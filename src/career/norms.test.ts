import { describe, expect, it } from "vitest";
import type { AnyTitle } from "../tournament/types";
import { bigSwiss, checkNorm, normEarned, normTracker, ratingDifference, titlesEarned, type NormEvent, type NormGame, type NormTitle } from "./norms";
import type { Norm } from "./types";

const event: NormEvent = { name: "Open", year: 2027, classical: true };
const COUNTRIES = ["India", "Germany", "Spain"];
/** n opponents rated the same, all grandmasters from three countries, and a total score. */
const field = (n: number, rating: number, points: number, change: (i: number) => Partial<NormGame> = () => ({})): NormGame[] =>
  Array.from({ length: n }, (_, i) => ({ id: i + 1, rating, title: "GM" as AnyTitle, country: COUNTRIES[i % 3]!, score: points - i >= 1 ? 1 : points - i === 0.5 ? 0.5 : 0, ...change(i) }));
const run = (games: NormGame[], title: NormTitle = "GM", facts: Partial<NormEvent> = {}) => checkNorm({ event: { ...event, ...facts }, games, userCountry: "France", title });
const failed = (...args: Parameters<typeof run>) => run(...args).failed.map((f) => f.rule);

describe("norm check", () => {
  it.each([[7, 2230, 2380], [6.5, 2284, 2434], [6, 2325, 2475], [5.5, 2370, 2520]])("%s out of 9 needs opponents averaging %s or %s", (points, im, gm) => {
    expect(run(field(9, im, points), "IM")).toMatchObject({ pass: true, performance: 2450, games: 9 });
    expect(run(field(9, gm, points), "GM")).toMatchObject({ pass: true, performance: 2600, games: 9 });
    expect(run(field(9, im - 1, points), "IM").pass).toBe(false);
    expect(run(field(9, gm - 1, points), "GM").pass).toBe(false);
  });
  it("has the whole FIDE table", () => {
    expect([100, 99, 75, 67, 50, 49, 35, 0].map(ratingDifference)).toEqual([800, 677, 193, 125, 0, -7, -110, -800]);
    for (let p = 1; p <= 100; p++) expect(ratingDifference(p)).toBeGreaterThan(ratingDifference(p - 1));
  });
  it("fails on each requirement alone", () => {
    expect(failed(field(9, 2500, 7))).toEqual([]);
    expect(failed(field(9, 2500, 7), "GM", { classical: false })).toEqual(["classical"]);
    expect(failed(field(8, 2500, 7))).toEqual(["games"]);
    expect(failed(field(9, 2500, 5.5))).toEqual(["performance"]);
    expect(failed(field(9, 2370, 8))).toEqual(["average"]);
    // 35%: 3 out of 9 is too little even against giants, 3½ is enough.
    expect(failed(field(9, 2750, 3))).toEqual(["score"]);
    expect(failed(field(9, 2750, 3.5))).toEqual([]);
  });
  it("wants a third of the opponents titled, and never fewer than three", () => {
    const gms = (n: number) => (i: number) => ({ title: (i < n ? "GM" : "FM") as AnyTitle });
    expect(failed(field(9, 2500, 7, gms(3)))).toEqual([]);
    expect(failed(field(9, 2500, 7, gms(2)))).toEqual(["titled"]);
    expect(failed(field(10, 2500, 8, gms(3)))).toEqual(["titled"]);
    expect(failed(field(10, 2500, 8, gms(4)))).toEqual([]);
    const ims = (i: number) => ({ title: (i < 3 ? "IM" : "FM") as AnyTitle });
    expect(failed(field(9, 2400, 7, ims), "IM")).toEqual([]);
    expect(failed(field(9, 2500, 7, ims), "GM")).toEqual(["titled"]);
  });
  it("wants half of them titled in a double round robin, counting each opponent once", () => {
    const twice = (gms: number) => { const once = field(6, 2500, 5, (i) => ({ title: i < gms ? "GM" : "FM" })); return [...once, ...once]; };
    expect(failed(twice(3), "GM", { doubleRoundRobin: true })).toEqual([]);
    const seven = (gms: number) => { const once = field(7, 2500, 6, (i) => ({ title: i < gms ? "GM" : "FM" })); return [...once, ...once]; };
    expect(failed(seven(3), "GM", { doubleRoundRobin: true })).toEqual(["titled"]);
    expect(failed(seven(3))).toEqual([]);
  });
  it("wants half of them FM or higher; CM and NM do not count", () => {
    const low = (n: number, title: AnyTitle) => (i: number) => ({ title: i < n ? title : ("GM" as AnyTitle) });
    expect(failed(field(9, 2500, 7, low(5, "CM")))).toEqual(["fm"]);
    expect(failed(field(9, 2500, 7, low(5, "NM")))).toEqual(["fm"]);
    expect(failed(field(9, 2500, 7, low(4, "")))).toEqual([]);
    expect(failed(field(9, 2500, 7, low(5, "FM")))).toEqual([]);
  });
  it("checks where the opponents come from, unless the event is exempt", () => {
    const from = (...counts: [string, number][]) => { const list = counts.flatMap(([c, n]) => Array.from({ length: n }, () => c)); return field(list.length, 2500, list.length - 2, (i) => ({ country: list[i]! })); };
    expect(failed(from(["France", 5], ["India", 2], ["Spain", 2]))).toEqual([]);
    expect(failed(from(["France", 6], ["India", 2], ["Spain", 1]))).toEqual(["own"]);
    expect(failed(from(["France", 5], ["India", 4]))).toEqual(["countries"]);
    expect(failed(from(["India", 6], ["Spain", 3]))).toEqual([]);
    expect(failed(from(["India", 7], ["Spain", 2]))).toEqual(["single"]);
    expect(failed(from(["France", 9]), "GM", { foreignExempt: true })).toEqual([]);
  });
  it("raises only the lowest-rated opponent to the floor", () => {
    const one = run(field(9, 2450, 7, (i) => (i === 0 ? { rating: 1500 } : {})));
    expect(one.average).toBe(Math.round((2450 * 8 + 2200) / 9));
    expect(run(field(9, 2450, 7, (i) => (i < 2 ? { rating: 1500 + i } : {}))).average).toBe(Math.round((2450 * 7 + 2200 + 1501) / 9));
    expect(run(field(9, 2300, 7, (i) => (i === 0 ? { rating: 1500 } : {})), "IM").average).toBe(Math.round((2300 * 8 + 2050) / 9));
  });
  it("skips byes and unrated opponents", () => {
    expect(run(field(10, 2500, 8, (i) => (i === 0 ? { bye: true } : {})))).toMatchObject({ pass: true, played: 9, score: 7 });
    expect(failed(field(9, 2500, 8, (i) => (i === 0 ? { rated: false } : {})))).toEqual(["games"]);
    expect(run([]).failed.map((f) => f.rule)).toEqual(["games"]);
  });
  it("counts long events as 13 games and the World Cup's 8 as 9", () => {
    expect(run(field(13, 2500, 10)).games).toBe(13);
    expect(run(field(15, 2500, 11)).games).toBe(13);
    expect(run(field(8, 2500, 6), "GM", { worldCup: true })).toMatchObject({ pass: true, games: 9 });
    expect(failed(field(7, 2500, 6), "GM", { worldCup: true })).toEqual(["games"]);
  });
  it("says what went wrong in plain words", () => expect(run(field(9, 2500, 5.5)).failed[0]!.text).toBe("A performance of 2600 is needed; yours was 2580"));
  it("records the higher norm", () => {
    expect(normEarned({ ...event, qualifying: true }, field(9, 2500, 7), "France")).toMatchObject({ title: "GM", games: 9, performance: 2720, qualifying: true });
    expect(normEarned(event, field(9, 2380, 6), "France")!.title).toBe("IM");
    expect(normEarned(event, field(9, 2000, 9), "France")).toBeNull();
  });
  it("knows a big Swiss", () => { expect(bigSwiss(Array(40).fill(2000))).toBe(true); expect(bigSwiss(Array(39).fill(2400))).toBe(false); expect(bigSwiss(Array(50).fill(1999))).toBe(false); });
});

describe("norm tracker", () => {
  const all = field(9, 2475, 0);
  const track = (points: number, played: number, title: NormTitle = "GM") => normTracker({ event, userCountry: "France", title, games: field(played, 2475, points), remaining: all.slice(played) });
  it("tries every finish", () => {
    expect(track(4.5, 7)).toEqual({ need: 1.5, text: "GM norm: 1½ from your last 2 games" });
    expect(track(5.5, 8).text).toBe("GM norm: ½ from your last game");
    expect(track(6, 8).text).toBe("GM norm: safe, whatever happens in your last game");
    expect(track(3, 7)).toMatchObject({ need: null, text: expect.stringContaining("out of reach") });
    expect(track(6, 9).text).toBe("GM norm: made");
    expect(track(5, 9).text).toContain("GM norm: missed");
  });
});

describe("titles", () => {
  const norm = (title: NormTitle, i: number, over: Partial<Norm> = {}): Norm => ({ title, event: `Event ${i}`, year: 2028, games: 9, performance: 2600, qualifying: i === 0, ...over });
  const three = (t: NormTitle) => [0, 1, 2].map((i) => norm(t, i));
  it("needs both the rating and the norms", () => {
    expect(titlesEarned(2199, three("GM"), "")).toEqual([]);
    expect(titlesEarned(2200, [], "")).toEqual(["NM"]);
    expect(titlesEarned(2399, three("IM"), "NM")).toEqual([]);
    expect(titlesEarned(2400, three("IM"), "NM")).toEqual(["IM"]);
    expect(titlesEarned(2499, three("GM"), "IM")).toEqual([]);
    expect(titlesEarned(2500, three("GM"), "IM")).toEqual(["GM"]);
    expect(titlesEarned(2600, three("IM"), "IM")).toEqual([]);
    expect(titlesEarned(2600, three("GM"), "GM")).toEqual([]);
  });
  it("needs 27 games and a qualifying event, and counts an event once", () => {
    expect(titlesEarned(2450, three("IM").slice(0, 2), "NM")).toEqual([]);
    expect(titlesEarned(2450, [norm("IM", 0, { games: 13 }), norm("IM", 1, { games: 13 })], "NM")).toEqual([]);
    expect(titlesEarned(2450, three("IM").map((n) => ({ ...n, qualifying: false })), "NM")).toEqual([]);
    expect(titlesEarned(2450, [norm("IM", 0), norm("GM", 0), norm("IM", 1)], "NM")).toEqual([]);
    expect(titlesEarned(2450, [norm("IM", 0), norm("GM", 1), norm("IM", 2)], "NM")).toEqual(["IM"]);
  });
});
