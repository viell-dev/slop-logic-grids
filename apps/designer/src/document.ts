// Plain drawing document for the designer: types, a new-document factory, and safe local
// serialization. Coordinates are in cell units measured from the top-left corner of the core
// `cols` by `rows` rectangle, so anything above or to the left of it has negative coordinates.
//
// A saved file is an envelope around one kind of grid. The envelope holds what every design has:
// the format marker, version, title and rules. The grid's description and both drawings belong to
// the grid's codec, which alone knows its coordinates, keys and marks.

import { readFile, writeFile } from "./drawingFile";
export { FORMAT, FORMAT_VERSION } from "./drawingFile";
import { checkDimension, emptyLayout, readLegacySquare, squareGrid } from "./squareDocument";

export {
  AUTO_COLOR,
  MAX_ADDED_CELLS,
  MAX_BORDER_WIDTH,
  MAX_DIMENSION,
  MAX_LABEL_OFFSET,
  MAX_LABEL_SIZE,
  MIN_BORDER_WIDTH,
  MIN_DIMENSION,
  MIN_LABEL_SIZE,
  emptyLayout,
} from "./squareDocument";
export { MAX_GAP } from "./grid";
export { MAX_EXTRA_GAP } from "./spacing";
export { parseEdge, parseFace, parseSheetEdge, parseSheetFace } from "./topology";
export type { Edge } from "./topology";

export type Tool =
  | "select"
  | "text"
  | "fill"
  | "border"
  | "line"
  | "notch"
  | "grid"
  | "region"
  | "diagonal"
  | "hand";

export type Label = {
  id: string;
  x: number;
  y: number;
  text: string;
  /** `#rrggbb`, or `auto`. */
  color: string;
  size: number;
  /**
   * Clues extend inward from a corner or side. Split text uses one triangle of a divided cell.
   * The stored coordinates identify the anchor independently of text width and display spacing.
   */
  placement?: "clue" | "split";
};

export type Border = {
  color: string;
  width: number;
  /** A notch across the edge, toward greater (`positive`) or lesser coordinates. */
  notch?: "positive" | "negative";
};

/** How the active cells differ from the core rectangle, and how far apart cells are drawn. */
export type Layout = {
  /** Space between neighbouring cells, in cell units. */
  gap: number;
  /** Active cells outside the core rectangle, keyed `x,y`. */
  added: string[];
  /** Inactive cells inside the core rectangle, keyed `x,y`. */
  removed: string[];
  /**
   * Extra space, in cell units, at a boundary between columns: key `x` is the lattice line on the
   * left of column `x`. Left out when no boundary has any.
   */
  columnGaps?: Record<string, number>;
  /** The same between rows: key `y` is the lattice line above row `y`. */
  rowGaps?: Record<string, number>;
};

/** A coloured group of cells. A cell belongs to at most one region of a drawing. */
export type Region = {
  cells: string[];
  /** `#rrggbb`, or `auto`. */
  color: string;
};

/** A line across a cell: `/` rises to the right and `\` falls to the right. */
export type Diagonal = { direction: "/" | "\\"; color: string; width: number };

/** A straight line between any two different points. */
export type DrawingLine = {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  color: string;
  width: number;
};

export type Paint = {
  /** Cell fills keyed `x,y` (zero-based column and row). */
  fills: Record<string, string>;
  /**
   * Borders keyed `h,x,y` (from lattice point x,y to x+1,y) or `v,x,y` (from x,y to x,y+1),
   * perimeter included.
   */
  borders: Record<string, Border>;
};

/**
 * The marks of one drawing. They may sit anywhere on the sheet, whether or not the grid has a cell
 * there, but not in a hole the layout cuts out of the core rectangle.
 */
export type Drawing = Paint & {
  labels: Label[];
  regions: Region[];
  /** Diagonals keyed by cell, `x,y`. */
  diagonals: Record<string, Diagonal>;
  /** Left out when there are none. */
  lines?: DrawingLine[];
};

/** A design on a square grid, the only kind the designer edits. */
export type Design = {
  title: string;
  rules: string;
  cols: number;
  rows: number;
  layout: Layout;
  start: Drawing;
  end: Drawing | null;
};

export const DEFAULT_TITLE = "Untitled puzzle";

export function emptyDrawing(): Drawing {
  return { fills: {}, borders: {}, labels: [], regions: [], diagonals: {} };
}

export function newDesign(cols: number, rows: number): Design {
  checkDimension(cols, "cols");
  checkDimension(rows, "rows");
  return {
    title: DEFAULT_TITLE,
    rules: "",
    cols,
    rows,
    layout: emptyLayout(),
    start: emptyDrawing(),
    end: null,
  };
}

export function parseDesign(raw: string): Design {
  return readFile(raw, [squareGrid], readLegacySquare);
}

export function serializeDesign(doc: Design): string {
  return writeFile(doc, squareGrid);
}
