/** Every game of the career. Choose one to review it. */
import { useState } from "react";
import type { StoredGame } from "../../career/career";
import { SPEEDS, type Speed } from "../../players/pool";
import { cap, Page, Score, shortDate, Tabs, tcText } from "./career-parts";
import { useCareer } from "./context";

export function GameRows({ games }: { games: readonly StoredGame[] }) {
  const { go } = useCareer();
  return <ul className="c-list">{games.map((g) => (
    <li key={g.id}><button className="game-row c-game" onClick={() => go({ at: "review", gameId: g.id })}><Score score={g.score} />
      <span>{g.opponentTitle && <b className="title">{g.opponentTitle}</b>}<b>{g.opponentName}</b> ({g.opponentElo})<small>{g.label} · {g.color === "w" ? "White" : "Black"} · {tcText(g.tc)} · {g.how} · {shortDate(g)}</small></span>
      <i aria-hidden="true">›</i></button></li>))}</ul>;
}
export function Games() {
  const { career } = useCareer(), all = career.data.games, [speed, setSpeed] = useState<Speed | "all">("all"), [most, setMost] = useState(40);
  const games = all.filter((g) => speed === "all" || g.speed === speed), count = (s: number) => games.filter((g) => g.score === s).length;
  return (
    <Page title="Your games" note={games.length ? `${games.length} played: ${count(1)} won, ${count(0.5)} drawn, ${count(0)} lost. Choose one to look through it.` : undefined}>
      <Tabs label="Speed" value={speed} onChange={(s) => { setSpeed(s); setMost(40); }} items={[["all", "All"], ...[...SPEEDS].reverse().map((s) => [s, cap(s)] as const)]} />
      {games.length ? <GameRows games={games.slice(0, most)} /> : <p className="c-muted">No games yet.</p>}
      {games.length > most && <button className="pill" onClick={() => setMost(most + 40)}>Show older games</button>}
    </Page>
  );
}
