/**
 * The tool that shapes a grid. A click or a drag on printed cells cuts them out, and one that starts outside them brings
 * back the cells it passes. A grip on each side pulls the grid out by whole lines or pushes it in, and a smaller one, a
 * tick on the frame between two lines, opens a gap there. Nothing that is drawn moves: places are named on the endless lattice, so adding
 * lines on any side renames nothing, and the marks in a cell that is cut out stay where they are. A gap belongs to its
 * lines in the same way, and stays when they are taken away. Clue blocks have tabs and grips of their own, in `clues.ts`.
 */
import { sideWords } from "../document/clueBlocks";
import type { ClueLook, Grid, GridLook } from "../document/design";
import type { Draft } from "../document/document";
import { MOST_LINES } from "../document/newDesign";
import { reshape } from "../document/reshape";
import { cellTowards, nearestTowards } from "../geometry/arrows";
import { cellsOf, edgeCells, runsOf } from "../geometry/cells";
import type { Field } from "../geometry/fields";
import { across as lineNormal, opens, spanOf, type Gap } from "../geometry/gaps";
import { lineWords, plural } from "../geometry/kinds";
import type { Lattice } from "../geometry/lattice";
import type { Cell, Point } from "../geometry/names";
import { across, add, around, centreOf, dot, mean, outlineOf, scale, sidesOf, subtract } from "../geometry/shape";
import { UNIT } from "../sheet/units";
import { paintStroke } from "../strokes/paint";
import { NOWHERE, Stroke } from "../strokes/stroke";
import { awayFromTab, clueGripsOf, cluesAt, ClueStroke, TAB, tabCentre, type ClueGrip } from "./clues";
import type { Ground, PointerTool } from "./tool";

/** A handle on a side of a grid that adds lines there or takes them away. */
export interface SideGrip {
  kind: "side";
  axis: string;
  /** 1 on the side of the highest lines of the axis, -1 on that of the lowest. */
  end: 1 | -1;
  /** The middle of the side, in cells of the grid, and the way out of the grid there, one unit long. */
  at: Point;
  out: Point;
  /** How far apart two lines of the axis lie, along `out`. */
  spacing: number;
  /** The space to the clues that stand there, in which the grip has to find room. */
  room?: number;
}

/**
 * A handle on the frame where two lines of an axis meet, beyond their lowest end along the lines and the clues there.
 * Dragging it across the lines opens a gap before the higher one, or changes its size.
 */
export interface GapGrip {
  kind: "gap";
  axis: string;
  /** The line that the gap comes before. */
  before: number;
  /** The frame there, or the outer edge of the clues, on the edge of that line, and the way out along the lines. */
  at: Point;
  out: Point;
  /** Square to the lines, toward the higher ones: the way that opens the gap. */
  across: Point;
  /** How big the gap is now. No gap is 0. */
  size: number;
}

export type Grip = SideGrip | GapGrip | ClueGrip;

/** How a grip looks, and how near the pointer has to come, in pixels: its distance from the side, length and thickness. */
export const GRIP = { off: 11, length: 26, thickness: 7, reach: 10 } as const;
/** How a tick between two lines looks, and how near the pointer has to come, in pixels, beyond the grips of the sides. */
export const TICK = { from: 19, to: 29, thickness: 4, reach: 6 } as const;
/** The sizes a gap takes, in cells, unless a file gave it a bigger one. */
export const GAP = { most: 4, step: 0.05 } as const;

/** Two grips are the same while a drag changes the grid and the grips are found again. */
export const sameGrip = (a: Grip, b: Grip): boolean =>
  a.axis === b.axis && a.kind === b.kind && (a.kind === "gap" ? a.before === (b as GapGrip).before : a.end === (b as SideGrip | ClueGrip).end);

/** The grid of a field as the design has it now, also while a drag changes it. */
export const gridNow = ({ document, field }: Ground): Grid => (document.grids.get(field.id) as Grid | undefined) ?? field.grid;

export const printedOf = (lattice: Lattice, grid: Grid): Set<Cell> => new Set(cellsOf(lattice, grid.cells));
const withCells = (grid: Grid, lattice: Lattice, cells: Iterable<Cell>): Grid => ({ ...grid, cells: runsOf(lattice, cells) });

