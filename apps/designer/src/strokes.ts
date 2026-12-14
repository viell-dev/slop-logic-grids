/**
 * Pointer strokes over a rectangular grid, in cell units: x runs 0..cols and y runs 0..rows.
 *
 * Faces are keyed "x,y". Borders are keyed "h,x,y" or "v,x,y" by their left or top lattice endpoint, so "h,x,y" joins
 * (x,y) to (x+1,y) and "v,x,y" joins (x,y) to (x,y+1). The perimeter has borders like any other lattice line.
 *
 * A stroke edits the supplied paint in place and remembers what each mark replaced. Moving back over the mark made
 * just before the current one takes the current one off again and restores what it replaced, so a drag can be shortened
 * as naturally as it was extended. Reaching an older mark any other way is a new mark on top of it.
 */

import type { Point } from "./canvasView";
import type { Border, Paint } from "./document";

type Tool = "fill" | "border";
type Target = { key: string; node: Point };

/** How far past the halfway line to a neighbouring cell or lattice point a drag must go before it moves there. */
const SLACK = 0.15;
/** Longest gap between the positions examined along one pointer movement. */
const STEP = 0.05;
/** How far outside the grid a press or hover still reaches the perimeter borders. */
const REACH = 0.5;
/** How near a lattice point, on both axes, a border press must be for the first movement to choose its edge. */
const CORNER = 0.2;

const clamp = (value: number, max: number): number => Math.min(max, Math.max(0, value));

/**
 * Finds what a press at the point marks, with the place the stroke continues from: the cell for a fill, or for a
 * border the nearer end of the pressed edge.
 */
function target(point: Point, cols: number, rows: number, tool: Tool): Target | null {
  const reach = tool === "border" ? REACH : 0;
  const inside =
    cols >= 1 &&
    rows >= 1 &&
    point.x >= -reach &&
    point.y >= -reach &&
    point.x <= cols + reach &&
    point.y <= rows + reach;
  if (!inside) return null;
  const x = clamp(point.x, cols);
  const y = clamp(point.y, rows);
  const cx = Math.min(Math.floor(x), cols - 1);
  const cy = Math.min(Math.floor(y), rows - 1);
  if (tool === "fill") return { key: `${cx},${cy}`, node: { x: cx, y: cy } };
  const fx = x - cx;
  const fy = y - cy;
  if (Math.min(fy, 1 - fy) <= Math.min(fx, 1 - fx)) {
    const ey = fy <= 0.5 ? cy : cy + 1;
    return { key: `h,${cx},${ey}`, node: { x: fx <= 0.5 ? cx : cx + 1, y: ey } };
  }
  const ex = fx <= 0.5 ? cx : cx + 1;
  return { key: `v,${ex},${cy}`, node: { x: ex, y: fy <= 0.5 ? cy : cy + 1 } };
}

/**
 * Names the face or border a press at the point would mark, for hover feedback, or null when the point misses.
 *
 * A fill targets the cell under the point and misses outside the grid. A border targets the nearest edge of the cell
 * under the point, and still reaches the perimeter from up to half a cell outside the grid. Where edges are equally
 * near, a horizontal edge wins over a vertical one (the diagonals and centre of a cell, and so the exact lattice
 * points), and the upper or left edge wins over the opposite one (the centre lines of a cell).
 */
export function targetKey(point: Point, cols: number, rows: number, tool: Tool): string | null {
  return target(point, cols, rows, tool)?.key ?? null;
}

