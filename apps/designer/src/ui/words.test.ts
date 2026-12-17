import { describe, expect, it } from "vitest";
import { DesignDocument } from "../document/document";
import { newDesign } from "../document/newDesign";
import { fileName } from "./files";
import { cellWords, contentWords, paintWords } from "./words";

describe("where the pointer is, in words", () => {
  it("counts rows and columns from the first printed ones", () => {
    const [field] = new DesignDocument(newDesign({ kind: "square", columns: 4, rows: 4 })).fields.list;
    expect(cellWords(field!, field!.lattice.cell(2, 0))).toBe("row 3 · column 1");
    expect(cellWords(field!, field!.lattice.cell(2, 9))).toBe("beside the grid");
  });

  it("names the three directions of triangles", () => {
    const [field] = new DesignDocument(newDesign({ kind: "triangle", side: 2 })).fields.list;
    expect(cellWords(field!, field!.lattice.cell(1, 3))).toMatch(/^row 2 · \\ strip \d · \/ strip \d$/);
  });

  it("counts the slots of a clue block from the grid outward", () => {
    const design = newDesign({ kind: "square", columns: 4, rows: 4 });
    design.grids.set("c1", {
      kind: "clues", name: "Top", of: "g1", axis: "y", end: "start", depth: 2, slot: 1, gap: 0, together: true, look: { boxes: "none" },
    });
    const block = new DesignDocument(design).fields.get("c1")!;
    expect(cellWords(block, block.lattice.cell(2, 0))).toBe("column 3 · clue 1 from the grid");
  });
});

it("says what is in a cell", () => {
  const document = new DesignDocument(newDesign({ kind: "square", columns: 2, rows: 2 }));
  const [field] = document.fields.list;
  const cell = field!.lattice.cell(0, 0);
  expect(contentWords(document, "start", field!, cell)).toBe("empty");
  document.edit((draft) => draft.set("start", `fill|${cell}`, { look: { paint: "#2f9c95" } }));
  expect(contentWords(document, "start", field!, cell)).toBe("teal");
  expect(paintWords({ split: ["#1a2030", "#123456"] })).toBe("black and #123456");
  expect(paintWords({ pattern: "hatch", ink: "#c8452f" })).toBe("red pattern");
});

it("makes a file name of any title", () => {
  expect(fileName("")).toBe("Untitled puzzle.json");
  expect(fileName("  Was: ist/das? ")).toBe("Was ist das.json");
  expect(fileName("..")).toBe("Untitled puzzle.json");
  expect(fileName("数独 №1")).toBe("数独 №1.json");
});
