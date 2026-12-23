/**
 * Careers on disk: three slots in the browser's IndexedDB. A career is large
 * (10,000 players) and changes between games; the game being played is small
 * and changes every move, so each has its own record.
 */
export const SLOTS = [1, 2, 3] as const;
export type Slot = (typeof SLOTS)[number];
export const SAVE_VERSION = 1;

/** What the store needs to know about a save; the rest is the career's business. */
export interface Versioned { readonly version: number }
export interface Backend { get(store: Table, slot: Slot): Promise<unknown>; put(store: Table, slot: Slot, value: unknown): Promise<void>; remove(slot: Slot): Promise<void>; both(slot: Slot, career: unknown, game: unknown): Promise<void> }
type Table = "careers" | "games";

/** Changes that bring an older save up to date, by the version they start from. */
const UPGRADES: Record<number, (save: any) => any> = {};
export function upgrade<T extends Versioned>(save: unknown): T {
  let s = save as Versioned;
  if (!s || typeof s !== "object" || typeof s.version !== "number") throw new Error("This is not a career save.");
  if (s.version > SAVE_VERSION) throw new Error("This career comes from a newer version of the game.");
  while (s.version < SAVE_VERSION) {
    const step = UPGRADES[s.version];
    if (!step) throw new Error(`Cannot read a version ${s.version} save.`);
    s = step(s) as Versioned;
  }
  return s as T;
}

let opened: Promise<IDBDatabase> | null = null;
const open = () => (opened ??= new Promise<IDBDatabase>((resolve, reject) => {
  const r = indexedDB.open("chess-league", 1);
  r.onupgradeneeded = () => { r.result.createObjectStore("careers"); r.result.createObjectStore("games"); };
  r.onsuccess = () => resolve(r.result);
  r.onerror = () => { opened = null; reject(r.error); };
}));
const finish = (t: IDBTransaction) => new Promise<void>((resolve, reject) => { t.oncomplete = () => resolve(); t.onerror = t.onabort = () => reject(t.error); });
export const browserBackend: Backend = {
  async get(store, slot) {
    const db = await open();
    return new Promise((resolve, reject) => { const r = db.transaction(store).objectStore(store).get(slot); r.onsuccess = () => resolve(r.result ?? null); r.onerror = () => reject(r.error); });
  },
  async put(store, slot, value) { const t = (await open()).transaction(store, "readwrite"); t.objectStore(store).put(value, slot); await finish(t); },
  async remove(slot) { const t = (await open()).transaction(["careers", "games"], "readwrite"); t.objectStore("careers").delete(slot); t.objectStore("games").delete(slot); await finish(t); },
  // Both at once, or neither: a finished game must never be counted twice or lost.
  async both(slot, career, game) { const t = (await open()).transaction(["careers", "games"], "readwrite"); t.objectStore("careers").put(career, slot); t.objectStore("games").put(game, slot); await finish(t); },
};
export function memoryBackend(): Backend {
  const m = new Map<string, string>(), key = (t: Table, s: Slot) => `${t}${s}`;
  return {
    async get(t, s) { const v = m.get(key(t, s)); return v === undefined ? null : JSON.parse(v); },
    async put(t, s, v) { m.set(key(t, s), JSON.stringify(v)); },
    async remove(s) { m.delete(key("careers", s)); m.delete(key("games", s)); },
    async both(s, c, g) { m.set(key("careers", s), JSON.stringify(c)); m.set(key("games", s), JSON.stringify(g)); },
  };
}

export class CareerStore<C extends Versioned, G> {
  /** Writes happen one after another, so an old one can never land on top of a new one. */
  private last: Promise<unknown> = Promise.resolve();
  constructor(private readonly db: Backend = browserBackend) {}
  private queue<T>(job: () => Promise<T>): Promise<T> { const next = this.last.then(job, job); this.last = next.catch(() => undefined); return next; }
  load(slot: Slot): Promise<{ career: C; game: G | null } | null> {
    return this.queue(async () => {
      const c = await this.db.get("careers", slot);
      return c ? { career: upgrade<C>(c), game: (await this.db.get("games", slot)) as G | null } : null;
    });
  }
  save(slot: Slot, career: C) { return this.queue(() => this.db.put("careers", slot, career)); }
  saveGame(slot: Slot, game: G | null) { return this.queue(() => this.db.put("games", slot, game)); }
  saveBoth(slot: Slot, career: C, game: G | null) { return this.queue(() => this.db.both(slot, career, game)); }
  remove(slot: Slot) { return this.queue(() => this.db.remove(slot)); }
  async exportText(slot: Slot): Promise<string> {
    const s = await this.load(slot);
    if (!s) throw new Error("There is no career in this slot.");
    return JSON.stringify({ app: "mccade-chess-league", ...s });
  }
  async importText(slot: Slot, text: string): Promise<void> {
    let file: any;
    try { file = JSON.parse(text); } catch { throw new Error("This file is not a career export."); }
    if (file?.app !== "mccade-chess-league" || !file.career) throw new Error("This file is not a career export.");
    await this.saveBoth(slot, upgrade<C>(file.career), (file.game ?? null) as G | null);
  }
}
