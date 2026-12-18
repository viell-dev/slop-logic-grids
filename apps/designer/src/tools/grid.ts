/**
 * The tool that shapes a grid. A click or a drag on printed cells cuts them out, and one that starts outside them brings
 * back the cells it passes. A grip on each side pulls the grid out by whole lines or pushes it in. Nothing that is drawn
 * moves: places are named on the endless lattice, so adding lines on any side renames nothing, and the marks in a cell
 * that is cut out stay where they are.
 */
import type { Grid } from "../document/design";
import type { Draft } from "../document/document";
import { MOST_LINES } from "../document/newDesign";
import { cellTowards, nearestTowards } from "../geometry/arrows";
import { cellsOf, runsOf } from "../geometry/cells";
import type { Field } from "../geometry/fields";
import { across as lineNormal } from "../geometry/gaps";
import type { Lattice } from "../geometry/lattice";
import type { Cell, Point } from "../geometry/names";
import { across, add, around, dot, mean, outlineOf, scale, sidesOf, subtract } from "../geometry/shape";
import { UNIT } from "../sheet/units";
import { paintStroke } from "../strokes/paint";
import { Stroke, type Walking } from "../strokes/stroke";
import type { Ground, PointerTool } from "./tool";

/** A handle on a side of a grid that adds lines there or takes them away. */
export interface Grip {
  axis: string;
  /** 1 on the side of the highest lines of the axis, -1 on that of the lowest. */
  end: 1 | -1;
  /** The middle of the side, in cells of the grid, and the way out of the grid there, one unit long. */
  at: Point;
  out: Point;
  /** How far apart two lines of the axis lie, along `out`. */
  spacing: number;
}

/** How a grip looks, and how near the pointer has to come, in pixels: its distance from the side, length and thickness. */
export const GRIP = { off: 11, length: 26, thickness: 7, reach: 10 } as const;

/** The grid of a field as the design has it now, also while a drag changes it. */
export const gridNow = ({ document, field }: Ground): Grid => (document.grids.get(field.id) as Grid | undefined) ?? field.grid;

export const printedOf = (lattice: Lattice, grid: Grid): Set<Cell> => new Set(cellsOf(lattice, grid.cells));
const withCells = (grid: Grid, lattice: Lattice, cells: Iterable<Cell>): Grid => ({ ...grid, cells: runsOf(lattice, cells) });

/** The lowest and highest line of an axis that cells lie on. */
function span(lattice: Lattice, cells: Iterable<Cell>, axis: string): [low: number, high: number] {
  let [low, high] = [Infinity, -Infinity];
  for (const cell of cells) {
    const lane = lattice.lane(cell, axis);
    [low, high] = [Math.min(low, lane), Math.max(high, lane)];
  }
  return [low, high];
}

/** Whether cells keep to at most as many lines of every axis as a new grid can have. */
const fits = (lattice: Lattice, cells: Iterable<Cell>): boolean =>
  lattice.axes.every((axis) => {
    const [low, high] = span(lattice, cells, axis);
    return high - low < MOST_LINES;
  });

/** The grips of a grid, two for each axis. A clue block has none. A field changes only with its grid, so they are kept. */
export function gripsOf(field: Field): Grip[] {
  let grips = known.get(field);
  if (!grips) known.set(field, (grips = findGrips(field)));
  return grips;
}
const known = new WeakMap<Field, Grip[]>();

function findGrips(field: Field): Grip[] {
  const { lattice, cells } = field;
  if (field.block || !cells.size) return [];
  return lattice.axes.flatMap((axis) => {
    const normal = lineNormal(lattice, axis);
    const [low, high] = span(lattice, cells, axis);
    const some = cells.values().next().value!;
    const extent = outlineOf(lattice, some).map((p) => dot(p, normal));
    const spacing = Math.max(...extent) - Math.min(...extent);
    return ([-1, 1] as const).map((end): Grip => {
      const out = scale(normal, end);
      const along: Point = [-out[1], out[0]];
      const edge = [...cells].filter((cell) => lattice.lane(cell, axis) === (end === 1 ? high : low));
      const points = edge.flatMap((cell) => outlineOf(lattice, cell));
      const outward = Math.max(...points.map((p) => dot(p, out)));
      const lengthwise = points.map((p) => dot(p, along));
      const middle = (Math.min(...lengthwise) + Math.max(...lengthwise)) / 2;
      return { axis, end, at: add(scale(out, outward), scale(along, middle)), out, spacing };
    });
  });
}

/** Where a grip shows, `off` pixels out from the side. `pixel` is the size of a pixel in cells. */
export const gripCentre = (grip: Grip, pixel: number): Point => add(grip.at, scale(grip.out, GRIP.off * pixel));

/** The grip under a point of the grid, if the point is within reach of one. */
export function gripAt(field: Field, p: Point, pixel: number): Grip | null {
  let best: { grip: Grip; away: number } | null = null;
  for (const grip of gripsOf(field)) {
    const offset = subtract(p, gripCentre(grip, pixel));
    const along = Math.max(0, Math.abs(dot(offset, [-grip.out[1], grip.out[0]])) - (GRIP.length / 2) * pixel);
    const away = Math.hypot(along, dot(offset, grip.out));
    if (away <= GRIP.reach * pixel && (!best || away < best.away)) best = { grip, away };
  }
  return best?.grip ?? null;
}

