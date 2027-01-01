/** Looks back over finished games one at a time, in an engine of its own, so the next game never waits for the last one. */
import { browserEngine, type Engine } from "../bots/engine";

let queue: Promise<unknown> = Promise.resolve(), waiting = 0, own: Engine | null = null;
export function inTurn(work: (engine: Engine) => Promise<unknown>): Promise<unknown> {
  waiting++;
  queue = queue.then(() => { if (!own) { own = browserEngine(); void own.start(); } return work(own); }).catch(console.error).finally(() => {
    // Nothing left to look at: give the memory back, which matters on a phone.
    if (!--waiting) { own?.close(); own = null; }
  });
  return queue;
}
