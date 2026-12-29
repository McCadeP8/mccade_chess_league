import { browserEngine, type Engine } from "../bots/engine";

let shared: Engine | null = null;
/** One Stockfish for the whole visit, started the first time it is needed. */
export function engine(): Engine {
  if (!shared) { shared = browserEngine(); void shared.start(); }
  return shared;
}

let side: Engine | null = null;
/** A second one for the games on other boards, so that watching never slows your opponent or your own thinking. */
export function sideEngine(): Engine {
  if (!side) { side = browserEngine(); void side.start(); }
  return side;
}
export function closeSideEngine() { side?.close(); side = null; }
