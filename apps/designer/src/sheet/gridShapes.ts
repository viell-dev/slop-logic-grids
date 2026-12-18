import type { ClueBlock, GridLook, Ink } from "../document/design";
import type { Field } from "../geometry/fields";
import { toSheet } from "../geometry/fields";
import { gridOf, type Cell, type Point, type Side } from "../geometry/names";
import { outlinesOf, type Turn } from "../geometry/outline";
import { centreOf, distance, outlineOf, sidesOf } from "../geometry/shape";
import { path, type Shape } from "./shapes";
import { circlePath, closedPath, openPath, pixels } from "./units";

const FRAME = "#1a2030";
const LINE = "#a7adb8";
const DOTTED = "#b7ab94";
/** How wide the printed lines are, in cells: a line, a heavy line, and the frame. */
const LINE_WIDTH = 0.026;
const HEAVY_WIDTH = 0.034;
const frameWidth = (frame: GridLook["frame"]): number => (frame === "heavy" ? 0.065 : 0.025);
const DOT = "#8d8371";
const TRAY = "#e9e3d3";
const BOX = "#ffffff";

/** Marks and printed lines are drawn in blocks of this many units, so that a change repaints little. */
export const BLOCK = 10;
export const blockAt = ([x, y]: Point): string => `${Math.floor(x / BLOCK)} ${Math.floor(y / BLOCK)}`;

/** What a grid or clue block shows before anything is drawn on it. */
export interface PrintedGrid {
  paper: Shape[];
  /** The dots and lines lie in blocks. The frame is one piece. */
  blocks: readonly string[];
  /** A block without the stretches of sides that borders cover and symbols interrupt. */
  draw(block: string, opened?: Opened): Shape[];
  /** The blocks in which a side is printed. */
  blocksOf(side: Side): string[];
}
/** A stretch of a side, from one part of its length to another, counted from its first end. */
export type Stretch = readonly [from: number, to: number];
/** Where nothing is printed on a side: where a border takes its place, and where a symbol interrupts it. */
export type Opened = (side: Side) => readonly Stretch[];
const CLOSED: Opened = () => [];
const FRAME_BLOCK = "frame";

export function printedGrid(field: Field): PrintedGrid {
  const { look } = field.grid;
  if (field.block) return printedBlock(field, field.block);
  const outlines = look.paper || look.frame !== "none" ? outlinesOf(field.lattice, field.cells) : [];
  const { lines } = look;
  const printed = lines === "none" ? new Map<string, PrintedLine[]>() : linesByBlock(field, look.heavyEvery);
  const dotted = look.dots ? dots(field) : new Map<string, string>();
  const isPrinted = (cell: Cell) => field.cells.has(cell);
  return {
    paper: look.paper ? [path(outlines.map((turns) => closedPath(points(field, turns))).join(""), { fill: look.paper, "fill-rule": "evenodd" })] : [],
    blocks: [...new Set([...printed.keys(), ...dotted.keys(), ...(look.frame === "none" ? [] : [FRAME_BLOCK])])],
    draw(block, opened = CLOSED) {
      if (block === FRAME_BLOCK) return look.frame === "corners" ? [corners(field, outlines, opened)] : [frame(field, outlines, opened)];
      const d = dotted.get(block);
      return [
        ...(lines === "none" ? [] : lineShapes(field, lines, (printed.get(block) ?? []).flatMap((line) => uncovered(line, opened(line.side))))),
        ...(d ? [path(d, { fill: DOT })] : []),
      ];
    },
    blocksOf(side) {
      const cells = field.lattice.beside(side);
      if (cells.every(isPrinted)) return lines === "none" ? [] : edgesOf(field, side).map(([from]) => blockAt(from));
      return look.frame !== "none" && cells.some(isPrinted) ? [FRAME_BLOCK] : [];
    },
  };
}

/** Faint dots at the corners of clue slots that print nothing, so that empty ones are found while editing. */
export function clueDots(field: Field): Shape[] {
  if (!field.block || field.block.look.boxes !== "none") return [];
  // The inner corners of the first slots belong to the grid, which prints them in its own way.
  const corners = new Map([...field.cells].flatMap((cell) => field.lattice.corners(cell)
    .filter((corner) => gridOf(corner) === field.id)
    .map((corner) => [corner, toSheet(field, field.lattice.point(corner, cell))] as const)));
  return corners.size ? [path([...corners.values()].map((p) => circlePath(p, 0.032 * field.unit)).join(""), { fill: DOT, "fill-opacity": 0.5 })] : [];
}

