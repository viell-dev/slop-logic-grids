/**
 * Pointer strokes over a grid, in cell units. An unshaped grid is the base rectangle, where x runs 0..cols and y runs
 * 0..rows. A layout can add cells outside that rectangle, at negative coordinates too, and remove cells inside it; the
 * base origin stays at (0,0) either way.
 *
 * Faces are keyed "x,y". Borders are keyed "h,x,y" or "v,x,y" by their left or top lattice endpoint, so "h,x,y" joins
 * (x,y) to (x+1,y) and "v,x,y" joins (x,y) to (x,y+1). An edge can carry a border when a cell lies on either side of
 * it, so the outline of the shape has borders like any other lattice line.
 *
 * The first cell or traced edge determines whether the whole drag draws or erases.
 */

import type { Point } from "./canvasView";
import type { Border, Layout, Paint } from "./document";
import { gridBounds, hasCell } from "./grid";

type Tool = "fill" | "border";

/** The rectangle around every cell of the grid, in cell units. */
type Bounds = { left: number; top: number; right: number; bottom: number };

/** How far past the halfway line to a neighbouring cell or lattice point a drag must go before it moves there. */
const SLACK = 0.15;
/** Longest gap between the positions examined along one pointer movement. */
const STEP = 0.05;
/** How far outside the grid's bounds a press still reaches the borders on them. */
const REACH = 0.5;
/** How far, on either axis, the pointer must leave a border press before the stroke takes a starting lattice point. */
const START = 0.25;

const clamp = (value: number, min: number, max: number): number => Math.min(max, Math.max(min, value));

/** Colours match whatever their letter case. */
const sameColour = (a: string, b: string): boolean => a.toLowerCase() === b.toLowerCase();

function boundsOf(cols: number, rows: number, layout?: Layout): Bounds {
  const { x, y, width, height } = gridBounds(cols, rows, layout);
  return { left: x, top: y, right: x + width, bottom: y + height };
}

/** Whether a press at the point reaches the grid's bounds: on them for a fill, or within reach of them for a border. */
function reaches(point: Point, cols: number, rows: number, bounds: Bounds, tool: Tool): boolean {
  const reach = tool === "border" ? REACH : 0;
  return (
    cols >= 1 &&
    rows >= 1 &&
    point.x >= bounds.left - reach &&
    point.y >= bounds.top - reach &&
    point.x <= bounds.right + reach &&
    point.y <= bounds.bottom + reach
  );
}

/**
 * The hovered or pressed cell, or null where the grid has none. A line between cells belongs to the cell after it;
 * where there is none, as along the right and bottom of the grid, it belongs to the cell before it.
 */
export function fillTarget(point: Point, cols: number, rows: number, layout?: Layout): Point | null {
  if (!reaches(point, cols, rows, boundsOf(cols, rows, layout), "fill")) return null;
  const x = Math.floor(point.x);
  const y = Math.floor(point.y);
  for (const cellY of point.y === y ? [y, y - 1] : [y]) {
    for (const cellX of point.x === x ? [x, x - 1] : [x]) {
      if (hasCell(cellX, cellY, cols, rows, layout)) return { x: cellX, y: cellY };
    }
  }
  return null;
}

/**
 * Picks the lattice coordinate a border stroke starts from on one axis: the nearer one, except that a press about
 * halfway between two starts from the one the pointer is travelling away from, so the stretch it is on gets traced.
 */
function startLine(pressed: number, travel: number, max: number): number {
  const low = Math.min(Math.floor(pressed), max - 1);
  const along = pressed - low;
  if (travel !== 0 && Math.abs(along - 0.5) <= SLACK) return travel > 0 ? low : low + 1;
  return along <= 0.5 ? low : low + 1;
}

