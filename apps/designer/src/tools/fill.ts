import type { FillMark, Paint } from "../document/design";
import { fillAt, setFill, slicesAt, type Edit } from "../document/fills";
import { cutsIn, pieceAt, piecesOf, wedgeAt } from "../document/pieces";
import { startsErasing } from "../document/rules";
import { cellTowards, nearestTowards } from "../geometry/arrows";
import type { Cell, Place, Point } from "../geometry/names";
import { around, centreOf, outlineOf, sliceOutline } from "../geometry/shape";
import { paintStroke } from "../strokes/paint";
import type { DrawingTool, Ground, Keys } from "./tool";

/** Puts a paint on cells, and on the pieces that cuts make of them. */
export function fillTool(settings: { paint: Paint }): DrawingTool {
  const next = (): FillMark => ({ look: { paint: settings.paint } });
  const read = ({ document, drawing }: Ground) => {
    const marks = document.marks(drawing);
    return (key: string) => marks.get(key);
  };
  /** In End the cuts of Start count as well. */
  const cuts = ({ document, drawing }: Ground) =>
    cutsIn(drawing === "end" ? [document.marks("start"), document.marks("end")] : [document.marks("start")]);
  const erases = (ground: Ground, place: Place, keys: Keys) =>
    keys.erase || startsErasing(fillAt(read(ground), ground.field.lattice, place), next());
  const write = (ground: Ground, place: Place, erase: boolean): Edit[] =>
    setFill(read(ground), ground.field.lattice, place, erase ? undefined : next());

  const pieces = (ground: Ground, cell: Cell) => piecesOf(ground.field.lattice, cuts(ground), cell);
  const point = ({ field: { lattice } }: Ground, place: Place): Point => {
    const { cell, slices, count } = slicesAt(lattice, place);
    return slices.length === count ? centreOf(lattice, cell) : middleOfPiece(outlineOf(lattice, cell), slices);
  };

  return {
    aim(ground, at, keys) {
      const { lattice } = ground.field;
      const cell = lattice.cellAt(at);
      if (!cell) return null;
      const piece = pieceAt(lattice, cuts(ground), cell, at);
      return keys.shift && piece === cell ? wedgeAt(lattice, cell, at) : piece;
    },
    click: (ground, place, keys) => write(ground, place, erases(ground, place, keys)),
    start(ground, draft, press, keys) {
      let erase: boolean | null = null;
      return paintStroke(draft, ground.field.lattice, press, keys.shift, cuts(ground), (place) => {
        erase ??= erases(ground, place, keys);
        for (const { key, value } of write(ground, place, erase)) draft.set(ground.drawing, key, value);
      });
    },
    sample: next,
    cursor: {
      near(ground, at) {
        const cell = ground.field.lattice.nearest(at);
        return cell && pieceAt(ground.field.lattice, cuts(ground), cell, at);
      },
      point,
      next(ground, place, way) {
        // A cell has neighbours in the four ways of the arrows and needs no slanted ones.
        if (way[0] && way[1]) return null;
        const { lattice } = ground.field;
        const { cell } = slicesAt(lattice, place);
        const straight = cellTowards(lattice, cell, way);
        if (place === cell && straight && pieces(ground, straight).length === 1) return straight;
        const others = [cell, ...around(lattice, cell).filter((other) => other !== cell).sort()].flatMap((other) => pieces(ground, other));
        return nearestTowards(point(ground, place), way, others.filter((other) => other !== place).map((other) => [other, point(ground, other)] as const));
      },
    },
    traces: false,
  };
}

/** A point well inside of a piece, also when it goes round more than half of its cell. */
function middleOfPiece(outline: readonly Point[], slices: readonly number[]): Point {
  const points = sliceOutline(outline, slices[0]!, slices.at(-1)!);
  const [centre] = points as [Point];
  // Every slice is a triangle at the centre, and pulls by its size.
  let [x, y, whole] = [0, 0, 0];
  points.slice(1, -1).forEach((a, i) => {
    const b = points[i + 2]!;
    const size = (a[0] - centre[0]) * (b[1] - centre[1]) - (a[1] - centre[1]) * (b[0] - centre[0]);
    x += (centre[0] + a[0] + b[0]) * size;
    y += (centre[1] + a[1] + b[1]) * size;
    whole += 3 * size;
  });
  return [x / whole, y / whole];
}
