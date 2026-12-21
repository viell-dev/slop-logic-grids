import { borderAt } from "../document/cuts";
import type { DesignDocument } from "../document/document";
import { ownerOf, type Field } from "../geometry/fields";
import { halfName, type Cell } from "../geometry/names";
import { across, sidesOf } from "../geometry/shape";
import { heavyBetween } from "../sheet/gridShapes";

export interface Helpers { selection: boolean; pointer: boolean; regions: boolean; grey: boolean; matching: boolean; mistakes: boolean }
export const OFF: Helpers = { selection: false, pointer: false, regions: false, grey: false, matching: false, mistakes: false };

export interface Band { field: Field; cells: Cell[] }

/** Grow each region using only what's printed on Start. Neither an answer nor a solver's stroke changes it. */
function regions(sheet: DesignDocument, field: Field): Map<Cell, Cell[]> {
  const groups = new Map<Cell, Cell[]>();
  const { lattice, cells } = field;
  const areas = new Map<Cell, string>();
  for (const [key, mark] of sheet.marks("start")) {
    if ("cells" in mark && mark.look.outline === "sides") for (const cell of mark.cells) areas.set(cell, key);
  }
  let count = 0;
  for (const cell of cells) {
    if (groups.has(cell)) continue;
    const group = [cell];
    groups.set(cell, group);
    count++;
    for (const from of group) {
      for (const side of sidesOf(lattice, from)) {
        const to = across(lattice, from, side);
        if (!to || !cells.has(to) || groups.has(to)) continue;
        if (areas.get(from) !== areas.get(to)) continue;
        const heavy = heavyBetween(field, from, to);
        const blocked = (end: 0 | 1) => {
          const wall = borderAt(sheet, "start", halfName(side, end));
          return wall ? wall.look.dash !== "blank" : heavy;
        };
        if (blocked(0) && blocked(1)) continue;
        group.push(to);
        groups.set(to, group);
      }
    }
  }
  if (count < 2) groups.clear();
  return groups;
}

/** The two guides use the same lines, but never borrow cells from one another. */
export class Guides {
  readonly helpers = { ...OFF };
  hover: Cell | undefined;
  private readonly areas = new Map<Field, Map<Cell, Cell[]>>();
  private readonly lines = new Map<Field, Map<string, Map<number, Cell[]>>>();

  constructor(private readonly sheet: DesignDocument) {}

  private boxes(field: Field): Map<Cell, Cell[]> {
    if (!this.areas.has(field)) this.areas.set(field, regions(this.sheet, field));
    return this.areas.get(field)!;
  }

  get hasRegions(): boolean {
    return this.sheet.fields.list.some((field) => !field.block && this.boxes(field).size > 0);
  }

  private line(field: Field, axis: string, lane: number): Band {
    if (!this.lines.has(field)) this.lines.set(field, new Map());
    const axes = this.lines.get(field)!;
    if (!axes.has(axis)) {
      const byLane = new Map<number, Cell[]>();
      for (const cell of field.cells) {
        const n = field.lattice.lane(cell, axis);
        if (!byLane.has(n)) byLane.set(n, []);
        byLane.get(n)!.push(cell);
      }
      axes.set(axis, byLane);
    }
    return { field, cells: axes.get(axis)!.get(lane) ?? [] };
  }

  /** For each shared axis, include the matching stacks at both ends. A hovered clue points back along its line. */
  through(cells: readonly Cell[]): Band[] {
    const first = cells[0];
    if (!first) return [];
    const field = this.sheet.fields.of(first);
    if (!field || !cells.every((cell) => field.cells.has(cell))) return [];
    const grid = ownerOf(field);
    const bands: Band[] = [];
    for (const axis of field.block ? [field.block.axis] : field.lattice.axes) {
      const lane = field.lattice.lane(first, axis);
      if (!cells.every((cell) => field.lattice.lane(cell, axis) === lane)) continue;
      bands.push(this.line(grid, axis, lane));
      for (const block of grid.blocks) if (block.block!.axis === axis) bands.push(this.line(block, axis, lane));
    }
    if (!field.block && this.helpers.regions) {
      const boxes = this.boxes(field);
      const box = boxes.get(first);
      if (box && cells.every((cell) => boxes.get(cell) === box)) bands.push({ field, cells: box });
    }
    return bands.filter((band) => band.cells.length);
  }
}
