import { describe, expect, it } from "vitest";
import { BARE } from "../document/clueBlocks";
import { DesignDocument } from "../document/document";
import { newDesign } from "../document/newDesign";
import { fileName } from "./files";
import { NUMBER_GRIDS } from "../tools/readyMade";
import type { Using } from "../tools/toolbox";
import { cellWords, contentWords, paintWords, placeWords, toolWords, whenWords } from "./words";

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
      kind: "clues", name: "Top", of: "g1", axis: "y", end: "start", depth: 2, slot: 1, gap: 0, shifts: true, look: BARE,
    });
    const block = new DesignDocument(design).fields.get("c1")!;
    expect(cellWords(block, block.lattice.cell(2, 0))).toBe("column 3 · clue 1 from the grid");
  });
});

it("names the stops of a trace and the pieces of a cut cell", () => {
  const [squares] = new DesignDocument(newDesign({ kind: "square", columns: 3, rows: 3 })).fields.list;
  const words = (place: string) => placeWords(squares!, `g1/${place}`, true);
  expect(words("f:1,0")).toBe("centre of row 1 · column 2");
  expect(words("v:0,0")).toBe("upper left corner of row 1 · column 1");
  expect(words("e:0,0,N")).toBe("top side of row 1 · column 1");
  expect(words("e:3,1,W")).toBe("right side of row 2 · column 3");
  expect(words("v:9,9")).toBe("beside the grid");
  expect(placeWords(squares!, "g1/p:1,1,0-3", false)).toBe("upper right piece of row 2 · column 2");
  expect(placeWords(squares!, "g1/p:1,1,2-2", false)).toBe("upper right piece of row 2 · column 2");
});

it("says what is on a side", () => {
  const document = new DesignDocument(newDesign({ kind: "square", columns: 2, rows: 2 }));
  const [field] = document.fields.list;
  const side = "g1/e:1,0,W";
  expect(contentWords(document, "start", field!, side, "border", true)).toBe("no border");
  const put = (dash: "solid" | "dashed" | "blank") =>
    document.edit((draft) => draft.set("start", `border|${side}`, { look: { ink: "#c8452f", width: 0.1, dash } }));
  put("solid");
  expect(contentWords(document, "start", field!, side, "border", true)).toBe("red border");
  put("dashed");
  expect(contentWords(document, "start", field!, side, "border", true)).toBe("dashed red border");
  put("blank");
  expect(contentWords(document, "start", field!, side, "border", true)).toBe("blank border");
});

it("says what is in a cell", () => {
  const document = new DesignDocument(newDesign({ kind: "square", columns: 2, rows: 2 }));
  const [field] = document.fields.list;
  const cell = field!.lattice.cell(0, 0);
  expect(contentWords(document, "start", field!, cell, "fill", false)).toBe("empty");
  document.edit((draft) => draft.set("start", `fill|${cell}`, { look: { paint: "#2f9c95" } }));
  expect(contentWords(document, "start", field!, cell, "fill", false)).toBe("teal");
  const clue = (text: string) => ({ look: { ink: "auto", size: 0.6, weight: 700, face: "sans", backing: "place", backingPaint: "#22335c" }, text }) as const;
  document.edit((draft) => draft.set("start", `text|${cell}`, clue("12")));
  expect(contentWords(document, "start", field!, cell, "fill", false)).toBe("navy with “12”");
  document.edit((draft) => draft.set("start", `text|${cell}`, clue("")));
  expect(contentWords(document, "start", field!, cell, "fill", false)).toBe("navy without a number");
  expect(paintWords({ split: ["#1a2030", "#123456"] })).toBe("black and #123456");
  expect(paintWords({ pattern: "hatch", ink: "#c8452f" })).toBe("red hatch");
});

it("names the symbols at a place", () => {
  const document = new DesignDocument(newDesign({ kind: "square", columns: 2, rows: 2 }));
  const [field] = document.fields.list;
  const side = "g1/e:1,0,W";
  expect(contentWords(document, "start", field!, side, "symbol", false)).toBe("no symbol");
  document.edit((draft) => {
    draft.set("start", `symbol|${side}`, { look: { shape: "dot", ink: "auto", size: 0.3 } });
    draft.set("start", `symbol|${side}~1`, { look: { shape: "chevron", ink: "auto", size: 0.3, open: true }, turn: 90 });
    draft.set("start", `symbol|${side}~2`, { look: { shape: { character: "A" }, ink: "auto", size: 0.3 } });
    draft.set("start", `border|${side}`, { look: { ink: "#c8452f", width: 0.1, dash: "solid" } });
  });
  expect(contentWords(document, "start", field!, side, "symbol", false)).toBe("dot and open chevron and “A”");
  expect(placeWords(field!, "@1.5,2.5", false)).toBe("off the grid");
});

