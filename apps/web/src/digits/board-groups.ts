// How custom digit groups are drawn and described. Pure geometry and text: the board and the group
// key turn these descriptions into SVG and markup. A group never changes how a cell is entered.
import { cellName } from "../model/geometry";

/** The parts of a digit puzzle that group drawing needs. */
export interface GroupShape {
  readonly width: number;
  readonly height: number;
  readonly rules: { readonly groups?: readonly (readonly number[])[] };
}

/**
 * A diagonal run of touching cells is drawn as a line through their centers, which is how
 * diagonals are usually shown; every other group is drawn as a dashed outline set inside its cells.
 */
export type GroupDrawing = "line" | "outline";

export interface GroupView {
  /** Zero-based, in file order. */
  readonly index: number;
  /** One-based, as the key and accessible names number groups. */
  readonly number: number;
  /** In-bounds member cells in file order, without repeats. */
  readonly cells: readonly number[];
  readonly drawing: GroupDrawing;
  /**
   * Separates drawings that would otherwise coincide: outlines of groups sharing a cell sit at
   * different insets with different dash patterns, and diagonals on the same line are offset to
   * the side. 0, 1 or 2.
   */
  readonly layer: number;
  /** SVG path data in cell units, with the board's top-left corner at 0,0. */
  readonly path: string;
  /** Number of separate pieces, counting only side-to-side contact as joining cells. */
  readonly pieces: number;
}

/** How many insets and side offsets the board distinguishes before reusing them. */
export const GROUP_LAYERS = 3;
/** Outline insets per layer, in cells: clear of the grid lines and of the pencil-mark glyphs. */
export const OUTLINE_INSETS: readonly number[] = [0.065, 0.105, 0.03];
/** Sideways offsets per layer for diagonals that share cells and direction, in cells. */
const LINE_OFFSETS: readonly number[] = [0, 0.13, -0.13];
/** How far a diagonal runs past the centers of its end cells, in cells along each axis. */
const LINE_OVERRUN = 0.3;

/** The custom groups as listed, or none for a version 11 puzzle. */
export function rawGroups(puzzle: GroupShape): readonly (readonly number[])[] {
  return puzzle.rules.groups ?? [];
}

function cleanCells(puzzle: GroupShape, cells: readonly number[]): number[] {
  const count = puzzle.width * puzzle.height;
  return [...new Set(cells)].filter((cell) => Number.isInteger(cell) && cell >= 0 && cell < count);
}

/** The direction of a diagonal run, or null when the cells do not form one. */
export function diagonalDirection(width: number, cells: readonly number[]): 1 | -1 | null {
  if (cells.length < 2) return null;
  const sorted = [...cells].sort((a, b) => a - b);
  const step = Math.floor(sorted[1]! / width) - Math.floor(sorted[0]! / width) === 1 ? (sorted[1]! % width) - (sorted[0]! % width) : 0;
  if (step !== 1 && step !== -1) return null;
  for (let at = 1; at < sorted.length; at += 1) {
    const before = sorted[at - 1]!;
    const cell = sorted[at]!;
    if (Math.floor(cell / width) - Math.floor(before / width) !== 1 || (cell % width) - (before % width) !== step) return null;
  }
  return step;
}

const round = (value: number): number => Math.round(value * 1000) / 1000;

function linePath(width: number, cells: readonly number[], direction: 1 | -1, layer: number): string {
  const sorted = [...cells].sort((a, b) => a - b);
  const first = sorted[0]!;
  const last = sorted[sorted.length - 1]!;
  // Perpendicular to the run: (1, 1) runs shift along (1, -1) and (-1, 1) runs along (1, 1).
  const offset = LINE_OFFSETS[layer % GROUP_LAYERS]! / Math.SQRT2;
  const dx = offset;
  const dy = direction === 1 ? -offset : offset;
  // Run on into the end cells so they read as members, stopping short of their corners so the line
  // never seems to reach the next cell.
  const x1 = (first % width) + 0.5 - direction * LINE_OVERRUN + dx;
  const y1 = Math.floor(first / width) + 0.5 - LINE_OVERRUN + dy;
  const x2 = (last % width) + 0.5 + direction * LINE_OVERRUN + dx;
  const y2 = Math.floor(last / width) + 0.5 + LINE_OVERRUN + dy;
  return `M${round(x1)} ${round(y1)}L${round(x2)} ${round(y2)}`;
}

interface Segment {
  fixed: number;
  from: number;
  to: number;
}

/** Joins touching collinear segments so dashes run on along straight stretches. */
function merge(segments: Segment[]): Segment[] {
  const sorted = [...segments].sort((a, b) => a.fixed - b.fixed || a.from - b.from);
  const result: Segment[] = [];
  for (const segment of sorted) {
    const last = result[result.length - 1];
    if (last !== undefined && Math.abs(last.fixed - segment.fixed) < 1e-9 && Math.abs(last.to - segment.from) < 1e-9) last.to = segment.to;
    else result.push({ ...segment });
  }
  return result;
}

/**
 * The outline of a set of cells, inset by `inset` cells: a convex corner pulls the line in, and a
 * concave corner extends it so the turns meet. Separate pieces get separate outlines.
 */
