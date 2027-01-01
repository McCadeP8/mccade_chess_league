/** Your profile on the main menu: statistics and games, for single games and for each career. */
import { useEffect, useMemo, useState, type ReactNode } from "react";
import { Career, type CareerSave } from "../../career/career";
import type { StatGame } from "../../career/stats";
import { CareerStore, SLOTS } from "../../career/store";
import type { Player } from "../../players/pool";
import { Card, Tabs } from "../career/career-parts";
import type { GameRecord } from "../store";
import { CareerStats } from "./CareerStats";
import { StatsView } from "./StatsView";

export const quickGames = (games: readonly GameRecord[], pool: readonly Player[]): StatGame[] => games.map((g): StatGame => {
  const p = pool[g.opponentId - 1], same = p?.name === g.opponent ? p : undefined; // Very old games may name someone from before the league was redrawn.
  return { speed: g.speed, color: g.color, score: g.score, how: g.how, moves: g.moves, opponent: same ? g.opponentId : -g.opponentId, name: g.opponent, theirs: g.opponentElo, title: same?.title, country: same?.country, style: same?.style, mine: g.rating - g.change, date: g.date, when: new Date(g.date).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" }), opening: g.opening || undefined, clock: g.clock, quality: g.quality };
});
export function ProfilePage({ games, pool, head, list, onBack }: { games: readonly GameRecord[]; pool: readonly Player[]; head: ReactNode; list: ReactNode; onBack: () => void }) {
  const [from, setFrom] = useState("quick"), [careers, setCareers] = useState<readonly { slot: string; career: Career }[]>([]), [failed, setFailed] = useState(false), quick = useMemo(() => quickGames(games, pool), [games, pool]);
  useEffect(() => {
    let here = true; const store = new CareerStore<CareerSave, unknown>();
    void Promise.all(SLOTS.map((slot) => store.load(slot).then((s) => (s ? [{ slot: String(slot), career: Career.unpack(s.career) }] : [])).catch(() => { if (here) setFailed(true); return []; }))).then((all) => here && setCareers(all.flat()));
    return () => { here = false; };
  }, []);
  const career = careers.find((c) => c.slot === from)?.career;
  return (
    <div className="menu career"><div className="menu-stage" aria-hidden="true" /><div className="c-shell"><main><section className="c-page menu-fade">
      <header className="c-page-head"><button className="menu-back" onClick={onBack}>← Back</button><h2>My profile</h2></header>
      {head}
      {careers.length > 0 && <Card title="Show"><Tabs value={from} onChange={setFrom} label="Which games" items={[["quick", "Quick games"], ...careers.map((c) => [c.slot, `Career ${c.slot}: ${c.career.me.name}`] as const)]} /></Card>}
      {failed && <p className="note bad" role="alert">One of your careers could not be read, so it is not shown here.</p>}
      {career ? <CareerStats key={from} career={career} /> : <StatsView key="quick" games={quick} insight="Quick games count here once they have been looked back over, which happens by itself after each new one." list={list} />}
    </section></main></div></div>
  );
}
