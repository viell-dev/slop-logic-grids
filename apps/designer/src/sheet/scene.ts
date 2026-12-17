import type { FillMark, Ink, Key, Mark } from "../document/design";
import type { DesignDocument, Drawing } from "../document/document";
import { fillsOn } from "../document/fills";
import { SHEET } from "../document/inks";
import type { Field, Fields } from "../geometry/fields";
import { readPlace, type Cell, type Place, type Side } from "../geometry/names";
import { sidesOf, slicesOf } from "../geometry/shape";
import { inkOn, seen } from "./contrast";
import { paperOf } from "./gridShapes";
import { inkAt } from "./paintShapes";

/** What is on the sheet, for marks that depend on others: the grids, and the drawings that show from the bottom up. */
export interface Scene {
  readonly fields: Fields;
  readonly drawings: readonly ReadonlyMap<Key, Mark>[];
}

export const sceneOf = (document: DesignDocument, shown: readonly Drawing[] = ["start"]): Scene => ({
  get fields() { return document.fields; },
  drawings: shown.map((drawing) => document.marks(drawing)),
});

/** Whether the printed line of a side has made room for a border. */
export const isCovered = (scene: Scene) => (side: Side): boolean => scene.drawings.some((marks) => marks.has(`border|${side}`));

/** The colours that one slice of a cell shows, with everything mixed in that lies under it. */
function coloursOf(scene: Scene, field: Field, cell: Cell): Ink[] {
  const count = slicesOf(field.lattice, cell);
  const paper = paperOf(field, cell) ?? SHEET;
  const fills: (FillMark | undefined)[][] = scene.drawings.map((marks) => fillsOn((key) => marks.get(key), cell, count));
  return Array.from({ length: count }, (_, slice) =>
    seen([...fills.toReversed().flatMap((own) => (own[slice] ? [inkAt(own[slice], slice, count)] : [])), paper]));
}

/** The cells that a side or spoke lies on, each with the slices that touch it. */
function touched(field: Field, place: Place): { cell: Cell; slices: number[] }[] {
  const read = readPlace(place);
  if (read?.kind === "spoke") {
    const count = slicesOf(field.lattice, read.cell);
    return [{ cell: read.cell, slices: [read.spoke, (read.spoke + count - 1) % count] }];
  }
  if (read?.kind !== "side") return [];
  return field.lattice.beside(place).map((cell) => {
    const side = sidesOf(field.lattice, cell).indexOf(place);
    return { cell, slices: [2 * side, 2 * side + 1] };
  });
}

/** The ink for a mark along a side or spoke. Auto shows on whatever lies on both sides of it. */
export function inkAlong(scene: Scene, field: Field, place: Place, ink: Ink): Ink {
  if (ink !== "auto") return ink;
  const beside = touched(field, place).flatMap(({ cell, slices }) => {
    const colours = coloursOf(scene, field, cell);
    return slices.map((slice) => colours[slice]!);
  });
  return inkOn(...beside);
}
