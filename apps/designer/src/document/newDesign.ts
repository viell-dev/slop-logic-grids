import type { Run } from "../geometry/cells";
import type { ClueSide } from "../geometry/clues";
import type { KindName } from "../geometry/kinds";
import { blockId, clueLookBeside, newBlock } from "./clueBlocks";
import type { Design, Grid, GridEntry, GridLook } from "./design";

/** A grid of triangles has six sides of one length, a grid of squares has columns and rows. */
export type Size = { kind: "square"; columns: number; rows: number } | { kind: "triangle"; side: number };

export const MOST_LINES = 100;
/** The barest look: dots where things snap. Everything else is a part that can be added. */
export const DOTS: GridLook = { dots: true, lines: "none", frame: "none" };

export const rectangle = (columns: number, rows: number): Run[] =>
  Array.from({ length: rows }, (_, row): Run => [row, 0, columns - 1]);

/** The rows of a six-sided grid of triangles. The upper half begins on the left with a standing one. */
export const hexagon = (side: number): Run[] =>
  Array.from({ length: 2 * side }, (_, row): Run =>
    row < side ? [row, 2 * (side - row) - 1, 4 * side - 1] : [row, 0, 2 * (3 * side - 1 - row)]);

/** A grid of the usual size at the origin of the sheet. */
export function newGrid(size: Size, look: GridLook = DOTS): Grid {
  const kind: KindName = size.kind;
  const cells = size.kind === "square" ? rectangle(size.columns, size.rows) : hexagon(size.side);
  return { kind, name: "Main grid", at: [0, 0], unit: 1, cells, gaps: [], look };
}

/** The clue blocks that a new grid begins with: on which of its sides, and how many slots each line has there. */
export interface NewClues { sides: readonly ClueSide[]; slots: number }

export function newDesign(size: Size, look?: GridLook, clues: NewClues = { sides: [], slots: 1 }): Design {
  const grid = newGrid(size, look);
  const grids = new Map<string, GridEntry>([["g1", grid]]);
  for (const side of clues.sides) grids.set(blockId(grids, "g1", size.kind, side), newBlock("g1", size.kind, side, clues.slots, clueLookBeside(grid.look)));
  return {
    id: crypto.randomUUID(),
    title: "",
    rules: "",
    colours: [],
    grids,
    start: new Map(),
    end: new Map(),
  };
}
