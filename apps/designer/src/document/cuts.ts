/**
 * What a border on a spoke does besides itself. It can change how its cell is cut, and then the texts and symbols on
 * the parts of the cell follow the cuts in the same change. Fills keep the slices they cover.
 */
import type { Lattice } from "../geometry/lattice";
import { partName, readPlace, type Cell, type Place } from "../geometry/names";
import { slicesOf } from "../geometry/shape";
import { keyOf, type BorderMark, type Mark, type MarkKind } from "./design";
import type { DesignDocument, Draft, Drawing } from "./document";
import { slicesAt } from "./fills";
import { cutsIn, cutsOf, piecesOf, type Divides } from "./pieces";
import { keyBeside } from "./texts";

/** The marks that stand on a part of a cell and go where the part goes. */
const FOLLOWING: readonly MarkKind[] = ["text", "symbol"];

/** The cuts that count in a drawing: End sees the cuts of Start as well. */
export const cutsSeen = (document: DesignDocument, drawing: Drawing): Divides =>
  cutsIn(drawing === "end" ? [document.marks("start"), document.marks("end")] : [document.marks("start")]);

/** Sets a border. Where that changes how a cell is cut, what stands on its parts follows in the same change. */
export function writeBorder(document: DesignDocument, draft: Draft, drawing: Drawing, lattice: Lattice, place: Place, mark: BorderMark | undefined): void {
  const key = keyOf("border", place);
  const read = readPlace(place);
  if (read?.kind !== "spoke") return draft.set(drawing, key, mark);
  // A cut in Start cuts End as well. A cut in End cuts only End.
  const drawings: Drawing[] = drawing === "start" ? ["start", "end"] : ["end"];
  const before = drawings.map((one) => cutsOf(lattice, cutsSeen(document, one), read.cell).join());
  draft.set(drawing, key, mark);
  drawings.forEach((one, i) => {
    const divides = cutsSeen(document, one);
    if (cutsOf(lattice, divides, read.cell).join() !== before[i]) follow(document, draft, one, lattice, divides, read.cell);
  });
}

/**
 * Moves what stands on parts that are no longer pieces to the piece that now holds their first slice, or to the cell
 * when no cut is left. Two that meet both stay, the later one beside the first.
 */
function follow(document: DesignDocument, draft: Draft, drawing: Drawing, lattice: Lattice, divides: Divides, cell: Cell): void {
  const count = slicesOf(lattice, cell);
  const pieces = piecesOf(lattice, divides, cell);
  const holds = pieces.map((piece) => slicesAt(lattice, piece).slices);
  for (const kind of FOLLOWING) {
    const moving: { mark: Mark; first: number }[] = [];
    for (let first = 0; first < count; first++) {
      for (let length = 1; length < count; length++) {
        const part = partName(cell, first, (first + length - 1) % count);
        if (pieces.includes(part)) continue;
        for (const key of document.at(drawing, kind, part)) {
          moving.push({ mark: document.get(drawing, key)!, first });
          draft.set(drawing, key, undefined);
        }
      }
    }
    for (const { mark, first } of moving) {
      const to = pieces.find((_, i) => holds[i]!.includes(first)) ?? cell;
      draft.set(drawing, keyBeside(document, drawing, to, kind), mark);
    }
  }
}
