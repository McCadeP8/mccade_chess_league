/** Career rating and solo strength over time, on one scale. */
import { useState } from "react";
import type { CareerData } from "../../career/career";
import { shortDate } from "./career-parts";

type History = CareerData["soloHistory"];
/** The first entry holds a rating, from placement; later ones hold the average loss, or -1 before there is one. */
const W = 640, H = 220, L = 44, R = 12, T = 12, B = 26;
export function SoloChart({ history }: { history: History }) {
  const [at, setAt] = useState<number | null>(null), rows = history;
  if (rows.length < 2) return <p className="c-muted">The chart begins after your first month.</p>;
  const all = rows.flatMap((r) => (r.solo === null ? [r.elo] : [r.elo, r.solo])), low = Math.floor((Math.min(...all) - 20) / 100) * 100, high = Math.ceil((Math.max(...all) + 20) / 100) * 100;
  const x = (i: number) => L + ((W - L - R) * i) / (rows.length - 1), y = (v: number) => T + ((H - T - B) * (high - v)) / (high - low), step = Math.max(100, Math.ceil((high - low) / 400) * 100);
  const line = (f: (r: (typeof rows)[number]) => number | null) => rows.map((r, i) => ({ i, v: f(r) })).filter((p) => p.v !== null).map((p, n) => `${n ? "L" : "M"}${x(p.i).toFixed(1)} ${y(p.v!).toFixed(1)}`).join("");
  const now = rows[at ?? rows.length - 1]!, ticks = Array.from({ length: Math.floor((high - low) / step) + 1 }, (_, i) => low + i * step);
  const near = (e: { clientX: number; currentTarget: SVGSVGElement }) => { const b = e.currentTarget.getBoundingClientRect(); setAt(Math.max(0, Math.min(rows.length - 1, Math.round(((((e.clientX - b.left) / b.width) * W - L) / (W - L - R)) * (rows.length - 1))))); };
  return (
    <figure className="c-chart">
      <figcaption aria-live="polite"><span><i className="elo" />Career rating <b>{now.elo}</b></span><span><i className="solo" />Solo strength <b>{now.solo ?? "not known yet"}</b></span><span className="c-muted">{shortDate(now)}</span></figcaption>
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`Career rating ${now.elo}, solo strength ${now.solo ?? "not known yet"}, ${shortDate(now)}. Use the arrow keys to look at other months.`} tabIndex={0} onPointerMove={near} onPointerDown={near} onPointerLeave={() => setAt(null)} onBlur={() => setAt(null)}
        onKeyDown={(e) => { const by = e.key === "ArrowLeft" ? -1 : e.key === "ArrowRight" ? 1 : 0; if (by) { e.preventDefault(); setAt((v) => Math.max(0, Math.min(rows.length - 1, (v ?? rows.length - 1) + by))); } }}>
        {ticks.map((t) => <g key={t}><line x1={L} x2={W - R} y1={y(t)} y2={y(t)} className="grid" /><text x={L - 8} y={y(t) + 4} textAnchor="end">{t}</text></g>)}
        <text x={L} y={H - 6}>{shortDate(rows[0]!)}</text><text x={W - R} y={H - 6} textAnchor="end">{shortDate(rows.at(-1)!)}</text>
        <path d={line((r) => r.solo)} className="solo" /><path d={line((r) => r.elo)} className="elo" />
        {at !== null && <line x1={x(at)} x2={x(at)} y1={T} y2={H - B} className="cross" />}
        {now.solo !== null && <circle cx={x(at ?? rows.length - 1)} cy={y(now.solo)} r={5} className="solo" />}<circle cx={x(at ?? rows.length - 1)} cy={y(now.elo)} r={5} className="elo" />
      </svg>
      <details><summary>Show as a table</summary><table className="c-table"><thead><tr><th scope="col">Month</th><th scope="col">Career rating</th><th scope="col">Solo strength</th></tr></thead><tbody>{rows.map((r, i) => <tr key={i}><td>{shortDate(r)}</td><td>{r.elo}</td><td>{r.solo ?? "–"}</td></tr>)}</tbody></table></details>
    </figure>
  );
}
