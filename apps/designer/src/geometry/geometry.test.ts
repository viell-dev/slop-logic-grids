import { describe, expect, it } from "vitest";
import { BARE } from "../document/clueBlocks";
import type { ClueBlock, GridEntry } from "../document/design";
import { rectangle } from "../document/newDesign";
import { centres, chance, lineOf, samples } from "../testing/kinds";
import { cellsOf, runsOf } from "./cells";
import type { ClueLattice } from "./clues";
import { Fields } from "./fields";
import { KINDS } from "./kinds";
import type { Point } from "./names";
import { outlinesOf } from "./outline";
import { across, around, centreOf, closest, depths, distance, isPlace, outlineOf, sidesOf, widthOf } from "./shape";

describe.each(samples())("$name", (sample) => {
  const { field, start, axis } = sample;
  const { lattice } = field;
  const cells = [...field.cells];

  it("gives every cell a convex outline that runs clockwise", () => {
    for (const cell of cells) {
      const outline = outlineOf(lattice, cell);
      expect(outline.length).toBeGreaterThanOrEqual(3);
      for (const corner of outline) expect(Math.min(...depths(outline, corner))).toBeGreaterThan(-1e-9);
      expect(Math.min(...depths(outline, centreOf(lattice, cell)))).toBeGreaterThan(0.1);
      expect(widthOf(lattice, cell)).toBeGreaterThan(0.2);
    }
  });

  it("gives a corner and a side one name, whichever cell it is asked from", () => {
    for (const cell of cells) {
      const corners = lattice.corners(cell);
      for (const corner of corners) {
        expect(lattice.cells(corner)).toContain(cell);
        for (const other of lattice.cells(corner)) expect(lattice.corners(other)).toContain(corner);
      }
      sidesOf(lattice, cell).forEach((side, i) => {
        const ends = [corners[i]!, corners[(i + 1) % corners.length]!];
        expect([...lattice.ends(side)].sort()).toEqual(ends.sort());
        expect(lattice.beside(side)).toContain(cell);
        const other = across(lattice, cell, side);
        if (other) expect(sidesOf(lattice, other)).toContain(side);
      });
    }
  });

  it("calls its own names valid and no other spelling of them", () => {
    for (const cell of cells) {
      for (const name of [cell, ...lattice.corners(cell), ...sidesOf(lattice, cell)]) {
        if (!name.startsWith(`${field.id}/`)) continue;
        expect(isPlace(lattice, name), name).toBe(true);
        for (const wrong of [name.replace(/(\d)/, "0$1"), `${name} `, `${name},N`, `x${name}`, name.replace(":", ":+")]) {
          expect(isPlace(lattice, wrong), wrong).toBe(false);
        }
      }
    }
  });

  it("finds the cell at a point anywhere inside of it", () => {
    const random = chance(1);
    for (const cell of cells) {
      const centre = centreOf(lattice, cell);
      expect(lattice.cellAt(centre, cell)).toBe(cell);
      for (const corner of outlineOf(lattice, cell)) {
        const t = 0.98 * random();
        const inside: Point = [centre[0] + (corner[0] - centre[0]) * t, centre[1] + (corner[1] - centre[1]) * t];
        expect(lattice.cellAt(inside, cell)).toBe(cell);
        expect(lattice.nearest(inside, cell)).toBe(cell);
      }
    }
  });

  it("finds in a gap the cell whose edge is closest, and no cell at the point itself", () => {
    const random = chance(2);
    const spread = cells.flatMap((cell) => outlineOf(lattice, cell));
    let found = 0;
    for (let i = 0; i < 400; i++) {
      const [a, b] = [spread[Math.floor(random() * spread.length)]!, spread[Math.floor(random() * spread.length)]!];
      const p: Point = [a[0] + (b[0] - a[0]) * random(), a[1] + (b[1] - a[1]) * random()];
      const nearest = lattice.nearest(p, start);
      if (lattice.cellAt(p, start) || !nearest) continue;
      found++;
      const away = (cell: string) => distance(closest(outlineOf(lattice, cell), p), p);
      for (const other of around(lattice, nearest)) expect(away(nearest)).toBeLessThan(away(other) + 1e-6);
    }
    if (field.grid.gaps.length) expect(found).toBeGreaterThan(5);
  });

  it("walks a line of cells there and back, on one line all the way", () => {
    const line = lineOf(sample, 3);
    expect(new Set(line).size).toBe(3);
    const lanes = line.map((cell) => lattice.lane(cell, axis));
    expect(new Set(lanes).size).toBe(1);
    const back = lattice.step(line[2]!, axis, -1);
    expect(back && lattice.step(back.cell, back.axis, back.dir)?.cell).toBe(start);
    // Where it is drawn, the line runs along its heading.
    const [first, , last] = centres(sample, line);
    const [dx, dy] = lattice.heading(axis);
    expect((last![0] - first![0]) * dx + (last![1] - first![1]) * dy).toBeGreaterThan(0.5);
  });

  it("lists cells by line and position, and gives them back", () => {
    for (const cell of cells) {
      const { line, at } = lattice.position(cell);
      expect(lattice.cell(line, at)).toBe(cell);
    }
    expect(new Set(cellsOf(lattice, runsOf(lattice, cells)))).toEqual(new Set(cells));
  });

  it("moves places along with a cell", () => {
    const to = lineOf(sample, 3)[2]!;
    expect(lattice.shift(start, start, to)).toBe(to);
    sidesOf(lattice, start).forEach((side, i) => {
      const moved = lattice.shift(side, start, to);
      if (side.startsWith(`${field.id}/`)) expect(moved).toBe(sidesOf(lattice, to)[i]);
    });
  });

  it("draws one closed outline around one cell and around all of them", () => {
    expect(outlinesOf(lattice, [start]).map((outline) => outline.map((turn) => turn.corner))).toEqual([lattice.corners(start)]);
    const turns = outlinesOf(lattice, cells).flat();
    const rim = cells.flatMap((cell) =>
      sidesOf(lattice, cell).filter((side) => lattice.beside(side).every((other) => other === cell || !field.cells.has(other))));
    expect(turns.length).toBeGreaterThanOrEqual(new Set(rim).size);
    const corners = new Set(turns.map((turn) => turn.corner));
    for (const side of rim) for (const corner of lattice.ends(side)) expect(corners).toContain(corner);
  });
});

