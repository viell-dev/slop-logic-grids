import { describe, expect, it } from "vitest";
import { toSheet, type Field, type Fields } from "../geometry/fields";
import { halfName, partName, readPlace, spokeName, spotName, type Cell, type Place, type Point } from "../geometry/names";
import { around, centreOf, distance, outlineOf, pointOf, sidesOf, slicesOf, subtract } from "../geometry/shape";
import { samples, type Sample } from "../testing/kinds";
import { keyOf, type AreaMark, type LineMark, type Mark, type MarkKind } from "./design";
import { DesignDocument } from "./document";
import { allFree, movedTo, placesOf, slid, stepped } from "./moving";
import { newDesign } from "./newDesign";
import type { Placed } from "./placed";

const LOOK = { dots: false, lines: "solid", frame: "heavy" } as const;
const mark = (kind: MarkKind, place: Place): Placed => ({ key: keyOf(kind, place), mark: { look: {}, ...(kind === "text" ? { text: "5" } : {}) } as Mark });
const line = (...runs: Place[][]): Placed => ({ key: "line|#1", mark: { look: { width: 0.1 }, runs } as LineMark });
const area = (...cells: Cell[]): Placed => ({ key: "area|#2", mark: { look: {}, cells } as AreaMark });
/** The layered grid of the tests is no grid of its document. */
const fieldsOf = ({ document, field }: Sample): Fields =>
  document.fields.get(field.id)?.lattice === field.lattice ? document.fields : ({ of: () => field, at: () => field } as unknown as Fields);

/** Every place that belongs to a cell: itself, its sides and their halves, its corners, spots, spokes and parts. */
function placesAt({ lattice }: Field, cell: Cell): Place[] {
  const count = slicesOf(lattice, cell);
  const numbers = Array.from({ length: count }, (_, i) => i);
  const sides = sidesOf(lattice, cell);
  return [
    cell, ...sides, ...sides.flatMap((side) => [halfName(side, 0), halfName(side, 1)]), ...lattice.corners(cell),
    ...numbers.flatMap((i) => [spotName(cell, i), spokeName(cell, i), partName(cell, i, (i + 2) % count)]),
  ];
}
/** The cells that have the same corners around them as another, so that all its places can go there. */
const alike = (field: Field, cell: Cell): Cell[] => {
  const shape = (one: Cell) => outlineOf(field.lattice, one).map((p) => subtract(p, centreOf(field.lattice, one)).map((value) => value.toFixed(6)).join()).join(" ");
  return [...field.cells].filter((one) => field.lattice.shift(cell, cell, one) === one && shape(one) === shape(cell));
};
const close = (a: Point, b: Point) => expect(distance(a, b), `${a} and ${b}`).toBeLessThan(1e-6);

describe.each(samples())("moving on $name", (sample) => {
  const { field, start } = sample;
  const { lattice } = field;
  const fields = fieldsOf(sample);

  it("takes every place of a cell as far as the cell goes", () => {
    const targets = alike(field, start);
    expect(targets.length).toBeGreaterThan(3);
    const shownTwice = (one: Cell) => lattice.corners(one).some((corner) => distance(lattice.point(corner, one), pointOf(lattice, corner)) > 1e-9);
    for (const to of targets) {
      // A side or a corner at a gap shows twice, and then its middle is no measure.
      const twice = [...around(lattice, to), ...around(lattice, start)].some(shownTwice);
      for (const place of placesAt(field, start)) {
        const [moved] = stepped(fields, [mark("symbol", place)], start, to) ?? [];
        expect(moved, `${place} to ${to}`).toBeDefined();
        const next = placesOf(moved!)[0]!;
        expect(readPlace(next)!.kind).toBe(readPlace(place)!.kind);
        if (!twice || !/\/[evh]:/.test(place)) close(subtract(pointOf(lattice, next), centreOf(lattice, to)), subtract(pointOf(lattice, place), centreOf(lattice, start)));
      }
    }
  });

  it("goes back to where it was", () => {
    const marks = [...placesAt(field, start).map((place) => mark("symbol", place)), line([start, lattice.corners(start)[0]!]), area(start)];
    for (const to of alike(field, start)) expect(stepped(fields, stepped(fields, marks, start, to)!, to, start)).toEqual(marks);
  });

  it("takes the nearest step that works for all of it", () => {
    const marks = [mark("fill", start), mark("border", sidesOf(lattice, start)[0]!)];
    const free = [...field.cells].filter((one) => stepped(fields, marks, start, one));
    for (const cell of field.cells) {
      const at = toSheet(field, centreOf(lattice, cell));
      const { to, marks: moved } = movedTo(fields, marks, start, at);
      expect(stepped(fields, marks, start, to)).toEqual(moved);
      const least = Math.min(...free.map((one) => distance(toSheet(field, centreOf(lattice, one)), at)));
      expect(distance(toSheet(field, centreOf(lattice, to)), at)).toBeLessThanOrEqual(least + 1e-6);
    }
  });
});

