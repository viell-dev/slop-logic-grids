// Plain drawing document for the designer: types, a new-document factory, and safe local
// serialization. Coordinates are in cell units measured from the top-left corner of the core
// `cols` by `rows` rectangle, so cells added above or to the left of it have negative coordinates.

import { hasCell } from "./grid";

export type Tool =
  | "select"
  | "text"
  | "fill"
  | "border"
  | "grid"
  | "region"
  | "diagonal"
  | "hand";

export type Label = { id: string; x: number; y: number; text: string; color: string; size: number };
export type Border = { color: string; width: number };

/** How the active cells differ from the core rectangle, and how far apart cells are drawn. */
export type Layout = {
  /** Space between neighbouring cells, in cell units. */
  gap: number;
  /** Active cells outside the core rectangle, keyed `x,y`. */
  added: string[];
  /** Inactive cells inside the core rectangle, keyed `x,y`. */
  removed: string[];
};

/** A coloured group of cells. A cell belongs to at most one region of a drawing. */
export type Region = { cells: string[]; color: string };

/** A line across a cell: `/` rises to the right and `\` falls to the right. */
export type Diagonal = { direction: "/" | "\\"; color: string; width: number };

export type Paint = {
  /** Cell fills keyed `x,y` (zero-based column and row). */
  fills: Record<string, string>;
  /**
   * Borders keyed `h,x,y` (from lattice point x,y to x+1,y) or `v,x,y` (from x,y to x,y+1),
   * perimeter included.
   */
  borders: Record<string, Border>;
};

export type Drawing = Paint & {
  labels: Label[];
  regions: Region[];
  /** Diagonals keyed by cell, `x,y`. */
  diagonals: Record<string, Diagonal>;
};

export type Design = {
  title: string;
  rules: string;
  cols: number;
  rows: number;
  layout: Layout;
  start: Drawing;
  end: Drawing | null;
};

export const FORMAT = "logic-grids-design";
export const FORMAT_VERSION = 2;
export const DEFAULT_TITLE = "Untitled puzzle";

export const MIN_DIMENSION = 1;
export const MAX_DIMENSION = 100;
/** Labels may sit outside the grid, but not absurdly far away. */
export const MAX_LABEL_OFFSET = 1000;
export const MIN_LABEL_SIZE = 0.05;
export const MAX_LABEL_SIZE = 10;
export const MIN_BORDER_WIDTH = 0.01;
export const MAX_BORDER_WIDTH = 1;
export const MAX_GAP = 0.5;
export const MAX_ADDED_CELLS = 10_000;

const COLOR = /^#[0-9a-f]{6}$/i;
const INTEGER = "(0|-?[1-9][0-9]*)";
const CELL_KEY = new RegExp(`^${INTEGER},${INTEGER}$`);
const BORDER_KEY = new RegExp(`^([hv]),${INTEGER},${INTEGER}$`);

type Cell = { x: number; y: number };

/** Reads a canonical cell key without checking that the cell exists. */
function parseCell(key: string): Cell | null {
  const match = CELL_KEY.exec(key);
  return match && { x: Number(match[1]), y: Number(match[2]) };
}

/**
 * Reads the key of an active cell. File validation and drawing share the same bounds: the core
 * rectangle, changed by the layout when one is given.
 */
export function parseFace(key: string, cols: number, rows: number, layout?: Layout): Cell | null {
  const cell = parseCell(key);
  return cell && hasCell(cell.x, cell.y, cols, rows, layout) ? cell : null;
}

export type Edge = { x1: number; y1: number; x2: number; y2: number };

/** Reads the key of an edge with an active cell on at least one side, so perimeters count. */
export function parseEdge(key: string, cols: number, rows: number, layout?: Layout): Edge | null {
  const match = BORDER_KEY.exec(key);
  if (!match) return null;
  const x = Number(match[2]);
  const y = Number(match[3]);
  const horizontal = match[1] === "h";
  const active =
    hasCell(x, y, cols, rows, layout) ||
    (horizontal ? hasCell(x, y - 1, cols, rows, layout) : hasCell(x - 1, y, cols, rows, layout));
  if (!active) return null;
  return horizontal ? { x1: x, y1: y, x2: x + 1, y2: y } : { x1: x, y1: y, x2: x, y2: y + 1 };
}