describe("names", () => {
  it("are the ones in the drawing model", () => {
    const square = KINDS.square.lattice("g1/");
    expect(sidesOf(square, "g1/f:3,4")).toEqual(["g1/e:3,4,N", "g1/e:4,4,W", "g1/e:3,5,N", "g1/e:3,4,W"]);
    expect(square.corners("g1/f:3,4")[0]).toBe("g1/v:3,4");
    const triangle = KINDS.triangle.lattice("g1/");
    expect(sidesOf(triangle, "g1/f:2,1,L")).toEqual(["g1/e:2,1,N", "g1/e:2,1,E", "g1/e:2,1,W"]);
    expect(sidesOf(triangle, "g1/f:2,1,R")).toEqual(["g1/e:3,1,W", "g1/e:2,2,N", "g1/e:2,1,E"]);
    expect(triangle.position("g1/f:2,1,R")).toEqual({ line: 1, at: 5 });
  });

  it.each([
    ["g1/f:3,4", true], ["g1/f:3,4#2", true], ["g1/f:3,4#8", false], ["g1/r:3,4,7", true], ["g1/r:3,4,8", false],
    ["g1/p:3,4,0-3", true], ["g1/p:3,4,6-1", true], ["g1/p:3,4,0-7", false], ["g1/p:3,4,5-4", false], ["g1/p:3,4,0-9", false],
    ["g1/f:-1,0", true], ["g1/f:-0,0", false], ["g1/f:1000001,0", false], ["g1/f:1.5,0", false], ["g1/f:3", false],
    ["g2/f:3,4", false], ["f:3,4", false], ["@1,2", false], ["", false], ["g1/q:3,4", false],
  ])("%s is a place: %s", (name, expected) => {
    expect(isPlace(KINDS.square.lattice("g1/"), name)).toBe(expected);
  });
});

