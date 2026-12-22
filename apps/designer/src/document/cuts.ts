/**
 * What a border does besides itself. On a spoke it can change how its cell is cut, and then the texts and symbols on
 * the parts of the cell follow the cuts in the same change. Fills keep the slices they cover. On half a side it joins
 * the other half when they look the same, so that a side has one name.
 */
import type { Lattice } from "../geometry/lattice";
import { halfName, partName, readPlace, type Cell, type Place, type Side } from "../geometry/names";
import { slicesOf } from "../geometry/shape";
import { keyOf, type BorderMark, type Key, type Mark, type MarkKind } from "./design";
import type { DesignDocument, Draft, Drawing } from "./document";
import { slicesAt } from "./fills";
import { followMarks, type Rename } from "./omissions";
import { cutsIn, cutsOf, piecesOf, type Divides } from "./pieces";
import { same } from "./same";
import { keyBeside } from "./together";

/** The marks that stand on a part of a cell and go where the part goes. */
const FOLLOWING: readonly MarkKind[] = ["text", "symbol"];

/** The cuts that count in a drawing: End sees the cuts of Start as well. */
export const cutsSeen = (document: DesignDocument, drawing: Drawing): Divides =>
  cutsIn(drawing === "end" ? [document.marks("start"), document.marks("end")] : [document.marks("start")]);

/** What each half of a side shows: the border of the whole side, or one of its own. */
function halvesOf(draft: Pick<Draft, "get">, drawing: Drawing | "walls", side: Side): [BorderMark | undefined, BorderMark | undefined] {
  const whole = draft.get(drawing, keyOf("border", side)) as BorderMark | undefined;
  if (whole) return [whole, whole];
  const half = (end: 0 | 1) => draft.get(drawing, keyOf("border", halfName(side, end))) as BorderMark | undefined;
  return [half(0), half(1)];
}

/** The border that shows on a place. On half a side that may be the border of the whole side. */
export function borderAt(draft: Pick<Draft, "get">, drawing: Drawing | "walls", place: Place): BorderMark | undefined {
  const read = readPlace(place);
  if (read?.kind === "half") return halvesOf(draft, drawing, read.side)[read.end];
  return draft.get(drawing, keyOf("border", place)) as BorderMark | undefined;
}

/** Sets a border. Where that changes how a cell is cut, what stands on its parts follows in the same change. */
export function writeBorder(document: DesignDocument, draft: Draft, drawing: Drawing | "walls", lattice: Lattice, place: Place, mark: BorderMark | undefined): void {
  const key = keyOf("border", place);
  const read = readPlace(place);
  if (read?.kind === "side") return writeSide(draft, drawing, place, null, mark);
  if (read?.kind === "half") return writeSide(draft, drawing, read.side, read.end, mark);
  if (read?.kind !== "spoke" || drawing === "walls") return draft.set(drawing, key, mark);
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
 * Sets the border of a whole side, or of one of its halves. A side whose halves look the same has one border under the
 * name of the side, and halves that differ have one each, so that a side drawn in two halves is erased as one.
 */
function writeSide(draft: Draft, drawing: Drawing | "walls", side: Side, end: 0 | 1 | null, mark: BorderMark | undefined): void {
  const [first, second] = halvesOf(draft, drawing, side).map((half, i) => (end === null || end === i ? mark : half));
  const whole = first && second && same(first, second) ? first : undefined;
  const key = keyOf("border", side);
  const halves = [keyOf("border", halfName(side, 0)), keyOf("border", halfName(side, 1))] as const;
  if (drawing === "end" && end !== null && draft.get("play", "settings")?.leftOut) {
    const other = halves[end === 0 ? 1 : 0];
    if (!whole && draft.get(drawing, key)) followMarks(draft, drawing, [[key, other]]);
    if (whole && !draft.get(drawing, key)) followMarks(draft, drawing, halves.map((half) => [half, key]));
  }
  draft.set(drawing, key, whole);
  draft.set(drawing, halves[0], whole ? undefined : first);
  draft.set(drawing, halves[1], whole ? undefined : second);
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
    const moving: { key: Key; mark: Mark; first: number }[] = [];
    for (let first = 0; first < count; first++) {
      for (let length = 1; length < count; length++) {
        const part = partName(cell, first, (first + length - 1) % count);
        if (pieces.includes(part)) continue;
        for (const key of document.at(drawing, kind, part)) {
          moving.push({ key, mark: document.get(drawing, key)!, first });
          draft.set(drawing, key, undefined);
        }
      }
    }
    const moves: Rename[] = [];
    for (const { key, mark, first } of moving) {
      const to = pieces.find((_, i) => holds[i]!.includes(first)) ?? cell;
      const next = keyBeside(document, drawing, to, kind);
      draft.set(drawing, next, mark);
      moves.push([key, next]);
    }
    followMarks(draft, drawing, moves);
  }
}
