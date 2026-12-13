import type { Puzzle } from "../engine";
import type { Attempt } from "../model/answers";
import { activeCellIds, cellCount, edgeKey, holeSet, internalEdges, type EdgeRef } from "../model/geometry";
import { edgeClueMap } from "../model/puzzle";
import type { Paint, RegionStroke, RegionTool } from "../model/regions";

// Board geometry for pointer strokes, measured in cell widths. The grid's top-left corner is 0,0,
// so the cell in column c and row r covers c..c+1 by r..r+1, and its corners have whole coordinates.

export interface GridPoint {
  readonly x: number;
  readonly y: number;
}

/** A grid corner where sides meet, named by the column and row lines that cross there. */
export interface Corner {
  readonly column: number;
  readonly row: number;
}

/** A corner must be this close to the pointer to start or rejoin a trace there. */
export const CORNER_RADIUS = 0.25;
/** How far past a corner the pointer must travel along a line to take the side it runs along. */
export const STEP_PROGRESS = 0.6;
/** How far from the line the pointer may stray and still take a side. */
export const STEP_STRAY = 0.3;
/** The longest gap between points checked along a fast pointer movement. */
export const SAMPLE_SPACING = 0.2;

const DIRECTIONS: readonly Corner[] = [
  { column: 1, row: 0 },
  { column: -1, row: 0 },
  { column: 0, row: 1 },
  { column: 0, row: -1 },
];

/** The cells and sides a stroke can reach on one puzzle. */
export interface StrokeBoard {
  readonly width: number;
  readonly height: number;
  /** The active cell under a point, or `null` over a hole or outside the grid. */
  cellAt(point: GridPoint): number | null;
  /**
   * The shared side whose diamond-shaped target contains the point: widest, by `reach` on either
   * side, at the middle of the side, and narrowing to its two corners.
   */
  sideAt(point: GridPoint, reach: number): EdgeRef | null;
  /** The shared side between two neighboring corners, or `null` along the rim or a hole. */
  sideBetween(from: Corner, to: Corner): string | null;
  /** The two corners at the ends of a shared side. */
  cornersOf(side: EdgeRef): readonly [Corner, Corner];
}

export function strokeBoard(puzzle: Puzzle): StrokeBoard {
  const { width, height } = puzzle;
  const holes = holeSet(puzzle);
  const sides = new Map(internalEdges(puzzle).map((edge) => [edge.key, edge]));
  const cells = cellCount(puzzle);
  const cellIn = (column: number, row: number): number | null => {
    if (column < 0 || row < 0 || column >= width || row >= height) return null;
    const id = row * width + column;
    return id < cells && !holes.has(id) ? id : null;
  };
  const sideKey = (first: number | null, second: number | null): string | null => {
    if (first === null || second === null) return null;
    const key = edgeKey(first, second);
    return sides.has(key) ? key : null;
  };
  const score = (along: number, across: number, reach: number): number => Math.abs(across) / reach + Math.abs(along - 0.5) / 0.5;
  return {
    width,
    height,
    cellAt: ({ x, y }) => (Number.isFinite(x) && Number.isFinite(y) ? cellIn(Math.floor(x), Math.floor(y)) : null),
    sideAt({ x, y }, reach) {
      if (!Number.isFinite(x) || !Number.isFinite(y)) return null;
      const candidates: [string | null, number][] = [];
      // The vertical line nearest the point, between the cells left and right of it.
      const column = Math.round(x);
      const row = Math.floor(y);
      candidates.push([sideKey(cellIn(column - 1, row), cellIn(column, row)), score(y - row, x - column, reach)]);
      // The horizontal line nearest the point, between the cells above and below it.
      const line = Math.round(y);
      const across = Math.floor(x);
      candidates.push([sideKey(cellIn(across, line - 1), cellIn(across, line)), score(x - across, y - line, reach)]);
      let best: [string, number] | null = null;
      for (const [key, value] of candidates) {
        // The tips of a diamond are corners, which belong to no single side.
        if (key !== null && value < 1 && (best === null || value < best[1])) best = [key, value];
      }
      return best === null ? null : (sides.get(best[0]) ?? null);
    },
    sideBetween(from, to) {
      const dc = to.column - from.column;
      const dr = to.row - from.row;
      if (Math.abs(dc) + Math.abs(dr) !== 1) return null;
      if (dr === 0) {
        const column = Math.min(from.column, to.column);
        return sideKey(cellIn(column, from.row - 1), cellIn(column, from.row));
      }
      const row = Math.min(from.row, to.row);
      return sideKey(cellIn(from.column - 1, row), cellIn(from.column, row));
    },
    cornersOf(side) {
      const column = side.b % width;
      const row = Math.floor(side.b / width);
      return side.vertical
        ? [
            { column, row },
            { column, row: row + 1 },
          ]
        : [
            { column, row },
            { column: column + 1, row },
          ];
    },
  };
}

const distance = (a: GridPoint, b: GridPoint): number => Math.hypot(a.x - b.x, a.y - b.y);
const cornerPoint = (corner: Corner): GridPoint => ({ x: corner.column, y: corner.row });

/** The points to visit when the pointer jumps from one position to the next. */
function samples(from: GridPoint, to: GridPoint): GridPoint[] {
  const steps = Math.max(1, Math.ceil(distance(from, to) / SAMPLE_SPACING));
  const result: GridPoint[] = [];
  for (let step = 1; step <= steps; step += 1) {
    const t = step / steps;
    result.push({ x: from.x + (to.x - from.x) * t, y: from.y + (to.y - from.y) * t });
  }
  return result;
}

