/** Clue blocks in the Grid tool: the tabs and grips, what a drag on one does, and what the panel sets. */
import { describe, expect, it } from "vitest";
import { BARE, sideWords, TRAYS } from "../document/clueBlocks";
import type { ClueBlock, Grid, GridLook, Mark } from "../document/design";
import { DesignDocument } from "../document/document";
import { newDesign, type NewClues, type Size } from "../document/newDesign";
import { runsOf } from "../geometry/cells";
import type { Point } from "../geometry/names";
import { add, centreOf, scale } from "../geometry/shape";
import { addClues, changeClueLook, removeClues, setClues, type GridEdit } from "../ui/gridEdits";
import { clueGripsOf, cluesAt, TAB, tabCentre, type ClueGrip } from "./clues";
import { gridPanel, gridTool, gripAt, gripCentre, gripsOf, isTab, leftOutWords, printedOf } from "./grid";
import { NO_KEYS } from "./tool";

const PIXEL = 1 / 56;
const squares = (columns: number, rows: number): Size => ({ kind: "square", columns, rows });
const hexagon: Size = { kind: "triangle", side: 3 };
const make = (size: Size, clues?: NewClues, look?: GridLook) => new DesignDocument(newDesign(size, look, clues));
const main = (document: DesignDocument) => document.fields.get("g1")!;
const block = (document: DesignDocument, id: string) => document.grids.get(id) as ClueBlock | undefined;
const named = (document: DesignDocument, tabs: boolean) =>
  clueGripsOf(main(document)).filter((grip) => isTab(grip) === tabs).map((grip) => sideWords(main(document).grid.kind, grip)).sort();
const grip = (document: DesignDocument, name: string): ClueGrip =>
  clueGripsOf(main(document)).find((one) => sideWords(main(document).grid.kind, one) === name)!;

/** Drags a tab or a grip of clues outward by so many cells, one after another, with the tool as the sheet has it. */
function drag(document: DesignDocument, name: string, ...cells: number[]): void {
  const field = main(document);
  const { out } = grip(document, name);
  const from = gripCentre(grip(document, name), PIXEL);
  const draft = document.begin();
  const stroke = gridTool().start({ document, drawing: "start", field, pixel: PIXEL }, draft, from, NO_KEYS);
  for (const far of cells) stroke.move(add(from, scale(out, far)));
  draft.commit();
}
function cut(document: DesignDocument, ...cells: string[]): void {
  const { grid, lattice } = main(document);
  const left = printedOf(lattice, grid);
  for (const cell of cells) left.delete(`g1/${cell}`);
  document.edit((draft) => draft.set("grids", "g1", { ...(document.grids.get("g1") as Grid), cells: runsOf(lattice, left) }));
}
const write = (document: DesignDocument, ...cells: string[]) =>
  document.edit((draft) => cells.forEach((cell) => draft.set("start", `fill|${cell}`, { look: { paint: "#22335c" } } as Mark)));

describe("The tabs for clues", () => {
  it("stand on every side where lines end, four on squares and six on triangles", () => {
    expect(named(make(squares(4, 3)), true)).toEqual(["Columns, bottom", "Columns, top", "Rows, left", "Rows, right"]);
    expect(named(make(hexagon), true)).toEqual([
      "/ strips, lower left", "/ strips, upper right", "Rows, left", "Rows, right", "\\ strips, lower right", "\\ strips, upper left",
    ]);
  });

  it("are not offered where the lines of another direction have their clues already", () => {
    const clues: NewClues = { sides: [{ axis: "r", end: "start" }], slots: 1 };
    const document = make(hexagon, clues);
    expect(named(document, true)).toEqual(["/ strips, upper right", "Rows, right", "\\ strips, lower right"]);
    expect(named(document, false)).toEqual(["Rows, left"]);
    document.edit((draft) => draft.set("grids", "g1.left", undefined));
    expect(named(document, true)).toHaveLength(6);
  });

  it.each([["squares", squares(4, 3)], ["triangles", hexagon]] as const)("are found under the pointer on %s, and stand clear of each other and of the grips", (_, size) => {
    const field = main(make(size));
    const tabs = gripsOf(field).filter(isTab);
    for (const tab of tabs) {
      const centre = tabCentre(tab, PIXEL);
      expect(gripAt(field, centre, PIXEL)).toBe(tab);
      for (const other of gripsOf(field).filter((one) => one !== tab)) {
        const [x, y] = gripCentre(other, PIXEL);
        const apart = Math.max(Math.abs(x - centre[0]) / TAB.width, Math.abs(y - centre[1]) / TAB.height) / PIXEL;
        expect(apart, `${tab.axis} ${tab.end} and ${other.kind} ${other.axis}`).toBeGreaterThan(isTab(other) ? 1 : 0.5);
      }
    }
  });

  it("give way to a label with the lines that have no room for clues", () => {
    // A notch in the top of the grid, where the first row would have its clues as well.
    const document = make(squares(5, 3), { sides: [{ axis: "y", end: "start" }, { axis: "x", end: "start" }], slots: 1 });
    expect(leftOutWords(main(document), "g1.left")).toBe("");
    cut(document, "f:0,0");
    // The stack of the first column now stands in the notch, where the one of the first row would lie on it.
    expect(leftOutWords(main(document), "g1.left")).toBe("No room at row 1");
    expect(gridPanel(main(document)).clues.map(({ leftOut }) => leftOut)).toEqual(["", "No room at row 1"]);
    expect(main(document).blocks[1]!.lattice.corners("g1.left/f:0;0")).toEqual([]);
  });
});

