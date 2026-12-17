import type { FillMark, Ink, Key, Mark } from "../document/design";
import type { DesignDocument, Drawing } from "../document/document";
import { fillsOn } from "../document/fills";
import { SHEET } from "../document/inks";
import type { Field, Fields } from "../geometry/fields";
import { halfName, readPlace, type Cell, type Place, type Side } from "../geometry/names";
import { sidesOf, slicesFrom, slicesOf } from "../geometry/shape";
import { inkOn, seen } from "./contrast";
import { paperOf, type Covered } from "./gridShapes";
import { inkAt } from "./paintShapes";

/** What is on the sheet, for marks that depend on others: the grids, and the drawings that show from the bottom up. */
export interface Scene {
  readonly fields: Fields;
  readonly drawings: readonly ReadonlyMap<Key, Mark>[];
  /** The texts on a place in their order, which stand side by side on a side or a corner. */
  row(drawing: Drawing, place: Place): Key[];
}

export const sceneOf = (document: DesignDocument, shown: readonly Drawing[] = ["start"]): Scene => ({
  get fields() { return document.fields; },
  drawings: shown.map((drawing) => document.marks(drawing)),
  row: (drawing, place) => document.at(drawing, "text", place),
});

/** Whether the printed line of a side has made room for a border, on each of its halves. */
export const isCovered = (scene: Scene) => (side: Side): Covered => {
  const has = (place: Place) => scene.drawings.some((marks) => marks.has(`border|${place}`));
  return has(side) ? [true, true] : [has(halfName(side, 0)), has(halfName(side, 1))];
};

/** The colours that one slice of a cell shows, with everything mixed in that lies under it. */
function coloursOf(scene: Scene, field: Field, cell: Cell): Ink[] {
  const count = slicesOf(field.lattice, cell);
  const paper = paperOf(field, cell) ?? SHEET;
  const fills: (FillMark | undefined)[][] = scene.drawings.map((marks) => fillsOn((key) => marks.get(key), cell, count));
  return Array.from({ length: count }, (_, slice) =>
    seen([...fills.toReversed().flatMap((own) => (own[slice] ? [inkAt(own[slice], slice, count)] : [])), paper]));
}

/** The cells that a place lies on, each with the slices that it touches. */
function touched(field: Field, place: Place): { cell: Cell; slices: number[] }[] {
  const { lattice } = field;
  const read = readPlace(place);
  const around = (cell: Cell, spoke: number) => {
    const count = slicesOf(lattice, cell);
    return [{ cell, slices: [spoke, (spoke + count - 1) % count] }];
  };
  switch (read?.kind) {
    case "spoke": case "spot": return around(read.cell, read.spoke);
    case "cell": return [{ cell: read.cell, slices: slicesFrom(0, slicesOf(lattice, read.cell) - 1, slicesOf(lattice, read.cell)) }];
    case "part": return [{ cell: read.cell, slices: slicesFrom(read.first, read.last, slicesOf(lattice, read.cell)) }];
    case "corner": return lattice.cells(place).filter((cell) => lattice.corners(cell).length)
      .flatMap((cell) => around(cell, 2 * lattice.corners(cell).indexOf(place)));
    case "side": return lattice.beside(place).map((cell) => {
      const side = sidesOf(lattice, cell).indexOf(place);
      return { cell, slices: [2 * side, 2 * side + 1] };
    });
    case "half": return lattice.beside(read.side).map((cell) => {
      // Side k runs clockwise from corner k, along slice 2k and then slice 2k + 1.
      const side = sidesOf(lattice, cell).indexOf(read.side);
      const first = lattice.corners(cell)[side] === lattice.ends(read.side)[read.end];
      return { cell, slices: [first ? 2 * side : 2 * side + 1] };
    });
    default: return [];
  }
}

/** The cells that take part in what a mark on a place looks like. */
export const cellsUnder = (field: Field, place: Place): Cell[] => touched(field, place).map(({ cell }) => cell);

/** The ink for a mark on a place. Auto shows on whatever lies under it, on both sides of a line. */
export function inkUnder(scene: Scene, field: Field, place: Place, ink: Ink): Ink {
  if (ink !== "auto") return ink;
  const beside = touched(field, place).flatMap(({ cell, slices }) => {
    const colours = coloursOf(scene, field, cell);
    return slices.map((slice) => colours[slice]!);
  });
  return inkOn(...beside);
}
