import type { CSSProperties, ReactNode } from "react";
import { countryCode } from "../players/names";
import type { AnyTitle } from "../tournament/types";

/** A name plate in a player's own colours, as at the poker table. */
export function Plate({ name, country, main, accent, elo, title = "", line, children }: { name: string; country: string; main: string; accent: string; elo: number; title?: AnyTitle; line?: ReactNode; children?: ReactNode }) {
  return (
    <div className="plate" style={{ "--main": main, "--accent": accent } as CSSProperties}>
      <span className={`fi fi-${countryCode(country)} flag`} title={country} />
      <div className="plate-text">
        <div className="plate-name">{title && <b className="title">{title}</b>}<span>{name || "Your name"}</span></div>
        <div className="plate-line"><b>{elo}</b>{line ? <> · {line}</> : null}</div>
      </div>
      {children}
    </div>
  );
}
