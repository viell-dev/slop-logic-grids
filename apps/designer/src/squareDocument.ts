// The square grid's part of a saved design: its size and layout, and the marks of both drawings.
// Everything read here is validated and copied, so only known, well-formed data gets through. The
// file envelope and the square grid share geometry-independent JSON readers.

import type { GridCodec } from "./drawingFile";
import { hasCell, MAX_GAP, SHEET_REACH } from "./grid";
import { MAX_EXTRA_GAP } from "./spacing";
import { asObject, field, readChoice, readList, readNumber, readString } from "./jsonFields";
import {
  INTEGER,
  parseCell,
  parseEdge,
  parseFace,
  parseSheetEdge,
  parseSheetFace,
} from "./topology";
import type {
  Border,
  Design,
  Diagonal,
  Drawing,
  DrawingLine,
  Label,
  Layout,
  Region,
} from "./document";

export const MIN_DIMENSION = 1;
export const MAX_DIMENSION = 100;
/** Labels and lines may sit outside the grid, but not absurdly far away. */
export const MAX_LABEL_OFFSET = SHEET_REACH;
export const MIN_LABEL_SIZE = 0.05;
export const MAX_LABEL_SIZE = 10;
export const MIN_BORDER_WIDTH = 0.01;
export const MAX_BORDER_WIDTH = 1;
export const MAX_ADDED_CELLS = 10_000;
/** A region or label color that leaves the choice to whatever draws it. */
export const AUTO_COLOR = "auto";

const COLOR = /^#[0-9a-f]{6}$/i;
const BOUNDARY_KEY = new RegExp(`^${INTEGER}$`);

/** What a square grid contributes to a design: everything but the title and rules. */
export type SquareContent = Pick<Design, "cols" | "rows" | "layout" | "start" | "end">;

/**
 * Where marks may sit and which marks there are. `cells` is versions 1 and 2: marks on active cells
 * only, and none of the later additions. `sheet` is version 3: marks anywhere but in a hole.
 */
type Scope = "cells" | "sheet";

export const squareGrid: GridCodec<"square", SquareContent> = {
  kind: "square",
  read: (grid, start, end) => readSquare(grid, start, end, "sheet"),
  write(content) {
    const source = content as unknown as Record<string, unknown>;
    const { cols, rows, layout, start, end } = readSquare(
      source,
      field(source, "start"),
      field(source, "end"),
      "sheet",
    );
    return { grid: { kind: "square", cols, rows, layout }, start, end };
  },
};

/**
 * Versions 1 and 2 were square only and kept `cols`, `rows` and `layout` beside the drawings.
 * Version 1 had just the core rectangle, fills, borders and labels; an empty layout gives it the
 * bounds it had.
 */
export function readLegacySquare(file: Record<string, unknown>, version: 1 | 2): SquareContent {
  const start = field(file, "start");
  const end = field(file, "end");
  if (version === 2) return readSquare(file, start, end, "cells");
  const upgrade = (value: unknown, name: string): Record<string, unknown> => ({
    ...asObject(value, name),
    regions: [],
    diagonals: {},
  });
  return readSquare(
    { cols: field(file, "cols"), rows: field(file, "rows"), layout: emptyLayout() },
    upgrade(start, "start"),
    end === null ? null : upgrade(end, "end"),
    "cells",
  );
}

export function emptyLayout(): Layout {
  return { gap: 0, added: [], removed: [] };
}

function readSquare(
  grid: Record<string, unknown>,
  start: unknown,
  end: unknown,
  scope: Scope,
): SquareContent {
  const cols = field(grid, "cols");
  const rows = field(grid, "rows");
  checkDimension(cols, "cols");
  checkDimension(rows, "rows");
  const layout = readLayout(field(grid, "layout"), cols, rows, scope);
  return {
    cols,
    rows,
    layout,
    start: readDrawing(start, cols, rows, layout, "start", scope),
    end: end === null ? null : readDrawing(end, cols, rows, layout, "end", scope),
  };
}

function readLayout(value: unknown, cols: number, rows: number, scope: Scope): Layout {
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

  const layout: Layout = { gap, added, removed };
  if (scope === "sheet") {
    const columnGaps = readGaps(field(source, "columnGaps"), "layout.columnGaps");
    const rowGaps = readGaps(field(source, "rowGaps"), "layout.rowGaps");
    if (columnGaps) layout.columnGaps = columnGaps;
    if (rowGaps) layout.rowGaps = rowGaps;
  }
  return layout;
}

