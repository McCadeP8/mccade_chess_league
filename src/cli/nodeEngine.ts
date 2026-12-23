import { spawn } from "node:child_process";
import { Engine } from "../bots/engine";

/** The same Stockfish build the browser uses, run by Node. */
export function nodeEngine(): Engine {
  const child = spawn(process.execPath, ["node_modules/stockfish/bin/stockfish-19-lite-single.js"], { stdio: ["pipe", "pipe", "ignore"] });
  let rest = "";
  return new Engine({
    send: (l) => child.stdin.write(`${l}\n`),
    listen: (fn) => child.stdout.on("data", (d: Buffer) => {
      const parts = (rest + d.toString()).split("\n");
      rest = parts.pop()!;
      parts.forEach(fn);
    }),
    close: () => { child.stdin.write("quit\n"); child.kill(); },
  });
}
