/**
 * Geometry for a grid whose cells need not fill its rectangle: which cells exist, how far the grid reaches, and the
 * SVG path data for its lines and for the outline of a group of cells. Cells are named `x,y` by column and row from
 * the top-left corner of the core rectangle; a cell added outside it has a negative or overflowing coordinate. Path
 * data is in pixels from that corner, on the half pixel that keeps a one-pixel stroke sharp. Nothing here touches the
 * DOM, and only types come from the document module.
 */

import type { Layout } from "./document";

export type Bounds = { x: number; y: number; width: number; height: number };

/** How far a region outline sits inside the faces it encloses, in cells. */
export const REGION_INSET = 0.08;
/** The widest gap a layout can ask for, in cells. A wider one would leave a region outline no room. */
const MAX_GAP = 0.5;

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
 */
export function gridPath(cols: number, rows: number, layout: Layout, scale: number): string {
  const px = (cells: number): number => Math.round(cells * scale);
  const half = gapOf(layout.gap) / 2;
  let path = "";

  if (half > 0) {
    eachCell(cols, rows, layout, (x, y) => {
      const left = px(x + half);
      const top = px(y + half);
      const width = px(x + 1 - half) - left;
      const height = px(y + 1 - half) - top;
      path += `M${left + 0.5} ${top + 0.5}h${width}v${height}h${-width}z`;
    });
    return path;
  }

  // Each lattice line collects where its unit edges start; a cell contributes the four around it.
  const down = new Map<number, number[]>();
  const across = new Map<number, number[]>();
  eachCell(cols, rows, layout, (x, y) => {
    collect(down, x, y);
    collect(down, x + 1, y);
    collect(across, y, x);
    collect(across, y + 1, x);
  });
  // A line covers the pixel at its far end as well, so lines meet in a filled corner.
  eachRun(down, (x, from, to) => (path += `M${px(x) + 0.5} ${px(from)}V${px(to) + 1}`));
  eachRun(across, (y, from, to) => (path += `M${px(from)} ${px(y) + 0.5}H${px(to) + 1}`));
  return path;
}

function collect(lines: Map<number, number[]>, line: number, start: number): void {
  const starts = lines.get(line);
  if (starts) starts.push(start);
  else lines.set(line, [start]);
}

/** Joins each line's unit edges into the longest unbroken runs, lines and runs in ascending order. */
function eachRun(lines: Map<number, number[]>, visit: (line: number, from: number, to: number) => void): void {
  const ascending = (a: number, b: number): number => a - b;
  for (const line of [...lines.keys()].sort(ascending)) {
    let from = Number.NaN;
    let to = Number.NaN;
    for (const start of (lines.get(line) ?? []).sort(ascending)) {
      if (start <= to) {
        to = Math.max(to, start + 1);
        continue;
      }
      if (to > from) visit(line, from, to);
      from = start;
      to = start + 1;
    }
    if (to > from) visit(line, from, to);
  }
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
 * gap the outline keeps the same distance inside the faces and crosses the gaps between the group's cells.
 */
export function regionPath(cells: readonly string[], scale: number, gap: number): string {
  // Reading order makes the result independent of the order of the keys, and starts it at a top-left corner.
  const list = parseCells(new Set(cells)).sort((a, b) => a[1] - b[1] || a[0] - b[0]);
  const first = list[0];
  if (!first) return "";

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
  const edges = new Set<number>();
  for (const at of members) {
    if (!members.has(at - 1)) edges.add((at + span) * 4 + 3);
    if (!members.has(at - span)) edges.add(at * 4);
    if (!members.has(at + 1)) edges.add((at + 1) * 4 + 1);
    if (!members.has(at + span)) edges.add((at + span + 1) * 4 + 2);
  }

  const px = (value: number): number => Math.round(value * scale);
  const half = gapOf(gap) / 2;
  const inset = Math.max(1, Math.round(REGION_INSET * scale));
  /** A lattice coordinate moved into the face on the given side, then the outline's inset further. */
  const place = (lattice: number, side: number): number => px(lattice + side * half) + side * inset + 0.5;

  let path = "";
  for (const start of edges) {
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
        const x = place(column, dx(clockwise(direction)) + dx(clockwise(turned)));
        const y = place(row, dy(clockwise(direction)) + dy(clockwise(turned)));
        if (corners === 0) path += `M${x} ${y}`;
        else path += heading % 2 === 0 ? `H${x}` : `V${y}`;
        heading = turned;
        corners++;
      }
      if (next < 0 || next === start) break;
      edge = next;
    }
    if (corners > 0) path += "Z";
  }
  return path;
}
