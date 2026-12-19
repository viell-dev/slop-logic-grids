import { describe, expect, it } from "vitest";
import { BOXES } from "../testing/kinds";
import { removeGrid, sizeCells, placeGrid, renameGrid } from "../ui/gridEdits";
import type { ClueBlock, Grid, GridLook, LineMark, Mark } from "./design";
import { DesignDocument } from "./document";
import { newDesign, type NewClues, type Size } from "./newDesign";
import { besideOf, boundsOn, cornerOf, gridBeside, snapped } from "./placing";
import { readDesign } from "./readFile";
import { writeDesign } from "./writeFile";

const LOOK: GridLook = { dots: false, lines: "solid", frame: "heavy", paper: "#f4efe3" };
const LEFT: NewClues = { sides: [{ axis: "x", end: "start" }], slots: 3 };
const NONE: NewClues = { sides: [], slots: 1 };
const SQUARES: Size = { kind: "square", columns: 5, rows: 4 };
const TRIANGLES: Size = { kind: "triangle", side: 2 };

const start = (size: Size = SQUARES, clues = NONE) => new DesignDocument(newDesign(size, LOOK, clues));
function add(document: DesignDocument, size: Size, unit = 1, clues = NONE): string {
  const { id, entries } = gridBeside(document, document.fields.get("g1")!, size, unit, clues);
  document.edit((draft) => { for (const [name, entry] of entries) draft.set("grids", name, entry); });
  return id;
}
const beside = (document: DesignDocument, id: string) => besideOf(document.fields.get("g1")!, cornerOf(document.fields.get(id)!));

describe("a new grid beside the others", () => {
  it("lies to the right of everything, level with the first, and its own clues have room too", () => {
    const document = start();
    expect(add(document, SQUARES)).toBe("g2");
    expect(beside(document, "g2")).toEqual({ right: 8, down: 0 });
    expect(add(document, SQUARES, 0.5, LEFT)).toBe("g3");
    // Beyond the second grid: 13 cells, 3 of room, and 3 slots of half a cell with a small gap, up to the next half cell.
    expect(beside(document, "g3")).toEqual({ right: 18, down: 0 });
    const [second, third] = ["g2", "g3"].map((id) => document.fields.get(id)!);
    expect(boundsOn([third!, ...third!.blocks])!.left - boundsOn([second!])!.right).toBeGreaterThanOrEqual(3);
  });

  it.each([[SQUARES, TRIANGLES], [TRIANGLES, SQUARES], [TRIANGLES, TRIANGLES]])("is level with the first, also where the kinds differ", (first, second) => {
    const document = start(first);
    add(document, second, 1.5);
    const { right, down } = beside(document, "g2");
    expect(down).toBe(0);
    expect(right * 2).toBe(Math.round(right * 2));
  });

  it("looks like the grid that was shaped, down to the look of its clues, and has a name and a file of its own", () => {
    const document = start(SQUARES, { sides: [{ axis: "y", end: "start" }], slots: 1 });
    const top = document.grids.get("g1.top") as ClueBlock;
    document.edit((draft) => draft.set("grids", "g1.top", { ...top, look: BOXES }));
    add(document, TRIANGLES, 2, { sides: [{ axis: "r", end: "start" }], slots: 2 });
    expect(document.grids.get("g2")).toMatchObject({ name: "Grid 2", unit: 2, look: LOOK });
    expect(document.grids.get("g2.left")).toMatchObject({ of: "g2", depth: 2, look: BOXES });
    const again = readDesign(writeDesign(document.toDesign()));
    expect([...again.grids]).toEqual([...document.grids]);
  });

  it("takes the next free number after one was removed", () => {
    const document = start();
    for (let i = 0; i < 2; i++) add(document, SQUARES);
    removeGrid()(document, document.fields.get("g2")!);
    expect(add(document, SQUARES)).toBe("g2");
    expect([...document.grids.keys()].sort()).toEqual(["g1", "g2", "g3"]);
  });
});

describe("the panel of a grid", () => {
  it("sizes the cells and keeps the upper left corner where it is", () => {
    const document = start();
    add(document, TRIANGLES);
    const before = cornerOf(document.fields.get("g2")!);
    expect(sizeCells(1.52)(document, document.fields.get("g2")!)).toBe("Cells of 1.50");
    expect(document.fields.get("g2")!.unit).toBe(1.5);
    cornerOf(document.fields.get("g2")!).forEach((value, i) => expect(value).toBeCloseTo(before[i]!, 3));
    sizeCells(100)(document, document.fields.get("g2")!);
    expect(document.fields.get("g2")!.unit).toBe(4);
    const { revision } = document;
    sizeCells(Number.NaN)(document, document.fields.get("g2")!);
    expect(document.revision).toBe(revision);
  });

  it("places a grid beside the first one, and the first one beside the second", () => {
    const document = start();
    add(document, SQUARES, 0.5);
    expect(placeGrid({ down: -1.5 })(document, document.fields.get("g2")!)).toBe("8 to the right and 1.5 up from Main grid");
    expect(beside(document, "g2")).toEqual({ right: 8, down: -1.5 });
    placeGrid({ right: 0 })(document, document.fields.get("g1")!);
    expect(cornerOf(document.fields.get("g1")!)[0]).toBe(cornerOf(document.fields.get("g2")!)[0]);
  });

  it("names a grid, and keeps the name it has without a new one", () => {
    const document = start();
    renameGrid("  Left half ")(document, document.fields.get("g1")!);
    expect((document.grids.get("g1") as Grid).name).toBe("Left half");
    renameGrid("  ")(document, document.fields.get("g1")!);
    expect((document.grids.get("g1") as Grid).name).toBe("Left half");
  });

  it("removes a grid with its clues and all that touches it, and one undo brings everything back", () => {
    const document = start();
    add(document, SQUARES, 1, LEFT);
    const line: LineMark = { look: { ink: "auto", width: 0.1, dash: "solid", ends: ["none", "none"] }, runs: [["g1/f:0,0", "g2/f:0,0"]] };
    const fill = { look: { paint: "#22335c" } } as Mark;
    document.edit((draft) => {
      draft.set("start", "line|#1", line);
      for (const cell of ["g1/f:0,0", "g2/f:0,0", "g2.left/f:0;1"]) draft.set("start", `fill|${cell}`, fill);
    });
    const before = document.toDesign();
    expect(removeGrid()(document, document.fields.get("g2")!)).toBe("Grid 2 taken away, with 3 marks. Undo brings them back");
    expect([...document.grids.keys()]).toEqual(["g1"]);
    expect([...document.marks("start").keys()]).toEqual(["fill|g1/f:0,0"]);
    document.undo();
    const after = document.toDesign();
    expect([...after.grids]).toEqual([...before.grids]);
    expect([...after.start].sort()).toEqual([...before.start].sort());
  });

  it("keeps the last grid", () => {
    const document = start();
    removeGrid()(document, document.fields.get("g1")!);
    expect([...document.grids.keys()]).toEqual(["g1"]);
  });
});

it("snaps to half cells", () => {
  expect(snapped({ right: 1.26, down: -0.2 })).toEqual({ right: 1.5, down: 0 });
});
