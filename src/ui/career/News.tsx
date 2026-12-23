/** What has happened in the league, newest first. */
import { useState } from "react";
import type { News as Item } from "../../career/types";
import { USER } from "../../tournament/types";
import { Page, shortDate, Tabs } from "./career-parts";
import { useCareer } from "./context";

const ICONS: Record<Item["kind"], string> = { upset: "⚡", title: "♗", winner: "♕", you: "★", league: "♟", champion: "♔" };
export function NewsRows({ news }: { news: readonly Item[] }) {
  const { career, go } = useCareer();
  return <ul className="c-list">{news.map((n, i) => {
    const id = n.players?.find((p) => career.person(p));
    const body = <><span aria-hidden="true">{ICONS[n.kind]}</span><span>{n.text}<small>{shortDate(n)}, week {n.week}</small></span></>;
    return <li key={i}>{id === undefined ? <div className="c-news">{body}</div> : <button className={`c-news${n.kind === "you" ? " me" : ""}`} onClick={() => go(id === USER ? { at: "me" } : { at: "player", id })}>{body}</button>}</li>;
  })}</ul>;
}
type Kind = "all" | "you" | "winner" | "title";
export function News() {
  const { career } = useCareer(), [kind, setKind] = useState<Kind>("all"), [most, setMost] = useState(40);
  const news = career.data.news.filter((n) => kind === "all" || n.kind === kind || (kind === "winner" && (n.kind === "champion" || n.kind === "upset")));
  return (
    <Page title="News">
      <Tabs label="Show" value={kind} onChange={(k) => { setKind(k); setMost(40); }} items={[["all", "Everything"], ["you", "About you"], ["winner", "Results"], ["title", "New titles"]]} />
      {news.length ? <NewsRows news={news.slice(0, most)} /> : <p className="c-muted">Nothing here yet.</p>}
      {news.length > most && <button className="pill" onClick={() => setMost(most + 40)}>Show older news</button>}
    </Page>
  );
}