/**
 * The grid pulled out or pushed in on one side by whole lines. Each new line takes its cells that lie within the lines
 * of the other axes and reach the grid along a side, also through other cells of the new line. Pushing in takes the
 * outermost lines away and keeps the last one.
 */
export function resized(grid: Grid, lattice: Lattice, axis: string, end: 1 | -1, lines: number): Grid {
  const cells = printedOf(lattice, grid);
  for (let i = 0; i < Math.abs(lines); i++) {
    const [low, high] = span(lattice, cells, axis);
    const edge = end === 1 ? high : low;
    const onEdge = [...cells].filter((cell) => lattice.lane(cell, axis) === edge);
    if (lines < 0) {
      if (onEdge.length === cells.size) break;
      for (const cell of onEdge) cells.delete(cell);
      continue;
    }
    const added = newLine(lattice, cells, onEdge, axis, edge + end);
    if (!added.length || !fits(lattice, [...cells, ...added])) break;
    for (const cell of added) cells.add(cell);
  }
  return withCells(grid, lattice, cells);
}

/** The cells of a new line beside the grid: those that touch it, and the cells of the line they lead to. */
function newLine(lattice: Lattice, cells: ReadonlySet<Cell>, edge: readonly Cell[], axis: string, lane: number): Cell[] {
  const others = lattice.axes.filter((other) => other !== axis).map((other) => [other, span(lattice, cells, other)] as const);
  const takes = (cell: Cell) =>
    lattice.lane(cell, axis) === lane &&
    others.every(([other, [low, high]]) => {
      const at = lattice.lane(cell, other);
      return at >= low && at <= high;
    });
  const found = new Set<Cell>();
  const beside = (cell: Cell) => sidesOf(lattice, cell).map((side) => across(lattice, cell, side)).filter((other) => other !== null);
  const waiting = edge.flatMap(beside).filter(takes);
  while (waiting.length) {
    const cell = waiting.pop()!;
    if (found.has(cell)) continue;
    found.add(cell);
    waiting.push(...beside(cell).filter((other) => takes(other) && !found.has(other)));
  }
  return [...found];
}

/** How a grid's size reads in the panel and while a grip is pulled. */
export function linesWords(lattice: Lattice, grid: Grid, names: Readonly<Record<string, string>>): string {
  const cells = printedOf(lattice, grid);
  const counts = lattice.axes.map((axis) => {
    const [low, high] = span(lattice, cells, axis);
    return `${high - low + 1} ${plural(names[axis] ?? axis, high - low + 1)}`;
  });
  return `${counts.join(" × ")}, ${cells.size} ${plural("cell", cells.size)}`;
}

export const plural = (word: string, count: number): string => (count === 1 ? word : `${word}s`);

/** A drag on a grip. Every `spacing` that the pointer goes out adds a line, and every one it goes in takes one away. */
export class GripStroke extends Stroke {
  /** How many lines the grip has added, or taken away when it is less than none. */
  lines = 0;

  constructor(
    private readonly draft: Draft,
    private readonly ground: Ground,
    readonly grip: Grip,
    private readonly from: Point,
  ) {
    super(draft, { plain: NOWHERE, fine: NOWHERE }, from, false, () => {});
  }

  override get moved(): boolean {
    return this.lines !== 0;
  }

  override move(to: Point): void {
    const { grip, ground, draft } = this;
    const lines = Math.round(dot(subtract(to, this.from), grip.out) / grip.spacing);
    if (lines === this.lines) return;
    this.lines = lines;
    draft.rewind(0);
    if (lines) draft.set("grids", ground.field.id, resized(gridNow(ground), ground.field.lattice, grip.axis, grip.end, lines));
  }
}

const NOWHERE: Walking = { at: () => null, passed: () => [] };

/**
 * Cuts cells out of a grid and brings them back, and pulls its sides out and pushes them in. A grid keeps at least one
 * cell, and no more lines of an axis than a new one can have.
 */
export function gridTool(): PointerTool {
  return {
    aim: ({ field: { lattice } }, at) => lattice.cellAt(at),
    // What a click does shows in the shape of the grid, and leaves no mark.
    click: () => [],
    start(ground, draft, press, keys) {
      const grip = keys.erase ? null : gripAt(ground.field, press, ground.pixel ?? 1 / UNIT);
      if (grip) return new GripStroke(draft, ground, grip, press);
      const { lattice, id } = ground.field;
      // The first cell decides: a printed one cuts, any other brings cells back. The right button always cuts.
      return paintStroke(draft, lattice, press, false, () => false, (cell, decide) => {
        const grid = gridNow(ground);
        const cells = printedOf(lattice, grid);
        const cuts = decide(() => keys.erase || cells.has(cell));
        if (cuts !== cells.has(cell) || (cuts && cells.size === 1)) return;
        if (cuts) cells.delete(cell);
        else cells.add(cell);
        if (cuts || fits(lattice, cells)) draft.set("grids", id, withCells(grid, lattice, cells));
      }, false);
    },
    cursor: {
      near: ({ field: { lattice } }, at) => lattice.nearest(at),
      point: ({ field: { lattice } }, cell) => mean(outlineOf(lattice, cell)),
      next({ field: { lattice } }, cell, way) {
        const straight = cellTowards(lattice, cell, way);
        if (straight) return straight;
        const others = around(lattice, cell).filter((other) => other !== cell);
        return nearestTowards(mean(outlineOf(lattice, cell)), way, others.map((other) => [other, mean(outlineOf(lattice, other))] as const));
      },
    },
    traces: false,
  };
}
