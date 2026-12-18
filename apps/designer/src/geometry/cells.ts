import type { Lattice } from "./lattice";
import type { Cell } from "./names";

/** A stretch of cells on one line, with both ends included. A hole is a missing stretch. */
export type Run = readonly [line: number, first: number, last: number];

export function* cellsOf(lattice: Lattice, runs: readonly Run[]): Generator<Cell> {
  for (const [line, first, last] of runs) for (let at = first; at <= last; at++) yield lattice.cell(line, at);
}

/**
 * The cells that lie beside one that is not among them, at the rim or at a hole. Whatever comes to a grid from outside
 * meets these first, so that a question about its outline need not look at the others. They are kept for each set.
 */
export function edgeCells(lattice: Lattice, cells: ReadonlySet<Cell>): readonly Cell[] {
  let edge = edges.get(cells);
  if (!edge) {
    const inside = (cell: Cell) => {
      for (const axis of lattice.axes) {
        for (const dir of WAYS) {
          const next = lattice.step(cell, axis, dir);
          if (!next || !cells.has(next.cell)) return false;
        }
      }
      return true;
    };
    edges.set(cells, (edge = [...cells].filter((cell) => !inside(cell))));
  }
  return edge;
}
const WAYS = [1, -1] as const;
const edges = new WeakMap<ReadonlySet<Cell>, readonly Cell[]>();

export function runsOf(lattice: Lattice, cells: Iterable<Cell>): Run[] {
  const places = [...cells].map((cell) => lattice.position(cell)).sort((a, b) => a.line - b.line || a.at - b.at);
  const runs: [number, number, number][] = [];
  for (const { line, at } of places) {
    const last = runs.at(-1);
    if (last && last[0] === line && last[2] === at - 1) last[2] = at;
    else runs.push([line, at, at]);
  }
  return runs;
}
