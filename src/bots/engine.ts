/** Talks UCI to Stockfish, whether it runs in a web worker or in Node. */
export interface Port { send(line: string): void; listen(fn: (line: string) => void): void; close(): void }

/** What the search thought of each move at each depth: byDepth[depth].get(uci) = centipawns for the side to move. */
export interface Analysis {
  readonly byDepth: readonly (ReadonlyMap<string, number> | undefined)[]; readonly depth: number;
  /** The whole line behind each score: lines[depth].get(uci) = "e2e4 e7e5 ...", starting with the move itself. */
  readonly lines: readonly (ReadonlyMap<string, string> | undefined)[];
  /** Cut short: something more urgent needed the engine, or the caller gave up on it. */
  readonly stopped: boolean;
}
export interface AnalyseOptions {
  readonly depth: number; readonly multiPv: number; readonly ms?: number; readonly history?: { start?: string; moves: string[] };
  /** Gives way: waits behind every other request, and is stopped (keeping what it has) when one arrives. */
  readonly background?: boolean;
  /** Forget earlier searches first. Without this, what the engine remembers shows up at shallow depths. */
  readonly fresh?: boolean;
  /** Give up: a waiting request comes back empty, a running one with what it has. */
  readonly signal?: AbortSignal;
}
interface Job { readonly go: () => Promise<void>; readonly background: boolean }

export const MATE = 10_000;

export class Engine {
  private waiting: ((line: string) => boolean) | null = null;
  private readonly jobs: Job[] = [];
  private running: Job | null = null;
  /** A background analysis has filled the engine's memory, which would make the next bot see too much. */
  private tainted = false;
  constructor(private readonly port: Port) {
    port.listen((text) => {
      for (const line of text.split("\n")) if (this.waiting?.(line.trim())) this.waiting = null;
    });
  }
  private until(done: (line: string) => boolean, ...commands: string[]): Promise<void> {
    return new Promise((resolve) => {
      this.waiting = (line) => (done(line) ? (resolve(), true) : false);
      for (const c of commands) this.port.send(c);
    });
  }
  private run<T>(work: () => Promise<T>, background = false): Promise<T> {
    return new Promise<T>((resolve, reject) => {
      this.jobs.push({ go: () => work().then(resolve, reject), background });
      if (!background && this.running?.background) this.port.send("stop");
      void this.next();
    });
  }
  private async next(): Promise<void> {
    if (this.running || !this.jobs.length) return;
    const urgent = this.jobs.findIndex((j) => !j.background);
    this.running = this.jobs.splice(Math.max(0, urgent), 1)[0]!;
    await this.running.go();
    this.running = null;
    void this.next();
  }
  start(): Promise<void> {
    return this.run(async () => {
      await this.until((l) => l === "uciok", "uci");
      await this.until((l) => l === "readyok", "setoption name Hash value 32", "isready");
    });
  }
  analyse(fen: string, opts: AnalyseOptions): Promise<Analysis> {
    return this.run(async () => {
      const byDepth: (Map<string, number> | undefined)[] = [], lines: (Map<string, string> | undefined)[] = [];
      let deepest = 0;
      if (opts.signal?.aborted) return { byDepth, depth: 0, lines, stopped: true };
      const fresh = opts.fresh || (this.tainted && !opts.background);
      this.tainted = !!opts.background;
      const mine = this.running, started = performance.now();
      let cut = false;
      const abort = () => { cut = true; if (this.running === mine) this.port.send("stop"); };
      opts.signal?.addEventListener("abort", abort, { once: true });
      const position = opts.history ? `position startpos moves ${opts.history.moves.join(" ")}` : `position fen ${fen}`;
      await this.until((line) => {
        if (line.startsWith("bestmove")) return true;
        const m = / depth (\d+) .*?multipv (\d+) .*?score (cp|mate) (-?\d+)(.*?) pv (\S+)(.*)/.exec(line);
        if (m && !/bound/.test(m[5]!)) {
          const depth = Number(m[1]), n = Number(m[4]);
          const cp = m[3] === "cp" ? n : n > 0 ? MATE - n * 10 : -MATE - n * 10;
          (byDepth[depth] ??= new Map()).set(m[6]!, cp);
          (lines[depth] ??= new Map()).set(m[6]!, m[6]! + m[7]!);
          deepest = Math.max(deepest, depth);
        }
        return false;
      }, ...(fresh ? ["ucinewgame"] : []), `setoption name MultiPV value ${opts.multiPv}`, position, `go depth ${opts.depth}${opts.ms ? ` movetime ${opts.ms}` : ""}`);
      opts.signal?.removeEventListener("abort", abort);
      if (opts.background && this.jobs.some((j) => !j.background) && deepest < opts.depth && !(opts.ms && performance.now() - started >= opts.ms)) cut = true;
      return { byDepth, depth: deepest, lines, stopped: cut };
    }, opts.background);
  }
  /** Stockfish playing at one of its own rated strengths: the yardstick the bots are measured against. */
  ratedMove(moves: string[], elo: number, ms: number): Promise<string> {
    return this.run(async () => {
      let best = "";
      await this.until((l) => (l.startsWith("bestmove") ? ((best = l.split(" ")[1]!), true) : false),
        "setoption name MultiPV value 1", "setoption name UCI_LimitStrength value true", `setoption name UCI_Elo value ${elo}`, `position startpos moves ${moves.join(" ")}`, `go movetime ${ms}`);
      this.port.send("setoption name UCI_LimitStrength value false");
      return best;
    });
  }
  close() { this.port.close(); }
}

/** Stockfish in the browser, in its own worker so the page never stutters. */
export function browserEngine(): Engine {
  const worker = new Worker(`${import.meta.env.BASE_URL}engine/stockfish-19-lite-single.js`);
  return new Engine({
    send: (l) => worker.postMessage(l),
    listen: (fn) => { worker.onmessage = (e) => fn(String(e.data)); },
    close: () => worker.terminate(),
  });
}
