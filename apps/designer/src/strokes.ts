/**
 * Pointer strokes over a rectangular grid, in cell units: x runs 0..cols and y runs 0..rows.
 *
 * Faces are keyed "x,y". Borders are keyed "h,x,y" or "v,x,y" by their left or top lattice endpoint, so "h,x,y" joins
 * (x,y) to (x+1,y) and "v,x,y" joins (x,y) to (x,y+1). The perimeter has borders like any other lattice line.
 *
 * The first cell or traced edge determines whether the whole drag draws or erases.
 */

import type { Point } from "./canvasView";
import type { Border, Paint } from "./document";

type Tool = "fill" | "border";

/** How far past the halfway line to a neighbouring cell or lattice point a drag must go before it moves there. */
const SLACK = 0.15;
/** Longest gap between the positions examined along one pointer movement. */
const STEP = 0.05;
/** How far outside the grid a press still reaches the perimeter borders. */
const REACH = 0.5;
/** How far, on either axis, the pointer must leave a border press before the stroke takes a starting lattice point. */
const START = 0.25;

const clamp = (value: number, max: number): number => Math.min(max, Math.max(0, value));

/** Whether a press at the point reaches the grid: on it for a fill, or within reach of its perimeter for a border. */
function reaches(point: Point, cols: number, rows: number, tool: Tool): boolean {
  const reach = tool === "border" ? REACH : 0;
  return (
    cols >= 1 &&
    rows >= 1 &&
    point.x >= -reach &&
    point.y >= -reach &&
    point.x <= cols + reach &&
    point.y <= rows + reach
  );
}

/** The hovered or pressed cell. The bottom and right edges belong to the last row and column. */
export function fillTarget(point: Point, cols: number, rows: number): Point | null {
  if (!reaches(point, cols, rows, "fill")) return null;
  return { x: Math.min(Math.floor(point.x), cols - 1), y: Math.min(Math.floor(point.y), rows - 1) };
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
 * The stroke starts at the first position on the grid, or for a border within reach of its perimeter; later positions
 * outside the grid are pulled onto the perimeter. A fast movement is followed along the straight line from the previous
 * position, so no cell or edge on the way is skipped.
 *
 * A fill acts on the pressed cell at once and then on each cell the pointer enters. It enters a cell only once it is a
 * little way inside, so brushing a corner or wandering slightly over a boundary does not touch the neighbour. Pressing
 * a filled cell, whatever its colour, makes the whole drag erase: every cell it touches is emptied and stays empty,
 * even when the drag doubles back. Pressing an empty cell makes the whole drag paint the style's colour over whatever
 * it crosses, and stepping back over the stroke returns the cells it leaves to what they held before.
 *
 * A border stroke traces: the press marks nothing, and neither does a click or a pointer that barely moves. Once the
 * pointer has left the press, the stroke follows the lattice point nearest the pointer, starting from the one nearest
 * the press, and acts on each edge that point travels along, which carries a sweep round corners. A press about
 * halfway along an edge starts from the end the pointer moves away from, so dragging along that edge either way traces
 * it. Cutting diagonally across a cell traces the two edges on the side the pointer passed.
 *
 * The first edge traced decides the whole drag: if it already had a border of any style the drag erases every edge it
 * traces, and otherwise it draws the style on every edge it traces, replacing other borders in its way. Travelling
 * back along the edge traced just before takes that edge off the stroke and leaves it without a border, whether the
 * drag draws or erases, even if the stroke crossed the same edge earlier.
 */
export function createStroke(
  paint: Paint,
  cols: number,
  rows: number,
  tool: Tool,
  style: Border,
): { move(point: Point): void } {
  const fill = tool === "fill";
  // A cell is centred half a unit past its key; a lattice point sits on its own coordinates.
  const offset = fill ? 0.5 : 0;
  const lastX = fill ? cols - 1 : cols;
  const lastY = fill ? rows - 1 : rows;
  /** The cells a painting fill has covered, oldest first, with what each held before. */
  const covered: { key: string; prior: string | undefined }[] = [];
  /** The edges a border stroke currently runs along, oldest first. */
  const traced: string[] = [];
  /** Whether the drag erases; a border stroke does not know until it traces its first edge. */
  let erasing: boolean | null = null;
  /** Where a border stroke was pressed, until the pointer has moved far enough to give it a starting lattice point. */
  let press: Point | null = null;
  let node: Point | null = null;
  let last: Point = { x: 0, y: 0 };

  function touch(key: string): void {
    if (erasing) {
      delete paint.fills[key];
      return;
    }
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

  function trace(key: string): void {
    // The pen rests on an end of the newest edge, so travelling that edge again is a step back.
    if (traced.at(-1) === key) {
      traced.pop();
      delete paint.borders[key];
      return;
    }
    erasing ??= key in paint.borders;
    traced.push(key);
    if (erasing) delete paint.borders[key];
    else paint.borders[key] = { ...style };
  }

  function visit(from: Point, at: Point): Point {
    const dx = at.x - offset - from.x;
    const dy = at.y - offset - from.y;
    if (Math.max(Math.abs(dx), Math.abs(dy)) <= 0.5 + SLACK) return from;
    const to = { x: clamp(Math.round(at.x - offset), lastX), y: clamp(Math.round(at.y - offset), lastY) };
    if (fill) {
      touch(`${to.x},${to.y}`);
      return to;
    }
    let pen = from;
    while (pen.x !== to.x || pen.y !== to.y) {
      const nextX = pen.x + Math.sign(to.x - pen.x);
      const nextY = pen.y + Math.sign(to.y - pen.y);
      const across = `h,${Math.min(pen.x, nextX)},${pen.y}`;
      const down = `v,${pen.x},${Math.min(pen.y, nextY)}`;
      const newest = traced.at(-1);
      let alongX: boolean;
      if (pen.y === to.y) alongX = true;
      else if (pen.x === to.x) alongX = false;
      // On a diagonal, step back along the newest edge when it lies that way.
      else if (newest === across || newest === down) alongX = newest === across;
      // Otherwise travel first along the axis the pointer has gone further on.
      else alongX = Math.abs(at.x - pen.x) >= Math.abs(at.y - pen.y);
      trace(alongX ? across : down);
      pen = alongX ? { x: nextX, y: pen.y } : { x: pen.x, y: nextY };
    }
    return pen;
  }

  return {
    move(point: Point): void {
      if (Number.isNaN(point.x + point.y)) return;
      const to = { x: clamp(point.x, cols), y: clamp(point.y, rows) };
      if (node === null && press === null) {
        if (fill) {
          node = fillTarget(point, cols, rows);
          if (!node) return;
          const key = `${node.x},${node.y}`;
          erasing = key in paint.fills;
          touch(key);
        } else {
          if (!reaches(point, cols, rows, "border")) return;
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
          node = { x: startLine(press.x, alongX ? dx : 0, cols), y: startLine(press.y, alongX ? 0 : dy, rows) };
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
