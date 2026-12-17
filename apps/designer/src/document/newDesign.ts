import type { Run } from "../geometry/cells";
import type { KindName } from "../geometry/kinds";
import type { Design, Grid, GridLook } from "./design";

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

export function newGrid(size: Size, look: GridLook = DOTS): Grid {
  const kind: KindName = size.kind;
  const cells = size.kind === "square" ? rectangle(size.columns, size.rows) : hexagon(size.side);
  return { kind, name: "Main grid", at: [0, 0], unit: 1, cells, gaps: [], look };
}

export function newDesign(size: Size, look?: GridLook): Design {
  return {
    id: crypto.randomUUID(),
    title: "",
    rules: "",
    colours: [],
    grids: new Map([["g1", newGrid(size, look)]]),
    start: new Map(),
    end: new Map(),
  };
}
