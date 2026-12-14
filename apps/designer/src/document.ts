// Plain drawing document for the designer: types, a new-document factory, and safe local
// serialization. Coordinates are in cell units measured from the grid's top-left corner.

export type Tool = "select" | "text" | "fill" | "border" | "hand";

export type Label = { id: string; x: number; y: number; text: string; color: string; size: number };
export type Border = { color: string; width: number };

export type Paint = {
  /** Cell fills keyed `x,y` (zero-based column and row). */
  fills: Record<string, string>;
  /**
   * Borders keyed `h,x,y` (from lattice point x,y to x+1,y) or `v,x,y` (from x,y to x,y+1),
   * perimeter included.
   */
  borders: Record<string, Border>;
};

export type Drawing = Paint & { labels: Label[] };

export type Design = {
  title: string;
  rules: string;
  cols: number;
  rows: number;
  start: Drawing;
  end: Drawing | null;
};

export const FORMAT = "logic-grids-design";
export const FORMAT_VERSION = 1;
export const DEFAULT_TITLE = "Untitled puzzle";

export const MIN_DIMENSION = 1;
export const MAX_DIMENSION = 100;
/** Labels may sit outside the grid, but not absurdly far away. */
export const MAX_LABEL_OFFSET = 1000;
export const MIN_LABEL_SIZE = 0.05;
export const MAX_LABEL_SIZE = 10;
export const MIN_BORDER_WIDTH = 0.01;
export const MAX_BORDER_WIDTH = 1;

const COLOR = /^#[0-9a-f]{6}$/i;
const INDEX = "(0|[1-9][0-9]*)";
const FILL_KEY = new RegExp(`^${INDEX},${INDEX}$`);
const BORDER_KEY = new RegExp(`^([hv]),${INDEX},${INDEX}$`);

/** File validation and drawing share the same bounds, including the perimeter. */
export function parseFace(key: string, cols: number, rows: number): { x: number; y: number } | null {
  const match = FILL_KEY.exec(key);
  if (!match) return null;
  const x = Number(match[1]);
  const y = Number(match[2]);
  return x < cols && y < rows ? { x, y } : null;
}

export type Edge = { x1: number; y1: number; x2: number; y2: number };

export function parseEdge(key: string, cols: number, rows: number): Edge | null {
  const match = BORDER_KEY.exec(key);
  if (!match) return null;
  const x = Number(match[2]);
  const y = Number(match[3]);
  if (match[1] === "h") return x < cols && y <= rows ? { x1: x, y1: y, x2: x + 1, y2: y } : null;
  return x <= cols && y < rows ? { x1: x, y1: y, x2: x, y2: y + 1 } : null;
}

export function emptyDrawing(): Drawing {
  return { fills: {}, borders: {}, labels: [] };
}

export function newDesign(cols: number, rows: number): Design {
  checkDimension(cols, "cols");
  checkDimension(rows, "rows");
  return { title: DEFAULT_TITLE, rules: "", cols, rows, start: emptyDrawing(), end: null };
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
  if (field(file, "version") !== FORMAT_VERSION) {
    throw new Error(`Unsupported design version; expected ${FORMAT_VERSION}.`);
  }
  return readDesign(file);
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
  const end = field(source, "end");
  return {
    title: readString(field(source, "title"), "title"),
    rules: readString(field(source, "rules"), "rules"),
    cols,
    rows,
    start: readDrawing(field(source, "start"), cols, rows, "start"),
    end: end === null ? null : readDrawing(end, cols, rows, "end"),
  };
}

function readDrawing(value: unknown, cols: number, rows: number, name: string): Drawing {
  const source = asObject(value, name);

  const fills: Record<string, string> = {};
  for (const [key, color] of Object.entries(asObject(field(source, "fills"), `${name}.fills`))) {
    if (!parseFace(key, cols, rows)) {
      throw new Error(`${name}.fills has an invalid cell "${key}".`);
    }
    fills[key] = readColor(color, `${name}.fills["${key}"]`);
  }

  const borders: Record<string, Border> = {};
  for (const [key, border] of Object.entries(
    asObject(field(source, "borders"), `${name}.borders`),
  )) {
    if (!parseEdge(key, cols, rows)) {
      throw new Error(`${name}.borders has an invalid edge "${key}".`);
    }
    const where = `${name}.borders["${key}"]`;
    const entry = asObject(border, where);
    borders[key] = {
      color: readColor(field(entry, "color"), `${where}.color`),
      width: readNumber(field(entry, "width"), `${where}.width`, MIN_BORDER_WIDTH, MAX_BORDER_WIDTH),
    };
  }

  const labelValues = field(source, "labels");
  if (!Array.isArray(labelValues)) {
    throw new Error(`${name}.labels must be a list.`);
  }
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

  return { fills, borders, labels };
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
