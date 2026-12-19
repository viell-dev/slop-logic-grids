/** Where grids lie on the sheet: what they snap to, how one is moved or sized, and where a new one goes. */
import { edgeCells } from "../geometry/cells";
import { Fields, toSheet, type Field } from "../geometry/fields";
import { number, type Point } from "../geometry/names";
import { boundsOf, boundsOfCells, type Bounds } from "../geometry/outline";
import { outlineOf } from "../geometry/shape";
import { blockId, clueLookBeside, newBlock } from "./clueBlocks";
import type { Grid, GridEntry } from "./design";
import type { DesignDocument } from "./document";
import { newGrid, type NewClues, type Size } from "./newDesign";

/** What the size of a cell can be set to. 1 is that of a new design. */
export const UNIT_SIZE = { least: 0.25, most: 4, step: 0.05 } as const;
/** How much room a new grid leaves to those that are there, in sheet units. */
const ROOM = 3;

/** The grids of a design, without their clue blocks. */
export const gridsOf = (document: DesignDocument): Field[] => document.fields.list.filter((field) => !field.block);

/** The printed cells of a grid, or the slots of a clue block, in cells. */
const ownBounds = (field: Field): Bounds => boundsOfCells(field.lattice, field.block ? field.cells : edgeCells(field.lattice, field.cells))!;

/** All that some grids and clue blocks take up on the sheet. */
export const boundsOn = (fields: readonly Field[]): Bounds | null =>
  boundsOf(fields.filter(({ cells }) => cells.size).flatMap((field) => {
    const { left, top, right, bottom } = ownBounds(field);
    return [toSheet(field, [left, top]), toSheet(field, [right, bottom])];
  }));

/** The upper left corner of the printed cells of a grid, on the sheet. */
export function cornerOf(field: Field): Point {
  const { left, top } = ownBounds(field);
  return toSheet(field, [left, top]);
}

/** The grid with its upper left corner on a point of the sheet, also with cells of another size. */
export function cornered(field: Field, [x, y]: Point, unit = field.unit): Grid {
  const { left, top } = ownBounds(field);
  return { ...field.grid, unit, at: [number(x - left * unit), number(y - top * unit)] };
}

/** How far it is on the sheet from one cell of a grid to the next, and from one row to the next. Rows of triangles lie closer. */
function stepOf({ lattice, cells, unit }: Field): Point {
  const { left, top, right, bottom } = boundsOf(outlineOf(lattice, [...cells][0]!))!;
  return [(right - left) * unit, (bottom - top) * unit];
}

/** Where a grid lies beside another one: from corner to corner, in cells of that other one to the right and in its rows down. */
export interface Beside { right: number; down: number }

/** The grid that another one is placed by: the first in the list that is not the same. A single grid has none. */
export const placedBy = (document: DesignDocument, { id }: Field): Field | undefined => gridsOf(document).find((field) => field.id !== id);

/** Where a corner lies beside a grid. */
export function besideOf(by: Field, [x, y]: Point): Beside {
  const [[left, top], [across, along]] = [cornerOf(by), stepOf(by)];
  const rounded = (value: number) => Math.round(value * 100) / 100 || 0;
  return { right: rounded((x - left) / across), down: rounded((y - top) / along) };
}

/** The corner that lies so beside a grid. */
export function cornerBeside(by: Field, { right, down }: Beside): Point {
  const [[left, top], [across, along]] = [cornerOf(by), stepOf(by)];
  return [left + right * across, top + down * along];
}

/** A place beside a grid in steps of half a cell and half a row, so that grids of one size can share their lines. */
export const snapped = ({ right, down }: Beside, round: (halves: number) => number = Math.round): Beside =>
  ({ right: round(right * 2) / 2 || 0, down: round(down * 2) / 2 || 0 });

/**
 * A new grid to the right of everything, level with the first one. It looks like another one, and so do its clue blocks.
 * Gives its name in the design, and all that has to be set.
 */
export function gridBeside(document: DesignDocument, like: Field, size: Size, unit: number, { sides, slots }: NewClues): { id: string; entries: [string, GridEntry][] } {
  let number = 2;
  while (document.grids.has(`g${number}`)) number++;
  const id = `g${number}`;
  const grid: Grid = { ...newGrid(size, { ...like.grid.look }), name: `Grid ${number}`, unit };
  const grids = new Map<string, GridEntry>([[id, grid]]);
  const look = like.blocks[0]?.block!.look ?? clueLookBeside(grid.look);
  for (const side of sides) grids.set(blockId(grids, id, size.kind, side), newBlock(id, size.kind, side, slots, look));
  const made = new Fields(grids);
  const field = made.get(id)!;
  // Its own clues may stand on the left, between it and the others.
  const clues = cornerOf(field)[0] - boundsOn(made.list)!.left;
  const [first] = gridsOf(document) as [Field];
  const { right } = snapped(besideOf(first, [boundsOn(document.fields.list)!.right + ROOM + clues, 0]), Math.ceil);
  grids.set(id, cornered(field, cornerBeside(first, { right, down: 0 })));
  return { id, entries: [...grids] };
}
