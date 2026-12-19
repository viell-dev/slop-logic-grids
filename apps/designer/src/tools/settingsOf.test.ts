import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { keyOf, type Key, type Mark } from "../document/design";
import { DesignDocument } from "../document/document";
import { slicesOf } from "../geometry/shape";
import { spotName } from "../geometry/names";
import { readDesign } from "../document/readFile";
import { samples } from "../testing/kinds";
import { settingsOf, wouldHide, withSettings } from "./settingsOf";
import { toolbox, type DrawingToolId, type Settings } from "./toolbox";

const examples = ["../../../../docs/plans/example-design.json", "../../examples/gaps-and-clues.json"]
  .map((name) => new DesignDocument(readDesign(readFileSync(new URL(name, import.meta.url), "utf8"))));

describe("the settings of a mark", () => {
  it("draw it again as it is", () => {
    for (const { fields, marks } of examples.map((document) => ({ fields: document.fields, marks: [...document.marks("start"), ...document.marks("end")] }))) {
      for (const [key, mark] of marks) expect(withSettings(fields, key, mark, {}), key).toEqual(mark);
    }
  });

  it("are those that the tool takes", () => {
    const { fields } = examples[0]!;
    for (const [key, mark] of examples[0]!.marks("start")) {
      const using = settingsOf(fields, key, mark);
      const tools = toolbox({ [using.tool]: using.settings } as unknown as Settings);
      const { look } = tools[using.tool].sample();
      // A split is drawn on a square in the sample, where the same way can ask for the colours the other way round.
      if (!JSON.stringify(look).includes("split")) expect(look, key).toEqual(mark.look);
    }
  });

  it.each(samples())("keep a split facing the same way on $name", ({ document, field, start }) => {
    const { lattice } = field;
    for (const place of [start, spotName(start, 0)]) {
      const kind = place === start ? "fill" : "text";
      for (let from = 0; from < slicesOf(lattice, start); from += 2) {
        const split = { split: ["#111111", "#eeeeee"] } as const;
        const mark = (kind === "fill" ? { look: { paint: split } } : { look: { ink: "auto", size: 0.4, weight: 400, face: "sans", backing: "disc", backingPaint: split }, text: "5" }) as unknown as Mark;
        const turned = from ? ({ ...mark, from } as Mark) : mark;
        if (document.fields.of(place)?.lattice === lattice) expect(withSettings(document.fields, keyOf(kind, place), turned, {})).toEqual(turned);
      }
    }
  });
});

describe("a mark with other settings", () => {
  const { fields } = examples[0]!;
  const change = <Id extends DrawingToolId>(key: Key, mark: Mark, patch: Partial<Settings[Id]>) => withSettings<Id>(fields, key, mark, patch);
  const text = { look: { ink: "auto", size: 0.6, weight: 400, face: "sans" }, text: "12", turn: 270, at: "@1,2", z: 2 } as unknown as Mark;

  it("keeps what it says, where it is and what it lies above", () => {
    expect(change<"text">("text|#1", text, { size: 0.3, backing: "disc", backingPaint: "#ff0000" }))
      .toEqual({ ...text, look: { ...text.look, size: 0.3, backing: "disc", backingPaint: "#ff0000" } });
    expect(change<"text">("text|#1", text, { turn: 0 })).not.toHaveProperty("turn");
    const line = { look: { ink: "#111111", width: 0.1, dash: "solid", ends: ["bulb", "none"] }, runs: [["g1/f:1,1", "g1/f:2,1"]] } as Mark;
    expect(change<"line">("line|#1", line, { ink: "#ff0000", apart: true })).toEqual({ ...line, look: { ...line.look, ink: "#ff0000", apart: true } });
    const area = { look: { outline: "dashes", ink: "auto", width: 0.04, round: true }, cells: ["g1/f:1,1"] } as Mark;
    expect(change<"area">("area|#1", area, { round: undefined, wash: "#eeeeee" })).toEqual({ look: { outline: "dashes", ink: "auto", width: 0.04, wash: "#eeeeee" }, cells: ["g1/f:1,1"] });
  });

  it("keeps the paint of a clue without a number, which would be gone without it", () => {
    const clue = { look: { ink: "auto", size: 0.5, weight: 400, face: "sans", backing: "place", backingPaint: "#22335c" }, text: "" } as Mark;
    const numbered = { ...clue, text: "3" } as Mark;
    expect([wouldHide(clue, { backing: undefined }), wouldHide(clue, { backing: "disc" }), wouldHide(clue, { backing: "place" }), wouldHide(clue, { size: 0.3 }), wouldHide(numbered, { backing: undefined })])
      .toEqual([true, true, false, false, false]);
    expect(change<"text">("text|g1/f:0,0", clue, { backing: "disc", backingPaint: "#ff0000" })).toEqual({ ...clue, look: { ...clue.look, backingPaint: "#ff0000" } });
    expect(change<"text">("text|g1/f:0,0", numbered, { backing: undefined }).look).not.toHaveProperty("backing");
  });

  it("turns a shape back to what it was when it is chosen again", () => {
    const arrow = { look: { shape: "arrow", ink: "auto", size: 0.5 }, turn: 90 } as Mark;
    expect(change<"symbol">("symbol|g1/f:0,0", arrow, { shape: "dot" })).toEqual({ look: { shape: "dot", ink: "auto", size: 0.5 } });
    expect(change<"symbol">("symbol|g1/f:0,0", arrow, { shape: "arrow" })).toEqual(arrow);
  });
});
