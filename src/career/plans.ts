/**
 * Plan cards: the ten most common pawn structures, with what each side wants.
 * Hand-written, since the engine gives scores and not reasons. When the pawns
 * do not match a structure exactly, there is no card.
 */
export type StructureId = "carlsbad" | "isolani" | "hanging" | "maroczy" | "french" | "kingsIndian" | "scheveningen" | "caroSlav" | "stonewall" | "benoni";
export type Side = "w" | "b";
interface Card {
  readonly name: string;
  /** What gives the structure its character. */
  readonly idea: string;
  /** Plans for the side that owns the structure, and for the other. Squares and colors in braces are written as if the owner were White. */
  readonly owner: readonly string[]; readonly other: readonly string[];
}
export interface PlanCard { readonly id: StructureId; readonly name: string; readonly idea: string; readonly owner: Side; readonly white: readonly string[]; readonly black: readonly string[] }

const CARDS: Record<StructureId, Card> = {
  carlsbad: {
    name: "Carlsbad structure",
    idea: "One side has the half-open c-file, the other the half-open e-file.",
    owner: [
      "Minority attack: push the b-pawn to {b5} (rook on the b-file) and trade on {c6}, leaving a weak pawn there or on {d5}.",
      "Or play in the center: prepare {e4} with a pawn on {f3}.",
      "Aim a knight at {c5}, and double rooks on the c-file once the queenside opens.",
    ],
    other: [
      "Use the half-open e-file and put a knight on {e4}, then attack the king with your pieces.",
      "Slow the minority attack with a pawn on {a5} or a knight heading for {c4}.",
      "Trade the {light}-squared bishops if you can: yours is usually the worse one.",
    ],
  },
  isolani: {
    name: "Isolated queen's pawn",
    idea: "The pawn on {d4} gives space and open lines now, but it is a target in an endgame.",
    owner: [
      "Keep pieces on and play actively: a knight on {e5}, rooks on the d- and e-files, bishop and queen aimed at the king.",
      "Watch for the break {d5}: it opens everything while your pieces are better placed.",
      "Avoid trading minor pieces without a reason.",
    ],
    other: [
      "Blockade the pawn: a knight on {d5} is ideal.",
      "Trade minor pieces, above all knights. The fewer remain, the weaker the pawn.",
      "Then attack it with rooks on the d-file and your queen behind them.",
    ],
  },
  hanging: {
    name: "Hanging pawns",
    idea: "The pawns on {c4} and {d4} control the center, but no other pawn can protect them.",
    owner: [
      "Keep them side by side, where they guard {b5}, {c5}, {d5} and {e5}.",
      "Prepare the break {d5} to open lines for your bishops and rooks.",
      "Keep pieces on: you have the space and the half-open b- and e-files.",
    ],
    other: [
      "Attack both pawns with rooks on the c- and d-files until one has to advance.",
      "When one does, blockade it and occupy the square it leaves weak.",
      "Trade pieces, and hit the pawns with a pawn on {b5} or {e5} at the right moment.",
    ],
  },
  maroczy: {
    name: "Maróczy bind",
    idea: "Pawns on {c4} and {e4} hold back the freeing move {d5}.",
    owner: [
      "Keep {d5} under control. Your space matters most while all the pieces are on.",
      "Put a knight on {d5}; if it is taken, recapturing with a pawn gives space and pressure on the half-open file next to it.",
      "Avoid easy trades and expand slowly, on either wing.",
    ],
    other: [
      "Trade a pair or two of minor pieces to get room to move.",
      "Prepare the breaks {b5} and {d5}; {f5} is another way to hit the center.",
      "Press on the pawn on {c4} along the half-open c-file, with a knight on {c5} or {e5}.",
    ],
  },
  french: {
    name: "French chain",
    idea: "The pawns on {d4} and {e5} point at the kingside. The other side hits the chain at its base.",
    owner: [
      "Play where the chain points: the kingside, with {f4}-{f5} or with pieces.",
      "Hold {d4} firmly; it supports the whole chain.",
      "The other side's {light}-squared bishop is often shut in. Keep it that way.",
    ],
    other: [
      "Attack the base with the break {c5}, then add pressure on {d4} with a knight on {c6} and the queen on {b6}.",
      "The second break is {f6}, against the head of the chain.",
      "Find a job for the bishop shut in behind {e6}, or trade it.",
    ],
  },
  kingsIndian: {
    name: "King's Indian chain",
    idea: "The center is locked, so each side attacks on the wing its chain points to. Speed matters.",
    owner: [
      "Attack on the queenside with the break {c5}, often after {b4}.",
      "Open the c-file and head for {c7} and {d6}.",
      "Watch the kingside: if the pawn storm comes, answer it with {f3} and keep defenders near the king.",
    ],
    other: [
      "Attack on the kingside with the break {f5}. If the pawn can go on to {f4}, follow with the g-pawn.",
      "Move the knight from {f6} so the f-pawn can advance.",
      "Hold the queenside just long enough, and keep {c5} and {d6} covered.",
    ],
  },
  scheveningen: {
    name: "Open Sicilian, small center",
    idea: "The pawns on {d6} and {e6} guard the center from behind. The other side has more space.",
    owner: [
      "Use your space for a kingside attack: {f4} and {f5}, or {g4}-{g5} to chase the knight from {f6}.",
      "Watch for {e5}, which opens lines when the center is loose.",
      "Look out for sacrifices on {d5}, {e6} and {b5} if the king is still in the middle.",
    ],
    other: [
      "Press down the half-open c-file; {c4} is a fine square for a knight, and giving up a rook on {c3} can be strong.",
      "Expand with {a6} and {b5}, then {b4} to chase the knight that guards {e4}.",
      "The freeing move is {d5}. Play it when it works, above all against a wing attack.",
    ],
  },
  caroSlav: {
    name: "Caro-Kann and Slav formation",
    idea: "The pawn on {d4} has more space; the pawns on {c6} and {e6} are solid and hard to attack.",
    owner: [
      "Use the extra space: keep pieces on, and put a knight on {e5}.",
      "Prepare the break {d5} with your pieces behind it.",
      "Be ready for {c5} and {e5}: they are the moves the other side needs.",
    ],
    other: [
      "Free yourself with the break {c5}, or {e5} if you can support it.",
      "Use {d5} as a post for a knight while no pawn can chase it away.",
      "Trading a pair or two of minor pieces eases the lack of space.",
    ],
  },
  stonewall: {
    name: "Stonewall",
    idea: "Pawns on {d4}, {e3} and {f4} lock the center and grip {e5}, at the cost of a hole on {e4}.",
    owner: [
      "Put a knight on {e5}: no pawn can easily chase it away.",
      "Attack the king with pieces, often with a rook on {f3} and {h3} or with {g4}.",
      "Your bishop behind the chain is the problem piece. Bring it out through {d2}-{e1}-{h4} or by {b3}, or trade it.",
    ],
    other: [
      "Use the hole on {e4}: a knight there is hard to move.",
      "Trade the bishop that attacks {h7}, for example with {b6} and a bishop on {a6}.",
      "Open the queenside with {c5}, and trade off the knight on {e5}; {f6} can also chase it if {e6} stays safe.",
    ],
  },
  benoni: {
    name: "Benoni structure",
    idea: "A central majority against a queenside majority. The pawn on {d5} gives space.",
    owner: [
      "Prepare the break {e5}, usually supported by {f4}.",
      "Aim a knight at {c4}, where it attacks {d6}.",
      "Hold back {b5} with a pawn on {a4}.",
    ],
    other: [
      "Use your queenside majority: {a6} and {b5}, then {c4} and a knight to {c5} or {d3}.",
      "Press on {e4} along the half-open e-file.",
      "Keep a bishop on the long diagonal from {g7}, and guard the pawn on {d6}.",
    ],
  },
};

