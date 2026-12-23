/** The Hall of Fame: retired careers, and the records of this world. */
import { REAL_PEAK, records, type Held } from "../../career/legacy";
import { Card, flag, Page, Person, plural } from "./career-parts";
import { useCareer } from "./context";

export function Hall() {
  const { career } = useCareer(), { hall } = career.data, r = records(career.world);
  const row = (name: string, h: Held | null | undefined, value: (h: Held) => string) => <div><dt>{name}</dt><dd>{h ? <><Person id={h.id} known={{ name: h.name, country: career.world.past[h.id]?.country ?? "" }} /><small>{value(h)}</small></> : <span className="c-muted">Nobody yet</span>}</dd></div>;
  return (
    <Page title="Hall of Fame">
      <Card title="Careers">{hall.length ? <ul className="c-list">{[...hall].reverse().map((h) => <li key={h.id} className="c-trophy gold"><span aria-hidden="true">♔</span><span><b>{flag(h.country)} {h.title && <b className="title">{h.title}</b>}{h.name}</b><small>{h.from} to {h.to}, highest rating {h.peakElo}{h.highlights.length ? `. ${h.highlights.join(", ")}` : ""}</small></span></li>)}</ul> : <p className="c-muted">Empty for now. Every career in this world gets its place here on retirement.</p>}</Card>
      <Card title="World records"><dl className="c-facts">
        {row("Highest rating", r.peak, (h) => String(h.value))}
        {row("Longest reign", r.longestReign, (h) => (h.value < 52 ? plural(h.value, "week") : `${(h.value / 52).toFixed(1)} years`))}
        {row("Most title defences", r.mostDefences, (h) => String(h.value))}
        {row("Youngest champion", r.youngestChampion, (h) => `${h.value} years old`)}
        {row("Most triple crowns", r.tripleCrowns[0], (h) => String(h.value))}
      </dl><p className="c-muted">{r.beatsRealPeak ? `That rating is higher than anyone has reached in real life: ${REAL_PEAK}, by Magnus Carlsen.` : `The highest rating in real life is ${REAL_PEAK}, by Magnus Carlsen.`}</p></Card>
    </Page>
  );
}
