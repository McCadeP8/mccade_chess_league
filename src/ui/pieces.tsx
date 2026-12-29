/**
 * The piece sets, drawn for this game. Each set is a different shape; colours
 * are chosen separately (themes.ts). Drawn on a 100 x 100 square; the CSS
 * variables --fill, --shade and --edge come from the side's colours.
 */
import { memo, useId, type CSSProperties, type ReactNode } from "react";
import type { Color, PieceSymbol } from "chess.js";

export const PIECE_SETS = [
  { id: "carved", name: "Grandmaster", text: "Turned and polished, lit from the left" },
  { id: "staunton", name: "Classic", text: "Flat, with bold outlines" },
  { id: "modern", name: "Modern", text: "Clean, geometric shapes" },
  { id: "pixel", name: "Arcade", text: "Straight from 1985" },
  { id: "token", name: "Medallion", text: "Engraved discs" },
] as const;
export type PieceSet = (typeof PIECE_SETS)[number]["id"];

const BASE = "M24 90 Q22 82 31 80 L69 80 Q78 82 76 90 Z";
const KNIGHT = "M30 80 C29 66 42 60 48 49 C42 53 36 52 32 56 C29 61 21 61 18 55 C15 49 22 42 25 34 C27 27 31 23 36 20 L36 9 L46 17 C66 17 79 38 72 80 Z";

const STAUNTON: Record<PieceSymbol, ReactNode> = {
  p: <><path d="M39 80 C41 68 45 60 44 50 L56 50 C55 60 59 68 61 80 Z" /><path d="M36 51 Q50 42 64 51 Q50 57 36 51 Z" /><circle cx="50" cy="34" r="14" /><path d="M28 90 Q27 81 37 79 L63 79 Q73 81 72 90 Z" /></>,
  r: <><path d="M35 80 C38 66 38 52 37 40 L63 40 C62 52 62 66 65 80 Z" /><path d="M29 18 L38 18 L38 25 L45.5 25 L45.5 18 L54.5 18 L54.5 25 L62 25 L62 18 L71 18 L69 40 L31 40 Z" /><path d={BASE} /></>,
  n: <><path d={KNIGHT} /><path className="line" d="M52 24 C64 32 68 52 64 72" /><circle className="dot" cx="38" cy="32" r="3" /><circle className="dot" cx="23" cy="52" r="1.8" /><path d={BASE} /></>,
  b: <><path d="M38 80 C44 70 45 62 43 54 L57 54 C55 62 56 70 62 80 Z" /><path d="M50 16 C64 26 67 40 58 53 L42 53 C33 40 36 26 50 16 Z" /><path className="line" d="M52 37 L61 27" /><path d="M35 54 Q50 48 65 54 Q50 61 35 54 Z" /><circle cx="50" cy="13" r="5" /><path d={BASE} /></>,
  q: <><path d="M35 80 C42 66 42 56 38 44 L62 44 C58 56 58 66 65 80 Z" /><path d="M24 22 L37 33 L42 16 L50 31 L58 16 L63 33 L76 22 L66 46 L34 46 Z" /><circle cx="24" cy="20" r="4" /><circle cx="42" cy="14" r="4" /><circle cx="58" cy="14" r="4" /><circle cx="76" cy="20" r="4" /><path d="M33 47 Q50 41 67 47 Q50 54 33 47 Z" /><path d={BASE} /></>,
  k: <><path d="M35 80 C42 66 42 56 39 45 L61 45 C58 56 58 66 65 80 Z" /><path d="M46.5 6 L53.5 6 L53.5 11 L59 11 L59 17.5 L53.5 17.5 L53.5 24 L46.5 24 L46.5 17.5 L41 17.5 L41 11 L46.5 11 Z" /><path d="M31 29 Q50 17 69 29 L63 46 L37 46 Z" /><path d="M33 47 Q50 41 67 47 Q50 54 33 47 Z" /><path d={BASE} /></>,
};

