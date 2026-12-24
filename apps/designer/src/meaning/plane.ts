/** Where the grids of a design lie on the one board of the engine, and what their places are called there. */
import { runsOf, type Run } from "../geometry/cells";
import type { Field } from "../geometry/fields";
import type { Cell, Place } from "../geometry/names";
import { cellsAt } from "./entered";

/** A grid, and a cell of it with the one that it lies on. The first grid lies where it is. */
interface Moved { field: Field; from: Cell; to: Cell }

/** So many lines are free between two grids, so that they don't touch at a corner either. */
const APART = 2;

/** Several grids of one kind lie apart from each other, so that no line of cells goes through two of them. */
export class Plane {
  private readonly grids: Moved[] = [];
  /** The cells of all of them, in stretches. */
  readonly cells: Run[] = [];

  constructor(fields: readonly Field[]) {
    /** The highest line of each family that is taken. */
    const taken = new Map<string, number>();
    for (const field of fields) {
      const { lattice } = field;
      const [from] = [...field.cells] as [Cell];
      const lanes = (cells: readonly Cell[], axis: string) => cells.map((cell) => lattice.lane(cell, axis));
      const isFree = (cells: readonly Cell[]) => lattice.axes.every((axis) => Math.min(...lanes(cells, axis)) >= (taken.get(axis) ?? -Infinity) + APART);
      let to = from;
      let cells = [...field.cells];
      const { line, at } = lattice.position(from);
      for (let by = 2; !isFree(cells); by += 2) {
        to = lattice.cell(line + by, at + 2 * by);
        cells = [...field.cells].map((cell) => lattice.shift(cell, from, to)!);
      }
      for (const axis of lattice.axes) taken.set(axis, Math.max(...lanes(cells, axis)));
      this.grids.push({ field, from, to });
      this.cells.push(...runsOf(lattice, cells));
    }
  }

  /** What the engine calls a place. */
  name(place: Place): string {
    const { field, from, to } = this.grids.find(({ field }) => place.startsWith(`${field.id}/`))!;
    return field.lattice.shift(place, from, to)!.slice(field.id.length + 1);
  }

  /** The place that the engine means. */
  place(name: string): Place {
    for (const { field, from, to } of this.grids) {
      const place = field.lattice.shift(`${field.id}/${name}`, to, from)!;
      if (cellsAt([field], place).length) return place;
    }
    return `${this.grids[0]!.field.id}/${name}`;
  }

  /** The cells of a line, by its family and its position among those that have cells. */
  line(axis: string, nth: number): Cell[] {
    const lanes = new Map<number, Cell[]>();
    for (const { field: { cells, lattice }, from, to } of this.grids) {
      for (const cell of cells) {
        const lane = lattice.lane(lattice.shift(cell, from, to)!, axis);
        lanes.set(lane, [...lanes.get(lane) ?? [], cell]);
      }
    }
    return [...lanes].sort(([a], [b]) => a - b)[nth - 1]?.[1] ?? [];
  }
}