/** Whether cells keep to at most as many lines of every axis as a new grid can have. */
const fits = (lattice: Lattice, cells: Iterable<Cell>): boolean =>
  lattice.axes.every((axis) => {
    const [low, high] = spanOf(lattice, cells, axis);
    return high - low < MOST_LINES;
  });

/** The grips of a grid: on its sides, between its lines, and for clue blocks. */
export const gripsOf = (field: Field): Grip[] => [...sideGripsOf(field), ...gapGripsOf(field), ...clueGripsOf(field)];

/** The grips on the sides of a grid, two for each axis. A clue block has none. A field changes only with its grid, so they are kept. */
export function sideGripsOf(field: Field): SideGrip[] {
  let grips = sides.get(field);
  if (!grips) sides.set(field, (grips = findSideGrips(field)));
  return grips;
}
const sides = new WeakMap<Field, SideGrip[]>();

function findSideGrips(field: Field): SideGrip[] {
  const { lattice } = field;
  if (field.block || !field.cells.size) return [];
  const cells = edgeCells(lattice, field.cells);
  return lattice.axes.flatMap((axis) => {
    const normal = lineNormal(lattice, axis);
    const [low, high] = spanOf(lattice, cells, axis);
    const some = cells[0]!;
    const extent = outlineOf(lattice, some).map((p) => dot(p, normal));
    const spacing = Math.max(...extent) - Math.min(...extent);
    return ([-1, 1] as const).map((end): SideGrip => {
      const out = scale(normal, end);
      const along: Point = [-out[1], out[0]];
      const edge = cells.filter((cell) => lattice.lane(cell, axis) === (end === 1 ? high : low));
      const points = edge.flatMap((cell) => outlineOf(lattice, cell));
      const outward = Math.max(...points.map((p) => dot(p, out)));
      const lengthwise = points.map((p) => dot(p, along));
      const middle = (Math.min(...lengthwise) + Math.max(...lengthwise)) / 2;
      const at = add(scale(out, outward), scale(along, middle));
      const clues = field.blocks.find(({ block, lattice: slots, cells: own }) => {
        const slot = slots.cellAt(add(at, scale(out, block!.gap + block!.slot / 4)));
        return slot !== null && own.has(slot);
      });
      return { kind: "side", axis, end, at, out, spacing, ...(clues && { room: clues.block!.gap }) };
    });
  });
}

/** The size of the gap before a line of an axis, or 0. */
export const gapOf = (grid: Grid, axis: string, before: number): number =>
  grid.gaps.find((gap) => gap.axis === axis && gap.before === before)?.size ?? 0;

/**
 * The grips between the lines of a grid, one wherever two of its lines of an axis meet, at the end where the lines are
 * lowest. A clue block has none. They are kept like the grips of the sides.
 */
export function gapGripsOf(field: Field): GapGrip[] {
  let grips = ticks.get(field);
  if (!grips) ticks.set(field, (grips = findGapGrips(field)));
  return grips;
}
const ticks = new WeakMap<Field, GapGrip[]>();

function findGapGrips(field: Field): GapGrip[] {
  const { lattice, grid } = field;
  if (field.block || !field.cells.size) return [];
  const cells = edgeCells(lattice, field.cells);
  return lattice.axes.flatMap((axis) => {
    const normal = lineNormal(lattice, axis);
    const heading = lattice.heading(axis);
    // Of the edges of each line toward the lines before it and after it, the point furthest along the way out.
    const [near, far] = [new Map<number, Point>(), new Map<number, Point>()];
    const keep = (ends: Map<number, Point>, lane: number, p: Point) => {
      const known = ends.get(lane);
      if (!known || dot(p, heading) < dot(known, heading)) ends.set(lane, p);
    };
    for (const cell of cells) {
      const lane = lattice.lane(cell, axis);
      const outline = outlineOf(lattice, cell);
      const depth = outline.map((p) => dot(p, normal));
      const [low, high] = [Math.min(...depth), Math.max(...depth)];
      outline.forEach((p, i) => {
        if (depth[i]! < low + 1e-6) keep(near, lane, p);
        if (depth[i]! > high - 1e-6) keep(far, lane, p);
      });
    }
    const [low, high] = spanOf(lattice, cells, axis);
    const clues = field.blocks.find(({ block }) => block!.axis === axis && block!.end === "start")?.block;
    const beyond = scale(heading, clues ? -(clues.gap + clues.depth * clues.slot) : 0);
    const grips: GapGrip[] = [];
    for (let before = low + 1; before <= high; before++) {
      const size = gapOf(grid, axis, before);
      // The edge of the line after the gap, or where it would be beside the line before it, whichever reaches further.
      const ends = [near.get(before), far.get(before - 1) && add(far.get(before - 1)!, scale(normal, size))].filter((p) => p !== undefined);
      if (!ends.length) continue;
      const at = ends.reduce((a, b) => (dot(b, heading) < dot(a, heading) ? b : a));
      grips.push({ kind: "gap", axis, before, at: add(at, beyond), out: scale(heading, -1), across: normal, size });
    }
    return grips;
  });
}

