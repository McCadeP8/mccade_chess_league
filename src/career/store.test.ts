import { expect, it } from "vitest";
import { CareerStore, memoryBackend, upgrade } from "./store";

type C = { version: number; name: string }; type G = { moves: string[] };
it("exports a career that imports identically", async () => {
  const s = new CareerStore<C, G>(memoryBackend());
  await s.saveBoth(1, { version: 1, name: "Ann" }, { moves: ["e4"] });
  await s.importText(2, await s.exportText(1));
  expect(await s.load(2)).toEqual(await s.load(1));
});
it("keeps writes in order and slots apart", async () => {
  const s = new CareerStore<C, G>(memoryBackend());
  void s.save(1, { version: 1, name: "a" }); void s.saveGame(1, { moves: ["e4"] }); void s.saveGame(1, { moves: ["e4", "e5"] });
  expect(await s.load(1)).toEqual({ career: { version: 1, name: "a" }, game: { moves: ["e4", "e5"] } });
  expect(await s.load(3)).toBeNull();
  await s.remove(1);
  expect(await s.load(1)).toBeNull();
});
it("refuses files that are not careers, or are from the future", async () => {
  const s = new CareerStore<C, G>(memoryBackend());
  await expect(s.importText(1, "hello")).rejects.toThrow("not a career");
  await expect(s.importText(1, "{}")).rejects.toThrow("not a career");
  expect(() => upgrade({ version: 99 })).toThrow("newer");
});
