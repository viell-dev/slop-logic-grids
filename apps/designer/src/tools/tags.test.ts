import { describe, expect, it } from "vitest";
import type { Grid, LineMark } from "../document/design";
import { DesignDocument } from "../document/document";
import { newDesign } from "../document/newDesign";
import { besideOf, boundsOn, cornerOf, gridBeside, gridsOf } from "../document/placing";
import type { Field } from "../geometry/fields";
import type { Point } from "../geometry/names";
import { UNIT } from "../sheet/units";
import { samples } from "../testing/kinds";
import { gripBounds, gripsOf } from "./grid";
import { MoveStroke, onTag, TAG, tagOf } from "./tags";

const PIXEL = 1 / UNIT;

/** A design with a second grid, which has cells of another size. */
function two(kind: "square" | "triangle" = "square", unit = 1.5): { document: DesignDocument; first: Field; second: Field } {
  const size = kind === "square" ? { kind, columns: 4, rows: 4 } as const : { kind, side: 2 } as const;
  const document = new DesignDocument(newDesign(size));
  const { entries } = gridBeside(document, document.fields.get("g1")!, size, unit, { sides: [], slots: 1 });
  document.edit((draft) => { for (const [id, grid] of entries) draft.set("grids", id, grid); });
  return { document, first: document.fields.get("g1")!, second: document.fields.get("g2")! };
}

/** Drags the name of a grid by so many sheet units, and gives where it went on the way. */
function drag(document: DesignDocument, id: string, ways: readonly Point[], alt = false): string[] {
  const field = document.fields.get(id)!;
  const draft = document.begin();
  const stroke = new MoveStroke(draft, { document, drawing: "start", field, pixel: PIXEL }, [0, 0]);
  const went = ways.map(([x, y]) => {
    stroke.move([x / field.unit, y / field.unit], false, alt);
    return `${stroke.place.right} ${stroke.place.down}`;
  });
  draft.commit();
  return went;
}

describe("the name tag of a grid", () => {
  const grids = samples().flatMap(({ name, document }) => gridsOf(document).map((field) => [name, field] as const));

  it.each(grids)("stands clear of the cells, the clues and every grip and tab (%s)", (_, field) => {
    // As large as on a sheet of full size, whatever the size of the cells.
    const pixel = PIXEL / field.unit;
    const { left, top, width, height } = tagOf(field, pixel);
    const points = gripsOf(field).flatMap((grip) => gripBounds(grip, pixel));
    expect(points.filter(([x, y]) => x > left && x < left + width && y > top && y < top + height)).toEqual([]);
    const all = boundsOn([{ ...field, at: [0, 0], unit: 1 }, ...field.blocks.map((block) => ({ ...block, at: [0, 0] as const, unit: 1 }))])!;
    expect(top + height).toBeLessThan(all.top);
    expect(onTag(field, [left + width / 2, top + height / 2], pixel)).toBe(true);
    expect(onTag(field, [left + width + 5 * pixel, top + height / 2], pixel)).toBe(false);
  });

  it("shortens a long name and keeps a short one", () => {
    const { first } = two();
    const named = (name: string) => tagOf({ ...first, grid: { ...first.grid, name } }, 1);
    expect(named("Grid 2").words).toBe("Grid 2");
    expect(named("The second of the three grids").words).toMatch(/^The sec.*…$/);
    expect(named("The second of the three grids").width).toBeLessThanOrEqual(TAG.most);
  });
});

describe.each(["square", "triangle"] as const)("moving a grid by its name (%s)", (kind) => {
  it("goes in steps of half a cell and half a row of the grid it is placed by, and anywhere with Alt", () => {
    const { document, first, second } = two(kind);
    const row = kind === "square" ? 1 : Math.sqrt(3) / 2;
    const { right } = besideOf(first, cornerOf(second));
    expect(drag(document, "g2", [[0.2, 0.2], [0.3, 0.8 * row], [-1.1, 1.1 * row]])).toEqual([`${right} 0`, `${right + 0.5} 1`, `${right - 1} 1`]);
    expect(besideOf(document.fields.get("g1")!, cornerOf(document.fields.get("g2")!))).toEqual({ right: right - 1, down: 1 });
    expect(drag(document, "g2", [[0.13, 0]], true)).toEqual([`${right - 0.87} 1`]);
    // A grid off the steps goes back onto them.
    expect(drag(document, "g2", [[0.01, 0]])).toEqual([`${right - 1} 1`]);
    for (let i = 0; i < 3; i++) document.undo();
    expect((document.grids.get("g2") as Grid).at).toEqual(second.grid.at);
  });

  it("leaves no step to undo when the grid is back where it was", () => {
    const { document } = two(kind);
    const { revision } = document;
    drag(document, "g2", [[3, 2], [0.1, 0.1]]);
    expect(document.revision).toBe(revision);
  });

  it("moves a single grid in steps from where it was", () => {
    const { document } = two(kind);
    document.edit((draft) => draft.set("grids", "g2", undefined));
    expect(drag(document, "g1", [[0.6, 0]])).toEqual(["0.5 0"]);
    expect((document.grids.get("g1") as Grid).at).toEqual([0.5, 0]);
  });
});

it("takes the end of a line along that lies on the grid", () => {
  const { document } = two();
  const line: LineMark = { look: { ink: "auto", width: 0.1, dash: "solid", ends: ["none", "arrow"] }, runs: [["g1/f:3,0", "g2/f:0,0"]] };
  document.edit((draft) => draft.set("start", "line|#1", line));
  drag(document, "g2", [[2, 3]]);
  expect(document.get("start", "line|#1")).toBe(line);
});