/** Whether a grip is a tab that pulls out a new clue block. */
export const isTab = (grip: Grip): grip is ClueGrip & { block: null } => grip.kind === "clues" && grip.block === null;

/** How far the middle of a bar or a tick is from the edge it belongs to, in cells. Beside clues a bar keeps to the space before them. */
const offOf = (grip: Grip, pixel: number): number =>
  grip.kind === "gap" ? ((TICK.from + TICK.to) / 2) * pixel : Math.min(GRIP.off * pixel, (grip.kind === "side" && grip.room !== undefined ? grip.room : Infinity) / 2);

/** Where a grip shows: the middle of its bar, its tick or its tab. `pixel` is the size of a pixel in cells. */
export const gripCentre = (grip: Grip, pixel: number): Point =>
  (isTab(grip) ? tabCentre(grip, pixel) : add(grip.at, scale(grip.out, offOf(grip, pixel))));

/** Two points that a picture has to hold to show all of a grip, its white rim included. */
export function gripBounds(grip: Grip, pixel: number): [Point, Point] {
  const centre = gripCentre(grip, pixel);
  if (isTab(grip)) {
    const half = scale([TAB.width + 4, TAB.height + 4], pixel / 2);
    return [subtract(centre, half), add(centre, half)];
  }
  const end = add(centre, scale(grip.out, (grip.kind === "gap" ? (TICK.to - TICK.from + TICK.thickness) / 2 + 2 : GRIP.thickness / 2 + 2) * pixel));
  return [end, end];
}

/** The grip under a point of the grid, if the point is within reach of one. */
export function gripAt(field: Field, p: Point, pixel: number): Grip | null {
  let best: { grip: Grip; away: number } | null = null;
  for (const grip of gripsOf(field)) {
    const away = isTab(grip) ? awayFromTab(grip, p, pixel) : awayFromBar(grip, p, pixel);
    if (away !== null && (!best || away < best.away)) best = { grip, away };
  }
  return best?.grip ?? null;
}

/** How far a point is from a bar or a tick, or null when it is out of reach. */
function awayFromBar(grip: Grip, p: Point, pixel: number): number | null {
  const [length, reach] = grip.kind === "gap" ? [TICK.to - TICK.from, TICK.reach] : [GRIP.length, GRIP.reach];
  const offset = subtract(p, gripCentre(grip, pixel));
  // A bar lies along its edge, and a tick along its lines.
  const [lengthwise, crosswise]: [Point, Point] = grip.kind === "gap" ? [grip.out, grip.across] : [[-grip.out[1], grip.out[0]], grip.out];
  const along = Math.max(0, Math.abs(dot(offset, lengthwise)) - (length / 2) * pixel);
  const away = Math.hypot(along, dot(offset, crosswise));
  return away <= reach * pixel ? away : null;
}

/**
 * A size of a gap as the grip and the panel set it: in steps, from none up to the most, or to what a file gave. Counting
 * the steps in a cell, and not multiplying by the step, keeps sizes such as 0.15 exact.
 */
export const gapSize = (size: number, most: number = GAP.most): number =>
  Math.min(Math.max(most, GAP.most), Math.max(0, Math.round(size / GAP.step) / Math.round(1 / GAP.step)));

/** The grid with a gap of a size before a line, or none there when the size is 0. Gaps are kept in order. */
export function withGap(grid: Grid, lattice: Lattice, axis: string, before: number, size: number): Grid {
  const others = grid.gaps.filter((gap) => gap.axis !== axis || gap.before !== before);
  const gaps: Gap[] = size > 0 ? [...others, { axis, before, size }] : others;
  const order = (gap: Gap) => lattice.axes.indexOf(gap.axis);
  return { ...grid, gaps: gaps.sort((a, b) => order(a) - order(b) || a.before - b.before) };
}

