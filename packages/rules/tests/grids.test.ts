import { describe, expect, it } from "vitest";
import type { Lattice } from "../../../apps/designer/src/geometry/lattice";
import { square } from "../../../apps/designer/src/geometry/square";
import { triangle } from "../../../apps/designer/src/geometry/triangle";
import { KINDS, makeGrid, type Grid, type Stretch } from "../src/grids/grid.ts";

const LATTICES: Record<string, (prefix: string) => Lattice> = { square, triangle };
const NOTCHED: Stretch[] = [[0, 0, 2], [1, 0, 5], [2, 1, 4], [3, 3, 6], [4, 3, 3]];
const sorted = (list: Iterable<string>) => [...list].sort();
const names = (grid: Grid, spot: "cell" | "side" | "corner", list: readonly number[]) => sorted(list.map((i) => grid.names[spot][i]!));

describe.each(Object.keys(KINDS))("The grid of kind %s", (kind) => {
  const lattice = LATTICES[kind]!("");
  describe.each([["a board", KINDS[kind]!.board(4, 3)], ["cells with notches", NOTCHED]] as const)("with %s", (_, stretches) => {
    const grid = makeGrid(KINDS[kind]!, stretches);
    const has = new Set(grid.names.cell);

    it("spells its places as the designer does", () => {
      expect(sorted(grid.names.cell)).toEqual(sorted(stretches.flatMap(([line, first, last]) => Array.from({ length: last - first + 1 }, (__, k) => lattice.cell(line, first + k)))));
      for (const name of [...grid.names.cell, ...grid.names.side, ...grid.names.corner]) expect(lattice.valid(name), name).toBe(true);
    });

    it("knows what touches what as the designer does", () => {
      grid.names.cell.forEach((cell, i) => {
        const corners = lattice.corners(cell);
        expect(names(grid, "corner", grid.at.cell.corner[i]!), cell).toEqual(sorted(corners));
        expect(names(grid, "side", grid.at.cell.side[i]!), cell).toEqual(sorted(corners.map((corner, k) => lattice.side(corner, corners[(k + 1) % corners.length]!)!)));
      });
      grid.names.side.forEach((side, i) => {
        expect(names(grid, "corner", grid.at.side.corner[i]!), side).toEqual(sorted(lattice.ends(side)));
        expect(names(grid, "cell", grid.at.side.cell[i]!), side).toEqual(sorted(lattice.beside(side).filter((cell) => has.has(cell))));
      });
      grid.names.corner.forEach((corner, i) => {
        expect(names(grid, "cell", grid.at.corner.cell[i]!), corner).toEqual(sorted(lattice.cells(corner).filter((cell) => has.has(cell))));
      });
    });

    it("has the lines of the designer", () => {
      const same = lattice.axes.flatMap((axis) => {
        const lanes = new Map<number, string[]>();
        for (const cell of grid.names.cell) lanes.set(lattice.lane(cell, axis), [...(lanes.get(lattice.lane(cell, axis)) ?? []), cell]);
        return [...lanes.values()].map((cells) => sorted(cells).join(" "));
      });
      expect(sorted(grid.lines.map(({ cells }) => names(grid, "cell", cells).join(" ")))).toEqual(sorted(same));
    });

    it("goes on in every direction to a neighbour, and comes back", () => {
      for (let k = 0; k < grid.directions.length; k += 2) {
        const [ahead, back] = [grid.directions[k]!, grid.directions[k + 1]!];
        ahead.next.forEach((to, from) => {
          if (to < 0) return;
          expect(back.next[to]).toBe(from);
          expect(grid.at.cell.cell[from]).toContain(to);
        });
      }
    });
  });
});

describe("Boards", () => {
  it("of squares have rows and columns", () => {
    const grid = makeGrid(KINDS.square!, KINDS.square!.board(3, 2));
    expect(grid.lines.map(({ name, cells }) => `${name}: ${names(grid, "cell", cells).join(" ")}`)).toEqual([
      "row 1: f:0,0 f:1,0 f:2,0", "row 2: f:0,1 f:1,1 f:2,1", "column 1: f:0,0 f:0,1", "column 2: f:1,0 f:1,1", "column 3: f:2,0 f:2,1",
    ]);
  });
  it("of triangles are one large triangle, or its lowest rows", () => {
    expect(makeGrid(KINDS.triangle!, KINDS.triangle!.board(3, 3)).names.cell).toHaveLength(9);
    expect(makeGrid(KINDS.triangle!, KINDS.triangle!.board(3, 2)).names.cell).toHaveLength(8);
    expect(makeGrid(KINDS.triangle!, KINDS.triangle!.board(3, 1)).names.cell).toHaveLength(5);
  });
  it("can have holes, and lines go on behind them", () => {
    const grid = makeGrid(KINDS.square!, KINDS.square!.board(3, 1), new Set(["f:1,0"]));
    expect(grid.lines[0]!.cells).toHaveLength(2);
    expect(grid.directions[0]!.next).toEqual([-1, -1]);
  });
});