/** All of it at once, for small pictures. */
export function gridShapes(field: Field, opened?: Opened): { paper: Shape[]; printed: Shape[] } {
  const grid = printedGrid(field);
  return { paper: grid.paper, printed: grid.blocks.flatMap((block) => grid.draw(block, opened)) };
}

/** The printed line of a side, which a symbol can bend into: between two printed cells, or on the frame. Widths in cells. */
export function printedLine(field: Field, side: Side): { ink: string; width: number } | null {
  const { look } = field.grid;
  const cells = field.lattice.beside(side);
  const printed = cells.filter((cell) => field.cells.has(cell)).length;
  if (field.block) return printed && field.block.look.boxes === "box" ? { ink: LINE, width: LINE_WIDTH } : null;
  if (printed === 2 && look.lines !== "none") {
    if (isHeavy(field, look.heavyEvery, cells as [Cell, Cell])) return { ink: FRAME, width: HEAVY_WIDTH };
    return { ink: look.lines === "dotted" ? DOTTED : LINE, width: LINE_WIDTH };
  }
  if (printed === 1 && (look.frame === "thin" || look.frame === "heavy")) return { ink: FRAME, width: frameWidth(look.frame) };
  return null;
}

/** What is left of a line from one point to another where some stretches of it are open, in order. */
export function visibleParts([a, b]: readonly [Point, Point], open: readonly Stretch[]): [Point, Point][] {
  if (!open.length) return [[a, b]];
  const at = (t: number): Point => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
  const parts: [Point, Point][] = [];
  let from = 0;
  const sorted = open.map(([x, y]): Stretch => [Math.max(0, Math.min(x, y)), Math.min(1, Math.max(x, y))]).toSorted((x, y) => x[0] - y[0]);
  for (const [low, high] of sorted) {
    if (low > from + 1e-6) parts.push([at(from), at(low)]);
    from = Math.max(from, high);
  }
  if (from < 1 - 1e-6) parts.push([at(from), at(1)]);
  return parts;
}

/** The colour of the paper under a printed cell, when it has one of its own. */
export function paperOf(field: Field, cell: Cell): Ink | undefined {
  if (!field.cells.has(cell)) return undefined;
  if (!field.block) return field.grid.look.paper;
  const { boxes: look, paper } = field.block.look;
  return look === "none" ? undefined : paper ?? (look === "tray" ? TRAY : BOX);
}

const points = (field: Field, turns: readonly Turn[]): Point[] => turns.map((turn) => toSheet(field, turn.point));

/** Where a side lies on the sheet: once, or on both edges of a gap. The same ends in the same order from either cell. */
export function edgesOf(field: Field, side: Side, cells: readonly Cell[] = field.lattice.beside(side)): [Point, Point][] {
  const { lattice } = field;
  const [a, b] = lattice.ends(side);
  const edges = cells.map((cell): [Point, Point] =>
    [toSheet(field, lattice.point(a, cell)), toSheet(field, lattice.point(b, cell))]);
  return edges.filter(([p, q], i) => !edges.slice(0, i).some((other) => distance(other[0], p) + distance(other[1], q) < 1e-9));
}

interface PrintedLine { side: Side; edge: [Point, Point]; d: string; heavy: boolean }

/** What borders and symbols leave of a printed line. */
function uncovered(line: PrintedLine, open: readonly Stretch[]): PrintedLine[] {
  if (!open.length) return [line];
  const parts = visibleParts(line.edge, open);
  return parts.length ? [{ ...line, d: parts.map((part) => openPath(part)).join("") }] : [];
}

/**
 * The sides of the printed cells that have a line: in a grid those between two of them, and in a clue block with boxes all
 * of them, each once. At a gap the line is printed on both of its edges.
 */
