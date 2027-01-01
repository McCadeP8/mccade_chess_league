/** What makes the game at home on a phone: knowing when to use the small layout, a sheet that slides up, and keeping the screen awake. */
import { useEffect, useRef, useSyncExternalStore, type ReactNode } from "react";

const match = (query: string) => (typeof matchMedia === "undefined" ? null : matchMedia(query));
export function useMedia(query: string): boolean {
  return useSyncExternalStore((f) => { const m = match(query); m?.addEventListener("change", f); return () => m?.removeEventListener("change", f); }, () => !!match(query)?.matches, () => false);
}
/** Too narrow, or too low, for the board, the clock and the panel side by side. */
export const SMALL = "(max-width: 980px), (max-height: 520px)";
export const isTouch = () => !!match("(pointer: coarse)")?.matches;

export function Sheet({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  const box = useRef<HTMLDivElement>(null), close = useRef(onClose);
  close.current = onClose;
  useEffect(() => {
    const before = document.activeElement as HTMLElement | null;
    box.current?.focus();
    const key = (e: KeyboardEvent) => { if (e.key === "Escape") { e.stopPropagation(); close.current(); } };
    window.addEventListener("keydown", key, true);
    return () => { window.removeEventListener("keydown", key, true); before?.focus?.({ preventScroll: true }); };
  }, []);
  return (
    <div className="sheet-room" onPointerDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div ref={box} className="sheet" role="dialog" aria-modal="true" aria-label={title} tabIndex={-1}>
        <header><h2>{title}</h2><button className="pill" onClick={onClose}>Close</button></header>
        {children}
      </div>
    </div>
  );
}
/** A long think must not put the phone to sleep. */
export function useAwake(on: boolean) {
  useEffect(() => {
    if (!on || !("wakeLock" in navigator)) return;
    let lock: WakeLockSentinel | null = null, here = true;
    const get = () => { if (document.visibilityState === "visible") navigator.wakeLock.request("screen").then((l) => { if (here) lock = l; else void l.release(); }, () => undefined); };
    get();
    document.addEventListener("visibilitychange", get);
    return () => { here = false; document.removeEventListener("visibilitychange", get); void lock?.release(); };
  }, [on]);
}
