/**
 * Geometry for a grid whose cells need not fill its rectangle: which cells exist, how far the grid reaches, and the
 * SVG path data for its lines and for the outline of a group of cells. Cells are named `x,y` by column and row from
 * the top-left corner of the core rectangle; a cell added outside it has a negative or overflowing coordinate. Path
 * data is in pixels from that corner, on the half pixel that keeps a one-pixel stroke sharp, and follows the space a
 * layout inserts at chosen boundaries. Nothing here touches the DOM, and only types come from the document module.
 */

import type { Layout } from "./document";
import type { Point } from "./canvasView";
import { type Axis, NO_SPACING, spacing } from "./spacing";

export type Bounds = { x: number; y: number; width: number; height: number };

/** How far a region outline sits inside the faces it encloses, in cells. */
export const REGION_INSET = 0.08;
/** The widest gap a layout can ask for, in cells. A wider one would leave a region outline no room. */
export const MAX_GAP = 0.5;
/** How far from the core rectangle's top-left corner the sheet can be drawn on, in cells. */
export const SHEET_REACH = 1000;

type Cell = readonly [x: number, y: number];
type CellList = { keys: ReadonlySet<string>; cells: readonly Cell[] };

const CELL_KEY = /^(0|-?[1-9][0-9]*),(0|-?[1-9][0-9]*)$/;

/**
 * One lookup per key array, built on first use. A layout is replaced rather than edited in place, so an array's
 * contents never change after it has been read here; nothing is written to the array, which may be frozen.
 */
const lists = new WeakMap<readonly string[], CellList>();

function listOf(keys: readonly string[]): CellList {
  let list = lists.get(keys);
  if (!list) {
    const unique = new Set(keys);
    list = { keys: unique, cells: parseCells(unique) };
    lists.set(keys, list);
  }
  return list;
}

/** The cells that well-formed keys name. Anything else is skipped: validating a document is not this module's job. */
function parseCells(keys: Iterable<string>): Cell[] {
  const cells: Cell[] = [];
  for (const key of keys) {
    const match = CELL_KEY.exec(key);
    if (!match) continue;
    const x = Number(match[1]);
    const y = Number(match[2]);
    if (Number.isSafeInteger(x) && Number.isSafeInteger(y)) cells.push([x, y]);
  }
  return cells;
}

const inCore = (x: number, y: number, cols: number, rows: number): boolean => x >= 0 && y >= 0 && x < cols && y < rows;

const gapOf = (gap: number): number => Math.min(MAX_GAP, Math.max(0, gap));

/**
 * Whether the grid has a cell at this column and row. The core rectangle's cells exist unless the layout removes
 * them; a cell outside it exists only when the layout adds it.
 */
export function hasCell(x: number, y: number, cols: number, rows: number, layout?: Layout): boolean {
  if (!Number.isInteger(x) || !Number.isInteger(y)) return false;
  const inside = inCore(x, y, cols, rows);
  if (!layout) return inside;
  const keys = inside ? layout.removed : layout.added;
  if (keys.length === 0) return inside;
  return listOf(keys).keys.has(`${x},${y}`) !== inside;
}

/**
 * Whether a mark can be drawn in this column and row. The sheet continues past the printed grid, so every whole
 * column and row within reach counts, except a cell the layout cut out of the core rectangle. `hasCell` answers for
 * the printed grid alone.
 */
export function isDrawable(x: number, y: number, cols: number, rows: number, layout?: Layout): boolean {
  if (!Number.isInteger(x) || !Number.isInteger(y)) return false;
  if (x < -SHEET_REACH || y < -SHEET_REACH || x >= SHEET_REACH || y >= SHEET_REACH) return false;
  if (!layout || layout.removed.length === 0 || !inCore(x, y, cols, rows)) return true;
  return !listOf(layout.removed).keys.has(`${x},${y}`);
}

/** The smallest box of whole cells that holds the core rectangle and every added cell. Removed cells do not shrink it. */
export function gridBounds(cols: number, rows: number, layout?: Layout): Bounds {
  let left = 0;
  let top = 0;
  let right = cols;
  let bottom = rows;
  if (layout) {
    for (const [x, y] of listOf(layout.added).cells) {
      left = Math.min(left, x);
      top = Math.min(top, y);
      right = Math.max(right, x + 1);
      bottom = Math.max(bottom, y + 1);
    }
  }
  return { x: left, y: top, width: right - left, height: bottom - top };
}

