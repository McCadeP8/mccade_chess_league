import { readFileSync } from "node:fs";
import type { BookFile } from "../chess/bookData";
import { setBook } from "../chess/openings";
/** The opening book, for scripts and tests. */
export const loadBookFile = () => setBook(JSON.parse(readFileSync("public/book.json", "utf8")) as BookFile);
