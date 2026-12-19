/**
 * Solves a picture puzzle from its design: each number in a clue block is a run of cells in the colour of the number, in
 * the order in which the line is read, with a free cell at least between two runs of one colour. It knows no kind of grid:
 * a line is what a clue block describes, in whatever direction. The scripts beside the examples use it.
 */
import { readFileSync } from "node:fs";
import type { Ink, Key, TextMark } from "../document/design";
import { DesignDocument } from "../document/document";
import { readDesign } from "../document/readFile";
import type { Lattice } from "../geometry/lattice";
import type { Cell } from "../geometry/names";
import { centreOf, dot } from "../geometry/shape";

interface Run { length: number; ink: Ink }
export interface PictureLine { name: string; cells: Cell[]; runs: Run[] }
/** The colour of every cell that is filled. */
export type Picture = ReadonlyMap<Cell, Ink>;

/** A design from `examples/`. */
export const example = (name: string): DesignDocument =>
  new DesignDocument(readDesign(readFileSync(new URL(`../../examples/${name}.json`, import.meta.url), "utf8")));

/** Every line of a grid that a clue block describes, with its cells and its clues in the order they are read. */
export function linesWithClues(document: DesignDocument, grid: string): PictureLine[] {
  const { lattice, cells, blocks } = document.fields.get(grid)!;
  return blocks.flatMap((block) => {
    const { axis } = block.block!;
    const inOrder = (of: Lattice, some: readonly Cell[]): Cell[] => {
      const along = (cell: Cell): number => dot(centreOf(of, cell), lattice.heading(axis));
      return some.toSorted((a, b) => along(a) - along(b));
    };
    const lanes = [...new Set([...cells].map((cell) => lattice.lane(cell, axis)))].sort((a, b) => a - b);
    return lanes.map((lane): PictureLine => ({
      name: `${block.id} ${lane}`,
      cells: inOrder(lattice, [...cells].filter((cell) => lattice.lane(cell, axis) === lane)),
      runs: inOrder(block.lattice, [...block.cells].filter((slot) => block.lattice.position(slot).line === lane))
        .flatMap((slot) => clueAt(document, slot)),
    }));
  });
}

function clueAt(document: DesignDocument, slot: Cell): Run[] {
  const mark = document.get("start", `text|${slot}` as Key) as TextMark | undefined;
  if (!mark) return [];
  const paint = mark.look.backingPaint;
  if (typeof paint !== "string") throw new Error(`The clue in ${slot} has no plain colour`);
  return [{ length: Number(mark.text), ink: paint }];
}

/** A picture as text: a line for each row of the grid from its first cell to its last, with a letter for each colour. */
export function drawnAs(document: DesignDocument, grid: string, picture: Picture, letters: ReadonlyMap<Ink, string>): string[] {
  const { lattice, cells } = document.fields.get(grid)!;
  const rows = new Map<number, Cell[]>();
  for (const cell of cells) rows.set(lattice.position(cell).line, [...(rows.get(lattice.position(cell).line) ?? []), cell]);
  return [...rows].sort(([a], [b]) => a - b)
    .map(([, row]) => row.sort((a, b) => lattice.position(a).at - lattice.position(b).at).map((cell) => letters.get(picture.get(cell) ?? "auto") ?? ".").join(""));
}

/** The pictures that fit every line, up to so many. A puzzle has exactly one. */
export function picturesFor(lines: readonly PictureLine[], most = 2): Picture[] {
  const found: Picture[] = [];
  const ways = lines.map(({ cells, runs }) => fillings(cells.length, runs));
  search(ways);
  return found;

  function search(open: (Ink | null)[][][]): void {
    const left = narrowed(lines, open);
    if (!left || found.length >= most) return;
    let next = -1;
    left.forEach((some, i) => { if (some.length > 1 && (next < 0 || some.length < left[next]!.length)) next = i; });
    if (next < 0) {
      found.push(new Map(lines.flatMap(({ cells }, i) => cells.flatMap((cell, at): [Cell, Ink][] => (left[i]![0]![at] ? [[cell, left[i]![0]![at] as Ink]] : [])))));
      return;
    }
    for (const one of left[next]!) search(left.map((some, i) => (i === next ? [one] : some)));
  }
}

/** Every way to lay some runs into a line of so many cells. */
function fillings(length: number, runs: readonly Run[]): (Ink | null)[][] {
  const [first, ...rest] = runs;
  if (!first) return [Array<null>(length).fill(null)];
  const ways: (Ink | null)[][] = [];
  const apart = rest[0]?.ink === first.ink ? 1 : 0;
  for (let before = 0; before + first.length + (rest.length ? apart : 0) <= length; before++) {
    const head = [...Array<null>(before).fill(null), ...Array<Ink>(first.length).fill(first.ink), ...Array<null>(rest.length ? apart : 0).fill(null)];
    for (const tail of fillings(length - head.length, rest)) ways.push([...head, ...tail]);
  }
  return ways;
}

/** Leaves out the ways that another line rules out, until nothing changes. Null when a line has none left. */
function narrowed(lines: readonly PictureLine[], ways: (Ink | null)[][][]): (Ink | null)[][][] | null {
  let left = ways;
  for (let before = Infinity, now = total(left); now < before; before = now, now = total(left)) {
    const can = new Map<Cell, Set<Ink | null>>();
    lines.forEach(({ cells }, i) => cells.forEach((cell, at) => {
      const own = new Set(left[i]!.map((way) => way[at] as Ink | null));
      const others = can.get(cell);
      can.set(cell, others ? new Set([...others].filter((ink) => own.has(ink))) : own);
    }));
    left = left.map((some, i) => some.filter((way) => way.every((ink, at) => can.get(lines[i]!.cells[at]!)!.has(ink))));
    if (left.some((some) => !some.length)) return null;
  }
  return left;
}
const total = (ways: readonly (readonly unknown[])[]): number => ways.reduce((sum, some) => sum + some.length, 0);
