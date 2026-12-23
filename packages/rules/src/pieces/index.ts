import type { Piece } from "../form/piece";
import { NUMBERS } from "./numbers";
import { PLACES } from "./places";
import { TRUTHS } from "./truths";

/** Every piece that a rule can be built from. */
export const PIECES: ReadonlyMap<string, Piece> = new Map([...PLACES, ...NUMBERS, ...TRUTHS].map((piece) => [piece.name, piece]));