/** Reads extra space keyed by boundary. A missing map and an empty one both mean none. */
function readGaps(value: unknown, name: string): Record<string, number> | undefined {
  if (value === undefined) return undefined;
  const gaps: Record<string, number> = {};
  for (const [key, size] of Object.entries(asObject(value, name))) {
    if (!BOUNDARY_KEY.test(key) || Math.abs(Number(key)) > MAX_LABEL_OFFSET) {
      throw new Error(`${name} has an invalid boundary "${key}".`);
    }
    if (typeof size !== "number" || !(size > 0) || size > MAX_EXTRA_GAP) {
      throw new Error(`${name}["${key}"] must be a number above 0, up to ${MAX_EXTRA_GAP}.`);
    }
    gaps[key] = size;
  }
  return Object.keys(gaps).length > 0 ? gaps : undefined;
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
  scope: Scope,
): Drawing {
  const source = asObject(value, name);
  const sheet = scope === "sheet";
  const isFace = (key: string): boolean =>
    (sheet ? parseSheetFace : parseFace)(key, cols, rows, layout) !== null;
  const isEdge = (key: string): boolean =>
    (sheet ? parseSheetEdge : parseEdge)(key, cols, rows, layout) !== null;

  const fills: Record<string, string> = {};
  for (const [key, color] of Object.entries(asObject(field(source, "fills"), `${name}.fills`))) {
    if (!isFace(key)) throw new Error(`${name}.fills has an invalid cell "${key}".`);
    fills[key] = readColor(color, `${name}.fills["${key}"]`);
  }

  const borders: Record<string, Border> = {};
  for (const [key, border] of Object.entries(
    asObject(field(source, "borders"), `${name}.borders`),
  )) {
    if (!isEdge(key)) throw new Error(`${name}.borders has an invalid edge "${key}".`);
    const where = `${name}.borders["${key}"]`;
    const entry = asObject(border, where);
    const edge: Border = {
      color: readColor(field(entry, "color"), `${where}.color`),
      width: readNumber(field(entry, "width"), `${where}.width`, MIN_BORDER_WIDTH, MAX_BORDER_WIDTH),
    };
    const notch = sheet ? field(entry, "notch") : undefined;
    if (notch !== undefined) {
      edge.notch = readChoice(notch, `${where}.notch`, ["positive", "negative"]);
    }
    borders[key] = edge;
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
    const label: Label = {
      id,
      x: readNumber(field(entry, "x"), `${where}.x`, -MAX_LABEL_OFFSET, MAX_LABEL_OFFSET),
      y: readNumber(field(entry, "y"), `${where}.y`, -MAX_LABEL_OFFSET, MAX_LABEL_OFFSET),
      text: readString(field(entry, "text"), `${where}.text`),
      color: readColor(field(entry, "color"), `${where}.color`, sheet),
      size: readNumber(field(entry, "size"), `${where}.size`, MIN_LABEL_SIZE, MAX_LABEL_SIZE),
    };
    const placement = sheet ? field(entry, "placement") : undefined;
    if (placement !== undefined) {
      label.placement = readChoice(placement, `${where}.placement`, ["clue", "split"]);
    }
    return label;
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
      cells: readCells(cellValues, `${where}.cells`, claimed, isFace),
      color: readColor(field(entry, "color"), `${where}.color`, sheet),
    });
  }

  const diagonals: Record<string, Diagonal> = {};
  for (const [key, diagonal] of Object.entries(
    asObject(field(source, "diagonals"), `${name}.diagonals`),
  )) {
    if (!isFace(key)) throw new Error(`${name}.diagonals has an invalid cell "${key}".`);
    const where = `${name}.diagonals["${key}"]`;
    const entry = asObject(diagonal, where);
    diagonals[key] = {
      direction: readChoice(field(entry, "direction"), `${where}.direction`, ["/", "\\"]),
      color: readColor(field(entry, "color"), `${where}.color`),
      width: readNumber(field(entry, "width"), `${where}.width`, MIN_BORDER_WIDTH, MAX_BORDER_WIDTH),
    };
  }

  const drawing: Drawing = { fills, borders, labels, regions, diagonals };
  const lines = sheet ? readLines(field(source, "lines"), `${name}.lines`) : undefined;
  if (lines) drawing.lines = lines;
  return drawing;
}

/** Reads free straight lines. A missing list and an empty one both mean none. */
function readLines(value: unknown, name: string): DrawingLine[] | undefined {
  if (value === undefined) return undefined;
  const lines = readList(value, name).map((item: unknown, index): DrawingLine => {
    const where = `${name}[${index}]`;
    const entry = asObject(item, where);
    const at = (key: string): number =>
      readNumber(field(entry, key), `${where}.${key}`, -MAX_LABEL_OFFSET, MAX_LABEL_OFFSET);
    const line: DrawingLine = {
      x1: at("x1"),
      y1: at("y1"),
      x2: at("x2"),
      y2: at("y2"),
      color: readColor(field(entry, "color"), `${where}.color`),
      width: readNumber(field(entry, "width"), `${where}.width`, MIN_BORDER_WIDTH, MAX_BORDER_WIDTH),
    };
    if (line.x1 === line.x2 && line.y1 === line.y2) {
      throw new Error(`${where} must not start and end at the same point.`);
    }
    return line;
  });
  return lines.length > 0 ? lines : undefined;
}

export function checkDimension(value: unknown, name: string): asserts value is number {
  if (
    typeof value !== "number" ||
    !Number.isInteger(value) ||
    value < MIN_DIMENSION ||
    value > MAX_DIMENSION
  ) {
    throw new Error(`${name} must be a whole number from ${MIN_DIMENSION} to ${MAX_DIMENSION}.`);
  }
}

function readColor(value: unknown, name: string, auto = false): string {
  if (auto && value === AUTO_COLOR) return AUTO_COLOR;
  if (typeof value !== "string" || !COLOR.test(value)) {
    throw new Error(`${name} must be a #rrggbb color${auto ? ` or "${AUTO_COLOR}"` : ""}.`);
  }
  return value.toLowerCase();
}
