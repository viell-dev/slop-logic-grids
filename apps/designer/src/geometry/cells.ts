import type { Lattice } from "./lattice";
import type { Cell } from "./names";

/** A stretch of cells on one line, with both ends included. A hole is a missing stretch. */
export type Run = readonly [line: number, first: number, last: number];

export function* cellsOf(lattice: Lattice, runs: readonly Run[]): Generator<Cell> {
  for (const [line, first, last] of runs) for (let at = first; at <= last; at++) yield lattice.cell(line, at);
}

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
