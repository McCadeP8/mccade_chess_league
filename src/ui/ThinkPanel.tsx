/** What thinking has shown you so far: the moves still standing, the signals, and the buttons that move your clock on. */
import type { CSSProperties } from "react";
import type { Signal } from "../insight/insight";
import type { Seen, Thinker } from "../insight/thinker";

export const spanText = (ms: number) => { const s = Math.round(ms / 1000), m = Math.floor(s / 60); return s < 60 ? `${s} sec` : s % 60 ? `${m}:${String(s % 60).padStart(2, "0")} min` : `${m} min`; };
const signalText = (s: Signal) => s.kind === "mate" ? (s.side === "you" ? `Mate in ${s.mateIn}` : `Mate in ${s.mateIn} against you`) : s.kind === "onlyMove" ? "Only one move holds" : s.kind === "tactic" ? `A tactic starts on ${s.squares[0]}` : `Danger on ${s.squares.join(" and ")}`;

export function ThinkPanel({ thinker, seen, thinkingMs, yours, over, canJump, only, onJump, onPlay, onPoint }: {
  thinker: Thinker; seen: Seen | null; thinkingMs: number; yours: boolean; over: boolean; canJump: (ms: number) => boolean;
  /** Touch-move: the square you have to move from. */ only: string | null;
  onJump: (ms: number) => void; onPlay: (uci: string) => void; onPoint: (uci: string | null) => void;
}) {
  const left = seen?.left.length ?? 0, throb = seen?.signals.some((s) => s.kind === "onlyMove");
  return (
    <section className={`think${throb ? " throb" : ""}`} aria-label="What you see">
      <div className="think-head"><b>{!yours ? "Their move" : seen ? `${left} move${left === 1 ? "" : "s"} left` : "Your move"}</b><span>{yours && thinkingMs >= 1000 ? `Thinking for ${spanText(thinkingMs)}` : ""}</span></div>
      <div className="signals" role="status">{seen?.signals.map((s) => <span key={s.kind} className={`signal ${s.kind}${s.side === "them" ? " bad" : ""}`}>{signalText(s)}</span>)}</div>
      <ul className="think-list">
        {seen?.list.map((m) => (
          <li key={m.uci} className={m.crossed ? (m.locked ? "crossed locked" : "crossed") : m.liked >= 1 ? "liked sure" : m.liked > 0 ? "liked" : ""}>
            <button disabled={m.locked || (only !== null && !m.uci.startsWith(only))} title={m.locked ? "An obvious blunder: you will not play it" : m.crossed ? "Crossed out, but you can still play it" : m.liked >= 1 ? "You have looked down this line and like it" : m.liked > 0 ? "You are starting to like this one" : undefined}
              aria-label={m.liked >= 1 ? `${m.san}, looks good` : undefined} style={m.liked > 0 ? { "--liked": `${Math.round(m.liked * 100)}%` } as CSSProperties : undefined}
              onClick={() => onPlay(m.uci)} onPointerEnter={() => onPoint(m.uci)} onPointerLeave={() => onPoint(null)} onFocus={() => onPoint(m.uci)} onBlur={() => onPoint(null)}>{m.san}</button>
          </li>
        ))}
        {!seen && <li className="think-wait">{over ? "The game is over." : yours ? "Taking in the position…" : "Your moves will be listed here when it is your turn."}</li>}
      </ul>
      {seen?.plan && <div className="plan-card"><b>{seen.plan.name}</b><p>{seen.plan.idea}</p><ul>{(thinker.side === "w" ? seen.plan.white : seen.plan.black).map((x) => <li key={x}>{x}</li>)}</ul></div>}
      <div className="jumps" role="group" aria-label="Think for longer">{thinker.jumps.map((ms) => <button key={ms} disabled={over || !yours || !canJump(ms)} onClick={() => onJump(ms)}>+{spanText(ms)}</button>)}</div>
    </section>
  );
}