/**
 * The grid pulled out or pushed in on one side by whole lines. Each new line takes its cells that lie within the lines
 * of the other axes and reach the grid along a side, also through other cells of the new line. Pushing in takes the
 * outermost lines away and keeps the last one.
 */
export function resized(grid: Grid, lattice: Lattice, axis: string, end: 1 | -1, lines: number): Grid {
  const cells = printedOf(lattice, grid);
  if (lines < 0) {
    const inward = [...new Set([...cells].map((cell) => lattice.lane(cell, axis)))].sort((a, b) => (b - a) * end);
    const gone = new Set(inward.slice(0, Math.min(-lines, inward.length - 1)));
    return withCells(grid, lattice, [...cells].filter((cell) => !gone.has(lattice.lane(cell, axis))));
  }
  // A new line keeps within the others, so their number stays as it is.
  const others = lattice.axes.filter((other) => other !== axis).map((other) => [other, spanOf(lattice, cells, other)] as const);
  const [low, high] = spanOf(lattice, cells, axis);
  let edge = [...cells].filter((cell) => lattice.lane(cell, axis) === (end === 1 ? high : low));
  for (let i = 1; i <= lines && high - low + i < MOST_LINES; i++) {
    edge = newLine(lattice, edge, axis, (end === 1 ? high : low) + i * end, others);
    if (!edge.length) break;
    for (const cell of edge) cells.add(cell);
  }
  return withCells(grid, lattice, cells);
}