/** One side's pawns by file (a = 0): the ranks they stand on, counted from the owner of the structure. */
type Pawns = readonly (readonly number[])[];
interface View { readonly mine: Pawns; readonly theirs: Pawns }
function view(board: string, owner: Side): View {
  const mine: number[][] = Array.from({ length: 8 }, () => []), theirs: number[][] = Array.from({ length: 8 }, () => []);
  board.split("/").forEach((row, r) => {
    let file = 0;
    for (const c of row) {
      if (/\d/.test(c)) { file += Number(c); continue; }
      if (c === "P" || c === "p") (((c === "P") === (owner === "w")) ? mine : theirs)[file]!.push(owner === "w" ? 8 - r : r + 1);
      file++;
    }
  });
  return { mine, theirs };
}
const FILES = "abcdefgh";
const on = (p: Pawns, ...squares: string[]) => squares.some((s) => p[FILES.indexOf(s[0]!)]!.includes(Number(s[1])));
const none = (p: Pawns, files: string) => [...files].every((f) => !p[FILES.indexOf(f)]!.length);

/** Seen from the owner's side, as if they were White. */
const TESTS: Record<StructureId, (v: View) => boolean> = {
  carlsbad: ({ mine, theirs }) => on(mine, "d4") && on(mine, "e2", "e3") && none(mine, "c") && on(mine, "b2", "b3", "b4", "b5") && on(theirs, "d5") && on(theirs, "c6", "c7") && on(theirs, "b7", "b6", "b5") && none(theirs, "e"),
  isolani: ({ mine, theirs }) => on(mine, "d4") && none(mine, "ce") && none(theirs, "d") && (on(theirs, "e6", "e7") ? none(theirs, "c") : none(theirs, "e") && on(theirs, "c6", "c7")),
  hanging: ({ mine, theirs }) => on(mine, "c4") && on(mine, "d4") && none(mine, "be") && none(theirs, "cd") && on(theirs, "e6", "e7") && on(theirs, "b7", "b6"),
  maroczy: ({ mine, theirs }) => on(mine, "c4") && on(mine, "e4") && none(mine, "d") && on(mine, "b2", "b3") && none(theirs, "c") && on(theirs, "d6", "d7") && on(theirs, "e6", "e7"),
  french: ({ mine, theirs }) => on(mine, "d4") && on(mine, "e5") && !on(mine, "c4", "c5") && on(theirs, "d5") && on(theirs, "e6") && !on(theirs, "c4"),
  kingsIndian: ({ mine, theirs }) => on(mine, "d5") && on(mine, "e4") && on(mine, "c4", "c5") && on(theirs, "d6") && on(theirs, "e5") && on(theirs, "c7"),
  scheveningen: ({ mine, theirs }) => on(mine, "e4") && none(mine, "d") && on(mine, "c2", "c3") && none(theirs, "c") && on(theirs, "d6") && on(theirs, "e6"),
  caroSlav: ({ mine, theirs }) => on(mine, "d4") && none(mine, "c") !== none(mine, "e") && !on(mine, "e5", "c5") && none(theirs, "d") && on(theirs, "c6") && on(theirs, "e6"),
  stonewall: ({ mine, theirs }) => on(mine, "d4") && on(mine, "e3") && on(mine, "f4") && on(mine, "c2", "c3") && on(theirs, "d5") && !on(theirs, "e4", "e5"),
  benoni: ({ mine, theirs }) => on(mine, "d5") && on(mine, "e2", "e3", "e4") && none(mine, "c") && on(theirs, "d6") && on(theirs, "c5") && none(theirs, "e") && on(theirs, "b7", "b6", "b5"),
};

