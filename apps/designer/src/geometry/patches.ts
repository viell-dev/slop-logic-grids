import type { Field } from "./fields";
import type { Cell, Side } from "./names";
import { across, sidesOf } from "./shape";

/** The parts that a grid falls into where some of its sides are closed. Both they and their cells come in the order of the grid. */
export function patchesOf({ cells, lattice }: Pick<Field, "cells" | "lattice">, isClosed: (side: Side, from: Cell, to: Cell) => boolean): Cell[][] {
  const places = new Map<Cell, number>();
  let count = 0;
  for (const first of cells) {
    if (places.has(first)) continue;
    const todo = [first];
    places.set(first, count);
    for (let from = todo.pop(); from !== undefined; from = todo.pop()) {
      for (const side of sidesOf(lattice, from)) {
        const to = across(lattice, from, side);
        if (!to || !cells.has(to) || places.has(to) || isClosed(side, from, to)) continue;
        places.set(to, count);
        todo.push(to);
      }
    }
    count++;
  }
  const patches = Array.from({ length: count }, (): Cell[] => []);
  for (const cell of cells) patches[places.get(cell)!]!.push(cell);
  return patches;
}
