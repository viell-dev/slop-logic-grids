/** Grid: cutting cells out and bringing them back, pulling and pushing the sides, and opening gaps, without moving a mark. */
import { describe, expect, it } from "vitest";
import type { ClueBlock, Grid } from "../document/design";
import { DesignDocument } from "../document/document";
import { newDesign, rectangle, type Size } from "../document/newDesign";
import { writeDesign } from "../document/writeFile";
import { cellsOf } from "../geometry/cells";
import type { Gap } from "../geometry/gaps";
import type { Point } from "../geometry/names";
import { add, around, centreOf, dot, mean, outlineOf, scale, subtract } from "../geometry/shape";
import type { ClueLattice } from "../geometry/clues";
import { gapGripsOf, gapSize, gridPanel, gridTool, gripAt, gripCentre, linesWords, printedOf, resized, sameGrip, sideGripsOf, TICK, withGap } from "./grid";
import { NO_KEYS, type Ground, type Keys } from "./tool";

const PIXEL = 1 / 56;

function sheet(size: Size, gaps: readonly Gap[] = []) {
  const design = newDesign(size, { dots: true, lines: "dotted", frame: "thin" });
  const grid = design.grids.get("g1") as Grid;
  design.grids.set("g1", { ...grid, gaps: [...gaps] });
  const document = new DesignDocument(design);
  // Marks on printed cells, on a side and on a corner, which nothing that Grid does may move or rename.
  const field = () => document.fields.get("g1")!;
  const cells = [...field().cells];
  document.edit((draft) => {
    for (const cell of cells.slice(0, 3)) draft.set("start", `fill|${cell}`, { look: { paint: "#22335c" } });
    draft.set("start", `text|${cells[4]!}`, { look: { ink: "auto", size: 0.6, weight: 400, face: "sans" }, text: "7" });
  });
  const ground = (): Ground => ({ document, drawing: "start", field: field(), pixel: PIXEL });
  /** A press at the first point, a drag through the others, and letting go. A single point is a click. */
  const drag = (points: readonly Point[], held: Partial<Keys> = {}) => {
    const draft = document.begin();
    const stroke = gridTool().start(ground(), draft, points[0]!, { ...NO_KEYS, ...held });
    points.forEach((point, i) => i > 0 && stroke.move(point));
    draft.commit();
  };
  const printed = () => printedOf(field().lattice, field().grid);
  /** What the file says about the marks: their looks and the places they are written on. */
  const marks = () => {
    const { looks, start, end } = JSON.parse(writeDesign(document.toDesign())) as Record<string, unknown>;
    return JSON.stringify({ looks, start, end });
  };
  return { document, field, ground, drag, printed, marks };
}

const SQUARES: Size = { kind: "square", columns: 4, rows: 3 };
const TRIANGLES: Size = { kind: "triangle", side: 3 };