describe("a selection on more than one grid", () => {
  const design = newDesign({ kind: "square", columns: 5, rows: 4 }, LOOK, { sides: [{ axis: "y", end: "start" }], slots: 3 });
  const [own] = [...design.grids.values()];
  const document = new DesignDocument({ ...design, grids: new Map([...design.grids, ["g2", { ...own!, at: [8, 0] } as typeof own & object], ["g3", { ...own!, at: [20, 0], unit: 0.5 } as typeof own & object]]) });
  const { fields } = document;

  it("takes the step that goes as far on the sheet", () => {
    const marks = [mark("fill", "g1/f:1,1"), mark("text", "g1.top/f:1;0"), mark("fill", "g2/f:1,1"), mark("fill", "g3/f:1,1"), mark("symbol", "@3,3")];
    const moved = stepped(fields, marks, "g1/f:1,1", "g1/f:3,1")!;
    expect(moved.flatMap(placesOf)).toEqual(["g1/f:3,1", "g1.top/f:3;0", "g2/f:3,1", "g3/f:5,1", "@5,3"]);
  });

  it("stays where one of its marks has nowhere to go", () => {
    // The clues have no slot further down, and half a cell of the first grid is no step of the others.
    expect(stepped(fields, [mark("fill", "g1/f:1,1"), mark("text", "g1.top/f:1;0")], "g1/f:1,1", "g1/f:1,2")).toBeNull();
    expect(stepped(fields, [mark("fill", "g3/f:1,1"), mark("fill", "g1/f:1,1")], "g3/f:1,1", "g3/f:2,1")).toBeNull();
    const { to } = movedTo(fields, [mark("fill", "g1/f:1,1"), mark("text", "g1.top/f:1;0")], "g1/f:1,1", toSheet(fields.get("g1")!, [3.5, 3.4]));
    expect(to).toBe("g1/f:3,1");
  });

  it("goes to another grid of the same kind, and what lies in one cell to a clue slot", () => {
    const pair = [mark("fill", "g1/f:1,1"), mark("border", sidesOf(fields.get("g1")!.lattice, "g1/f:1,1")[1]!)];
    const there = movedTo(fields, pair, "g1/f:1,1", toSheet(fields.get("g2")!, [2.4, 2.6]));
    expect(there.to).toBe("g2/f:2,2");
    expect(there.marks.map(({ key }) => key)).toEqual(["fill|g2/f:2,2", "border|g2/e:3,2,W"]);
    const slot = toSheet(fields.get("g1.top")!, centreOf(fields.get("g1.top")!.lattice, "g1.top/f:2;1"));
    expect(movedTo(fields, [pair[0]!, mark("text", "g1/f:1,1#2")], "g1/f:1,1", slot).marks.flatMap(placesOf)).toEqual(["g1.top/f:2;1", "g1.top/f:2;1#2"]);
    // A side of a grid is none of a clue block, so the pair stays on the grid, as near as it can.
    expect(movedTo(fields, pair, "g1/f:1,1", slot).to).toBe("g1/f:2,-2");
  });
});

describe("moving without snapping", () => {
  const document = new DesignDocument(newDesign({ kind: "square", columns: 5, rows: 4 }, LOOK, { sides: [], slots: 1 }));
  const { fields } = document;

  it("takes texts, symbols and lines off the grid, in the size they have on the sheet", () => {
    const text = { key: "text|g1/f:1,1~2", mark: { look: { size: 0.6 }, text: "5" } as Mark };
    const marks = [text, line(["g1/f:0,0", "g1/v:1,1"])];
    const moved = slid(fields, marks, [0.25, 0.5], () => 7)!;
    expect(moved.map(({ key }) => key)).toEqual(["text|#7", "line|#1"]);
    expect(moved.flatMap(placesOf)).toEqual(["@1.75,2", "@0.75,1", "@1.25,1.5"]);
    expect(allFree(moved)).toBe(true);
    expect(slid(fields, moved, [1, 0], () => 9)!.map(({ key }) => key)).toEqual(["text|#7", "line|#1"]);
  });

  it("is not for marks that are made of cells and sides", () => {
    for (const fixed of [mark("fill", "g1/f:1,1"), mark("border", "g1/e:1,1,W"), area("g1/f:1,1"), { key: "text|g1/f:1,1", mark: { look: {}, text: "" } as Mark }]) {
      expect(slid(fields, [mark("symbol", "g1/f:2,2"), fixed], [1, 1], () => 7)).toBeNull();
    }
  });
});
