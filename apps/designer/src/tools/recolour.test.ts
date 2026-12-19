import { describe, expect, it } from "vitest";
import type { Ink, Key, Mark, TextLook } from "../document/design";
import { DesignDocument } from "../document/document";
import { newDesign } from "../document/newDesign";
import { samples } from "../testing/kinds";
import { recolour, recoloured, usesOf } from "./recolour";
import { settingsOf } from "./settingsOf";

const RED = "#c8452f", TEAL = "#2f9c95", PLUM = "#7a3b69";
const words = (look: Partial<TextLook> = {}): Mark => ({ look: { ink: "auto", size: 0.5, weight: 400, face: "sans", ...look }, text: "3" });
const fill = (paint: object | Ink, over: object = {}): Mark => ({ look: { paint }, ...over }) as Mark;

/** A grid of 6 × 6 squares with clue blocks and these marks. */
function designed(start: Record<Key, Mark>, end: Record<Key, Mark> = {}): DesignDocument {
  const design = newDesign({ kind: "square", columns: 6, rows: 6 }, undefined, { sides: [{ axis: "y", end: "start" }], slots: 2 });
  for (const [key, mark] of Object.entries(start)) design.start.set(key, mark);
  for (const [key, mark] of Object.entries(end)) design.end.set(key, mark);
  return new DesignDocument(design);
}
const change = (document: DesignDocument, from: Ink, to: Ink) => {
  let uses;
  document.edit((draft) => { uses = recolour(document, draft, from, to); });
  return uses;
};

