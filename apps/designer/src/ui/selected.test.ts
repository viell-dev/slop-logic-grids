import { describe, expect, it } from "vitest";
import type { Key, Mark } from "../document/design";
import { DesignDocument } from "../document/document";
import { newDesign } from "../document/newDesign";
import { toolsets } from "../tools/readyMade";
import { Selecting } from "../tools/select";
import { nextMark } from "./sample";
import { hereOf, selectedOf } from "./selected";

const text = (words: string, ink = "auto") => ({ look: { ink, size: 0.6, weight: 400, face: "sans" }, text: words }) as Mark;
const MARKS: Record<Key, Mark> = {
  "fill|g1/f:1,1": { look: { paint: "#1a2030" } },
  "area|#1": { look: { outline: "dashes", ink: "#c8452f", width: 0.04 }, cells: ["g1/f:1,1", "g1/f:2,1"] },
  "line|#2": { look: { ink: "#cdc6b8", width: 0.3, dash: "solid", ends: ["bulb", "none"] }, runs: [["g1/f:1,1", "g1/f:2,1", "g1/f:3,1"]] } as Mark,
  "line|#3": { look: { ink: "#1a2030", width: 0.1, dash: "dashed", ends: ["none", "none"] }, runs: [["g1/v:1,1", "g1/f:1,1"]] } as Mark,
  "symbol|g1/f:1,1": { look: { shape: "dot", ink: "#1a2030", size: 0.3 } } as Mark,
  "border|g1/r:1,1,0": { look: { ink: "#1a2030", width: 0.08, dash: "solid" } } as Mark,
  "text|g1/f:1,1": text("5"),
  "text|g1/f:3,3": text("A title"),
};

function sheet() {
  const document = new DesignDocument(newDesign({ kind: "square", columns: 5, rows: 5 }));
  document.edit((draft) => { for (const [key, mark] of Object.entries(MARKS)) draft.set("start", key, mark); });
  const selecting = new Selecting(document);
  const click = (x: number, y: number, held = {}) => selecting.press([x, y], 0.07, { shift: false, alt: false, ...held }).release();
  return { document, selecting, click, here: () => hereOf(document, "start", selecting, toolsets([])), selected: () => selectedOf(document, "start", selecting, selecting.settings) };
}

describe("the list of what is there", () => {
  it("names every mark on a cell, the top one first, with what it says or how far it goes", () => {
    const { click, here } = sheet();
    expect(here()).toBeNull();
    click(1.5, 1.5);
    expect(here()!.where).toBe("row 2 · column 2");
    const words = here()!.marks.map(({ words: one }) => one);
    expect(words).toHaveLength(7);
    expect(words).toEqual(expect.arrayContaining(["Text “5”", "Line · 3 cells", "Line · 2 stops", "Area · 2 cells", "Symbol · dot", "Border · black", "Fill · black"]));
    expect([words[0], words.at(-1)]).toEqual(["Text “5”", "Fill · black"]);
    expect(here()!.marks.filter(({ chosen }) => chosen).map(({ words: one }) => one)).toEqual(["Text “5”"]);
  });

  it("gives the name of the ready-made tool that draws a mark, or else its look", () => {
    const { document, click, here } = sheet();
    const cage = toolsets([]).flatMap(({ tools }) => tools).find(({ name }) => name === "Cage")!;
    document.edit((draft) => draft.set("start", "area|#1", { ...MARKS["area|#1"]!, look: nextMark(cage).look } as Mark));
    click(1.5, 1.5);
    const looks = new Map(here()!.marks.map(({ words, look }) => [words, look]));
    expect(looks.get("Area · 2 cells")).toBe("Cage");
    expect(looks.get("Line · 2 stops")).toBe("dashed black line");
  });

  it("is empty where nothing is, and says nothing about a place beside the grid", () => {
    const { click, here } = sheet();
    click(4.5, 0.5);
    expect(here()).toEqual({ where: "row 1 · column 5", marks: [] });
    click(-2.5, 0.5);
    expect(here()).toEqual({ where: "", marks: [] });
  });
});

describe("what is selected, in words", () => {
  it("is nothing, one mark with its words, some of a kind, or several kinds", () => {
    const { selecting, click, selected } = sheet();
    expect(selected()).toBeNull();
    click(3.5, 3.5);
    expect(selected()).toMatchObject({ words: "1 text", kinds: [], text: "A title", using: { tool: "text" } });
    click(1.5, 1.5, { shift: true });
    expect(selected()).toMatchObject({ words: "2 texts", kinds: [] });
    selecting.all();
    expect(selected()).toMatchObject({ words: "8 marks", using: null });
    expect(selected()!.kinds.map(({ words }) => words).sort()).toEqual(["1 area", "1 border", "1 fill", "1 symbol", "2 lines", "2 texts"]);
  });
});
