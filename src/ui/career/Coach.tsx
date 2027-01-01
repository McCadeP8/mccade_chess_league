/** Your coach, looking in between games. What to say and when is decided in src/career/coaching.ts. */
import { useEffect, useRef, useState } from "react";
import { coachHeard, coachQuiet, coachSays, type CoachNote } from "../../career/coaching";
import { useCareer, type CareerView } from "./context";

/** Screens where a word does not get in the way. Never over a review, a result or a board. */
const HERE: readonly CareerView["at"][] = ["home", "event", "calendar"];
export function Coach() {
  const { career, view } = useCareer(), [note, setNote] = useState<CoachNote | null>(null);
  const here = HERE.includes(view.at), last = career.data.games[0];
  // The review is where most of it comes from, so wait for it, but not for ever.
  const waiting = !!last?.insight;
  useEffect(() => {
    if (note || !here) return;
    const t = setTimeout(() => setNote(coachSays(career)), waiting ? 6000 : 500);
    return () => clearTimeout(t);
  }, [career, here, note, waiting, last?.id, career.data.coach]);
  return note && here ? <CoachBox note={note} onClose={() => setNote(null)} /> : null;
}
export function CoachBox({ note, onClose }: { note: CoachNote; onClose: () => void }) {
  const { act, go } = useCareer(), box = useRef<HTMLDivElement>(null), main = useRef<HTMLButtonElement>(null);
  const done = (quiet = false) => { act((c) => { coachHeard(c, note.id); if (quiet) coachQuiet(c, true); }); onClose(); };
  const { step } = note, follow = () => { done(); if (step) go(step.to === "review" ? { at: "review", gameId: step.gameId } : { at: step.to }); };
  const leave = useRef(done);
  leave.current = done;
  useEffect(() => {
    const before = document.activeElement as HTMLElement | null;
    main.current?.focus({ preventScroll: true });
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape") { e.stopPropagation(); leave.current(); return; }
      if (e.key !== "Tab" || !box.current) return;
      const all = [...box.current.querySelectorAll<HTMLElement>("button")], i = all.indexOf(document.activeElement as HTMLElement);
      e.preventDefault();
      all[(i + (e.shiftKey ? all.length - 1 : 1)) % all.length]?.focus();
    };
    window.addEventListener("keydown", key, true);
    return () => { window.removeEventListener("keydown", key, true); before?.focus?.({ preventScroll: true }); };
  }, []);
  return (
    <div className="coach-room">
      <div ref={box} className="coach" role="dialog" aria-modal="true" aria-labelledby="coach-title" aria-describedby="coach-text">
        <span className="coach-face" aria-hidden="true">♝</span>
        <div className="coach-says"><small>Your coach</small><h2 id="coach-title">{note.title}</h2><div id="coach-text">{note.text.map((t) => <p key={t}>{t}</p>)}</div></div>
        <div className="coach-buttons">
          {step && <button ref={main} className="btn btn-gold" onClick={follow}>{step.label}</button>}
          <button ref={step ? undefined : main} className={`btn ${step ? "btn-dark" : "btn-gold"}`} onClick={() => done()}>Got it</button>
          <button className="c-link coach-quiet" onClick={() => done(true)}>Stop these messages</button>
        </div>
      </div>
    </div>
  );
}