describe("a colour that is changed everywhere", () => {
  const line = { look: { ink: RED, width: 0.3, dash: "solid", ends: ["bulb", "none"] }, runs: [["g1/f:0,5", "g1/f:1,5"]] } as Mark;
  const area = { look: { outline: "line", ink: TEAL, width: 0.04, wash: RED }, cells: ["g1/f:4,4"] } as Mark;
  const start: Record<Key, Mark> = {
    "fill|g1/f:0,0": fill(RED),
    "fill|g1/f:1,0": fill({ pattern: "dots", ink: RED }),
    "fill|g1/f:2,0": fill({ split: [TEAL, RED] }),
    "fill|g1/f:3,0": fill(TEAL),
    "text|g1/f:0,1": words({ ink: RED }),
    "text|g1/f:1,1": words({ ink: RED, backing: "disc", backingPaint: RED }),
    "text|g1/f:2,1": words({ backing: "box", backingPaint: { split: [TEAL, RED] } }),
    "symbol|g1/f:3,1": { look: { shape: "star", ink: RED, size: 0.5 } } as Mark,
    "border|g1/e:2,2,N": { look: { ink: RED, width: 0.1, dash: "solid" } } as Mark,
    "line|#1": line,
    "area|#2": area,
  };

  it("is another one in every sort of mark, of Start and of End, and nothing else changes", () => {
    const document = designed(start, { "text|g1/f:5,5": words({ ink: RED }), "fill|g1/f:5,5": fill(TEAL) });
    const before = document.toDesign();
    expect(usesOf(document, RED)).toEqual({ marks: 11, papers: 0 });
    expect(change(document, RED, PLUM)).toEqual({ marks: 11, papers: 0 });
    const swapped = (marks: ReadonlyMap<Key, Mark>) => new Map(JSON.parse(JSON.stringify([...marks]).replaceAll(RED, PLUM)) as [Key, Mark][]);
    expect(document.marks("start")).toEqual(swapped(before.start));
    expect(document.marks("end")).toEqual(swapped(before.end));
    expect(usesOf(document, RED)).toEqual({ marks: 0, papers: 0 });
    // It is one step for both.
    document.undo();
    expect(document.canUndo).toBe(false);
    expect(document.marks("start")).toEqual(before.start);
    expect(document.marks("end")).toEqual(before.end);
  });

  it("is another one in the paper of grids and of clue blocks", () => {
    const document = designed({ "fill|g1/f:0,0": fill(RED) });
    document.edit((draft) => { for (const [id, grid] of document.grids) draft.set("grids", id, { ...grid, look: { ...grid.look, paper: RED } } as typeof grid); });
    const papers = document.grids.size;
    expect(usesOf(document, RED)).toEqual({ marks: 1, papers });
    expect(change(document, RED, TEAL)).toEqual({ marks: 1, papers });
    expect([...document.grids.values()].map(({ look }) => look.paper)).toEqual(Array(papers).fill(TEAL));
  });

  it("is white where a backing does not say its colour, and not where there is no backing", () => {
    const document = designed({ "text|g1/f:0,0": words({ backing: "disc" }), "text|g1/f:1,0": words({ backing: "halo" }), "text|g1/f:2,0": words() });
    expect(usesOf(document, "#ffffff")).toEqual({ marks: 1, papers: 0 });
    change(document, "#ffffff", PLUM);
    expect(document.get("start", "text|g1/f:0,0")).toEqual(words({ backing: "disc", backingPaint: PLUM }));
    expect(document.get("start", "text|g1/f:1,0")).toEqual(words({ backing: "halo" }));
  });

  it("does not touch Auto, which is no colour of its own", () => {
    const document = designed({ "text|g1/f:0,0": words(), "text|g1/f:1,0": words({ ink: "#1a2030" }) });
    change(document, "#1a2030", RED);
    expect(document.get("start", "text|g1/f:0,0")).toEqual(words());
    expect(document.get("start", "text|g1/f:1,0")).toEqual(words({ ink: RED }));
  });

  it("makes one fill of pieces that then look the same", () => {
    const document = designed({ "fill|g1/p:0,0,0-3": fill(RED), "fill|g1/p:0,0,4-7": fill(TEAL) });
    expect(document.marks("start").size).toBe(2);
    change(document, RED, TEAL);
    expect([...document.marks("start")]).toEqual([["fill|g1/f:0,0", fill(TEAL)]]);
  });

  it("is the other one of a paint of two, which is one colour then", () => {
    const document = designed({ "fill|g1/f:0,0": fill({ split: [TEAL, RED] }) });
    change(document, RED, TEAL);
    expect(document.get("start", "fill|g1/f:0,0")).toEqual(fill(TEAL));
  });

  it.each(samples())("stays on its side of a split, whichever way round the two are then written, on $name", ({ document, start: cell }) => {
    const key: Key = `fill|${cell}`;
    /** The way in which a colour lies from the middle. */
    const wayTo = (ink: Ink): number => {
      const { paint, facing } = settingsOf(document.fields, key, document.get("start", key)!).settings as { paint: { split: Ink[] }; facing: number };
      expect(paint.split).toContain(ink);
      return Math.round(facing + 180 * paint.split.indexOf(ink)) % 360;
    };
    for (const from of [RED, TEAL] as Ink[]) for (const to of ["#000001", "#fffffe"] as Ink[]) {
      document.edit((draft) => draft.set("start", key, fill({ split: [RED, TEAL] })));
      const ways = [wayTo(RED), wayTo(TEAL)];
      change(document, from, to);
      expect([wayTo(from === RED ? to : RED), wayTo(from === TEAL ? to : TEAL)]).toEqual(ways);
    }
  });
});

describe("the settings of a tool", () => {
  it("change only where they have the colour", () => {
    expect(recoloured({ ink: RED, size: 0.5 }, RED, PLUM)).toEqual({ ink: PLUM });
    expect(recoloured({ ink: "auto", wash: RED }, RED, PLUM)).toEqual({ wash: PLUM });
    expect(recoloured({ ink: TEAL, backing: "box", backingPaint: { split: [TEAL, RED] } }, RED, PLUM)).toEqual({ backingPaint: { split: [TEAL, PLUM] } });
    expect(recoloured({ paint: { pattern: "cross", ink: RED }, facing: 45 }, RED, PLUM)).toEqual({ paint: { pattern: "cross", ink: PLUM } });
  });
});