it("names the lines through a stop, with their ends", () => {
  const document = new DesignDocument(newDesign({ kind: "square", columns: 3, rows: 2 }));
  const [field] = document.fields.list;
  const cell = "g1/f:1,0";
  expect(contentWords(document, "start", field!, cell, "line", true)).toBe("no line");
  document.edit((draft) => {
    draft.set("start", "line|#1", { look: { ink: "#c8452f", width: 0.1, dash: "dashed", ends: ["bulb", "none"] }, runs: [["g1/f:0,0", cell, "g1/f:2,0"]] });
    draft.set("start", "line|#2", { look: { ink: "auto", width: 0.1, dash: "solid", ends: ["arrow", "arrow"] }, runs: [[cell, "g1/f:1,1"]] });
    draft.set("start", "line|#3", { look: { ink: "auto", width: 0.1, dash: "solid", ends: ["none", "none"] }, runs: [["g1/f:0,1", "g1/f:1,1"]] });
    draft.set("start", "line|#4", { look: { ink: "auto", width: 0.1, dash: "solid", ends: ["ring", "arrow"] }, over: 2, runs: [["g1/f:2,1", "g1/f:1,1", "g1/f:0,0"]] });
  });
  expect(contentWords(document, "start", field!, cell, "line", true)).toBe("dashed red line with bulb and automatic line with arrow");
  expect(contentWords(document, "start", field!, "g1/f:1,1", "line", true)).toBe("automatic line with arrow and automatic line and automatic line with ring over 2 and arrow");
});

it("makes a file name of any title", () => {
  expect(fileName("")).toBe("Untitled puzzle.json");
  expect(fileName("  Was: ist/das? ")).toBe("Was ist das.json");
  expect(fileName("..")).toBe("Untitled puzzle.json");
  expect(fileName("数独 №1")).toBe("数独 №1.json");
});

it("says what a tool draws, for a name to begin with", () => {
  expect(NUMBER_GRIDS.tools.map((ready) => toolWords(ready))).toEqual([
    "Text", "Blue text", "Text", "Border", "Dashed cage", "Sand line with bulb", "Grey line with ring and arrow", "Open dot", "Dot", "Chevron", "Text in a ring", "Black cell",
  ]);
  const text = NUMBER_GRIDS.tools[0]!.settings as Extract<Using, { tool: "text" }>["settings"];
  expect(toolWords({ tool: "text", settings: { ...text, weight: 700, backing: "place", backingPaint: { split: ["#22335c", "#c8452f"] } } })).toBe("Bold text on navy and red");
  expect(toolWords({ tool: "text", settings: { ...text, ink: "#2f6fbf", runsOn: true } })).toBe("Long blue text");
  expect(toolWords({ tool: "fill", settings: { paint: { pattern: "hatch", ink: "#7a3e8f" } } })).toBe("#7a3e8f hatch cell");
  expect(toolWords({ tool: "border", settings: { ink: "#c8452f", width: 0.1, dash: "blank" } })).toBe("Blank border");
});

it("says when something was, the nearer the closer", () => {
  const at = (...time: [number, number, number, number, number]) => new Date(...time).getTime();
  const now = at(2026, 11, 20, 14, 30);
  expect(whenWords(now - 20_000, now)).toBe("just now");
  expect(whenWords(now - 60_000, now)).toBe("a minute ago");
  expect(whenWords(at(2026, 11, 20, 13, 31), now)).toBe("59 minutes ago");
  expect(whenWords(at(2026, 11, 20, 0, 5), now)).toBe("today, 00:05");
  expect(whenWords(at(2026, 11, 19, 23, 5), now)).toBe("yesterday, 23:05");
  expect(whenWords(at(2026, 11, 18, 23, 5), now)).toBe("18 December 2026");
  // A clock that was set back must not give a time that is to come.
  expect(whenWords(now + 3_600_000, now)).toBe("just now");
});
