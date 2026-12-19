/** The one list of grids that every test of geometry, strokes and tools runs on. Adding a kind here tests it. */
import type { ClueBlock, ClueLook, Grid, GridEntry } from "../document/design";
import { DesignDocument } from "../document/document";
import type { Field } from "../geometry/fields";
import { hexagon, rectangle } from "../document/newDesign";
import type { Run } from "../geometry/cells";
import type { Cell, Point } from "../geometry/names";
import { centreOf } from "../geometry/shape";
import { layers } from "./layers";

const look = { dots: true, lines: "none", frame: "none" } as const;
const grid = (over: Partial<Grid>): Grid =>
  ({ kind: "square", name: "Grid", at: [0, 0], unit: 1, cells: rectangle(6, 6), gaps: [], look, ...over });
/** A clue block with every part of its look. */
export const BOXES: ClueLook = { lines: "solid", frame: "thin", paper: "#ffffff" };
/** Every slot stays where it is, as a cell does. Clues that make room have tests of their own. */
const block = (over: Partial<ClueBlock>): ClueBlock => ({
  kind: "clues", name: "Clues", of: "g", axis: "y", end: "start", depth: 3, slot: 1, gap: 0.12, shifts: false, look: BOXES, ...over,
});

const steps: Run[] = [[0, 3, 5], [1, 1, 5], [2, 0, 5], [3, 0, 2], [4, 0, 5], [5, 2, 4]];
const threeWays: Record<string, GridEntry> = {
  g: grid({ kind: "triangle", cells: hexagon(3) }),
  rows: block({ axis: "r", end: "start" }),
  up: block({ axis: "s", end: "end" }),
  down: block({ axis: "q", end: "end" }),
};

export interface Sample {
  name: string;
  document: DesignDocument;
  field: Field;
  /** A cell in the middle, and a line of cells that starts there. */
  start: Cell;
  axis: string;
}

const designs: { name: string; grids: Record<string, GridEntry>; field: string; start: [line: number, at: number]; axis: string }[] = [
  { name: "squares", grids: { g: grid({}) }, field: "g", start: [2, 1], axis: "x" },
  { name: "triangles", grids: { g: grid({ kind: "triangle", cells: hexagon(3) }) }, field: "g", start: [2, 3], axis: "r" },
  {
    name: "squares with gaps",
    grids: { g: grid({ gaps: [{ axis: "y", before: 2, size: 0.5 }, { axis: "y", before: 4, size: 0.2 }, { axis: "x", before: 3, size: 1.4 }] }) },
    field: "g", start: [2, 1], axis: "x",
  },
  {
    name: "triangles with gaps",
    grids: { g: grid({ kind: "triangle", cells: hexagon(3), gaps: [{ axis: "q", before: 3, size: 0.6 }, { axis: "r", before: 3, size: 0.3 }] }) },
    field: "g", start: [2, 3], axis: "r",
  },
  { name: "a clue block on squares", grids: { g: grid({}), top: block({}) }, field: "top", start: [1, 1], axis: "across" },
  {
    name: "a clue block with a gap and steps",
    grids: { g: grid({ cells: steps, gaps: [{ axis: "y", before: 4, size: 0.4 }] }), top: block({ depth: 4, gap: 0 }) },
    field: "top", start: [3, 1], axis: "across",
  },
  { name: "clues to the left of triangles", grids: threeWays, field: "rows", start: [2, 2], axis: "r" },
  { name: "clues along the / strips of triangles", grids: threeWays, field: "up", start: [5, 1], axis: "s" },
  { name: "clues along the \\ strips of triangles", grids: threeWays, field: "down", start: [2, 1], axis: "q" },
  { name: "a clue block with long slots", grids: { g: grid({}), top: block({ slot: 2 }) }, field: "top", start: [1, 1], axis: "across" },
  { name: "a clue block with short slots", grids: { g: grid({}), left: block({ axis: "x", slot: 0.5 }) }, field: "left", start: [1, 2], axis: "across" },
  {
    name: "long clues along the / strips of triangles",
    grids: { ...threeWays, up: block({ axis: "s", end: "end", slot: 1.7 }) },
    field: "up", start: [5, 1], axis: "s",
  },
  { name: "another size and place", grids: { g: grid({ unit: 0.7, at: [3.3, -2] }) }, field: "g", start: [2, 1], axis: "x" },
];

export function samples(): Sample[] {
  const all = designs.map(({ name, grids, field, start, axis }): Sample => {
    const document = new DesignDocument({
      id: "test", title: "", rules: "", colours: [], grids: new Map(Object.entries(grids)), start: new Map(), end: new Map(),
    });
    const own = document.fields.get(field)!;
    return { name, document, field: own, start: own.lattice.cell(...start), axis };
  });
  return [...all, layered()];
}

function layered(): Sample {
  const document = new DesignDocument({
    id: "test", title: "", rules: "", colours: [], grids: new Map([["g", grid({})]]), start: new Map(), end: new Map(),
  });
  const lattice = layers("g/");
  const cells = new Set([0, 1].flatMap((z) => Array.from({ length: 36 }, (_, i) => `g/f:${i % 6},${Math.floor(i / 6)},${z}`)));
  const field: Field = { id: "g", lattice, at: [0, 0], unit: 1, cells, grid: grid({}), blocks: [] };
  return { name: "two stacked layers", document, field, start: "g/f:1,2,1", axis: "x" };
}

/** The line of cells that starts at the sample's cell. */
export function lineOf({ field, start, axis }: Sample, length: number): Cell[] {
  const cells = [start];
  for (let dir: 1 | -1 = 1, at = axis; cells.length < length; ) {
    const next = field.lattice.step(cells.at(-1)!, at, dir);
    if (!next) throw new Error(`No line of ${length} cells from ${start}.`);
    cells.push(next.cell);
    [at, dir] = [next.axis, next.dir];
  }
  return cells;
}

export const centres = ({ field }: Sample, cells: readonly Cell[]): Point[] => cells.map((cell) => centreOf(field.lattice, cell));

/** Numbers that look random and are the same in every run. */
export function chance(seed: number): () => number {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 2 ** 32;
  };
}