/** Turned on a lathe: every part is shaded on its own, so it looks round. "ball" parts are lit like a sphere. */
const PLINTH = <><path d="M22 93 L22 89 C22 85 26 83 30 82 L70 82 C74 83 78 85 78 89 L78 93 Q50 97 22 93 Z" /><path d="M29 82 C29 77 33 75 36 74 L64 74 C67 75 71 77 71 82 Q50 86 29 82 Z" /></>;
const CARVED: Record<PieceSymbol, ReactNode> = {
  p: <>{PLINTH}<path d="M37 74 C43 67 45 59 45 50 L55 50 C55 59 57 67 63 74 Q50 77 37 74 Z" /><path d="M35 48.5 C35 45 41 44 50 44 C59 44 65 45 65 48.5 C65 52 59 53 50 53 C41 53 35 52 35 48.5 Z" /><circle className="ball" cx="50" cy="31.5" r="14" /></>,
  r: <>{PLINTH}<path d="M35 74 C39 64 40 54 39 43 L61 43 C60 54 61 64 65 74 Q50 77 35 74 Z" /><path d="M33 41 C33 38 38 37 50 37 C62 37 67 38 67 41 C67 44 62 45 50 45 C38 45 33 44 33 41 Z" /><path d="M29 15 Q34 16.5 39 16.8 L39 23 L45 23.4 L45 17.2 Q50 17.4 55 17.2 L55 23.4 L61 23 L61 16.8 Q66 16.5 71 15 L68 37 Q50 40 32 37 Z" /></>,
  n: <>{PLINTH}<path d="M34 74 C33 63 43 58 48 47 C43 51 38 51 34 54 C31 57 28 61 24 60 C18 59 16 53 19 48 C23 42 24 37 27 31 C29 26 33 22 37 19 C37 15 38 11 41 7 C44 10 46 12 48 15 C66 16 77 31 76 50 C75 61 69 66 66 74 Q50 77 34 74 Z" /><path className="mane" d="M48 15 C66 16 77 31 76 50 C75 61 69 66 66 74 C64 74.6 62 75 60 75.2 C67 60 69 36 48 15 Z" /><path className="line" d="M48 47 C51 43 52 39 51 35" /><path className="dot" d="M34 31.5 Q38 27 42 30.5 Q38 34 34 31.5 Z" /><circle className="dot" cx="23" cy="53" r="1.7" /></>,
  b: <>{PLINTH}<path d="M36 74 C43 67 45 60 45 53 L55 53 C55 60 57 67 64 74 Q50 77 36 74 Z" /><path d="M35 52 C35 49 41 48 50 48 C59 48 65 49 65 52 C65 55 59 56 50 56 C41 56 35 55 35 52 Z" /><path className="ball" d="M50 15 C60 21 66 31 65 38 C64 44 60 47 57 48.5 Q50 50 43 48.5 C40 47 36 44 35 38 C34 31 40 21 50 15 Z" /><path className="line" d="M53 35 L61 24.5" /><circle className="ball" cx="50" cy="12" r="4.6" /></>,
  q: <>{PLINTH}<path d="M34 74 C42 65 44 56 42 46 L58 46 C56 56 58 65 66 74 Q50 77 34 74 Z" /><path d="M33 45 C33 42 39 41 50 41 C61 41 67 42 67 45 C67 48 61 49 50 49 C39 49 33 48 33 45 Z" /><path d="M27 20 Q31 26 35 24.5 Q39 22 41 17.5 Q44 23.5 50 23.5 Q56 23.5 59 17.5 Q61 22 65 24.5 Q69 26 73 20 C71 29 67 35 64 41 Q50 44 36 41 C33 35 29 29 27 20 Z" /><circle className="ball" cx="50" cy="15.5" r="5.6" /></>,
  k: <>{PLINTH}<path d="M34 74 C42 65 44 57 42 48 L58 48 C56 57 58 65 66 74 Q50 77 34 74 Z" /><path d="M33 47 C33 44 39 43 50 43 C61 43 67 44 67 47 C67 50 61 51 50 51 C39 51 33 50 33 47 Z" /><path d="M30 27 C36 21.5 43 21 50 23.5 C57 21 64 21.5 70 27 C69 33 66 38 64 43 Q50 46 36 43 C34 38 31 33 30 27 Z" /><path d="M46.8 23 L47.6 16.6 L41 17.4 L41 10.6 L47.6 11.4 L46.8 4.5 L53.2 4.5 L52.4 11.4 L59 10.6 L59 17.4 L52.4 16.6 L53.2 23 Z" /></>,
};