/** Visits every cell the grid has, once each: the core row by row, then the added cells. */
function eachCell(cols: number, rows: number, layout: Layout, visit: (x: number, y: number) => void): void {
  const removed = layout.removed.length > 0 ? listOf(layout.removed).keys : null;
  for (let y = 0; y < rows; y++) {
    for (let x = 0; x < cols; x++) {
      if (!removed?.has(`${x},${y}`)) visit(x, y);
    }
  }
  for (const [x, y] of listOf(layout.added).cells) {
    if (!inCore(x, y, cols, rows)) visit(x, y);
  }
}

/**
 * The grid's lines as path data for a one-pixel stroke: the sides of every cell the grid has, so the rim of a hole
 * stays drawn. Without a gap, neighbouring cells share a line, and each straight run is one segment however many
 * cells it passes. With a gap, each cell is a closed box drawn half the gap inside its lattice square on every side.
 * Space inserted at a boundary moves the cells beyond it and is left empty: the cells on each side keep their own
 * line along it, and no line crosses it.
 *
 * Edges named in `omitted`, by border key, are left out from corner to corner, for a mark that draws them itself. The
 * lines that meet them still fill their corners. Either side of a gap or inserted space counts as the same edge.
 */
export function gridPath(
  cols: number,
  rows: number,
  layout: Layout,
  scale: number,
  omitted: ReadonlySet<string> = NO_EDGES,
): string {
  const px = (cells: number): number => Math.round(cells * scale);
  const half = gapOf(layout.gap) / 2;
  const sheet = spacing(layout);
  let path = "";

  if (half > 0) {
    eachCell(cols, rows, layout, (x, y) => {
      const left = px(sheet.x.start(x) + half);
      const top = px(sheet.y.start(y) + half);
      const width = px(sheet.x.end(x) - half) - left;
      const height = px(sheet.y.end(y) - half) - top;
      const sides = omitted.size > 0 ? [`h,${x},${y}`, `v,${x + 1},${y}`, `h,${x},${y + 1}`, `v,${x},${y}`] : [];
      if (!sides.some((side) => omitted.has(side))) {
        path += `M${left + 0.5} ${top + 0.5}h${width}v${height}h${-width}z`;
        return;
      }
      // Drawn apart, each side covers the corner pixel at both of its ends, as it does in the closed box.
      const strokes = [
        `M${left} ${top + 0.5}h${width + 1}`,
        `M${left + width + 0.5} ${top}v${height + 1}`,
        `M${left} ${top + height + 0.5}h${width + 1}`,
        `M${left + 0.5} ${top}v${height + 1}`,
      ];
      path += strokes.filter((_, index) => !omitted.has(sides[index] ?? "")).join("");
    });
    return path;
  }

  const place = (axis: Axis, line: number): number => (Number.isInteger(line) ? axis.start(line) : axis.end(line - 0.5));
  const { down, across } = gridRuns(cols, rows, layout);
  const cuts = cutsOf(omitted);
  // A line covers the pixel at its far end as well, so lines meet in a filled corner.
  eachPiece(down, cuts.down, (x, from, to) => {
    path += `M${px(place(sheet.x, x)) + 0.5} ${px(sheet.y.start(from))}V${px(sheet.y.end(to - 1)) + 1}`;
  });
  eachPiece(across, cuts.across, (y, from, to) => {
    path += `M${px(sheet.x.start(from))} ${px(place(sheet.y, y)) + 0.5}H${px(sheet.x.end(to - 1)) + 1}`;
  });
  return path;
}

/**
 * Whether a mark drawn along an edge lies on the grid's own line there. A gap or inserted space at the edge gives the
 * cells on each side an outline of their own, beside the mark. Where rounding leaves no clear pixel between those
 * outlines, as when zoomed far out, they are one line again and the mark lies on it.
 */
export function onGridLine(key: string, layout: Layout, scale: number): boolean {
  const [direction, x, y] = key.split(",");
  const sheet = spacing(layout);
  const [axis, line] = direction === "h" ? [sheet.y, Number(y)] : [sheet.x, Number(x)];
  const half = gapOf(layout.gap) / 2;
  return Math.round((axis.start(line) + half) * scale) - Math.round((axis.end(line - 1) - half) * scale) <= 1;
}

const NO_EDGES: ReadonlySet<string> = new Set();

/** The Grid tool's faint alignment guides share the same breaks as the notched artwork. */
export function guidePath(layout: Layout, scale: number, view: Bounds, omitted: ReadonlySet<string>): string {
  const { x, y } = spacing(layout);
  const left = Math.floor(x.inverse(view.x / scale));
  const top = Math.floor(y.inverse(view.y / scale));
  const right = Math.ceil(x.inverse((view.x + view.width) / scale));
  const bottom = Math.ceil(y.inverse((view.y + view.height) / scale));
  const cuts = cutsOf(omitted);
  const vertical: Run[] = [];
  const horizontal: Run[] = [];
  for (let line = left; line <= right; line++) vertical.push({ line, from: top - 1, to: bottom + 1 });
  for (let line = top; line <= bottom; line++) horizontal.push({ line, from: left - 1, to: right + 1 });
  const px = (value: number) => Math.round(value * scale) + 0.5;
  let path = "";
  eachPiece(vertical, cuts.down, (line, from, to) => {
    path += `M${px(x.at(line))} ${px(y.start(from))}V${px(y.end(to - 1))}`;
  });
  eachPiece(horizontal, cuts.across, (line, from, to) => {
    path += `M${px(x.start(from))} ${px(y.at(line))}H${px(x.end(to - 1))}`;
  });
  return path;
}