describe.each([
  ["squares", SQUARES, []],
  ["triangles", TRIANGLES, []],
  ["squares with a gap", SQUARES, [{ axis: "y", before: 2, size: 0.5 }]],
  ["triangles with a gap", TRIANGLES, [{ axis: "q", before: 2, size: 0.4 }]],
] as const)("Grid on %s", (_, size, gaps) => {
  it("has a grip outside the middle of each side, two for each axis", () => {
    const { field } = sheet(size, gaps);
    const grips = sideGripsOf(field());
    expect(grips).toHaveLength(2 * field().lattice.axes.length);
    const centre = mean([...field().cells].map((cell) => centreOf(field().lattice, cell)));
    for (const grip of grips) {
      // Out of the grid, and every printed corner lies on the inner side of the grip's line.
      expect(dot(subtract(grip.at, centre), grip.out)).toBeGreaterThan(0);
      const corners = [...field().cells].flatMap((cell) => outlineOf(field().lattice, cell));
      expect(Math.max(...corners.map((p) => dot(subtract(p, grip.at), grip.out)))).toBeCloseTo(0, 9);
    }
  });

  it("adds lines on any side without renaming a cell or moving a mark, and one undo takes them away", () => {
    const { document, field, ground, drag, printed, marks } = sheet(size, gaps);
    const before = { cells: printed(), marks: marks() };
    const count = sideGripsOf(field()).length;
    for (let i = 0; i < count; i++) {
      // The grips follow the sides as they move.
      const grip = sideGripsOf(field())[i]!;
      const grown = printed();
      const press = gripCentre(grip, PIXEL);
      drag([press, [press[0] + grip.out[0] * 2 * grip.spacing, press[1] + grip.out[1] * 2 * grip.spacing]]);
      const now = printed();
      expect([...grown].every((cell) => now.has(cell))).toBe(true);
      const added = [...now].filter((cell) => !grown.has(cell));
      expect(added.length).toBeGreaterThan(0);
      // Every new cell lies on one of the two new lines.
      const lanes = [...grown].map((cell) => field().lattice.lane(cell, grip.axis));
      const edge = grip.end === 1 ? Math.max(...lanes) : Math.min(...lanes);
      expect(new Set(added.map((cell) => field().lattice.lane(cell, grip.axis)))).toEqual(new Set([edge + grip.end, edge + 2 * grip.end]));
      expect(ground().field.cells.size).toBe(now.size);
    }
    expect(marks()).toBe(before.marks);
    for (let i = 0; i < count; i++) document.undo();
    expect(printed()).toEqual(before.cells);
  });

  it("pushes a side in line by line, keeps the marks there, and stops at the last line", () => {
    const { field, drag, printed, marks } = sheet(size, gaps);
    const before = marks();
    const [grip] = sideGripsOf(field());
    const press = gripCentre(grip!, PIXEL);
    drag([press, [press[0] - grip!.out[0] * 50 * grip!.spacing, press[1] - grip!.out[1] * 50 * grip!.spacing]]);
    const lanes = new Set([...printed()].map((cell) => field().lattice.lane(cell, grip!.axis)));
    expect(lanes.size).toBe(1);
    expect(marks()).toBe(before);
  });

  it("has a tick wherever two lines meet, beyond the grid, and each grip is the one found where it shows", () => {
    const { field } = sheet(size, gaps);
    const { lattice, cells } = field();
    const ticks = gapGripsOf(field());
    const lines = gridPanel(lattice, field().grid, {}).lines;
    expect(ticks).toHaveLength(lines.reduce((sum, { count }) => sum + count - 1, 0));
    for (const tick of ticks) {
      for (const away of [TICK.from, (TICK.from + TICK.to) / 2, TICK.to]) {
        const cell = lattice.cellAt(add(tick.at, scale(tick.out, away * PIXEL)));
        expect(cell === null || !cells.has(cell)).toBe(true);
      }
    }
    for (const grip of [...sideGripsOf(field()), ...ticks]) expect(sameGrip(gripAt(field(), gripCentre(grip, PIXEL), PIXEL)!, grip)).toBe(true);
  });

  it("opens a gap with a tick in every direction, without renaming a cell or moving a mark, and one undo closes it", () => {
    const { document, field, drag, printed, marks } = sheet(size, gaps);
    const before = { cells: printed(), marks: marks(), gaps: field().grid.gaps };
    const { axes } = field().lattice;
    for (const axis of axes) {
      const ticks = gapGripsOf(field()).filter((tick) => tick.axis === axis);
      const tick = ticks[Math.floor(ticks.length / 2)]!;
      const press = gripCentre(tick, PIXEL);
      drag([press, add(press, scale(tick.across, 0.53))]);
      const size = gapSize(tick.size + 0.53);
      expect(field().grid.gaps).toContainEqual({ axis, before: tick.before, size });
      // The tick follows the edge of its line.
      const moved = gapGripsOf(field()).find((one) => sameGrip(one, tick))!;
      expect(dot(subtract(moved.at, tick.at), tick.across)).toBeCloseTo(size - tick.size, 9);
    }
    expect(printed()).toEqual(before.cells);
    expect(marks()).toBe(before.marks);
    for (const _ of axes) document.undo();
    expect(field().grid.gaps).toEqual(before.gaps);
  });

  it("lets a gap wait while the near side is pushed in past it: the grid stays, the lattice beyond goes on without it", () => {
    const { field, drag, printed, marks } = sheet(size, gaps);
    const [gap] = gaps;
    if (!gap) return;
    const centres = () => new Map([...printed()].map((cell) => [cell, centreOf(field().lattice, cell)]));
    const before = { centres: centres(), marks: marks() };
    const pull = (lines: number) => {
      const grip = sideGripsOf(field()).find((one) => one.axis === gap.axis && one.end === -1)!;
      const press = gripCentre(grip, PIXEL);
      drag([press, add(press, scale(grip.out, (lines + 0.3 * Math.sign(lines)) * grip.spacing))]);
    };
    pull(-gap.before);
    const { lattice } = field();
    expect(Math.min(...[...printed()].map((cell) => lattice.lane(cell, gap.axis)))).toBe(gap.before);
    for (const [cell, centre] of centres()) expect(centre).toEqual(before.centres.get(cell));
    // The cell beside the near edge lies as close to it as on a grid that never had a gap.
    const plain = new DesignDocument(newDesign(size)).fields.get("g1")!.lattice;
    const edge = [...printed()].find((cell) => around(lattice, cell).some((other) => lattice.lane(other, gap.axis) < gap.before))!;
    const outside = around(lattice, edge).find((other) => lattice.lane(other, gap.axis) < gap.before)!;
    const step = (on: typeof lattice) => subtract(centreOf(on, outside), centreOf(on, edge));
    expect(step(lattice)[0]).toBeCloseTo(step(plain)[0], 9);
    expect(step(lattice)[1]).toBeCloseTo(step(plain)[1], 9);
    expect(gridPanel(lattice, field().grid, {}).gaps).toEqual([]);
    // Pulled back out, the gap is there again and every cell stands where it stood.
    pull(gap.before);
    expect(centres()).toEqual(before.centres);
    expect(gridPanel(field().lattice, field().grid, {}).gaps).toHaveLength(1);
    expect(marks()).toBe(before.marks);
  });

  it("closes a gap when its tick is pushed back past none", () => {
    const { field, drag } = sheet(size, gaps);
    const [gap] = gaps;
    if (!gap) return;
    const tick = gapGripsOf(field()).find((one) => one.axis === gap.axis && one.before === gap.before)!;
    expect(tick.size).toBe(gap.size);
    const press = gripCentre(tick, PIXEL);
    drag([press, add(press, scale(tick.across, -3))]);
    expect(field().grid.gaps).toEqual([]);
  });

  it("cuts out the cells a drag passes, keeps what is drawn there, and restores them from a cut cell", () => {
    const { document, field, drag, printed, marks } = sheet(size, gaps);
    const before = { cells: printed(), marks: marks() };
    const [a, b, c] = [...before.cells].slice(0, 3).map((cell) => centreOf(field().lattice, cell));
    drag([a!, b!, c!]);
    expect(printed().size).toBe(before.cells.size - 3);
    expect(marks()).toBe(before.marks);
    // A drag from a cut cell brings back what it passes, and a click on a printed cell cuts it.
    drag([a!, b!]);
    expect(printed().size).toBe(before.cells.size - 1);
    drag([b!]);
    expect(printed().size).toBe(before.cells.size - 2);
    document.undo();
    document.undo();
    document.undo();
    expect(printed()).toEqual(before.cells);
  });
});

