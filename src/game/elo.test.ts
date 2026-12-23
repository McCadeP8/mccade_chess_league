import { expect, it } from "vitest";
import { expectedScore, ratingChange } from "./elo";
it("follows the classical Elo formula", () => {
  expect(expectedScore(1500, 1500)).toBe(0.5);
  expect(expectedScore(1900, 1500)).toBeCloseTo(0.909, 3);
  expect(ratingChange(1500, 1500, 1, 0)).toBe(20);
  expect(ratingChange(1500, 1500, 1, 50)).toBe(10);
  expect(ratingChange(2500, 2500, 0, 50)).toBe(-5);
  expect(ratingChange(1200, 1600, 0.5, 50)).toBe(8);
});
