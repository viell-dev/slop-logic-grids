import type { Piece } from "../form/piece.ts";
import { NUMBERS } from "./numbers.ts";
import { PLACES } from "./places.ts";
import { TRUTHS } from "./truths.ts";

/** Every piece that a rule can be built from. */
export const PIECES: ReadonlyMap<string, Piece> = new Map([...PLACES, ...NUMBERS, ...TRUTHS].map((piece) => [piece.name, piece]));
