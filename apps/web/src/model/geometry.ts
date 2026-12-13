import { internalEdges as edgePairs, MAX_DIMENSION, MAX_TITLE_LENGTH, type Puzzle } from "../engine";

export {
  activeCells as activeCellIds,
  LEGACY_MAX_DIMENSION as LEGACY_MAX_SIDE,
  MAX_DIMENSION as MAX_SIDE,
  MAX_REGION_SIZE,
} from "../engine";
export type { AnswerMode, RegionShape, Relation, RelationClue, RunLine, Runs, RulesV4 as Rules } from "../engine";
export { MAX_TITLE_LENGTH };

export type CellColor = Puzzle["colors"][number][1];
export type EdgeState = Puzzle["edges"][number][2];

export type Direction = "up" | "down" | "left" | "right";

export const MIN_SIDE = 1;

/** One letter per column of the widest board, A to Y. */
const COLUMN_LETTERS = "ABCDEFGHIJKLMNOPQRSTUVWXY";

/** A requested side length rounded to a whole number of cells and kept within the format's range. */
export function fitSide(length: number): number {
  return Math.min(MAX_DIMENSION, Math.max(MIN_SIDE, Math.round(length)));
}

/**
 * Where a cell lands when the board changes size: cells keep their row and column, measured from the
 * top-left corner, so a cell ID changes whenever the width does. Returns `null` for a cell that the
 * new board no longer holds.
 */
export function remapCell(width: number, nextWidth: number, nextHeight: number, id: number): number | null {
  const row = cellRow(width, id);
  const column = cellColumn(width, id);
  return row < nextHeight && column < nextWidth ? row * nextWidth + column : null;
}

/** A shared side between two orthogonally adjacent cells, identified once by its lower cell first. */
export interface EdgeRef {
  readonly a: number;
  readonly b: number;
  readonly key: string;
  /** True when the dividing line is vertical, meaning `a` is left of `b`. */
  readonly vertical: boolean;
}

export function edgeKey(a: number, b: number): string {
  return a < b ? `${a}-${b}` : `${b}-${a}`;
}

export function makeEdge(width: number, a: number, b: number): EdgeRef {
  const low = Math.min(a, b);
  const high = Math.max(a, b);
  return { a: low, b: high, key: `${low}-${high}`, vertical: high - low === 1 && width > 1 };
}

export function cellRow(width: number, id: number): number {
  return Math.floor(id / width);
}

export function cellColumn(width: number, id: number): number {
  return id % width;
}

/** A column's letter, A for the first to Y for the 25th, counted from 0. */
export function columnName(column: number): string {
  return COLUMN_LETTERS[column] ?? `C${column + 1}`;
}

/** A chess-style coordinate: column letter then row number, e.g. `B2` or `Y25`. */
export function cellName(width: number, id: number): string {
  return `${columnName(cellColumn(width, id))}${cellRow(width, id) + 1}`;
}

export function edgeName(width: number, a: number, b: number): string {
  const low = Math.min(a, b);
  const high = Math.max(a, b);
  return `${cellName(width, low)}–${cellName(width, high)}`;
}

export function cellCount(puzzle: Puzzle): number {
  return puzzle.width * puzzle.height;
}

export function holeSet(puzzle: Puzzle): Set<number> {
  return new Set(puzzle.holes);
}

/** The in-bounds neighbour of a cell, whether or not it is a hole. */
export function neighbor(width: number, height: number, id: number, direction: Direction): number | null {
  const row = cellRow(width, id);
  const column = cellColumn(width, id);
  switch (direction) {
    case "up":
      return row > 0 ? id - width : null;
    case "down":
      return row < height - 1 ? id + width : null;
    case "left":
      return column > 0 ? id - 1 : null;
    case "right":
      return column < width - 1 ? id + 1 : null;
  }
}

/** Every shared side between two active cells, sorted by lower then higher cell ID. */
export function internalEdges(puzzle: Puzzle): EdgeRef[] {
  return edgePairs(puzzle).map(([a, b]) => makeEdge(puzzle.width, a, b));
}

/** Counts Unicode scalar values, which is how the document format limits titles. */
export function scalarLength(text: string): number {
  return Array.from(text).length;
}

export function clampTitle(text: string): string {
  return Array.from(text).slice(0, MAX_TITLE_LENGTH).join("");
}
