// Square-lattice keys: which cell or edge a mark's key names, and whether a mark may sit there.
// A cell is `x,y`; an edge is `h,x,y` (from lattice point x,y to x+1,y) or `v,x,y` (to x,y+1).
// Numbers are canonical: no plus sign, leading zero or negative zero.

import { hasCell, isDrawable } from "./grid";
import type { Layout } from "./document";

export type Cell = { x: number; y: number };
export type Edge = { x1: number; y1: number; x2: number; y2: number };

/** A canonical whole number, as one capture group. */
export const INTEGER = "(0|-?[1-9][0-9]*)";
const CELL_KEY = new RegExp(`^${INTEGER},${INTEGER}$`);
const BORDER_KEY = new RegExp(`^([hv]),${INTEGER},${INTEGER}$`);

type CellTest = (x: number, y: number) => boolean;

/** Reads a canonical cell key without checking that the cell exists. */
export function parseCell(key: string): Cell | null {
  const match = CELL_KEY.exec(key);
  return match && { x: Number(match[1]), y: Number(match[2]) };
}

function faceWhere(key: string, usable: CellTest): Cell | null {
  const cell = parseCell(key);
  return cell && usable(cell.x, cell.y) ? cell : null;
}

/** Reads an edge key whose edge has a usable cell on at least one side, so perimeters count. */
function edgeWhere(key: string, usable: CellTest): Edge | null {
  const match = BORDER_KEY.exec(key);
  if (!match) return null;
  const x = Number(match[2]);
  const y = Number(match[3]);
  const horizontal = match[1] === "h";
  if (!usable(x, y) && !(horizontal ? usable(x, y - 1) : usable(x - 1, y))) return null;
  return horizontal ? { x1: x, y1: y, x2: x + 1, y2: y } : { x1: x, y1: y, x2: x, y2: y + 1 };
}

/**
 * Reads the key of an active cell: one in the core rectangle, changed by the layout when one is
 * given. Versions 1 and 2 of the file format hold marks to these cells.
 */
export function parseFace(key: string, cols: number, rows: number, layout?: Layout): Cell | null {
  return faceWhere(key, (x, y) => hasCell(x, y, cols, rows, layout));
}

/** Reads the key of an edge with an active cell on at least one side. */
export function parseEdge(key: string, cols: number, rows: number, layout?: Layout): Edge | null {
  return edgeWhere(key, (x, y) => hasCell(x, y, cols, rows, layout));
}

/**
 * Reads the key of a cell that a mark may sit on: anywhere on the sheet, whether or not the grid
 * has a cell there, except in a hole the layout cuts out of the core rectangle.
 */
export function parseSheetFace(key: string, cols: number, rows: number, layout: Layout): Cell | null {
  return faceWhere(key, (x, y) => isDrawable(x, y, cols, rows, layout));
}

/** Reads the key of an edge with a cell a mark may sit on, on at least one side. */
export function parseSheetEdge(key: string, cols: number, rows: number, layout: Layout): Edge | null {
  return edgeWhere(key, (x, y) => isDrawable(x, y, cols, rows, layout));
}
