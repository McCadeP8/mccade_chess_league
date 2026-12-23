import { browserEngine, type Engine } from "../bots/engine";

let shared: Engine | null = null;
/** One Stockfish for the whole visit, started the first time it is needed. */
export function engine(): Engine {
  if (!shared) { shared = browserEngine(); void shared.start(); }
  return shared;
}