describe("Grid on a clue slot", () => {
  const top: NewClues = { sides: [{ axis: "y", end: "start" }], slots: 2 };
  const stroke = (document: DesignDocument, ...points: Point[]) => {
    const draft = document.begin();
    const going = gridTool().start({ document, drawing: "start", field: main(document), pixel: PIXEL }, draft, points[0]!, NO_KEYS);
    points.slice(1).forEach((point) => going.move(point));
    draft.commit();
  };

  it("prints no cell under the clues, and is told which block it is", () => {
    const document = make(squares(4, 3), top);
    const at: Point = [1.5, -1.5];
    expect(cluesAt(main(document), at)?.slot).toBe("g1.top/f:1;1");
    expect(gridTool().aim({ document, drawing: "start", field: main(document) }, at, NO_KEYS)).toBeNull();
    stroke(document, at, [2.5, -0.5]);
    expect(document.canUndo).toBe(false);
    // Beside them a cell is printed as ever.
    expect(cluesAt(main(document), [-0.5, 0.5])).toBeNull();
    stroke(document, [-0.5, 0.5]);
    expect(main(document).cells.has("g1/f:-1,0")).toBe(true);
  });

  it("brings back a cell that was cut out between the lines, though clues stand there now", () => {
    const document = make(squares(4, 3), top);
    cut(document, "f:0,0");
    expect(main(document).blocks[0]!.lattice.cellAt([0.5, 0.5])).toBe("g1.top/f:0;0");
    // The drag goes on over the clues above, and prints nothing there.
    stroke(document, [0.5, 0.5], [0.5, -0.5]);
    expect(main(document).cells.size).toBe(12);
  });

  it("knows short slots that miss the middle of a cell", () => {
    const document = make(hexagon, { sides: [{ axis: "r", end: "start" }, { axis: "s", end: "start" }], slots: 1 });
    for (const { id } of main(document).blocks) document.edit((draft) => draft.set("grids", id, { ...block(document, id)!, slot: 0.5 }));
    const { lattice, cells, blocks } = main(document);
    for (const field of blocks) {
      for (const [low, high] of field.clues!.rims) {
        const cell = lattice.cellAt(add(scale(add(low, high), 0.5), scale(field.clues!.outward, 0.05)))!;
        if (!cells.has(cell)) expect(cluesAt(main(document), centreOf(lattice, cell))).not.toBeNull();
      }
    }
  });
});

describe("A drag on a tab", () => {
  it("gives every line a slot at the press, and one more for every cell it goes out", () => {
    const document = make(squares(4, 3));
    drag(document, "Columns, top");
    expect(block(document, "g1.top")).toEqual({
      kind: "clues", name: "Columns, top", of: "g1", axis: "y", end: "start", depth: 1, slot: 1, gap: 0.12, shifts: true, look: BARE,
    });
    document.undo();
    expect([...document.grids.keys()]).toEqual(["g1"]);
    drag(document, "Columns, top", 0.4, 1.6);
    expect(block(document, "g1.top")?.depth).toBe(3);
    document.undo();
    expect([...document.grids.keys()]).toEqual(["g1"]);
  });

  it("leaves nothing to undo when it goes back in", () => {
    const document = make(squares(4, 3));
    drag(document, "Rows, right", 2, -1);
    expect(block(document, "g1.right")).toBeUndefined();
    expect(document.canUndo).toBe(false);
  });

  it("gives a block the look of the others, and trays on paper", () => {
    const paper = make(squares(4, 3), undefined, { dots: false, lines: "dotted", frame: "heavy", paper: "#f4efe3" });
    drag(paper, "Rows, left");
    expect(block(paper, "g1.left")?.look).toEqual(TRAYS);
    changeClueLook({ lines: "dotted", frame: "heavy", paper: undefined })(paper, main(paper));
    drag(paper, "Columns, top");
    expect(block(paper, "g1.top")?.look).toEqual({ lines: "dotted", frame: "heavy" });
  });
});

