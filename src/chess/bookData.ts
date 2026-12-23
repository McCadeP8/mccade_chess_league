/** The opening book's file format, shared by the builder and the game. */

/** Games are counted by the rating of the player who made the move. */
export const BANDS = [1700, 2100, 2400] as const;
export const bandOf = (elo: number) => (elo < BANDS[0] ? 0 : elo < BANDS[1] ? 1 : elo < BANDS[2] ? 2 : 3);

export interface BookFile {
  readonly games: number;
  /** Position hash -> "san:n0,n1,n2,n3 ..." (times played by each band); "san:*" is theory worked out by Stockfish. A "!" at the end marks a line that runs to move 20. */
  readonly moves: Record<string, string>;
  /** Position hash -> opening name. */
  readonly names: Record<string, string>;
}

/** A position without its move counters: the same position reached another way is the same key. */
export const positionKey = (fen: string) => fen.split(" ").slice(0, 3).join(" ");

/** 53-bit string hash (cyrb53), short in base 36. */
export function hash(text: string): string {
  let a = 0xdeadbeef, b = 0x41c6ce57;
  for (let i = 0; i < text.length; i++) { const c = text.charCodeAt(i); a = Math.imul(a ^ c, 2654435761); b = Math.imul(b ^ c, 1597334677); }
  a = Math.imul(a ^ (a >>> 16), 2246822507) ^ Math.imul(b ^ (b >>> 13), 3266489909);
  b = Math.imul(b ^ (b >>> 16), 2246822507) ^ Math.imul(a ^ (a >>> 13), 3266489909);
  return (4294967296 * (2097151 & b) + (a >>> 0)).toString(36);
}
export const keyOf = (fen: string) => hash(positionKey(fen));