/**
 * Starts a stroke that marks `paint` as the pointer moves. Call `move` at pointer down and for every later pointer
 * position. Only the tool's own layer changes: fills use the style's colour, and borders take a copy of the style. To
 * cancel a stroke, discard the paint it edited.
 *
 * A fill starts at the first position on a cell, and a border at the first position within reach of the grid's bounds;
 * later positions outside the bounds are pulled onto them. A fast movement is followed along the straight line from
 * the previous position, so no cell or edge on the way is skipped.
 *
 * A fill acts on the pressed cell at once and then on each cell the pointer enters. It enters a cell only once it is a
 * little way inside, so brushing a corner or wandering slightly over a boundary does not touch the neighbour. Pressing
 * a cell already filled with the style's colour makes the whole drag erase: every cell it touches is emptied, whatever
 * its colour, and stays empty even when the drag doubles back. Pressing an empty cell or one of another colour makes
 * the whole drag paint the style's colour over whatever it crosses, and stepping back over the stroke returns the
 * cells it leaves to what they held before.
 *
 * A border stroke traces: the press marks nothing, and neither does a click or a pointer that barely moves. Once the
 * pointer has left the press, the stroke follows the lattice point nearest the pointer, starting from the one nearest
 * the press, and acts on each edge that point travels along, which carries a sweep round corners. A press about
 * halfway along an edge starts from the end the pointer moves away from, so dragging along that edge either way traces
 * it. Cutting diagonally across a cell traces the two edges on the side the pointer passed.
 *
 * The first edge traced decides the whole drag: if it already had a border of the style's colour, whatever its width,
 * the drag erases every edge it traces, and otherwise it draws the style on every edge it traces, replacing other
 * borders in its way. Travelling back along the edge traced just before takes that edge off the stroke and leaves it
 * without a border, whether the drag draws or erases, even if the stroke crossed the same edge earlier.
 *
 * In a shaped grid the stroke still follows the pointer anywhere within the bounds, so it carries on across a hole or
 * a missing corner, but it marks only what exists there: cells the grid has, and edges beside at least one such cell.
 * The places in between are passed over without being drawn, erased or asked whether the drag draws or erases. The
 * layout's gap only spreads the cells apart on screen and does not change these coordinates.
 */