/** The structure on the board, or null when none fits, several do, or too few pieces are left for a plan. */
export function detectStructure(fen: string): { readonly id: StructureId; readonly owner: Side } | null {
  const board = fen.split(" ")[0]!;
  if ((board.match(/[nbrq]/gi) ?? []).length < 6) return null;
  // Doubled pawns change the plans.
  const views = (["w", "b"] as const).map((owner) => ({ owner, v: view(board, owner) }));
  if ([...views[0]!.v.mine, ...views[0]!.v.theirs].some((f) => f.length > 1)) return null;
  const hits = views.flatMap(({ owner, v }) => (Object.keys(TESTS) as StructureId[]).filter((id) => TESTS[id](v)).map((id) => ({ id, owner })));
  return hits.length === 1 ? hits[0]! : null;
}

/** The plan card for a position, with the plans of both sides, or null. */
export function planCard(fen: string): PlanCard | null {
  const hit = detectStructure(fen);
  if (!hit) return null;
  const { id, owner } = hit, card = CARDS[id];
  const text = (s: string) => s.replace(/\{([a-h])([1-8])\}/g, (_, f: string, r: string) => f + (owner === "w" ? r : 9 - Number(r))).replaceAll("{light}", owner === "w" ? "light" : "dark");
  const mine = card.owner.map(text), theirs = card.other.map(text);
  return { id, name: card.name, idea: text(card.idea), owner, white: owner === "w" ? mine : theirs, black: owner === "w" ? theirs : mine };
}