export function outlinePath(width: number, height: number, cells: readonly number[], inset: number): string {
  const members = new Set(cells);
  const has = (row: number, column: number): boolean =>
    row >= 0 && row < height && column >= 0 && column < width && members.has(row * width + column);
  // An end of a side moves by -inset at a convex corner, 0 along a straight edge and +inset at a
  // concave corner, measured outward from the cell.
  const reach = (alongRow: number, alongColumn: number, outRow: number, outColumn: number): number => {
    if (!has(alongRow, alongColumn)) return -inset;
    return has(alongRow + outRow, alongColumn + outColumn) ? inset : 0;
  };
  const horizontal: Segment[] = [];
  const vertical: Segment[] = [];
  for (const cell of members) {
    const row = Math.floor(cell / width);
    const column = cell % width;
    if (!has(row - 1, column)) {
      horizontal.push({ fixed: row + inset, from: column - reach(row, column - 1, -1, 0), to: column + 1 + reach(row, column + 1, -1, 0) });
    }
    if (!has(row + 1, column)) {
      horizontal.push({ fixed: row + 1 - inset, from: column - reach(row, column - 1, 1, 0), to: column + 1 + reach(row, column + 1, 1, 0) });
    }
    if (!has(row, column - 1)) {
      vertical.push({ fixed: column + inset, from: row - reach(row - 1, column, 0, -1), to: row + 1 + reach(row + 1, column, 0, -1) });
    }
    if (!has(row, column + 1)) {
      vertical.push({ fixed: column + 1 - inset, from: row - reach(row - 1, column, 0, 1), to: row + 1 + reach(row + 1, column, 0, 1) });
    }
  }
  const parts: string[] = [];
  for (const segment of merge(horizontal)) parts.push(`M${round(segment.from)} ${round(segment.fixed)}H${round(segment.to)}`);
  for (const segment of merge(vertical)) parts.push(`M${round(segment.fixed)} ${round(segment.from)}V${round(segment.to)}`);
  return parts.join("");
}

/** Counts the pieces of a set of cells joined side to side. */
export function pieceCount(width: number, cells: readonly number[]): number {
  const left = new Set(cells);
  let pieces = 0;
  while (left.size > 0) {
    pieces += 1;
    const stack = [left.values().next().value as number];
    left.delete(stack[0]!);
    while (stack.length > 0) {
      const cell = stack.pop()!;
      const column = cell % width;
      const near = [cell - width, cell + width];
      if (column > 0) near.push(cell - 1);
      if (column < width - 1) near.push(cell + 1);
      for (const other of near) {
        if (left.delete(other)) stack.push(other);
      }
    }
  }
  return pieces;
}

/** Every custom group with its drawing, in file order. */
export function groupViews(puzzle: GroupShape): GroupView[] {
  const { width, height } = puzzle;
  const placed: { cells: Set<number>; key: string; layer: number }[] = [];
  return rawGroups(puzzle).map((raw, index) => {
    const cells = cleanCells(puzzle, raw);
    const direction = diagonalDirection(width, cells);
    const drawing: GroupDrawing = direction === null ? "outline" : "line";
    // Only drawings of the same kind and direction can coincide, and only where they share a cell.
    const key = direction === null ? "outline" : `line${direction}`;
    const used = new Set(placed.filter((other) => other.key === key && cells.some((cell) => other.cells.has(cell))).map((other) => other.layer));
    let layer = 0;
    while (used.has(layer) && layer < GROUP_LAYERS - 1) layer += 1;
    placed.push({ cells: new Set(cells), key, layer });
    const path = direction === null ? outlinePath(width, height, cells, OUTLINE_INSETS[layer]!) : linePath(width, cells, direction, layer);
    return { index, number: index + 1, cells, drawing, layer, path, pieces: pieceCount(width, cells) };
  });
}

/** Zero-based indices of the groups holding each cell. */
export function groupsByCell(puzzle: GroupShape): Map<number, number[]> {
  const result = new Map<number, number[]>();
  rawGroups(puzzle).forEach((raw, index) => {
    for (const cell of cleanCells(puzzle, raw)) result.set(cell, [...(result.get(cell) ?? []), index]);
  });
  return result;
}

/** "group 2", "groups 1 and 3", "groups 1, 2 and 4", from zero-based indices. */
export function groupList(indices: readonly number[]): string {
  const numbers = indices.map((index) => String(index + 1));
  if (numbers.length === 0) return "";
  if (numbers.length === 1) return `group ${numbers[0]}`;
  return `groups ${numbers.slice(0, -1).join(", ")} and ${numbers[numbers.length - 1]}`;
}

/** A short description of where a group lies, for the key. */
export function groupSummary(puzzle: GroupShape, group: GroupView): string {
  const names = group.cells.map((cell) => cellName(puzzle.width, cell));
  if (group.drawing === "line") {
    const sorted = [...group.cells].sort((a, b) => a - b);
    return `Diagonal ${cellName(puzzle.width, sorted[0]!)} to ${cellName(puzzle.width, sorted[sorted.length - 1]!)}`;
  }
  return names.join(", ");
}

/** Cell count and, where it helps to read the drawing, how it is shown. */
export function groupDetail(puzzle: GroupShape, group: GroupView): string {
  const parts = [`${group.cells.length} cells`];
  if (group.drawing === "line") parts.push("line through the cells");
  else if (group.pieces > 1) parts.push(`outlined in ${group.pieces} separate parts`);
  else parts.push("outlined");
  if (group.cells.length === puzzle.width) parts.push(`holds each digit 1–${puzzle.width} once`);
  else parts.push("all different");
  return parts.join(", ");
}