describe("Grid", () => {
  it.each([
    ["squares", SQUARES, "y"],
    ["triangles", TRIANGLES, "r"],
  ] as const)("grows a grid of %s on every side after a clue is in its clue block, and the block follows", (_, size, axis) => {
    const { document, field, drag, marks } = sheet(size);
    const block: ClueBlock = { kind: "clues", name: "Clues", of: "g1", axis, end: "start", depth: 2, slot: 1, gap: 0.12, together: true, look: { boxes: "box" } };
    const clues = () => document.fields.get("g1.clues")!;
    const lines = () => (clues().lattice as ClueLattice).lines;
    document.edit((draft) => draft.set("grids", "g1.clues", block));
    const clue = [...clues().cells][0]!;
    document.edit((draft) => draft.set("start", `text|g1.clues/${clue}`, { look: { ink: "auto", size: 0.6, weight: 400, face: "sans" }, text: "4" }));
    const before = { marks: marks(), lines: lines() };
    const count = sideGripsOf(field()).length;
    for (let i = 0; i < count; i++) {
      const grip = sideGripsOf(field())[i]!;
      const press = gripCentre(grip, PIXEL);
      drag([press, add(press, scale(grip.out, grip.spacing))]);
    }
    // The clue keeps its name and its place in the block, which has a stack for each new line along it.
    expect(marks()).toBe(before.marks);
    expect(clues().cells.has(clue)).toBe(true);
    expect(lines().length).toBeGreaterThan(before.lines.length);
    expect(before.lines.every((line) => lines().includes(line))).toBe(true);
    for (let i = 0; i < count; i++) document.undo();
    expect(lines()).toEqual(before.lines);
  });

  it("pulls a grid of squares out by whole columns and rows, within the other lines", () => {
    const { document, field } = sheet(SQUARES);
    const grid = field().grid;
    const { lattice } = field();
    expect(resized(grid, lattice, "y", 1, 2).cells).toEqual(rectangle(6, 3));
    expect(resized(grid, lattice, "x", -1, 1).cells).toEqual([[-1, 0, 3], ...rectangle(4, 3)]);
    expect(resized(grid, lattice, "y", -1, -3).cells).toEqual(rectangle(4, 3).map(([row]) => [row, 3, 3]));
    expect(linesWords(lattice, resized(grid, lattice, "y", 1, 2), { x: "row", y: "column" })).toBe("3 rows × 6 columns, 18 cells");
    expect(document.canUndo).toBe(true);
  });

  it("gives a new line the cells beside a notch as well", () => {
    const { field } = sheet(SQUARES);
    const { lattice } = field();
    // The rightmost column has a cut cell in its middle.
    const notched: Grid = { ...field().grid, cells: [[0, 0, 3], [1, 0, 2], [2, 0, 3]] };
    expect(resized(notched, lattice, "y", 1, 1).cells).toEqual([[0, 0, 4], [1, 0, 2], [1, 4, 4], [2, 0, 4]]);
  });

  it("keeps at least one cell, and a right drag only cuts", () => {
    const { field, drag, printed } = sheet({ kind: "square", columns: 2, rows: 1 });
    const centres = [...printed()].map((cell) => centreOf(field().lattice, cell));
    drag(centres);
    expect(printed().size).toBe(1);
    drag([[3.5, 0.5], [2.5, 0.5]], { erase: true });
    expect(printed().size).toBe(1);
  });

  it("keeps a gap when its lines go, and shows it again when they come back", () => {
    const { document, field, drag } = sheet(SQUARES, [{ axis: "y", before: 2, size: 0.5 }]);
    const names = { x: "row", y: "column" };
    const panel = () => gridPanel(field().lattice, field().grid, names);
    expect(panel().gaps).toEqual([{ axis: "y", before: 2, size: 0.5, words: "Columns 2 and 3" }]);
    const right = sideGripsOf(field()).find((grip) => grip.axis === "y" && grip.end === 1)!;
    const press = gripCentre(right, PIXEL);
    drag([press, add(press, scale(right.out, -2))]);
    expect(panel().size).toBe("3 rows × 2 columns, 6 cells");
    expect(panel().gaps).toEqual([]);
    expect(field().grid.gaps).toEqual([{ axis: "y", before: 2, size: 0.5 }]);
    const back = sideGripsOf(field()).find((grip) => grip.axis === "y" && grip.end === 1)!;
    const from = gripCentre(back, PIXEL);
    drag([from, add(from, scale(back.out, 2))]);
    expect(panel().gaps).toHaveLength(1);
    // The column after the gap stands where it stood.
    const cell = field().lattice.cell(0, 2);
    expect(centreOf(field().lattice, cell)).toEqual([3, 0.5]);
    expect(document.canUndo).toBe(true);
  });

  it("sizes a gap in steps up to four cells, and keeps the gaps in order", () => {
    expect([gapSize(0.53), gapSize(-1), gapSize(0.02), gapSize(9), gapSize(9, 6), gapSize(1.004)]).toEqual([0.55, 0, 0, 4, 6, 1]);
    const { field } = sheet(SQUARES);
    const { lattice } = field();
    let grid = withGap(field().grid, lattice, "y", 3, 0.5);
    grid = withGap(grid, lattice, "x", 2, 0.25);
    grid = withGap(grid, lattice, "y", 1, 1);
    expect(grid.gaps).toEqual([{ axis: "x", before: 2, size: 0.25 }, { axis: "y", before: 1, size: 1 }, { axis: "y", before: 3, size: 0.5 }]);
    expect(withGap(grid, lattice, "y", 1, 0).gaps).toEqual([{ axis: "x", before: 2, size: 0.25 }, { axis: "y", before: 3, size: 0.5 }]);
  });

  it("names the printed cells the same way a new grid does", () => {
    const { field } = sheet(TRIANGLES);
    const { lattice, grid } = field();
    expect([...cellsOf(lattice, grid.cells)]).toEqual([...printedOf(lattice, grid)]);
  });
});