/**
 * Follows a pointer along the lines between cells and collects the shared sides it travels, so one
 * gesture can draw a divider that turns corners. The trace moves from corner to corner: it takes a
 * side once the pointer is well along it, which keeps a slight overshoot at a turn from taking the
 * next side straight ahead. Each side is collected once, whatever its order or how often the
 * pointer comes back over it. A diagonal shortcut through a cell takes nothing; the trace picks up
 * again from the next corner the pointer reaches. Lines along the rim and around holes are followed
 * but never collected, so a trace never puts a mark into a cutout.
 */
export class SideTrace {
  /** The sides covered so far, in the order the pointer reached them. */
  readonly sides: string[] = [];
  private corner: Corner | null;
  private last: GridPoint;

  constructor(
    private readonly board: StrokeBoard,
    start: GridPoint,
    startSide: EdgeRef | null,
  ) {
    this.last = start;
    if (startSide !== null) {
      this.sides.push(startSide.key);
      const [first, second] = board.cornersOf(startSide);
      this.corner = distance(start, cornerPoint(first)) <= distance(start, cornerPoint(second)) ? first : second;
    } else {
      this.corner = this.cornerNear(start);
    }
  }

  /** Moves the trace to a new pointer position; returns whether it collected another side. */
  moveTo(point: GridPoint): boolean {
    const before = this.sides.length;
    for (const sample of samples(this.last, point)) this.visit(sample);
    this.last = point;
    return this.sides.length > before;
  }

  private cornerNear(point: GridPoint): Corner | null {
    const corner = { column: Math.round(point.x), row: Math.round(point.y) };
    const inside = corner.column >= 0 && corner.row >= 0 && corner.column <= this.board.width && corner.row <= this.board.height;
    return inside && distance(point, cornerPoint(corner)) <= CORNER_RADIUS ? corner : null;
  }

  private visit(point: GridPoint): void {
    if (this.corner === null) {
      this.corner = this.cornerNear(point);
      return;
    }
    // A fast movement along a line can pass several corners within one sample.
    for (let guard = 0; guard < 4; guard += 1) {
      const from: Corner = this.corner;
      let best: { to: Corner; progress: number } | null = null;
      for (const direction of DIRECTIONS) {
        const dx = point.x - from.column;
        const dy = point.y - from.row;
        const progress = dx * direction.column + dy * direction.row;
        const stray = Math.abs(dx * direction.row - dy * direction.column);
        const to = { column: from.column + direction.column, row: from.row + direction.row };
        const inside = to.column >= 0 && to.row >= 0 && to.column <= this.board.width && to.row <= this.board.height;
        if (inside && progress >= STEP_PROGRESS && stray <= STEP_STRAY && (best === null || progress > best.progress)) {
          best = { to, progress };
        }
      }
      if (best === null) break;
      const side = this.board.sideBetween(from, best.to);
      if (side !== null && !this.sides.includes(side)) this.sides.push(side);
      this.corner = best.to;
    }
    const near = this.cornerNear(point);
    if (near !== null && (near.column !== this.corner.column || near.row !== this.corner.row)) this.corner = near;
  }
}

/** Follows a pointer across cells and collects each active cell it passes over once. */
export class CellTrace {
  readonly cells: number[] = [];
  private last: GridPoint;

  constructor(
    private readonly board: StrokeBoard,
    start: GridPoint,
  ) {
    this.last = start;
    this.visit(start);
  }

  /** Moves the trace to a new pointer position; returns whether it collected another cell. */
  moveTo(point: GridPoint): boolean {
    const before = this.cells.length;
    for (const sample of samples(this.last, point)) this.visit(sample);
    this.last = point;
    return this.cells.length > before;
  }

  private visit(point: GridPoint): void {
    const cell = this.board.cellAt(point);
    if (cell !== null && !this.cells.includes(cell)) this.cells.push(cell);
  }
}

export function isPaintTool(tool: RegionTool): tool is Paint | "erase-paint" {
  return tool !== "border" && tool !== "erase-border";
}

/** The paint a paint tool applies, `null` for the eraser. */
export function paintValue(tool: Paint | "erase-paint"): Paint | null {
  return tool === "erase-paint" ? null : tool;
}

/**
 * Whether a border gesture draws or erases, decided by the first side it covers that the player may
 * change: the eraser always erases, and the border tool erases when it starts on a drawn border.
 * Returns `null` while the gesture has covered no such side.
 */
export function borderIntent(
  tool: "border" | "erase-border",
  sides: readonly string[],
  puzzle: Puzzle,
  attempt: Attempt,
): boolean | null {
  if (tool === "erase-border") return false;
  const fixed = edgeClueMap(puzzle);
  const first = sides.find((key) => !fixed.has(key));
  return first === undefined ? null : !attempt.borders.has(first);
}

/** The sides of a list that the player may change. */
export function editableSides(sides: readonly string[], puzzle: Puzzle): string[] {
  const fixed = edgeClueMap(puzzle);
  return sides.filter((key) => !fixed.has(key));
}

/**
 * Narrows a stroke to the cells or sides whose marks it changes, or `null` when it changes nothing,
 * so an edit is only reported when it has an effect.
 */
export function effectiveStroke(puzzle: Puzzle, attempt: Attempt, stroke: RegionStroke): RegionStroke | null {
  if (stroke.kind === "paint") {
    const active = new Set(activeCellIds(puzzle));
    const cells = stroke.cells.filter((id) => active.has(id) && (attempt.paint.get(id) ?? null) !== stroke.value);
    return cells.length === 0 ? null : { kind: "paint", cells, value: stroke.value };
  }
  const editable = new Set(editableSides(internalEdges(puzzle).map((edge) => edge.key), puzzle));
  const edges = stroke.edges.filter((key) => editable.has(key) && attempt.borders.has(key) !== stroke.value);
  return edges.length === 0 ? null : { kind: "border", edges, value: stroke.value };
}