export function emptyLayout(): Layout {
  return { gap: 0, added: [], removed: [] };
}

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
  let value: unknown;
  try {
    value = JSON.parse(raw);
  } catch {
    throw new Error("The file is not valid JSON.");
  }
  const file = asObject(value, "The file");
  if (field(file, "format") !== FORMAT) {
    throw new Error("The file is not a Logic Grids design.");
  }
  const version = field(file, "version");
  if (version === 1) return readDesign(upgradeVersion1(file));
  if (version !== FORMAT_VERSION) {
    throw new Error(`Unsupported design version; expected 1 or ${FORMAT_VERSION}.`);
  }
  return readDesign(file);
}

/**
 * Version 1 had only the core rectangle, fills, borders and labels. Its empty layout makes the
 * current validation apply the same bounds version 1 did.
 */
function upgradeVersion1(file: Record<string, unknown>): Record<string, unknown> {
  const upgrade = (value: unknown, name: string): Record<string, unknown> => ({
    ...asObject(value, name),
    regions: [],
    diagonals: {},
  });
  const end = field(file, "end");
  return {
    ...file,
    layout: emptyLayout(),
    start: upgrade(field(file, "start"), "start"),
    end: end === null ? null : upgrade(end, "end"),
  };
}

export function serializeDesign(doc: Design): string {
  // Validate and copy so only known, well-formed data is ever written.
  const design = readDesign(doc as unknown as Record<string, unknown>);
  return `${JSON.stringify({ format: FORMAT, version: FORMAT_VERSION, ...design }, null, 2)}\n`;
}

function readDesign(source: Record<string, unknown>): Design {
  const cols = field(source, "cols");
  const rows = field(source, "rows");
  checkDimension(cols, "cols");
  checkDimension(rows, "rows");
  const layout = readLayout(field(source, "layout"), cols, rows);
  const end = field(source, "end");
  return {
    title: readString(field(source, "title"), "title"),
    rules: readString(field(source, "rules"), "rules"),
    cols,
    rows,
    layout,
    start: readDrawing(field(source, "start"), cols, rows, layout, "start"),
    end: end === null ? null : readDrawing(end, cols, rows, layout, "end"),
  };
}

function readLayout(value: unknown, cols: number, rows: number): Layout {
  const source = asObject(value, "layout");
  const gap = readNumber(field(source, "gap"), "layout.gap", 0, MAX_GAP);

  const addedValues = readList(field(source, "added"), "layout.added");
  if (addedValues.length > MAX_ADDED_CELLS) {
    throw new Error(`layout.added must have at most ${MAX_ADDED_CELLS} cells.`);
  }
  const inReach = (position: number) =>
    position >= -MAX_LABEL_OFFSET && position < MAX_LABEL_OFFSET;
  const added = readCells(addedValues, "layout.added", new Set(), (key) => {
    const cell = parseCell(key);
    return (
      cell !== null && inReach(cell.x) && inReach(cell.y) && !hasCell(cell.x, cell.y, cols, rows)
    );
  });

  const removedValues = readList(field(source, "removed"), "layout.removed");
  const removed = readCells(
    removedValues,
    "layout.removed",
    new Set(),
    (key) => parseFace(key, cols, rows) !== null,
  );
  return { gap, added, removed };
}

/** Reads valid cell keys, adding each to `seen` and rejecting any that is already there. */
function readCells(
  values: unknown[],
  name: string,
  seen: Set<string>,
  valid: (key: string) => boolean,
): string[] {
  const cells: string[] = [];
  for (const [index, value] of values.entries()) {
    const key = readString(value, `${name}[${index}]`);
    if (!valid(key)) throw new Error(`${name} has an invalid cell "${key}".`);
    if (seen.has(key)) throw new Error(`${name} repeats cell "${key}".`);
    seen.add(key);
    cells.push(key);
  }
  return cells;
}

