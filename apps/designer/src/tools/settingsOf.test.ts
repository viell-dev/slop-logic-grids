import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { keyOf, type Key, type Mark } from "../document/design";
import { DesignDocument } from "../document/document";
import { slicesOf } from "../geometry/shape";
import { spotName } from "../geometry/names";
import { readDesign } from "../document/readFile";
import { samples } from "../testing/kinds";
import { likeIt, lookOf, settingsOf, wouldHide, withSettings } from "./settingsOf";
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

/** What the tools have at the moment, for marks that other settings could have drawn. */
const now = (over: { [Id in DrawingToolId]?: Partial<Settings[Id]> } = {}): Settings => ({
  text: { ink: "#c8452f", size: 0.3, weight: 700, face: "book", lands: "auto", turn: 90, single: true, continues: true, backing: "disc", facing: 45, ...over.text },
  symbol: { shape: "star", ink: "#c8452f", size: 0.2, open: true, line: "join", lands: "auto", turn: 30, aims: true, ...over.symbol },
  fill: { paint: "#c8452f", facing: 45, ...over.fill },
  border: { ink: "#c8452f", width: 0.2, dash: "dotted", ...over.border },
  line: { ink: "#c8452f", width: 0.2, dash: "dotted", ends: ["ring", "arrow"], apart: true, through: "auto", ...over.line },
  area: { outline: "line", ink: "#c8452f", width: 0.2, round: true, wash: "#eeeeee", label: true, ...over.area },
});

describe("the look of a mark that a tool takes up", () => {
  const { fields } = examples[0]!;

  it("draws marks like it, whatever the tool had before", () => {
    for (const { fields, marks } of examples.map((document) => ({ fields: document.fields, marks: [...document.marks("start"), ...document.marks("end")] }))) {
      for (const [key, mark] of marks) {
        const { tool, settings } = likeIt(fields, key, mark, now());
        expect(withSettings(fields, key, mark, settings as Partial<Settings[typeof tool]>), key).toEqual(mark);
        const others = { ...now() } as unknown as Settings;
        expect(withSettings(fields, key, { ...mark, ...withSettings(fields, key, mark, others[tool]) } as Mark, lookOf(fields, key, mark)).look, key).toEqual(mark.look);
      }
    }
  });

  it("leaves to the tool what the mark does not tell", () => {
    const text = (words: string) => ({ look: { ink: "auto", size: 0.6, weight: 400, face: "sans" }, text: words, turn: 270 }) as Mark;
    const like = (key: Key, mark: Mark, over: Parameters<typeof now>[0] = {}) => likeIt(fields, key, mark, now(over)).settings;
    expect(like("text|g1/f:1,1", text("5"), { text: { lands: "cell" } })).toEqual({ ink: "auto", size: 0.6, weight: 400, face: "sans", turn: -90, lands: "cell", single: true, continues: true });
    // One character per place would not write these, and Cell would not land there.
    expect(like("text|g1/f:1,1", text("12"), { text: { lands: "side" } })).toMatchObject({ lands: "auto", single: false });
    expect(like("text|g1/e:1,1,N", text("5"), { text: { lands: "side" } })).toMatchObject({ lands: "side" });
    // Cell writes over the cuts of a cell, and Piece also where there are none.
    expect(like("text|g1/p:1,1,0-3", text("5"), { text: { lands: "cell" } })).toMatchObject({ lands: "auto" });
    expect(like("text|g1/p:1,1,0-3", text("5"), { text: { lands: "piece" } })).toMatchObject({ lands: "piece" });
    expect(like("text|g1/f:1,1", text("5"), { text: { lands: "piece" } })).toMatchObject({ lands: "piece" });
    expect(like("text|#1", { ...text("5"), at: "@1,1" } as Mark, { text: { lands: "corner" } })).toMatchObject({ lands: "corner" });
    expect(like("text|#1", { ...text("5"), at: "@1,1" } as Mark, { text: { lands: "free" } })).toMatchObject({ lands: "free" });
    expect(like("text|g1/f:1,1", text("5"), { text: { lands: "free" } })).toMatchObject({ lands: "auto" });
    const symbol = (shape: string) => ({ look: { shape, ink: "auto", size: 0.3 }, turn: 90 }) as Mark;
    expect(like("symbol|g1/f:1,1", symbol("arrow"))).toMatchObject({ turn: 90, aims: false });
    expect(like("symbol|g1/f:1,1", symbol("dot"))).toMatchObject({ aims: true, lands: "auto" });
    const line = (...run: string[]) => ({ look: { ink: "#111111", width: 0.1, dash: "solid", ends: ["bulb", "none"] }, runs: [run] }) as Mark;
    expect(like("line|#1", line("g1/f:1,1", "g1/f:2,1"), { line: { through: "cell" } })).toEqual({ ink: "#111111", width: 0.1, dash: "solid", ends: ["bulb", "none"], through: "cell" });
    expect(like("line|#1", line("g1/f:1,1", "g1/v:2,1"), { line: { through: "cell" } })).toMatchObject({ through: "auto" });
    expect(like("line|#1", { ...line("g1/f:1,1", "g1/f:2,1"), over: 3 } as Mark)).toMatchObject({ over: 3 });
    expect(like("line|#1", line("g1/f:1,1", "g1/f:2,1"), { line: { over: 2 } })).not.toHaveProperty("over");
    expect(like("area|#1", { look: { outline: "dashes", ink: "auto", width: 0.04 }, cells: ["g1/f:1,1"] })).toEqual({ outline: "dashes", ink: "auto", width: 0.04, label: true });
    expect(like("fill|g1/f:1,1", { look: { paint: "#ffffff" } })).toEqual({ paint: "#ffffff", facing: 45 });
  });

  it("is given to another mark without the way this one points", () => {
    const arrow = { look: { shape: "arrow", ink: "#2f6fbf", size: 0.5 }, turn: 90 } as Mark;
    const other = { look: { shape: "dot", ink: "auto", size: 0.2, open: true, line: "over" }, turn: 180, z: 1 } as unknown as Mark;
    expect(withSettings(fields, "symbol|g1/f:2,1", other, lookOf(fields, "symbol|g1/f:1,1", arrow))).toEqual({ look: arrow.look, turn: 180, z: 1 });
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
    const long = { ...text, look: { ...text.look, runsOn: true } } as Mark;
    expect(change<"text">("text|#1", text, { runsOn: true })).toEqual(long);
    expect(change<"text">("text|#1", long, { size: 0.3 })).toEqual({ ...long, look: { ...long.look, size: 0.3 } });
    expect(change<"text">("text|#1", long, { runsOn: undefined })).toEqual(text);
    expect(change<"text">("text|#1", text, lookOf(fields, "text|#2", long) as Partial<Settings["text"]>)).toEqual(long);
    const line = { look: { ink: "#111111", width: 0.1, dash: "solid", ends: ["bulb", "none"] }, runs: [["g1/f:1,1", "g1/f:2,1"]] } as Mark;
    expect(change<"line">("line|#1", line, { ink: "#ff0000", apart: true })).toEqual({ ...line, look: { ...line.look, ink: "#ff0000", apart: true } });
    const pill = { ...line, over: 2 } as Mark;
    expect(change<"line">("line|#1", line, { over: 2 })).toEqual(pill);
    expect(change<"line">("line|#1", pill, { ink: "#ff0000" })).toEqual({ ...pill, look: { ...line.look, ink: "#ff0000" } });
    expect(change<"line">("line|#1", pill, { over: undefined })).toEqual(line);
    expect(change<"line">("line|#1", pill, { ends: ["none", "arrow"] })).not.toHaveProperty("over");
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