/** A straight stretch of grid line. `from` and `to` name the first cell it passes and the one after the last. */
type Run = { line: number; from: number; to: number };
type Runs = { cols: number; rows: number; down: Run[]; across: Run[] };

/** The latest runs of each layout, so that zooming or leaving out an edge does not visit every cell again. */
const runCache = new WeakMap<Layout, Runs>();

/**
 * The lines of a grid without a gap. A boundary with space inserted is two lines: the cells after it start on the
 * whole number, the cells before it end half a step earlier, which keeps the lines in the order they are drawn.
 */
function gridRuns(cols: number, rows: number, layout: Layout): Runs {
  const known = runCache.get(layout);
  if (known && known.cols === cols && known.rows === rows) return known;
  // Each lattice line collects where its unit edges start; a cell contributes the four around it.
  const sheet = spacing(layout);
  const far = (axis: Axis, index: number): number => (axis.gap(index + 1) > 0 ? index + 0.5 : index + 1);
  const down = new Map<number, number[]>();
  const across = new Map<number, number[]>();
  eachCell(cols, rows, layout, (x, y) => {
    collect(down, x, y);
    collect(down, far(sheet.x, x), y);
    collect(across, y, x);
    collect(across, far(sheet.y, y), x);
  });
  const runs = { cols, rows, down: joinRuns(down, sheet.y), across: joinRuns(across, sheet.x) };
  runCache.set(layout, runs);
  return runs;
}

/** The edges to leave out, by the line they lie on, as the ascending cells they pass. */
function cutsOf(omitted: ReadonlySet<string>): { down: Map<number, number[]>; across: Map<number, number[]> } {
  const down = new Map<number, number[]>();
  const across = new Map<number, number[]>();
  for (const key of omitted) {
    const [direction, x, y] = key.split(",");
    if (direction === "h") collect(across, Number(y), Number(x));
    else collect(down, Number(x), Number(y));
  }
  for (const lines of [down, across]) for (const cells of lines.values()) cells.sort(ascending);
  return { down, across };
}

/** Visits what is left of each run once the cuts on its line are taken out of it. */
function eachPiece(
  runs: readonly Run[],
  cuts: ReadonlyMap<number, readonly number[]>,
  visit: (line: number, from: number, to: number) => void,
): void {
  for (const { line, from, to } of runs) {
    let start = from;
    // Both lines along inserted space belong to the boundary after them.
    for (const cut of cuts.get(Math.ceil(line)) ?? []) {
      if (cut < start || cut >= to) continue;
      if (cut > start) visit(line, start, cut);
      start = cut + 1;
    }
    if (to > start) visit(line, start, to);
  }
}

const ascending = (a: number, b: number): number => a - b;

function collect(lines: Map<number, number[]>, line: number, start: number): void {
  const starts = lines.get(line);
  if (starts) starts.push(start);
  else lines.set(line, [start]);
}

/**
 * Joins each line's unit edges into the longest unbroken runs, lines and runs in ascending order. A run stops where
 * space is inserted across the line.
 */
function joinRuns(lines: Map<number, number[]>, along: Axis): Run[] {
  const runs: Run[] = [];
  for (const line of [...lines.keys()].sort(ascending)) {
    let from = Number.NaN;
    let to = Number.NaN;
    for (const start of (lines.get(line) ?? []).sort(ascending)) {
      if (start < to || (start === to && along.gap(start) === 0)) {
        to = Math.max(to, start + 1);
        continue;
      }
      if (to > from) runs.push({ line, from, to });
      from = start;
      to = start + 1;
    }
    if (to > from) runs.push({ line, from, to });
  }
  return runs;
}

// Directions of travel along a region's boundary, clockwise on screen: 0 east, 1 south, 2 west, 3 north.
const dx = (direction: number): number => (direction === 0 ? 1 : direction === 2 ? -1 : 0);
const dy = (direction: number): number => (direction === 1 ? 1 : direction === 3 ? -1 : 0);
const clockwise = (direction: number): number => (direction + 1) % 4;

