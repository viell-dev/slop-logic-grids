/** Several grids lie on the one board of the engine without touching each other or sharing a line. */
import { describe, expect, it } from "vitest";
import { Fields } from "../geometry/fields";
import { newDesign, type Size } from "../document/newDesign";
import { sidesOf } from "../geometry/shape";
import { Plane } from "./plane";

/** The second of them would meet itself at a corner if the next grid only had lines of its own. */
const sizes: Size[] = [{ kind: "square", columns: 5, rows: 3 }, { kind: "square", columns: 4, rows: 2 }, { kind: "triangle", side: 3 }];

describe.each(sizes)("Grids of a $kind", (size) => {
  const [entry] = newDesign(size).grids.values();
  const grids = new Fields(new Map(["g1", "g2", "g7"].map((id) => [id, entry!]))).list;
  const plane = new Plane(grids);

  it("gives every cell, side and corner a name of its own, and finds them again", () => {
    const places = grids.flatMap(({ cells, lattice }) =>
      [...new Set([...cells].flatMap((cell) => [cell, ...sidesOf(lattice, cell), ...lattice.corners(cell)]))]);
    const names = places.map((place) => plane.name(place));
    expect(new Set(names).size).toBe(places.length);
    expect(names.map((name) => plane.place(name))).toEqual(places);
    // The first grid keeps its names, so that a puzzle of one grid reads as before.
    expect(names[0]).toBe(places[0]!.slice("g1/".length));
  });

  it("puts no line of cells through two of them", () => {
    for (const axis of grids[0]!.lattice.axes) {
      const found = [];
      for (let nth = 1; plane.line(axis, nth).length; nth++) found.push(plane.line(axis, nth));
      expect(found.flat()).toHaveLength(3 * grids[0]!.cells.size);
      for (const line of found) expect(new Set(line.map((cell) => cell.split("/")[0])).size).toBe(1);
    }
  });
});
