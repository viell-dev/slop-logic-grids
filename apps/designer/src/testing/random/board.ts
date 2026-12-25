/**
 * Small boards with a geometry of their own, so that a mistake in that of the designer can't hide in here as well. A cell is
 * nothing but its corners: two cells with two corners in common touch by side, and the cells between two lines of the grid
 * are a row, a column or a strip. Only the names are those of the files.
 */
import type { Grid } from "../../document/design";
import type { Dice } from "./dice";

export type Kind = "square" | "triangle";
/** On triangles, `y` goes down to the right. */
type Point = readonly [x: number, y: number];
export interface Cell { name: string; grid: string; corners: Point[]; middle: Point }
/** A side or a corner, and the cells at it by their position. */
export interface Place { name: string; cells: number[]; ends: Point[] }
export interface Line { grid: string; axis: string; family: string; lane: number; cells: number[] }

/** The families of lines. `lane` tells between which two lines a cell lies, by the least of its corners, and `ahead` is where the family goes. */
const FAMILIES: Record<Kind, { axis: string; family: string; lane: (corner: Point) => number; ahead: Point }[]> = {
  square: [
    { axis: "x", family: "row", lane: ([, y]) => y, ahead: [1, 0] },
    { axis: "y", family: "column", lane: ([x]) => x, ahead: [0, 1] },
  ],
  triangle: [
    { axis: "r", family: "row", lane: ([, y]) => y, ahead: [1, 0] },
    { axis: "q", family: "falling strip", lane: ([x]) => x, ahead: [0.5, Math.sqrt(3) / 2] },
    { axis: "s", family: "rising strip", lane: ([x, y]) => x + y, ahead: [0.5, -Math.sqrt(3) / 2] },
  ],
};

const isSame = (a: Point, b: Point) => a[0] === b[0] && a[1] === b[1];
const along = (point: Point, ahead: Point) => point[0] * ahead[0] + point[1] * ahead[1];

export class Board {
  readonly cells: Cell[] = [];
  /** Every side, with one cell at the rim and two inside. */
  readonly sides: Place[];
  readonly corners: Place[];
  readonly lines: Line[];

  constructor(readonly kind: Kind, readonly grids: ReadonlyMap<string, Grid>) {
    for (const [grid, { cells }] of grids) for (const [y, first, last] of cells) for (let at = first; at <= last; at++) this.cells.push(this.cell(grid, y, at));
    const [sides, corners] = [new Map<string, Place>(), new Map<string, Place>()];
    const add = (places: Map<string, Place>, name: string, cell: number, ends: Point[]) => {
      if (!places.has(name)) places.set(name, { name, cells: [], ends });
      places.get(name)!.cells.push(cell);
    };
    this.cells.forEach(({ grid, corners: around }, cell) => around.forEach((corner, i) => {
      const next = around[(i + 1) % around.length]!;
      add(corners, `${grid}/v:${corner[0]},${corner[1]}`, cell, [corner]);
      add(sides, `${grid}/${sideName(corner, next)}`, cell, [corner, next]);
    }));
    this.sides = [...sides.values()];
    this.corners = [...corners.values()];
    this.lines = [...grids.keys()].flatMap((grid) => FAMILIES[kind].flatMap(({ axis, family, lane, ahead }) => {
      const lanes = new Map<number, number[]>();
      this.cells.forEach((cell, i) => {
        if (cell.grid !== grid) return;
        const own = Math.min(...cell.corners.map(lane));
        lanes.set(own, [...lanes.get(own) ?? [], i]);
      });
      return [...lanes].map(([own, cells]) => ({ grid, axis, family, lane: own, cells: cells.sort((a, b) => along(this.cells[a]!.middle, ahead) - along(this.cells[b]!.middle, ahead)) }));
    }));
  }

  private cell(grid: string, y: number, at: number): Cell {
    if (this.kind === "square") return { name: `${grid}/f:${at},${y}`, grid, corners: [[at, y], [at + 1, y], [at + 1, y + 1], [at, y + 1]], middle: [at + 0.5, y + 0.5] };
    const x = Math.floor(at / 2);
    const hangs = at % 2 === 0;
    const corners: Point[] = hangs ? [[x, y], [x + 1, y], [x, y + 1]] : [[x + 1, y], [x + 1, y + 1], [x, y + 1]];
    // On the sheet the lines from the upper left to the lower right lean by half a cell.
    const shown = corners.map(([a, b]): Point => [a + b / 2, (b * Math.sqrt(3)) / 2]);
    return { name: `${grid}/f:${x},${y},${hangs ? "L" : "R"}`, grid, corners, middle: [mean(shown.map(([a]) => a)), mean(shown.map(([, b]) => b))] };
  }

  get inner(): Place[] { return this.sides.filter(({ cells }) => cells.length === 2); }
  /** How many cells lie around a corner that the rim doesn't pass. */
  get around(): number { return this.kind === "square" ? 4 : 6; }