/**
 * The outline of a group of cells as path data, drawn a little inside the group like a Killer Sudoku cage. Any set
 * of cells works: the outline follows concave corners, rings a hole with a second loop, and gives each part of a
 * group that does not share a side its own loop, including parts that only touch at a corner. Nothing is drawn
 * between cells of the group. Every loop is one closed subpath, so a dash pattern runs round it unbroken. With a
 * gap the outline keeps the same distance inside the faces and crosses the gaps between the group's cells. Given a
 * layout, the outline follows the cells to where its inserted space moves them. It does not cross that space: cells
 * on opposite sides of it count as not sharing a side, so each side gets its own loops.
 */
export function regionPath(cells: readonly string[], scale: number, gap: number, layout?: Layout): string {
  return regionGeometry(cells, scale, gap, layout).path;
}

/** Selection follows the same turns as the SVG, including holes and disconnected pieces. */
export function regionGeometry(cells: readonly string[], scale: number, gap: number, layout?: Layout) {
  const loops: Point[][] = [];
  // Reading order makes the result independent of the order of the keys, and starts it at a top-left corner.
  const list = parseCells(new Set(cells)).sort((a, b) => a[1] - b[1] || a[0] - b[0]);
  const first = list[0];
  if (!first) return { path: "", loops };

  let minX = first[0];
  let maxX = first[0];
  for (const [x] of list) {
    minX = Math.min(minX, x);
    maxX = Math.max(maxX, x);
  }
  const minY = first[1];
  // Lattice points per row. A cell is numbered by its top-left point, which is never the last point of a row, so a
  // neighbour past either end of a row is a number no cell has and needs no bounds check.
  const span = maxX - minX + 2;
  const members = new Set<number>();
  for (const [x, y] of list) members.add((y - minY) * span + (x - minX));

  // Every side facing out of the group, as a unit step from a lattice point with the group on its right-hand side.
  // An edge is numbered four times its starting point, plus its direction.
  const sheet = layout ? spacing(layout) : NO_SPACING;
  const edges = new Set<number>();
  for (const [x, y] of list) {
    const at = (y - minY) * span + (x - minX);
    if (!members.has(at - 1) || sheet.x.gap(x) > 0) edges.add((at + span) * 4 + 3);
    if (!members.has(at - span) || sheet.y.gap(y) > 0) edges.add(at * 4);
    if (!members.has(at + 1) || sheet.x.gap(x + 1) > 0) edges.add((at + 1) * 4 + 1);
    if (!members.has(at + span) || sheet.y.gap(y + 1) > 0) edges.add((at + span + 1) * 4 + 2);
  }

  const px = (value: number): number => Math.round(value * scale);
  const half = gapOf(gap) / 2;
  const inset = Math.max(1, Math.round(REGION_INSET * scale));
  /**
   * A lattice coordinate moved into the face on the given side, then the outline's inset further. A corner always
   * has a face on one side or the other: the cell that starts at the line, or the one that ends there.
   */
  const place = (axis: Axis, lattice: number, side: number): number =>
    px((side > 0 ? axis.start(lattice) : axis.end(lattice - 1)) + side * half) + side * inset + 0.5;

  let path = "";
  for (const start of edges) {
    const loop: Point[] = [];
    let edge = start;
    let heading = -1;
    let corners = 0;
    for (;;) {
      edges.delete(edge);
      const direction = edge % 4;
      const end = (edge - direction) / 4 + dx(direction) + dy(direction) * span;
      // Where four boundary edges meet, two parts of the group touch at a corner only. Turning clockwise first
      // stays with the part being followed, so each keeps its own loop. Every edge has one successor and one
      // predecessor under this rule, so the walk can only come back to the edge it started from.
      let next = -1;
      for (const turn of [clockwise(direction), direction, (direction + 3) % 4]) {
        const candidate = end * 4 + turn;
        if (candidate === start || edges.has(candidate)) {
          next = candidate;
          break;
        }
      }
      const turned = next % 4;
      if (next >= 0 && turned !== direction) {
        // The group lies clockwise of each direction of travel; a corner moves that way from both of its edges.
        const column = (end % span) + minX;
        const row = Math.floor(end / span) + minY;
        const x = place(sheet.x, column, dx(clockwise(direction)) + dx(clockwise(turned)));
        const y = place(sheet.y, row, dy(clockwise(direction)) + dy(clockwise(turned)));
        loop.push({ x, y });
        if (corners === 0) path += `M${x} ${y}`;
        else path += heading % 2 === 0 ? `H${x}` : `V${y}`;
        heading = turned;
        corners++;
      }
      if (next < 0 || next === start) break;
      edge = next;
    }
    if (loop[0]) {
      loop.push(loop[0]);
      loops.push(loop);
      path += "Z";
    }
  }
  return { path, loops };
}
