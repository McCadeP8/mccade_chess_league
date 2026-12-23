/** Anyone in the league: how strong they are, how they play, what they have won, and how you have done against them. */
import { ageIn } from "../../career/league";
import { trophyCase } from "../../career/legacy";
import type { Career } from "../../career/career";
import { botOverall, botSkills } from "../../career/skills";
import { levelOf, STYLE_TEXT, type Title } from "../../players/pool";
import { Card, flag, Openings, Ovr, Page, PlayerPlate, Ratings, record, SkillList, TITLE_WORDS } from "./career-parts";
import { useCareer } from "./context";
import { GameRows } from "./Games";

export function Trophies({ career, id }: { career: Career; id: number }) {
  const won = trophyCase(career.world, id), reigns = career.world.reigns.filter((r) => r.id === id);
  if (!won.length && !reigns.length) return <p className="c-muted">No trophies yet.</p>;
  return <ul className="c-list">
    {reigns.map((r, i) => <li key={`r${i}`} className="c-trophy gold"><span aria-hidden="true">♔</span><span><b>World {r.speed === "classical" ? "" : r.speed === "rapid" ? "Rapid " : "Blitz "}Champion</b><small>{r.from.year} to {r.to?.year ?? "now"}{r.defences ? `, defended ${r.defences === 1 ? "once" : `${r.defences} times`}` : ""}</small></span></li>)}
    {won.map((t) => <li key={t.event + (t.section ?? "")} className={`c-trophy${t.places[0].length ? " gold" : ""}`}><span aria-hidden="true">{t.places[0].length ? "♕" : "♖"}</span><span><b>{t.name}{t.section ? `: ${t.section}` : ""}</b>
      <small>{(["1st", "2nd", "3rd"] as const).flatMap((p, i) => (t.places[i]!.length ? [`${p}: ${t.places[i]!.join(", ")}`] : [])).join(" · ")}</small></span></li>)}
  </ul>;
}
export function PlayerPage({ id }: { id: number }) {
  const { career, go } = useCareer(), p = career.person(id), past = career.world.past[id], games = career.data.games.filter((g) => g.opponent === id), h2h = career.world.league.headToHead[id];
  const mine = <Card title="Against you"><p>{record(h2h)}{h2h ? " in events" : ""}.</p>{games.length > 0 && <GameRows games={games.slice(0, 20)} />}</Card>;
  if (!p) return <Page title={past?.name ?? "Unknown player"}>{past ? <><p className="c-row">{flag(past.country)} {past.country}. Born in {past.birthYear}, now retired.</p><Card title="Trophies"><Trophies career={career} id={id} /></Card>{mine}</> : <p className="c-muted">They have left the league.</p>}</Page>;
  const turn = career.turn(), next = turn?.kind !== "number" && turn?.opponent === id && !career.data.scouted.includes(id);
  return (
    <Page title={p.name} note={`${p.country}, ${ageIn(p, career.world.year)} years old. ${p.title === "NM" ? TITLE_WORDS.NM : levelOf(p.ratings.classical, p.title as Title)}.${p.legacy ? " Once your own character." : ""}${id === career.world.league.rival ? " Your rival since day one." : ""}`}>
      <div className="c-row"><PlayerPlate p={p} /><Ovr value={botOverall(p.ratings.classical)} /></div>
      <Ratings p={p} />
      <div className="c-cols">
        <Card title="How they play"><p><b>{p.style}.</b> {STYLE_TEXT[p.style]}.</p><SkillList levels={botSkills(p)} /></Card>
        <Card title="Openings">{next ? <p>They are your next opponent. Scout them to see what they play. <button className="c-link" onClick={() => go({ at: "training" })}>Training</button></p> : <Openings p={p} />}</Card>
        <Card title="Trophies"><Trophies career={career} id={id} /></Card>
        {mine}
      </div>
    </Page>
  );
}