function readDrawing(
  value: unknown,
  cols: number,
  rows: number,
  layout: Layout,
  name: string,
): Drawing {
  const source = asObject(value, name);

  const fills: Record<string, string> = {};
  for (const [key, color] of Object.entries(asObject(field(source, "fills"), `${name}.fills`))) {
    if (!parseFace(key, cols, rows, layout)) {
      throw new Error(`${name}.fills has an invalid cell "${key}".`);
    }
    fills[key] = readColor(color, `${name}.fills["${key}"]`);
  }

  const borders: Record<string, Border> = {};
  for (const [key, border] of Object.entries(
    asObject(field(source, "borders"), `${name}.borders`),
  )) {
    if (!parseEdge(key, cols, rows, layout)) {
      throw new Error(`${name}.borders has an invalid edge "${key}".`);
    }
    const where = `${name}.borders["${key}"]`;
    const entry = asObject(border, where);
    borders[key] = {
      color: readColor(field(entry, "color"), `${where}.color`),
      width: readNumber(field(entry, "width"), `${where}.width`, MIN_BORDER_WIDTH, MAX_BORDER_WIDTH),
    };
  }

  const labelValues = readList(field(source, "labels"), `${name}.labels`);
  const ids = new Set<string>();
  const labels = labelValues.map((item: unknown, index): Label => {
    const where = `${name}.labels[${index}]`;
    const entry = asObject(item, where);
    const id = readString(field(entry, "id"), `${where}.id`);
    if (id === "" || ids.has(id)) {
      throw new Error(`${where}.id must be a unique, non-empty string.`);
    }
    ids.add(id);
    return {
      id,
      x: readNumber(field(entry, "x"), `${where}.x`, -MAX_LABEL_OFFSET, MAX_LABEL_OFFSET),
      y: readNumber(field(entry, "y"), `${where}.y`, -MAX_LABEL_OFFSET, MAX_LABEL_OFFSET),
      text: readString(field(entry, "text"), `${where}.text`),
      color: readColor(field(entry, "color"), `${where}.color`),
      size: readNumber(field(entry, "size"), `${where}.size`, MIN_LABEL_SIZE, MAX_LABEL_SIZE),
    };
  });

  // Shared between regions, so a cell claimed by one cannot be repeated in another.
  const claimed = new Set<string>();
  const regions: Region[] = [];
  const regionValues = readList(field(source, "regions"), `${name}.regions`);
  for (const [index, item] of regionValues.entries()) {
    const where = `${name}.regions[${index}]`;
    const entry = asObject(item, where);
    const cellValues = readList(field(entry, "cells"), `${where}.cells`);
    if (cellValues.length === 0) throw new Error(`${where}.cells must not be empty.`);
    regions.push({
      cells: readCells(
        cellValues,
        `${where}.cells`,
        claimed,
        (key) => parseFace(key, cols, rows, layout) !== null,
      ),
      color: readColor(field(entry, "color"), `${where}.color`),
    });
  }

  const diagonals: Record<string, Diagonal> = {};
  for (const [key, diagonal] of Object.entries(
    asObject(field(source, "diagonals"), `${name}.diagonals`),
  )) {
    if (!parseFace(key, cols, rows, layout)) {
      throw new Error(`${name}.diagonals has an invalid cell "${key}".`);
    }
    const where = `${name}.diagonals["${key}"]`;
    const entry = asObject(diagonal, where);
    const direction = field(entry, "direction");
    if (direction !== "/" && direction !== "\\") {
      throw new Error(`${where}.direction must be "/" or "\\".`);
    }
    diagonals[key] = {
      direction,
      color: readColor(field(entry, "color"), `${where}.color`),
      width: readNumber(field(entry, "width"), `${where}.width`, MIN_BORDER_WIDTH, MAX_BORDER_WIDTH),
    };
  }

  return { fills, borders, labels, regions, diagonals };
}

function checkDimension(value: unknown, name: string): asserts value is number {
  if (
    typeof value !== "number" ||
    !Number.isInteger(value) ||
    value < MIN_DIMENSION ||
    value > MAX_DIMENSION
  ) {
    throw new Error(`${name} must be a whole number from ${MIN_DIMENSION} to ${MAX_DIMENSION}.`);
  }
}

function field(source: Record<string, unknown>, key: string): unknown {
  return Object.hasOwn(source, key) ? source[key] : undefined;
}

function asObject(value: unknown, name: string): Record<string, unknown> {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    throw new Error(`${name} must be an object.`);
  }
  return value as Record<string, unknown>;
}

function readList(value: unknown, name: string): unknown[] {
  if (!Array.isArray(value)) {
    throw new Error(`${name} must be a list.`);
  }
  return value;
}

function readString(value: unknown, name: string): string {
  if (typeof value !== "string") {
    throw new Error(`${name} must be text.`);
  }
  return value;
}

function readNumber(value: unknown, name: string, min: number, max: number): number {
  if (typeof value !== "number" || !Number.isFinite(value) || value < min || value > max) {
    throw new Error(`${name} must be a number from ${min} to ${max}.`);
  }
  return value;
}

function readColor(value: unknown, name: string): string {
  if (typeof value !== "string" || !COLOR.test(value)) {
    throw new Error(`${name} must be a #rrggbb color.`);
  }
  return value.toLowerCase();
}