function linesByBlock(field: Field, every?: number): Map<string, PrintedLine[]> {
  const { lattice, cells } = field;
  const blocks = new Map<string, PrintedLine[]>();
  const done = new Set<Side>();
  for (const cell of cells) {
    for (const side of sidesOf(lattice, cell)) {
      if (done.has(side)) continue;
      done.add(side);
      const printed = lattice.beside(side).filter((other) => cells.has(other));
      if (!field.block && printed.length < 2) continue;
      const heavy = !field.block && isHeavy(field, every, printed as [Cell, Cell]);
      for (const edge of edgesOf(field, side, printed)) {
        const block = blockAt(edge[0]);
        const lines = blocks.get(block);
        const line = { side, edge, d: openPath(edge), heavy };
        if (lines) lines.push(line);
        else blocks.set(block, [line]);
      }
    }
  }
  return blocks;
}

function lineShapes({ unit, block }: Field, style: "dotted" | "solid", lines: readonly PrintedLine[]): Shape[] {
  // Boxes have no frame that would close their outer corners.
  const solid = { stroke: LINE, ...(block ? { "stroke-linecap": "square" } : {}) };
  const colour: Shape["attributes"] = style === "dotted" ? { stroke: DOTTED, "stroke-dasharray": dashes(unit) } : solid;
  const [plain, heavy] = [false, true].map((wanted) => lines.filter((line) => line.heavy === wanted).map((line) => line.d).join(""));
  return [
    ...(plain ? [path(plain, { fill: "none", ...colour, "stroke-width": pixels(LINE_WIDTH * unit) })] : []),
    ...(heavy ? [path(heavy, { fill: "none", stroke: FRAME, "stroke-width": pixels(HEAVY_WIDTH * unit), "stroke-linecap": "square" })] : []),
  ];
}

/** The outline of the grid in one stroke, open where a border covers a side or a symbol interrupts it. */
function frame(field: Field, outlines: readonly Turn[][], opened: Opened): Shape {
  const d = outlines.map((turns) => {
    const all = points(field, turns);
    const count = turns.length;
    const open = turns.map((_, i) => openFrom(field, turns, i, opened));
    if (open.every((stretches) => !stretches.length)) return closedPath(all);
    const parts = open.flatMap((stretches, i) => visibleParts([all[i]!, all[(i + 1) % count]!], stretches));
    if (!parts.length) return "";
    // Begin after an opening, so that no line goes on past the end of the list. Parts that meet are one line.
    const meets = (before: [Point, Point], after: [Point, Point]) => distance(before[1], after[0]) < 1e-9;
    const start = Math.max(0, parts.findIndex((part, i) => !meets(parts.at(i - 1)!, part)));
    const lines: Point[][] = [];
    for (let n = 0; n < parts.length; n++) {
      const part = parts[(start + n) % parts.length]!;
      const line = lines.at(-1);
      if (line && meets([line.at(-2)!, line.at(-1)!], part)) line.push(part[1]);
      else lines.push([...part]);
    }
    // An outline that no stretch opens after all is closed.
    if (lines.length === 1 && distance(lines[0]![0]!, lines[0]!.at(-1)!) < 1e-9) return closedPath(lines[0]!.slice(0, -1));
    return lines.map(openPath).join("");
  }).join("");
  const width = frameWidth(field.grid.look.frame) * field.unit;
  return path(d, { fill: "none", stroke: FRAME, "stroke-width": pixels(width), "stroke-linejoin": "miter", "stroke-linecap": "square" });
}

/** The stretches open on the side from one turn of an outline to the next, counted from that turn. Across a gap there is no side. */
function openFrom({ lattice }: Field, turns: readonly Turn[], i: number, opened: Opened): Stretch[] {
  const from = turns[i]!.corner;
  const side = lattice.side(from, turns[(i + 1) % turns.length]!.corner);
  if (side === null) return [];
  const stretches = opened(side);
  return lattice.ends(side)[0] === from ? [...stretches] : stretches.map(([low, high]) => [1 - high, 1 - low]);
}

/** Eight dashes to a side that begins and ends with half a space, so that they go on evenly from cell to cell. */
const dashes = (unit: number): string => {
  const step = pixels(unit) / 8;
  return `0 ${step * 0.3} ${step * 0.4} ${step * 0.3}`;
};

/** A side is heavier when the lines of cells on both of its sides are n apart, counted from the first printed one. */
function isHeavy(field: Field, every: number | undefined, [a, b]: [Cell, Cell]): boolean {
  if (!every) return false;
  return field.lattice.axes.some((axis) => {
    const [low, high] = [field.lattice.lane(a, axis), field.lattice.lane(b, axis)].sort((x, y) => x - y) as [number, number];
    return high - low === 1 && (high - firstLane(field, axis)) % every === 0;
  });
}