export function createStroke(
  paint: Paint,
  cols: number,
  rows: number,
  tool: Tool,
  style: Border,
  layout?: Layout,
): { move(point: Point): void } {
  const fill = tool === "fill";
  const bounds = boundsOf(cols, rows, layout);
  // A cell is centred half a unit past its key; a lattice point sits on its own coordinates.
  const offset = fill ? 0.5 : 0;
  const lastX = fill ? bounds.right - 1 : bounds.right;
  const lastY = fill ? bounds.bottom - 1 : bounds.bottom;
  /** The cells a painting fill has covered, oldest first, with what each held before. */
  const covered: { key: string; prior: string | undefined }[] = [];
  /** The edges a border stroke currently runs along, oldest first, including those no cell lies beside. */
  const traced: string[] = [];
  /** Whether the drag erases; a border stroke does not know until it traces its first edge beside a cell. */
  let erasing: boolean | null = null;
  /** Where a border stroke was pressed, until the pointer has moved far enough to give it a starting lattice point. */
  let press: Point | null = null;
  let node: Point | null = null;
  let last: Point = { x: 0, y: 0 };

  const exists = (x: number, y: number): boolean => hasCell(x, y, cols, rows, layout);

  function touch(key: string): void {
    if (erasing) {
      delete paint.fills[key];
      return;
    }
    // Coming back to the newest cell, which only crossing a place without cells allows, changes nothing.
    if (covered.at(-1)?.key === key) return;
    if (covered.at(-2)?.key !== key) {
      covered.push({ key, prior: paint.fills[key] });
      paint.fills[key] = style.color;
      return;
    }
    const left = covered.pop();
    if (left === undefined) return;
    if (left.prior === undefined) delete paint.fills[left.key];
    else paint.fills[left.key] = left.prior;
  }

  /** Travels one edge. `real` says whether a cell lies beside it; the stroke only passes over the others. */
  function trace(key: string, real: boolean): void {
    // The pen rests on an end of the newest edge, so travelling that edge again is a step back.
    if (traced.at(-1) === key) {
      traced.pop();
      if (real) delete paint.borders[key];
      return;
    }
    traced.push(key);
    if (!real) return;
    const border = paint.borders[key];
    erasing ??= border !== undefined && sameColour(border.color, style.color);
    if (erasing) delete paint.borders[key];
    else paint.borders[key] = { ...style };
  }

  function visit(from: Point, at: Point): Point {
    const dx = at.x - offset - from.x;
    const dy = at.y - offset - from.y;
    if (Math.max(Math.abs(dx), Math.abs(dy)) <= 0.5 + SLACK) return from;
    const to = {
      x: clamp(Math.round(at.x - offset), bounds.left, lastX),
      y: clamp(Math.round(at.y - offset), bounds.top, lastY),
    };
    if (fill) {
      if (exists(to.x, to.y)) touch(`${to.x},${to.y}`);
      return to;
    }
    let pen = from;
    while (pen.x !== to.x || pen.y !== to.y) {
      const nextX = pen.x + Math.sign(to.x - pen.x);
      const nextY = pen.y + Math.sign(to.y - pen.y);
      const acrossX = Math.min(pen.x, nextX);
      const downY = Math.min(pen.y, nextY);
      const across = `h,${acrossX},${pen.y}`;
      const down = `v,${pen.x},${downY}`;
      const newest = traced.at(-1);
      let alongX: boolean;
      if (pen.y === to.y) alongX = true;
      else if (pen.x === to.x) alongX = false;
      // On a diagonal, step back along the newest edge when it lies that way.
      else if (newest === across || newest === down) alongX = newest === across;
      // Otherwise travel first along the axis the pointer has gone further on.
      else alongX = Math.abs(at.x - pen.x) >= Math.abs(at.y - pen.y);
      if (alongX) trace(across, exists(acrossX, pen.y - 1) || exists(acrossX, pen.y));
      else trace(down, exists(pen.x - 1, downY) || exists(pen.x, downY));
      pen = alongX ? { x: nextX, y: pen.y } : { x: pen.x, y: nextY };
    }
    return pen;
  }

  return {
    move(point: Point): void {
      if (Number.isNaN(point.x + point.y)) return;
      const to = {
        x: clamp(point.x, bounds.left, bounds.right),
        y: clamp(point.y, bounds.top, bounds.bottom),
      };
      if (node === null && press === null) {
        if (fill) {
          node = fillTarget(point, cols, rows, layout);
          if (!node) return;
          const key = `${node.x},${node.y}`;
          const held = paint.fills[key];
          erasing = held !== undefined && sameColour(held, style.color);
          touch(key);
        } else {
          if (!reaches(point, cols, rows, bounds, "border")) return;
          press = to;
        }
        last = to;
        return;
      }
      if (node === null && press !== null) {
        const dx = to.x - press.x;
        const dy = to.y - press.y;
        if (Math.max(Math.abs(dx), Math.abs(dy)) >= START) {
          // Only the axis the pointer mostly travels along says which end of the pressed stretch it is leaving.
          const alongX = Math.abs(dx) >= Math.abs(dy);
          node = {
            x: startLine(press.x, alongX ? dx : 0, bounds.right),
            y: startLine(press.y, alongX ? 0 : dy, bounds.bottom),
          };
        }
      }
      if (node !== null) {
        const steps = Math.ceil(Math.max(Math.abs(to.x - last.x), Math.abs(to.y - last.y)) / STEP);
        for (let step = 1; step <= steps; step++) {
          const t = step / steps;
          node = visit(node, { x: last.x + (to.x - last.x) * t, y: last.y + (to.y - last.y) * t });
        }
      }
      last = to;
    },
  };
}
