/** Statistics of one career: how you play, and its events, training and progress. */
import { useMemo } from "react";
import type { Career } from "../../career/career";
import { careerGames, careerNumbers } from "../../career/careerStats";
import { ACTIVITIES } from "../../career/skills";
import { SKILLS } from "../../career/types";
import { SoloChart } from "../career/career-chart";
import { Card, dateText, money, ordinal, plural, Scroll, signed } from "../career/career-parts";
import { Bars, Facts, StatsView, Tiles } from "./StatsView";

const WORK: Record<(typeof ACTIVITIES)[number], string> = { puzzles: "Missed positions", drill: "Clock drills", fitness: "Exercise", opening: "Opening study", endgame: "Endgames", famous: "Famous games", review: "Review with an opponent", scout: "Scouting", rest: "Resting" };
export const CAREER_INSIGHT = "Every career game after placement is reviewed.";
export function CareerStats({ career }: { career: Career }) {
  const games = useMemo(() => careerGames(career), [career, career.data.games]);
  return <StatsView games={games} insight={CAREER_INSIGHT} career={<Progress career={career} />} />;
}
function Progress({ career }: { career: Career }) {
  const d = career.data, c = careerNumbers(d), t = c.training, days = ACTIVITIES.filter((a) => t.days[a]);
  return <div className="c-cols">
    <Card title="Events" className="c-span"><Tiles of={[["Events", c.events], ["Won", c.won], ["Top three", c.podiums], c.ahead !== null && ["You finish ahead of", `${Math.round(c.ahead)}%`, "of the field"], ["Prize money", money(c.prize)], ["Highest rating", d.bestElo], c.rank !== null && ["Best world rank", ordinal(c.rank), "at a month's end"]]} />
      <Facts of={[c.performance && ["Best performance", c.performance.performance, `${c.performance.name}, ${dateText(c.performance)}`], c.gain && ["Biggest rise", signed(c.gain.change.classical), `${c.gain.name}, ${dateText(c.gain)}`], c.slump && ["Biggest drop", signed(c.slump.change.classical), `${c.slump.name}, ${dateText(c.slump)}`], c.biggest && ["Biggest prize", money(c.biggest.prize), `${c.biggest.name}, ${dateText(c.biggest)}`]]} /></Card>
    <Card title="Career rating and solo strength" className="c-span"><SoloChart history={d.soloHistory} /></Card>
    {c.byYear.length > 0 && <Card title="Year by year"><Scroll label="Year by year"><table className="c-table s-table"><thead><tr><th scope="col">Year</th><th scope="col">Events</th><th scope="col">Won</th><th scope="col">Rating</th><th scope="col">Prizes</th></tr></thead><tbody>{c.byYear.map((y) => <tr key={y.year}><td>{y.year}</td><td>{y.events}</td><td>{y.won}</td><td>{signed(y.change)}</td><td>{money(y.prize)}</td></tr>)}</tbody></table></Scroll></Card>}
    {c.byEvent.length > 0 && <Card title="Event by event"><Scroll label="Event by event"><table className="c-table s-table"><thead><tr><th scope="col">Event</th><th scope="col">Played</th><th scope="col">Won</th><th scope="col">Best</th><th scope="col">Prizes</th></tr></thead><tbody>{c.byEvent.map((e) => <tr key={e.name}><td>{e.name}</td><td>{e.played}</td><td>{e.won}</td><td>{ordinal(e.best)}</td><td>{money(e.prize)}</td></tr>)}</tbody></table></Scroll></Card>}
    <Card title="Training days">{days.length ? <Bars rows={days.map((a) => [WORK[a], t.days[a]!] as const).sort((a, b) => b[1] - a[1])} /> : <p className="c-muted">Counted from your next training day on.</p>}<Facts of={[t.tried > 0 && ["Puzzles solved", `${t.solved} of ${t.tried}`], ["Puzzles mastered", c.puzzles.mastered, `of ${plural(c.puzzles.all, "position")} from your games`], ["Endgames won", c.endgames], ["Famous games", c.famous], t.coach > 0 && ["Spent on coaches", money(t.coach)]]} /></Card>
    <Card title="Skill points from games">{c.why.length ? <><Bars rows={SKILLS.filter((s) => c.points[s]).map((s) => [s, c.points[s]] as const).sort((a, b) => b[1] - a[1])} /><Facts of={c.why.filter(([w]) => w).slice(0, 6).map(([w, n]) => [w, `${Math.round(n)} points`] as const)} /></> : <p className="c-muted">Nothing yet. Points come from thinking in your games.</p>}</Card>
  </div>;
}