describe("A drag on the grip of a clue block", () => {
  const top: NewClues = { sides: [{ axis: "y", end: "start" }], slots: 2 };

  it("adds slots and takes them away, down to the outermost in use", () => {
    const document = make(squares(4, 3), top);
    write(document, "g1.top/f:2;1");
    drag(document, "Columns, top", 2);
    expect(block(document, "g1.top")?.depth).toBe(4);
    drag(document, "Columns, top", -4);
    expect(block(document, "g1.top")?.depth).toBe(2);
    expect([...document.marks("start").keys()]).toEqual(["fill|g1.top/f:2;1"]);
  });

  it("counts long slots by their length", () => {
    const document = make(squares(4, 3), top);
    setClues("g1.top", { slot: 2 })(document, main(document));
    drag(document, "Columns, top", 1.8);
    expect(block(document, "g1.top")?.depth).toBe(3);
  });

  it("takes an empty block away when it is pushed all the way in, and not on a click", () => {
    const document = make(squares(4, 3), top);
    drag(document, "Columns, top");
    expect(block(document, "g1.top")?.depth).toBe(2);
    expect(document.canUndo).toBe(false);
    drag(document, "Columns, top", -2);
    expect(block(document, "g1.top")).toBeUndefined();
  });
});

describe("The Clue blocks part of the panel", () => {
  const of = (document: DesignDocument, edit: GridEdit) => edit(document, main(document));

  it("lists the blocks and the sides without one", () => {
    const document = make(squares(4, 3));
    expect(of(document, addClues({ axis: "y", end: "start" }))).toBe("Clues for columns, top");
    expect(gridPanel(main(document)).clues).toEqual([{ id: "g1.top", name: "Columns, top", depth: 1, slot: 1, gap: 0.12, shifts: true, leftOut: "" }]);
    expect(gridPanel(main(document)).free.map(({ name }) => name)).toEqual(["Rows, left", "Rows, right", "Columns, bottom"]);
  });

  it("sets the slots, their length and the gap, within limits and in steps", () => {
    const document = make(squares(4, 3), { sides: [{ axis: "y", end: "start" }], slots: 1 });
    expect(of(document, setClues("g1.top", { depth: 4 }))).toBe("4 slots");
    expect(of(document, setClues("g1.top", { slot: 2.34 }))).toBe("Slots of 2.3 cells");
    expect(of(document, setClues("g1.top", { gap: 0.33 }))).toBe("Gap to the grid 0.35 cell");
    expect(block(document, "g1.top")).toMatchObject({ depth: 4, slot: 2.3, gap: 0.35 });
    write(document, "g1.top/f:0;2");
    expect(of(document, setClues("g1.top", { depth: 1 }))).toBe("Slot 3 is in use");
    expect(block(document, "g1.top")?.depth).toBe(3);
    of(document, setClues("g1.top", { slot: 99 }));
    of(document, setClues("g1.top", { gap: -1 }));
    of(document, setClues("g1.top", { depth: 1000 }));
    expect(block(document, "g1.top")).toMatchObject({ depth: 100, slot: 10, gap: 0 });
    of(document, setClues("g1.top", { slot: NaN }));
    expect(block(document, "g1.top")?.slot).toBe(10);
  });

  it("takes a block away with its marks and says how many", () => {
    const document = make(squares(4, 3), { sides: [{ axis: "y", end: "start" }, { axis: "x", end: "start" }], slots: 1 });
    write(document, "g1.top/f:0;0", "g1.top/f:1;0", "g1/f:1,1");
    expect(of(document, removeClues("g1.top"))).toBe("Columns, top taken away, with 2 marks. Undo brings them back");
    expect([...document.marks("start").keys()]).toEqual(["fill|g1/f:1,1"]);
    expect(of(document, removeClues("g1.left"))).toBe("Rows, left taken away");
    document.undo();
    document.undo();
    expect(document.marks("start").size).toBe(3);
    expect([...document.grids.keys()]).toEqual(["g1", "g1.top", "g1.left"]);
  });
});

describe("New", () => {
  it("begins with the clue blocks that were asked for", () => {
    const document = make(hexagon, { sides: [{ axis: "r", end: "start" }, { axis: "s", end: "end" }, { axis: "q", end: "end" }], slots: 3 });
    expect([...document.grids.keys()]).toEqual(["g1", "g1.left", "g1.upper-right", "g1.lower-right"]);
    expect(main(document).blocks.map(({ clues }) => [clues!.lines.length, clues!.leftOut.length])).toEqual([[6, 0], [6, 0], [6, 0]]);
  });
});

