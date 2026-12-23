/**
 * Endgames to play out against the engine. Every goal was checked against the
 * Lichess endgame tablebase (the pawn breakthrough, with 8 pieces, by Stockfish
 * alone) and by Stockfish playing both sides.
 */
export interface Endgame {
  readonly id: string; readonly name: string;
  /** 1 is where to start, 5 is hard for grandmasters. */
  readonly level: 1 | 2 | 3 | 4 | 5;
  readonly fen: string;
  /** Your side, which is also the side to move. */
  readonly side: "w" | "b";
  readonly goal: "win" | "draw";
  readonly hint: string;
}
const endgame = (level: Endgame["level"], id: string, name: string, goal: Endgame["goal"], placement: string, side: Endgame["side"], hint: string): Endgame => ({ id, name, level, fen: `${placement} ${side} - - 0 1`, side, goal, hint });

export const ENDGAMES: readonly Endgame[] = [
  endgame(1, "queen-mate", "Queen against king", "win", "8/8/8/4k3/8/8/8/1Q2K3", "w", "Shrink the king's box with the queen, then bring your own king. Watch for stalemate."),
  endgame(1, "rook-mate", "Rook against king", "win", "8/8/8/4k3/8/8/8/R3K3", "w", "Cut the king off with the rook, and use your king to push it to the edge."),
  endgame(1, "pawn-win", "King in front of the pawn", "win", "4k3/8/4K3/4P3/8/8/8/8", "w", "Step aside with the king and keep control of the square where the pawn queens."),
  endgame(1, "pawn-draw", "Holding against a pawn", "draw", "8/4k3/8/4P3/4K3/8/8/8", "b", "Stay in front of the pawn, and step straight back so you can take the opposition."),
  endgame(2, "outside-pawn", "The outside passed pawn", "win", "8/5p2/4k1p1/8/P3K1P1/5P2/8/8", "w", "Use the far pawn to lure the king away, then collect the pawns it leaves behind."),
  endgame(2, "breakthrough", "The pawn breakthrough", "win", "6k1/ppp5/8/PPP5/8/8/8/6K1", "w", "One pawn will queen if you give up the others. Start in the middle."),
  endgame(2, "two-bishops", "Two bishops against king", "win", "8/8/8/4k3/8/8/8/2B1KB2", "w", "Side by side, the bishops build a wall. Drive the king into a corner."),
  endgame(2, "lucena", "The Lucena position", "win", "1K1k4/1P6/8/8/8/8/r7/2R5", "w", "Push the king away with a check, then build a bridge with the rook on the fourth rank."),
  endgame(2, "philidor", "The Philidor position", "draw", "4k3/7R/r7/3KP3/8/8/8/8", "b", "Keep your rook on the sixth rank. When the pawn steps there, go behind it and give checks."),
  endgame(2, "wrong-bishop", "The wrong bishop", "draw", "8/5k2/8/8/6KP/8/4B3/8", "b", "The bishop cannot control the corner where the pawn queens. Get your king there."),
  endgame(3, "queen-pawn", "Queen against a pawn on the seventh", "win", "7K/8/8/8/Q7/8/3pk3/8", "w", "Force the king in front of its pawn, and use each free move to bring your king closer."),
  endgame(3, "bishop-pawn", "Bishop's pawn against the queen", "draw", "8/8/8/4K3/1Q6/8/2p5/1k6", "b", "Go to the corner: taking the pawn would be stalemate."),
  endgame(3, "reti", "Réti's idea", "draw", "7K/8/k1P5/7p/8/8/8/8", "w", "One king move can chase a pawn and help another at the same time. Walk the diagonal."),
  endgame(3, "triangulation", "Losing a move", "win", "2k5/8/p1P5/P2K4/8/8/8/8", "w", "Take three king moves where the other king can only take two, and hand over the turn."),
  endgame(3, "opposite-bishops", "Opposite-colored bishops", "draw", "8/2bk4/8/3P4/4P3/3K4/4B3/8", "b", "Two pawns down is fine if you block them on squares of your own bishop's color."),
  endgame(3, "rook-pawn", "Rook against a pawn", "win", "8/8/8/8/1pk5/8/8/4K2R", "w", "Your king is close enough. Bring it in front of the pawn before the pawn runs."),
  endgame(3, "short-side", "The short side defense", "draw", "6k1/4R3/4PK2/8/8/8/8/r7", "b", "Your king is on the short side and your rook on the long one, with room to give checks."),
  endgame(4, "vancura", "The Vancura position", "draw", "R7/6k1/P4r2/2K5/8/8/8/8", "b", "Attack the pawn from the side, so the rook in front of it can never leave."),
  endgame(4, "cut-off", "Cutting off the king", "win", "4r3/8/1k6/8/4P3/4K3/8/2R5", "w", "The king is cut off from the pawn. Use your own king and rook to chase the blocking rook."),
  endgame(4, "two-pawns", "Rook and two pawns against rook", "win", "8/8/4k3/8/3PP3/3K4/r7/7R", "w", "Advance the pawns together, with the king sheltered from checks."),
  endgame(4, "rook-bishop", "Rook against bishop", "draw", "6k1/8/6K1/8/8/8/b7/3R4", "b", "You are in the safe corner if your bishop cannot control its square. Block checks along the last rank."),
  endgame(4, "queen-rook", "Queen against rook", "win", "1k6/1r6/2K5/Q7/8/8/8/8", "w", "Reach this same position with the other side to move: then the rook has to leave its king, and a double attack wins it."),
  endgame(5, "bishop-knight", "Bishop and knight mate", "win", "8/8/8/4k3/8/8/8/2B1K1N1", "w", "Mate only works in a corner of your bishop's color. Drive the king to the edge first."),
  endgame(5, "rook-bishop-rook", "Holding rook and bishop with a rook", "draw", "3k4/8/3K4/3B4/8/8/4r3/2R5", "b", "With your king on the edge this is dangerous. Only one square for the rook holds at the moment."),
];

/** Did you reach the goal? result: 1 for your win, 0.5 for a draw. */
export const goalReached = (e: Endgame, result: number) => result >= (e.goal === "win" ? 1 : 0.5);
/** The next ones to try: easiest unsolved first, and all of them again once every one is solved. */
export function nextEndgames(solved: readonly string[], n = 3): Endgame[] {
  const left = ENDGAMES.filter((e) => !solved.includes(e.id));
  return (left.length ? left : ENDGAMES).slice(0, n);
}