const firstLanes = new WeakMap<Field, Map<string, number>>();
function firstLane(field: Field, axis: string): number {
  const known = firstLanes.get(field) ?? new Map<string, number>();
  firstLanes.set(field, known);
  if (!known.has(axis)) known.set(axis, [...field.cells].reduce((least, cell) => Math.min(least, field.lattice.lane(cell, axis)), Infinity));
  return known.get(axis)!;
}

function dots(field: Field): Map<string, string> {
  const paths = new Map<string, string>();
  const done = new Set<string>();
  for (const cell of field.cells) {
    for (const own of outlineOf(field.lattice, cell)) {
      const p = toSheet(field, own);
      const name = p.map((value) => value.toFixed(4)).join();
      if (done.has(name)) continue;
      done.add(name);
      const block = blockAt(p);
      paths.set(block, (paths.get(block) ?? "") + circlePath(p, 0.036 * field.unit));
    }
  }
  return paths;
}

/** Short strokes along both sides of every corner where the outline turns, unless a border covers the side there. */
function corners(field: Field, outlines: readonly Turn[][], opened: Opened): Shape {
  const reach = 0.3;
  const toward = (a: Point, b: Point): Point => {
    const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
    return [a[0] + ((b[0] - a[0]) / length) * reach, a[1] + ((b[1] - a[1]) / length) * reach];
  };
  const d = outlines.flatMap((turns) => turns.map((turn, i) => {
    const before = turns[(i + turns.length - 1) % turns.length]!.point;
    const after = turns[(i + 1) % turns.length]!.point;
    const [ax, ay] = [turn.point[0] - before[0], turn.point[1] - before[1]];
    const [bx, by] = [after[0] - turn.point[0], after[1] - turn.point[1]];
    if (Math.abs(ax * by - ay * bx) < 1e-9) return "";
    const arms = [
      ...(openFrom(field, turns, (i + turns.length - 1) % turns.length, opened).some(([, high]) => high >= 1 - 1e-9) ? [] : [toward(turn.point, before)]),
      turn.point,
      ...(openFrom(field, turns, i, opened).some(([low]) => low <= 1e-9) ? [] : [toward(turn.point, after)]),
    ];
    return arms.length > 1 ? openPath(arms.map((p) => toSheet(field, p))) : "";
  })).join("");
  return path(d, { fill: "none", stroke: FRAME, "stroke-width": pixels(0.065 * field.unit) });
}

/**
 * The slots of a clue block as trays, as boxes, or not at all. What fills them is paper, under the marks, and only the
 * lines of the boxes are printed over them. They leave a side open as the lines of a grid do. The inner side of the first
 * slot has the name of the grid's rim, so a border there takes the place of the box's line as well as the frame's.
 */
function printedBlock(field: Field, { look }: ClueBlock): PrintedGrid {
  if (look.boxes === "none" || !field.cells.size) return { paper: [], blocks: [], draw: () => [], blocksOf: () => [] };
  const inset = look.boxes === "tray" ? 0.94 : 1;
  const paper = [...field.cells].map((cell) => {
    const centre = centreOf(field.lattice, cell);
    return closedPath(outlineOf(field.lattice, cell).map((p) =>
      toSheet(field, [centre[0] + (p[0] - centre[0]) * inset, centre[1] + (p[1] - centre[1]) * inset])));
  }).join("");
  const printed = look.boxes === "box" ? linesByBlock(field) : new Map<string, PrintedLine[]>();
  return {
    paper: [path(paper, { fill: look.paper ?? (look.boxes === "tray" ? TRAY : BOX) })],
    blocks: [...printed.keys()],
    draw: (block, opened = CLOSED) => lineShapes(field, "solid", (printed.get(block) ?? []).flatMap((line) => uncovered(line, opened(line.side)))),
    blocksOf(side) {
      if (look.boxes !== "box") return [];
      const slots = field.lattice.beside(side).filter((cell) => field.cells.has(cell));
      return slots.length ? edgesOf(field, side, slots).map(([from]) => blockAt(from)) : [];
    },
  };
}