describe("clue blocks", () => {
  const three = samples().find((sample) => sample.name.startsWith("clues along the / strips"))!.document;
  const clues = (id: string) => three.fields.get(id)!.lattice as ClueLattice;

  it("in three directions around a six-sided grid leave no line out", () => {
    for (const id of ["rows", "up", "down"]) {
      expect(clues(id).leftOut).toEqual([]);
      expect(clues(id).lines).toHaveLength(6);
    }
  });

  it("share sides by the rules of the drawing model", () => {
    const grids = (top: Partial<ClueBlock>, cells = rectangle(4, 4)) => {
      const look = { dots: true, lines: "none", frame: "none" } as const;
      return new Fields(new Map<string, GridEntry>([
        ["g", { kind: "square", name: "", at: [0, 0], unit: 1, cells, gaps: [], look }],
        ["t", { kind: "clues", name: "", of: "g", axis: "y", end: "start", depth: 2, slot: 1, gap: 0.1, shifts: true, look: BARE, ...top }],
      ])).get("t")!.lattice;
    };
    // Level stacks share the L of the later one, and the rim is the grid's.
    expect(sidesOf(grids({}), "t/f:1;0")).toEqual(["t/e:1;0,A", "t/e:2;0,L", "g/e:1,0,N", "t/e:1;0,L"]);
    expect(sidesOf(grids({}), "t/f:3;1")).toEqual(["t/e:3;1,A", "t/e:3;1,H", "t/e:3;0,A", "t/e:3;1,L"]);
    // One step down, slot 1 of the lower stack stands level with slot 0 of the higher one.
    const steps = grids({}, [[0, 2, 3], [1, 0, 3]]);
    expect(sidesOf(steps, "t/f:1;1")[1]).toBe("t/e:2;0,L");
    expect(steps.corners("t/f:1;0")[1]).toBe("g/v:2,0");
    // Without space to the grid, the lower stack stands against the side of a cell.
    expect(sidesOf(grids({ gap: 0 }, [[0, 2, 3], [1, 0, 3]]), "t/f:1;0")[1]).toBe("g/e:2,0,W");
    // Lines that overlap only in part stay two.
    expect(sidesOf(steps, "t/f:1;0")[1]).toBe("t/e:1;0,H");
  });

  it("leave out a stack that a gap would put on a printed cell", () => {
    const look = { dots: true, lines: "none", frame: "none" } as const;
    const fields = (size: number) => new Fields(new Map<string, GridEntry>([
      ["g", { kind: "triangle", name: "", at: [0, 0], unit: 1, cells: [[0, 0, 3], [1, 2, 3]], gaps: size ? [{ axis: "q", before: 1, size }] : [], look }],
      ["t", { kind: "clues", name: "", of: "g", axis: "r", end: "start", depth: 3, slot: 1, gap: 0, shifts: true, look: BARE }],
    ]));
    expect((fields(0).get("t")!.lattice as ClueLattice).leftOut).toEqual([]);
    const pushed = fields(1);
    const { lattice } = pushed.get("t")!;
    expect((lattice as ClueLattice).leftOut).toEqual([1]);
    // No slot that is left lies on a printed cell.
    const grid = pushed.get("g")!;
    for (const line of (lattice as ClueLattice).lines) {
      for (const slot of [0, 1, 2]) {
        const cell = grid.lattice.cellAt(centreOf(lattice, `t/f:${line};${slot}`));
        expect(cell === null || !grid.cells.has(cell)).toBe(true);
      }
    }
  });

  it("keep the names of clues whose line is gone", () => {
    expect(clues("rows").valid("rows/f:40;1")).toBe(true);
    expect(clues("rows").corners("rows/f:40;1")).toEqual([]);
    expect(clues("rows").valid("rows/f:2;9")).toBe(false);
  });
});

describe("outlines", () => {
  it("give a hole a rim of its own and keep cells apart that touch at a corner", () => {
    const { lattice, cells } = samples()[0]!.field;
    const ring = [...cells].filter((cell) => cell !== "g/f:2,2");
    expect(outlinesOf(lattice, ring).map((outline) => outline.length).sort()).toEqual([24, 4]);
    expect(outlinesOf(lattice, ["g/f:0,0", "g/f:1,1"])).toHaveLength(2);
  });

  it("cross a gap inside the group in a straight line", () => {
    const { lattice } = samples()[2]!.field;
    const [outline] = outlinesOf(lattice, ["g/f:1,0", "g/f:2,0"]);
    expect(outline!.map((turn) => turn.point)).toEqual([
      [1, 0], [2, 0], [2.5, 0], [3.5, 0], [3.5, 1], [2.5, 1], [2, 1], [1, 1],
    ]);
  });
});

describe("gaps", () => {
  it("lead the search for the nearest cell to an end, also when two of them are nearly as wide", () => {
    const grid: GridEntry = {
      kind: "square", name: "", at: [0, 0], unit: 1, cells: rectangle(2, 2), look: { dots: true, lines: "none", frame: "none" },
      gaps: [{ axis: "x", before: 1, size: 0.4999999986 }, { axis: "y", before: 1, size: 0.4999999998 }],
    };
    const { lattice } = new Fields(new Map([["g", grid]])).list[0]!;
    expect(lattice.nearest([1.25, 1.25])).toMatch(/^g\/f:[01],[01]$/);
  });
});

describe("finding the grid", () => {
  const look = { dots: true, lines: "none", frame: "none" } as const;
  const block = (of: string, end: "start" | "end"): ClueBlock =>
    ({ kind: "clues", name: "", of, axis: "y", end, depth: 2, slot: 1, gap: 0, shifts: true, look: BARE });
  const fields = new Fields(new Map<string, GridEntry>([
    ["g", { kind: "square", name: "", at: [0, 0], unit: 1, cells: rectangle(4, 4), gaps: [], look }],
    ["top", block("g", "start")],
    ["bottom", block("g", "end")],
  ]));
  const at = (p: Point, last?: string) => fields.at(p, last === undefined ? null : fields.get(last))?.id;

  it("gives the rim between a grid and its clue block to the grid", () => {
    expect(at([1.5, 0])).toBe("g");
    expect(at([1.5, 4])).toBe("g");
    expect(at([1.5, -0.5])).toBe("top");
    expect(at([1.5, 4.5])).toBe("bottom");
  });

  it("continues the grid of a clue block, not the block, beyond the reach of both", () => {
    expect(at([1.5, -2.5])).toBe("top");
    expect(at([1.5, -10], "top")).toBe("g");
    expect(at([30, 30], "bottom")).toBe("g");
  });
});
