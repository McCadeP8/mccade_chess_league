/** What the review is drawn from: the bar beside the board, the graph of the game, grades and accuracy. */
import type { MouseEvent } from "react";
import { winPercent } from "../../career/review";
import { accuracy, GRADE, GRADES, type Grade, type GradedMove } from "../../insight/grade";
import { mateIn } from "../../insight/analyse";
import type { Scan } from "../../insight/scan";
import type { Side } from "./train-lib";
import "./review.css";

/** The moves worth a second look. */
export const isBad = (g: Grade) => g === "inaccuracy" || g === "miss" || g === "mistake" || g === "blunder";
/** +1.4, −0.3 or M3, from White's side. */
export function shortEval(cp: number): string {
  const m = mateIn(cp);
  if (m === 0) return "#";
  return m !== null ? `${cp < 0 ? "−" : ""}M${Math.abs(m)}` : `${cp < -4 ? "−" : cp > 4 ? "+" : ""}${(Math.abs(cp) / 100).toFixed(1)}`;
}
/** cp from White's side, or undefined while it is not known. */
export function SideBar({ cp, flipped }: { cp?: number; flipped: boolean }) {
  const white = cp === undefined ? 50 : winPercent(cp), ahead = (cp ?? 0) >= 0, low = ahead !== flipped;
  return <div className="rv-bar" role="img" aria-label={cp === undefined ? "Working out how it stands" : `How it stands: ${shortEval(cp)}`}><i style={{ height: `${white}%`, [flipped ? "top" : "bottom"]: 0 }} />{cp !== undefined && <b className={`${low ? "low" : "high"} ${ahead ? "on-white" : ""}`}>{shortEval(cp).replace("−", "").replace("+", "")}</b>}</div>;
}
export const Mark = ({ grade }: { grade: Grade }) => <span className={`rv-mark g-${grade}`} title={`${GRADE[grade].name}: ${GRADE[grade].means}`}>{GRADE[grade].mark}</span>;

/** White's chances through the game. Click anywhere to go there. */
export function Graph({ scan, graded, total, at, onAt }: { scan: Scan; graded: readonly GradedMove[]; total: number; at: number; onAt: (n: number) => void }) {
  const x = (n: number) => (100 * n) / Math.max(1, total), white = (n: number) => { const s = scan[n]!; return winPercent(n % 2 ? -s.cp : s.cp); };
  const points = scan.map((_, n) => `${x(n)},${100 - white(n)}`);
  const pick = (e: MouseEvent<HTMLDivElement>) => { const r = e.currentTarget.getBoundingClientRect(); onAt(Math.round(((e.clientX - r.left) / r.width) * total)); };
  return (
    <div className="rv-graph" onClick={pick} title="Click to go to that point of the game" aria-hidden="true">
      <svg viewBox="0 0 100 100" preserveAspectRatio="none">{points.length > 1 && <polygon points={`0,100 ${points.join(" ")} ${x(scan.length - 1)},100`} />}<line x1="0" x2="100" y1="50" y2="50" /></svg>
      {graded.filter((g) => isBad(g.grade) || g.grade === "brilliant" || g.grade === "great").map((g) => <i key={g.ply} className={`g-${g.grade}`} style={{ left: `${x(g.ply + 1)}%`, top: `${100 - white(g.ply + 1)}%` }} />)}
      <b style={{ left: `${x(at)}%` }} />
    </div>
  );
}
/** Both sides' accuracy and how many moves of each grade. A count goes to the next such move. */
export function Scores({ graded, me, them, onGrade }: { graded: readonly GradedMove[]; me: Side; them: string; onGrade: (grade: Grade, color: Side) => void }) {
  const other = me === "w" ? "b" : "w", count = (g: Grade, c: Side) => graded.filter((m) => m.grade === g && m.color === c).length, percent = (c: Side) => { const a = accuracy(graded, c); return a === null ? "–" : a.toFixed(1); };
  const cell = (g: Grade, c: Side) => { const n = count(g, c); return <td>{n ? <button onClick={() => onGrade(g, c)} aria-label={`${n} ${GRADE[g].name}, ${c === me ? "you" : them}: go to the next`}>{n}</button> : <span>0</span>}</td>; };
  return (
    <table className="rv-scores">
      <thead><tr><td /><th scope="col">You</th><th scope="col">{them}</th></tr></thead>
      <tbody>
        <tr className="rv-accuracy"><th scope="row">Accuracy<small>100 is every move as good as the best</small></th><td><b>{percent(me)}</b></td><td><b>{percent(other)}</b></td></tr>
        {GRADES.filter((g) => count(g, "w") + count(g, "b") > 0).map((g) => <tr key={g}><th scope="row"><Mark grade={g} /> {GRADE[g].name}<small>{GRADE[g].means}</small></th>{cell(g, me)}{cell(g, other)}</tr>)}
      </tbody>
    </table>
  );
}