/** The cells of a new line beside the grid, within its lines of the other axes: those that touch it, and the cells of the line they lead to. */
function newLine(lattice: Lattice, edge: readonly Cell[], axis: string, lane: number, others: readonly (readonly [axis: string, span: readonly [number, number]])[]): Cell[] {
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

/**
 * What the panel shows of a grid: its size, its lines, the gaps between them with lines counted from 1, its look, its clue
 * blocks with their look, and the sides where another one could stand.
 */
export interface GridPanel {
  id: string;
  kind: Grid["kind"];
  name: string;
  /** The size of a cell, where 1 is that of a new design. */
  unit: number;
  size: string;
  lines: { axis: string; name: string; low: number; count: number }[];
  gaps: { axis: string; before: number; size: number; words: string }[];
  look: GridLook;
  /** The look of its clue blocks, where it has any. */
  clueLook: ClueLook | null;
  clues: CluePanel[];
  free: { axis: string; end: "start" | "end"; name: string }[];
}

/** A clue block in the panel: its name, its slots, whether its clues make room, and what it says about lines without a stack. */
export interface CluePanel { id: string; name: string; depth: number; slot: number; gap: number; shifts: boolean; leftOut: string }

export function gridPanel(field: Field): GridPanel {
  const { lattice, grid } = field;
  const cells = edgeCells(lattice, field.cells);
  const lines = lattice.axes.map((axis) => {
    const [low, high] = spanOf(lattice, cells, axis);
    return { axis, name: lineWords(grid.kind, axis, 2), low, count: high - low + 1 };
  });
  // A gap beyond the lines the grid has now waits for them to come back.
  const gaps = grid.gaps.flatMap((gap) => {
    const line = lines.find((one) => one.axis === gap.axis)!;
    if (!opens(gap, [line.low, line.low + line.count - 1])) return [];
    const after = gap.before - line.low;
    const name = line.name.charAt(0).toUpperCase() + line.name.slice(1);
    return [{ ...gap, words: `${name} ${after} and ${after + 1}` }];
  });
  const clues = field.blocks.map(({ id, block }): CluePanel => {
    const { depth, slot, gap, shifts } = block!;
    return { id, name: sideWords(grid.kind, block!), depth, slot, gap, shifts, leftOut: leftOutWords(field, id) };
  });
  const free = clueGripsOf(field).filter(isTab).map(({ axis, end }) => ({ axis, end, name: sideWords(grid.kind, { axis, end }) }));
  const clueLook = field.blocks[0]?.block!.look ?? null;
  return { id: field.id, kind: grid.kind, name: grid.name, unit: grid.unit, size: `${linesWords(grid.kind, lines)}, ${field.cells.size} ${plural("cell", field.cells.size)}`, lines, gaps, look: grid.look, clueLook, clues, free };
}

/** Which lines of a clue block have no stack because it would lie on a cell or on other clues, or nothing. Lines count from 1. */
export function leftOutWords(field: Field, id: string): string {
  const found = field.blocks.find((one) => one.id === id);
  const lines = found?.clues!.leftOut ?? [];
  if (!found || !lines.length) return "";
  const { axis } = found.block!;
  const [low] = spanOf(field.lattice, edgeCells(field.lattice, field.cells), axis);
  const name = lineWords(field.grid.kind, axis, lines.length);
  if (lines.length > 4) return `No room at ${lines.length} ${name}`;
  const numbers = lines.map((line) => line - low + 1);
  return `No room at ${name} ${[numbers.slice(0, -1).join(", "), numbers.at(-1)].filter(Boolean).join(" and ")}`;
}

const linesWords = (kind: Grid["kind"], lines: GridPanel["lines"]): string => lines.map(({ axis, count }) => `${count} ${lineWords(kind, axis, count)}`).join(" × ");

/** A drag on a grip of a side. Every `spacing` that the pointer goes out adds a line, and every one it goes in takes one away. */
export class GripStroke extends Stroke {
  /** How many lines the grip has added, or taken away when it is less than none. */
  lines = 0;

  constructor(
    private readonly draft: Draft,
    private readonly ground: Ground,
    readonly grip: SideGrip,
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
    if (lines) changeGrid(draft, ground, resized(gridNow(ground), ground.field.lattice, grip.axis, grip.end, lines));
  }
}

/** A drag on a tick between two lines. The gap there grows by as much as the pointer goes across the lines. */
export class GapStroke extends Stroke {
  /** The size of the gap now. */
  size: number;

  constructor(
    private readonly draft: Draft,
    private readonly ground: Ground,
    readonly grip: GapGrip,
    private readonly from: Point,
  ) {
    super(draft, { plain: NOWHERE, fine: NOWHERE }, from, false, () => {});
    this.size = grip.size;
  }

  override get moved(): boolean {
    return this.size !== this.grip.size;
  }

  override move(to: Point): void {
    const { grip, ground, draft } = this;
    const size = gapSize(grip.size + dot(subtract(to, this.from), grip.across), grip.size);
    if (size === this.size) return;
    this.size = size;
    draft.rewind(0);
    if (size !== grip.size) changeGrid(draft, ground, withGap(gridNow(ground), ground.field.lattice, grip.axis, grip.before, size));
  }
}

/** Gives the grid of a field another shape, and the marks beside it the names that their places have then. */
const changeGrid = (draft: Draft, { document, field }: Ground, grid: Grid): void => reshape(document, draft, [[field.id, grid]]);

/**
 * Cuts cells out of a grid and brings them back, pulls its sides out and pushes them in, opens gaps between its lines, and
 * pulls out clue blocks. A grid keeps at least one cell, and no more lines of an axis than a new one can have.
 */
export function gridTool(): PointerTool {
  return {
    aim: ({ field }, at) => (cluesAt(field, at) ? null : field.lattice.cellAt(at)),
    // What a click does shows in the shape of the grid, and leaves no mark.
    click: () => [],
    start(ground, draft, press, keys) {
      const grip = keys.erase ? null : gripAt(ground.field, press, ground.pixel ?? 1 / UNIT);
      if (grip?.kind === "side") return new GripStroke(draft, ground, grip, press);
      if (grip?.kind === "gap") return new GapStroke(draft, ground, grip, press);
      if (grip) return new ClueStroke(draft, ground, grip, press);
      const { lattice } = ground.field;
      // The first cell decides: a printed one cuts, any other brings cells back. The right button always cuts.
      return paintStroke(draft, lattice, press, false, () => false, (cell, decide) => {
        const grid = gridNow(ground);
        const cells = printedOf(lattice, grid);
        const cuts = decide(() => keys.erase || cells.has(cell));
        if (cuts !== cells.has(cell) || (cuts && cells.size === 1)) return;
        if (!cuts && cluesAt(ground.field, centreOf(lattice, cell))) return;
        if (cuts) cells.delete(cell);
        else cells.add(cell);
        if (cuts || fits(lattice, cells)) changeGrid(draft, ground, withCells(grid, lattice, cells));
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
