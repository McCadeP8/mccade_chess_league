/** The world rankings at each speed, and who the champions are. */
import { useMemo, useState } from "react";
import { COUNTRIES } from "../../players/names";
import { SPEEDS, type Speed } from "../../players/pool";
import { USER } from "../../tournament/types";
import { ageIn } from "../../career/league";
import { cap, Card, Page, Person, ranked, rankOf, Tabs } from "./career-parts";
import { useCareer } from "./context";

const SIZE = 50, HOMES = COUNTRIES.map((c) => c.country).sort();
export function Champions() {
  const { career } = useCareer(), { champions, reigns } = career.world;
  return <dl className="c-facts">{([["World Champion", "classical"], ["World Rapid Champion", "rapid"], ["World Blitz Champion", "blitz"]] as const).map(([name, s]) => {
    const id = champions[s], reign = reigns.findLast((r) => r.speed === s && !r.to);
    return <div key={s}><dt>{name}</dt><dd>{id === null ? "Decided in December" : <><Person id={id} />{reign && <small>since {reign.from.year}</small>}</>}</dd></div>;
  })}</dl>;
}
export function Rankings() {
  const { career } = useCareer(), [speed, setSpeed] = useState<Speed>("classical"), [query, setQuery] = useState(""), [country, setCountry] = useState(""), [page, setPage] = useState(0);
  const all = ranked(career, speed);
  const list = useMemo(() => { const q = query.trim().toLowerCase(); return all.filter((p) => (!country || p.country === country) && (!q || p.name.toLowerCase().includes(q))); }, [all, query, country]);
  const pages = Math.max(1, Math.ceil(list.length / SIZE)), at = Math.min(page, pages - 1), mine = list.findIndex((p) => p.id === USER);
  return (
    <Page title="World rankings" note={`${all.length.toLocaleString("en-US")} players`}>
      <Card title="Champions"><Champions /></Card>
      <Tabs label="Speed" value={speed} onChange={(s) => { setSpeed(s); setPage(0); }} items={[...SPEEDS].reverse().map((s) => [s, cap(s)] as const)} />
      <div className="pool-filters c-filters">
        <input aria-label="Search players" placeholder="Search by name" value={query} onChange={(e) => { setQuery(e.target.value); setPage(0); }} />
        <select aria-label="Country" value={country} onChange={(e) => { setCountry(e.target.value); setPage(0); }}><option value="">Every country</option>{HOMES.map((c) => <option key={c}>{c}</option>)}</select>
        {mine >= 0 && <button className="pill" onClick={() => setPage(Math.floor(mine / SIZE))}>Find me</button>}
      </div>
      {list.length ? <table className="c-table"><thead><tr><th scope="col">Place</th><th scope="col">Player</th><th scope="col" className="c-wide">Age</th><th scope="col">Rating</th></tr></thead>
        <tbody>{list.slice(at * SIZE, (at + 1) * SIZE).map((p) => <tr key={p.id} className={p.id === USER ? "me" : ""}><td>{rankOf(career, p.id, speed)}</td><td><Person id={p.id} /></td><td className="c-wide">{ageIn(p, career.world.year)}</td><td>{p.ratings[speed]}</td></tr>)}</tbody></table>
        : <p className="c-muted">Nobody matches. Try another name or country.</p>}
      {pages > 1 && <div className="wrap c-pager"><button className="pill" disabled={!at} onClick={() => setPage(at - 1)}>← Higher</button><span aria-live="polite">Page {at + 1} of {pages}</span><button className="pill" disabled={at >= pages - 1} onClick={() => setPage(at + 1)}>Lower →</button></div>}
    </Page>
  );
}
