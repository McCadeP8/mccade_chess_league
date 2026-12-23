import { expect, it } from "vitest";
import { createPool, SPEEDS } from "./pool";

const pool = createPool();
const over = (n: number) => pool.filter((p) => p.ratings.classical >= n).length;
const titled = (t: string) => pool.filter((p) => p.title === t);
it("makes 10,000 players rated 800 to 2800, the same every time, with their own names", () => {
  expect(pool).toHaveLength(10_000);
  for (const p of pool) for (const s of SPEEDS) if (p.ratings[s] < 800 || p.ratings[s] > 2800) throw new Error(`${p.name} ${p.ratings[s]}`);
  expect(createPool()[1234]).toEqual(pool[1234]);
  expect(new Set(pool.map((p) => p.name)).size).toBe(10_000);
});
it("matches the real rating list at the top", () => {
  expect([2700, 2600, 2500, 2400, 2300].map(over)).toEqual([31, 148, 587, 1705, 4130]);
  expect(Math.max(...pool.map((p) => p.ratings.classical))).toBe(2800);
});
it("has as many active grandmasters and international masters as the real world", () => {
  expect(titled("GM")).toHaveLength(1325);
  expect(titled("IM")).toHaveLength(2460);
  expect(pool.filter((p) => p.ratings.classical >= 2700).every((p) => p.title === "GM")).toBe(true);
});