  private shared(a: number, b: number): number {
    const [one, other] = [this.cells[a]!, this.cells[b]!];
    return a === b || one.grid !== other.grid ? 0 : one.corners.filter((corner) => other.corners.some((also) => isSame(corner, also))).length;
  }
  bySide(a: number, b: number): boolean { return this.shared(a, b) === 2; }
  touching(cell: number, how: "by side" | "by side or corner"): number[] {
    return this.cells.flatMap((_, other) => (this.shared(cell, other) >= (how === "by side" ? 2 : 1) ? [other] : []));
  }

  /** The parts that some cells fall into, where two of them are linked. */
  parts(cells: readonly number[], linked: (a: number, b: number) => boolean): number[][] {
    const left = new Set(cells);
    const parts: number[][] = [];
    for (const first of cells) {
      if (!left.delete(first)) continue;
      const part = [first];
      for (const a of part) for (const b of [...left]) if (this.bySide(a, b) && linked(a, b)) {
        left.delete(b);
        part.push(b);
      }
      parts.push(part.sort((a, b) => a - b));
    }
    return parts;
  }

  /** Degrees clockwise from up, looking from one cell to another. */
  angle(a: number, b: number): number {
    const [from, to] = [this.cells[a]!.middle, this.cells[b]!.middle];
    return (Math.round((Math.atan2(to[0] - from[0], from[1] - to[1]) * 180) / Math.PI) + 360) % 360;
  }

  /** The lines that two cells have in common. */
  linesThrough(a: number, b: number): Line[] {
    return this.lines.filter(({ cells }) => cells.includes(a) && cells.includes(b));
  }

  /** The form of some cells, wherever they lie. */
  form(cells: readonly number[]): string { return spelled(cells.map((cell) => this.cells[cell]!.corners)); }
  /** The forms that they have when they are turned or flipped. */
  forms(cells: readonly number[], how: "moved" | "turned" | "turned or flipped"): Set<string> {
    const quarter = ([x, y]: Point): Point => (this.kind === "square" ? [-y, x] : [-y, x + y]);
    const forms = new Set<string>();
    let now = cells.map((cell) => this.cells[cell]!.corners);
    for (const flipped of how === "turned or flipped" ? [false, true] : [false]) {
      if (flipped) now = now.map((corners) => corners.map(([x, y]) => [y, x]));
      for (let turn = 0; turn < (how === "moved" ? 1 : this.around); turn++) {
        forms.add(spelled(now));
        now = now.map((corners) => corners.map(quarter));
      }
    }
    return forms;
  }
}

const mean = (numbers: number[]) => numbers.reduce((a, b) => a + b, 0) / numbers.length;

function spelled(cells: readonly (readonly Point[])[]): string {
  const [left, top] = [0, 1].map((i) => Math.min(...cells.flat().map((corner) => corner[i]!))) as [number, number];
  return cells.map((corners) => corners.map(([x, y]) => `${x - left},${y - top}`).sort().join(" ")).sort().join("; ");
}

/** A side is named by its upper or left corner, and by its direction. */
function sideName(a: Point, b: Point): string {
  const [x, y] = [Math.min(a[0], b[0]), Math.min(a[1], b[1])];
  return `e:${x},${y},${a[1] === b[1] ? "N" : a[0] === b[0] ? "W" : "E"}`;
}

const LOOK = { dots: true, lines: "solid", frame: "thin" } as const;

/** Some cells of a small grid, seldom with a hole or a missing corner, and somewhere on the sheet. */
export function randomGrid(dice: Dice, kind: Kind, most: number): Grid {
  const [wide, high] = dice.pick((kind === "square" ? [[2, 2], [3, 2], [2, 3], [3, 3], [4, 2], [4, 3], [3, 4], [5, 2]] : [[2, 1], [1, 2], [3, 1], [2, 2], [1, 3], [3, 2], [2, 3]])
    .filter(([x, y]) => x! * y! * (kind === "square" ? 1 : 2) <= most)) as [number, number];
  const [left, top] = [dice.from(-2, 3), dice.from(-2, 3)];
  const rows = Array.from({ length: high }, (_, y) => Array.from({ length: kind === "square" ? wide : 2 * wide }, (_, at) => [top + y, (kind === "square" ? left : 2 * left) + at] as const));
  const cells = rows.flat();
  const missing = dice.chance(30) ? dice.shuffled(cells).slice(0, dice.from(1, Math.ceil(cells.length / 6))) : [];
  const runs: [number, number, number][] = [];
  for (const cell of cells) {
    if (missing.includes(cell)) continue;
    const [line, at] = cell;
    const last = runs.at(-1);
    if (last && last[0] === line && last[2] === at - 1) last[2] = at;
    else runs.push([line, at, at]);
  }
  const { axis } = dice.pick(FAMILIES[kind]);
  const gaps = dice.chance(15) ? [{ axis, before: dice.from(-2, 5), size: 0.3 }] : [];
  return { kind, name: "Main grid", at: [dice.from(-3, 3), dice.from(-3, 3)], unit: 1, cells: runs, gaps, look: LOOK };
}
