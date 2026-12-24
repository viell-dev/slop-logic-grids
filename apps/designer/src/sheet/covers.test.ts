/** Bulbs and rings over several stops: which stops they cover, how they are drawn, and where the pointer finds them. */
import { describe, expect, it } from "vitest";
import type { LineEnd, LineLook, LineMark } from "../document/design";
import { toSheet } from "../geometry/fields";
import type { Cell, Point } from "../geometry/names";
import { add, centreOf, distance, middle, scale, subtract, widthOf } from "../geometry/shape";
import { samples } from "../testing/kinds";
import { lineTool, type LineSettings } from "../tools/line";
import { NO_KEYS } from "../tools/tool";
import { marksAt } from "./hits";
import { layLine, lineShapes, type LaidLine } from "./lineShapes";
import { lineOnSheet } from "./markShapes";
import { sceneOf } from "./scene";

const ARROW: LineSettings = { ink: "#22335c", width: 0.06, dash: "solid", ends: ["ring", "arrow"], through: "cell" };

describe.each(samples().filter(({ name }) => name !== "two stacked layers"))("a pill on $name", ({ document, field, start, axis }) => {
  const { lattice } = field;
  /** The cells that follow a cell on its line, as far as the grid goes. */
  const following = (cell: Cell, way: string, dir: 1 | -1): Cell[] => {
    const next = lattice.step(cell, way, dir);
    return next && field.cells.has(next.cell) ? [next.cell, ...following(next.cell, next.axis, next.dir)] : [];
  };
  const cells = [...following(start, axis, -1).toReversed(), start, ...following(start, axis, 1)].slice(0, 4);
  const drawn = (settings: LineSettings): LineMark => {
    const draft = document.begin();
    const stroke = lineTool(settings).start({ document, drawing: "start", field }, draft, centreOf(lattice, cells[0]!), NO_KEYS);
    for (const cell of cells.slice(1)) stroke.move(centreOf(lattice, cell));
    draft.commit();
    return [...document.marks("start").values()][0] as LineMark;
  };

  it.each(["ring", "bulb"] as const)("is a %s over the first two cells, and the line begins at its rim", (end) => {
    expect(cells.length).toBeGreaterThan(2);
    const line = drawn({ ...ARROW, ends: [end, "arrow"], over: 2 });
    expect(line).toMatchObject({ over: 2, runs: [cells] });
    const { covers: [cover], drawn: [between], width } = lineOnSheet(document.fields, line) as LaidLine;
    const [first, second, ...others] = cells.map((cell) => toSheet(field, centreOf(lattice, cell))) as [Point, Point, ...Point[]];
    expect(cover!.stops).toEqual([first, second]);
    // A ring has room for a number: four fifths of the widest circle in the cell, or the size of a bulb where that is more.
    const inner = (widthOf(lattice, start) / 2) * field.unit;
    const bulb = (0.3 + 0.2 * ARROW.width) * field.unit;
    expect(cover!.radius).toBeCloseTo(end === "ring" ? Math.max(0.8 * inner, bulb) : bulb);
    expect(distance(second, between![0]!)).toBeCloseTo(end === "ring" ? cover!.radius - width / 2 : 0);
    expect(between!.slice(1)).toEqual(others);
    // The pointer finds it by the whole pill, and beside a cell that it does not cover only by the line.
    const isUnder = (p: Point) => marksAt(document, sceneOf(document), "start", p, 0.001).under.length > 0;
    const aside = (from: Point, to: Point): Point => scale([from[1] - to[1], to[0] - from[0]], (0.9 * cover!.radius) / distance(from, to));
    for (const p of [first, middle(first, second), second]) expect(isUnder(add(p, aside(first, second)))).toBe(true);
    expect(isUnder(subtract(first, scale(subtract(second, first), (0.9 * cover!.radius) / distance(first, second))))).toBe(true);
    if (others.length > 1) expect(isUnder(add(others[0]!, aside(others[0]!, others[1]!)))).toBe(false);
    document.undo();
  });
});

describe("how a line with covers is laid out", () => {
  const look = (...ends: [LineEnd, LineEnd]): LineLook => ({ ink: "auto", width: 0.1, dash: "solid", ends });
  const row = (length: number): Point[] => Array.from({ length }, (_, i) => [i, 0]);
  const lay = (ends: [LineEnd, LineEnd], over: number, run: Point[]) => layLine({ look: look(...ends), over }, [run], { unit: 1, inner: 0.5 });
  const counts = ({ covers }: LaidLine) => covers.map(({ stops }) => stops.length);

  it("gives the first end its stops first, and the other end what is left", () => {
    expect(counts(lay(["ring", "bulb"], 2, row(5)))).toEqual([2, 2]);
    expect(counts(lay(["ring", "ring"], 2, row(3)))).toEqual([2, 1]);
    expect(counts(lay(["none", "ring"], 3, row(5)))).toEqual([3]);
    expect(lay(["none", "ring"], 3, row(5)).covers[0]!.stops[0]).toEqual([4, 0]);
  });

  it("draws only the pill while the line is no longer than that, also over an arrow", () => {
    for (const ends of [["ring", "arrow"], ["arrow", "ring"], ["ring", "ring"]] as [LineEnd, LineEnd][]) {
      const laid = lay(ends, 3, row(2));
      expect(counts(laid)).toEqual([2]);
      expect(laid.drawn).toEqual([]);
      expect(laid.across).toEqual([]);
    }
    expect(lay(["ring", "arrow"], 2, row(3)).across).toHaveLength(1);
  });

  it("has no covers where it is closed", () => {
    const laid = lay(["ring", "bulb"], 2, [[0, 0], [1, 0], [1, 1], [0, 0]]);
    expect(laid.covers).toEqual([]);
    expect(laid.drawn).toEqual(laid.runs);
  });

  it("leaves a pill through its long side where it turns back beside it", () => {
    const [from] = lay(["ring", "arrow"], 2, [[0, 0], [1, 0], [0, 1]]).drawn[0]!;
    // The line of the ring runs 0.35 below the middle of the pill.
    expect(from![1]).toBeCloseTo(0.35);
    expect(from![0]).toBeCloseTo(0.65);
  });

  it("goes round a pill of several cells in one closed path, straight, round a bend and slantwise", () => {
    const arcs = (run: Point[]) => {
      const d = String(lineShapes(lay(["ring", "none"], run.length, run), "solid", "#000000")[0]!.attributes.d);
      expect(d).toMatch(/^M[^M]*Z$/);
      expect(d).not.toContain("NaN");
      return d.match(/A/g)!.length;
    };
    // One round each end, and one round the outside of every bend.
    expect(arcs(row(2))).toBe(2);
    expect(arcs(row(3))).toBe(2);
    expect(arcs([[0, 0], [1, 0], [1, 1]])).toBe(3);
    expect(arcs([[0, 0], [1, 0], [2, -1]])).toBe(3);
    expect(arcs([[0, 0], [1, 0], [0, 1]])).toBe(3);
  });
});