const FOOT = <rect x="25" y="78" width="50" height="11" rx="5.5" />;
const MODERN: Record<PieceSymbol, ReactNode> = {
  p: <><path d="M50 40 L67 80 L33 80 Z" /><circle cx="50" cy="36" r="15" /><rect x="29" y="78" width="42" height="11" rx="5.5" /></>,
  r: <><rect x="33" y="22" width="34" height="58" rx="4" /><path className="line" d="M44.5 22 L44.5 36 M55.5 22 L55.5 36" />{FOOT}</>,
  n: <><path d="M34 80 L34 62 L50 46 L24 52 L20 40 L42 18 L68 18 L68 80 Z" /><circle className="dot" cx="45" cy="31" r="3.4" />{FOOT}</>,
  b: <><path d="M50 14 L68 46 L58 80 L42 80 L32 46 Z" /><path className="line" d="M50 32 L50 54 M41 43 L59 43" />{FOOT}</>,
  q: <><path d="M26 24 L50 48 L74 24 L66 80 L34 80 Z" /><circle cx="50" cy="25" r="10" />{FOOT}</>,
  k: <><path d="M30 38 L70 38 L63 80 L37 80 Z" /><path d="M45 10 H55 V18 H63 V28 H55 V38 H45 V28 H37 V18 H45 Z" />{FOOT}</>,
};

/** 12 x 12 sprites. # is the body, o the shine, . is empty; the outline is worked out from the shape. */
const SPRITES: Record<PieceSymbol, string> = {
  p: "............|............|.....##.....|....o###....|....####....|.....##.....|....####....|.....##.....|.....##.....|....####....|...######...|............",
  r: "............|..##.##.##..|..##.##.##..|..o#######..|...######...|...o#####...|...o#####...|...o#####...|...######...|..########..|..########..|............",
  n: "............|....#.#.....|...o####....|..o#.####...|.o#######...|.####.####..|..#..#####..|....#####...|...#####....|..########..|..########..|............",
  b: ".....##.....|....o###....|...o##.##...|...o#.###...|...######...|....####....|...######...|....o##.....|....o###....|...######...|..########..|............",
  q: "#....##....#|##...##...##|.#..o###..#.|.##.####.##.|.##o#######.|..o#######..|...o#####...|....####....|...######...|..########..|..########..|............",
  k: ".....##.....|....####....|.....##.....|..########..|.o#########.|.o####.####.|..o##.####..|...######...|...######...|..########..|..########..|............",
};
function sprite(p: PieceSymbol): ReactNode {
  const rows = SPRITES[p].split("|");
  const at = (x: number, y: number) => { const c = rows[y]?.[x]; return c === "#" || c === "o"; };
  const cells: ReactNode[] = [];
  const u = 100 / 14;
  for (let y = -1; y <= 12; y++) for (let x = -1; x <= 12; x++) {
    const c = at(x, y) ? (rows[y]![x] === "o" ? "shine" : at(x + 1, y) ? "body" : "low") : at(x - 1, y) || at(x + 1, y) || at(x, y - 1) || at(x, y + 1) ? "edge" : "";
    if (c) cells.push(<rect key={`${x},${y}`} className={`px-${c}`} x={(x + 1) * u} y={(y + 1) * u} width={u + 0.3} height={u + 0.3} />);
  }
  return cells;
}
const PIXEL = Object.fromEntries((Object.keys(SPRITES) as PieceSymbol[]).map((p) => [p, sprite(p)])) as Record<PieceSymbol, ReactNode>;

/** Its own gradients, since two sets of colours can be on one page. */
function Carved({ type }: { type: PieceSymbol }) {
  const id = useId().replace(/:/g, "");
  return <>
    <defs>
      <linearGradient id={`${id}t`}><stop className="s-edge" offset="0" /><stop className="s-fill" offset=".16" /><stop className="s-light" offset=".34" /><stop className="s-fill" offset=".56" /><stop className="s-shade" offset="1" /></linearGradient>
      <radialGradient id={`${id}b`} cx=".36" cy=".3" r=".75"><stop className="s-light" offset="0" /><stop className="s-fill" offset=".45" /><stop className="s-shade" offset="1" /></radialGradient>
    </defs>
    <g className="carved" style={{ "--turned": `url(#${id}t)`, "--ball": `url(#${id}b)` } as CSSProperties}>{CARVED[type]}</g>
  </>;
}
export const Piece = memo(function Piece({ type, color, set }: { type: PieceSymbol; color: Color; set: PieceSet }) {
  return (
    <svg className={`piece piece-${color} set-${set}`} viewBox="0 0 100 100" aria-hidden="true">
      {set === "carved" ? <Carved type={type} />
        : set === "pixel" ? <g shapeRendering="crispEdges">{PIXEL[type]}</g>
        : set === "modern" ? <g className="solid">{MODERN[type]}</g>
        : set === "token" ? <><circle className="disc" cx="50" cy="50" r="44" /><circle className="disc-ring" cx="50" cy="50" r="38" /><g className="engraved" transform="translate(14 11) scale(.72)">{STAUNTON[type]}</g></>
        : <g className="solid">{STAUNTON[type]}</g>}
    </svg>
  );
});