/**
 * Starts a stroke that marks `paint` as the pointer moves. Call `move` at pointer down and for every later pointer
 * position. A style of null erases instead. Only the tool's own layer changes: fills use the style's colour, and
 * borders take a copy of the style. To cancel a stroke, discard the paint it edited.
 *
 * The stroke starts at the first position that `targetKey` accepts; later positions outside the grid are pulled onto
 * its perimeter. A fast movement is followed along the straight line from the previous position, so no cell or edge on
 * the way is skipped.
 *
 * A fill marks each cell the pointer enters. It enters a cell only once it is a little way inside, so brushing a
 * corner or wandering slightly over a boundary does not mark the neighbour.
 *
 * A border stroke marks the pressed edge, then follows the lattice point nearest the pointer and marks each edge that
 * point travels along, which carries a sweep round corners. The pressed edge stays marked whichever way the sweep
 * leaves it. Cutting diagonally across a cell marks the two edges on the side the pointer passed.
 *
 * A border press on or close to a lattice point cannot tell which of the edges meeting there is meant, so the edge it
 * marks is only a placeholder for a click: the first movement away takes it off again and marks the edge travelled
 * instead. Such a stroke can be retraced all the way to the lattice point it started from, which leaves nothing marked.
 */
export function createStroke(
  paint: Paint,
  cols: number,
  rows: number,
  tool: Tool,
  style: Border | null,
): { move(point: Point): void } {
  const layer: Record<string, string | Border> = tool === "fill" ? paint.fills : paint.borders;
  // A cell is centred half a unit past its key; a lattice point sits on its own coordinates.
  const offset = tool === "fill" ? 0.5 : 0;
  const lastX = tool === "fill" ? cols - 1 : cols;
  const lastY = tool === "fill" ? rows - 1 : rows;
  const trail: { key: string; prior: string | Border | undefined }[] = [];
  let node: Point | null = null;
  let last: Point = { x: 0, y: 0 };
  // Whether a border stroke began at a lattice point rather than on an edge, and whether its placeholder edge is still
  // waiting for the first movement to replace it.
  let fromCorner = false;
  let undecided = false;

  function mark(key: string): void {
    trail.push({ key, prior: layer[key] });
    if (style === null) delete layer[key];
    else layer[key] = tool === "fill" ? style.color : { ...style };
  }

  function unmark(): void {
    const entry = trail.pop();
    if (entry === undefined) return;
    if (entry.prior === undefined) delete layer[entry.key];
    else layer[entry.key] = entry.prior;
  }

  function visit(from: Point, at: Point): Point {
    const dx = at.x - offset - from.x;
    const dy = at.y - offset - from.y;
    if (Math.max(Math.abs(dx), Math.abs(dy)) <= 0.5 + SLACK) return from;
    const to = { x: clamp(Math.round(at.x - offset), lastX), y: clamp(Math.round(at.y - offset), lastY) };
    if (tool === "fill") {
      const key = `${to.x},${to.y}`;
      if (trail.at(-2)?.key === key) unmark();
      else mark(key);
      return to;
    }
    let pen = from;
    while (pen.x !== to.x || pen.y !== to.y) {
      if (undecided) {
        unmark();
        undecided = false;
      }
      // On a diagonal, travel first along the axis the pointer has gone further on.
      const alongX = pen.y === to.y || (pen.x !== to.x && Math.abs(at.x - pen.x) >= Math.abs(at.y - pen.y));
      const next = alongX ? { x: pen.x + Math.sign(to.x - pen.x), y: pen.y } : { x: pen.x, y: pen.y + Math.sign(to.y - pen.y) };
      const key = alongX ? `h,${Math.min(pen.x, next.x)},${pen.y}` : `v,${pen.x},${Math.min(pen.y, next.y)}`;
      // The pen rests on an end of the newest edge, so travelling that edge again is a step back. An edge pressed
      // away from the lattice points has no step before it and stays.
      if (trail.at(-1)?.key !== key) mark(key);
      else if (trail.length > 1 || fromCorner) unmark();
      pen = next;
    }
    return pen;
  }

  return {
    move(point: Point): void {
      if (Number.isNaN(point.x + point.y)) return;
      const to = { x: clamp(point.x, cols), y: clamp(point.y, rows) };
      if (node === null) {
        const start = target(point, cols, rows, tool);
        if (start === null) return;
        mark(start.key);
        node = start.node;
        fromCorner = tool === "border" && Math.abs(to.x - node.x) <= CORNER && Math.abs(to.y - node.y) <= CORNER;
        undecided = fromCorner;
      } else {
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
