import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { kindOf, type Key, type Mark, type Play } from "../document/design";
import { DesignDocument } from "../document/document";
import type { Size } from "../document/newDesign";
import { readDesign } from "../document/readFile";
import { propose } from "../play/proposal";
import { cage, digit, documentOf, dot, entriesOf, fill, line, square, text } from "../testing/meaning";
import { example } from "../testing/pictures";
import type { Entered } from "./entered";
import { apartFrom, copyToEnd, hurdlesFor } from "./handover";
import type { Values } from "./puzzle";

const read = (document: DesignDocument): Entered => {
  const entered = entriesOf(document);
  if ("why" in entered) throw new Error(entered.why);
  return entered;
};
/** What End shows, as the engine tells its answers. */
const shown = ({ layers }: Entered): Values => layers.map(({ printed, end }) => new Map([...printed, ...end]));
const apart = (document: DesignDocument, values: Values) => read(document).layers.map((layer, i) => apartFrom(layer, values[i]!));
const SAME = { wrong: [], lacking: [] };
const hurdles = (document: DesignDocument, values: Values = shown(read(document))) => {
  const entered = read(document);
  const isShown = entered.layers.every((layer, i) => Object.values(apartFrom(layer, values[i]!)).every((places) => !places.length));
  return hurdlesFor(document, propose(document), entered, values, isShown).map(({ words }) => words);
};
const set = (document: DesignDocument, key: Key, mark?: Mark) => document.edit((draft) => draft.set("end", key, mark), "end");

describe("End beside the only answer", () => {
  it.each<[string, Size]>([["squares", square(2)], ["triangles", { kind: "triangle", side: 1 }]])("tells what is wrong and what is missing, each layer by itself, on %s", (_, size) => {
    const all = [...documentOf(size, {}).fields.list[0]!.cells];
    const [a, b] = all as [string, string];
    const end = { ...Object.fromEntries(all.map((cell) => [`text|${cell}`, digit("1")])), [`text|${b}`]: digit("2"), [`fill|${b}`]: fill("#112233") };
    const document = documentOf(size, {}, end);
    const values = shown(read(document));
    expect(apart(document, values)).toEqual([SAME, SAME]);
    // The digit is missing, and in the same cell the shade is wrong.
    set(document, `text|${a}`);
    set(document, `fill|${a}`, fill("#112233"));
    expect(apart(document, values)).toEqual([{ wrong: [], lacking: [a] }, { wrong: [a], lacking: [] }]);
    // The shade is missing, and in the same cell the digit is wrong.
    set(document, `fill|${b}`);
    set(document, `text|${b}`, digit("1"));
    expect(apart(document, values)).toEqual([{ wrong: [b], lacking: [a] }, { wrong: [a], lacking: [b] }]);
  });

  it("counts what the player couldn't enter as something else", () => {
    const document = documentOf(square(2), { "text|g1/f:0,0": digit("1") }, { "text|g1/f:0,0": digit("2"), "text|g1/f:1,0": digit("2"), "text|g1/f:0,1": digit("2") });
    expect(apart(document, [new Map([["g1/f:0,0", 1], ["g1/f:1,0", 2], ["g1/f:0,1", 2], ["g1/f:1,1", 1]])])).toEqual([{ wrong: ["g1/f:0,0"], lacking: ["g1/f:1,1"] }]);
  });
});

describe("Copying the answer to End", () => {
  const folders = { examples: "../../examples", trial: "../../../../docs/trials/rules-view/puzzles" };
  const files = Object.values(folders).flatMap((folder) => {
    const url = new URL(folder + "/", import.meta.url);
    return readdirSync(url).filter((name) => name.endsWith(".json")).map((name) => [name.replace(".json", ""), readFileSync(new URL(name, url), "utf8")] as const);
  });
  /** Those whose End is finished. */
  const documents = files.map(([name, file]) => [name, new DesignDocument(readDesign(file))] as const).filter(([, document]) => {
    const entered = entriesOf(document);
    return !("why" in entered) && propose(document).ready && entered.layers.every(({ open }) => !open.length);
  });

  it("covers most of our puzzles", () => expect(documents.length).toBeGreaterThan(40));

  /** What each layer can hold, which has to be the same before an answer to one is an answer to the other. */
  const signature = ({ layers }: Entered) => JSON.stringify(layers.map(({ tool, on, numbers, names, places }) => [tool, on, numbers, names, places.length]));
  const damages: [string, (document: DesignDocument) => void][] = [
    ["a mark is missing", (document) => { const [key] = document.marks("end").keys(); set(document, key!); }],
    ["half of it is missing", (document) => document.edit((draft) => [...document.marks("end").keys()].forEach((key, i) => { if (i % 2) draft.set("end", key, undefined); }), "end")],
    ["two marks have traded places", (document) => {
      const marks = [...document.marks("end")];
      const other = marks.find(([key, mark]) => kindOf(key) === kindOf(marks[0]![0]) && JSON.stringify(mark) !== JSON.stringify(marks[0]![1]));
      if (!other || kindOf(other[0]) === "line" || kindOf(other[0]) === "area") return;
      document.edit((draft) => { draft.set("end", marks[0]![0], other[1]); draft.set("end", other[0], marks[0]![1]); }, "end");
    }],
  ];
  it.each(documents)("makes %s what it was, as one step, and Play accepts it", (_, original) => {
    if (original.id.endsWith("perforated-window")) original.edit((draft) => draft.set("play", "settings", { borders: "divide" }), null);
    const entered = read(original);
    const values = shown(entered);
    expect(hurdles(original)).toEqual([]);
    for (const [what, damage] of damages) {
      const document = new DesignDocument(original.toDesign());
      damage(document);
      const before = document.toDesign();
      const now = entriesOf(document);
      if ("why" in now || signature(now) !== signature(entered)) continue;
      const missed = apart(document, values).some(({ wrong, lacking }) => wrong.length || lacking.length);
      copyToEnd(document, propose(document), now, values);
      expect(apart(document, values), what).toEqual(values.map(() => SAME));
      expect(hurdles(document), what).toEqual([]);
      if (!missed) continue;
      document.undo();
      // A colour that was used once stays in the list.
      expect({ ...document.toDesign(), colours: before.colours }, what).toEqual(before);
    }
  });

  it("keeps the looks of what is right, and what the author left out of the answer", () => {
    const own = text("1", { ink: "#aa2233" });
    const document = documentOf(square(2), {}, { "text|g1/f:0,0": own, "text|g1/f:1,0": digit("1"), "text|g1/f:0,1": text("note") });
    document.edit((draft) => draft.set("play", "settings", { leftOut: ["text|g1/f:0,1"], answers: { Write: { choices: "12" } } }), null);
    copyToEnd(document, propose(document), read(document), [new Map([["g1/f:0,0", 1], ["g1/f:1,0", 2], ["g1/f:0,1", 2], ["g1/f:1,1", 1]])]);
    expect(Object.fromEntries(document.marks("end"))).toEqual({
      "text|g1/f:0,0": own, "text|g1/f:0,1": text("note"),
      "text|g1/f:1,0": expect.objectContaining({ text: "2" }), "text|g1/f:0,1~1": expect.objectContaining({ text: "2" }), "text|g1/f:1,1": expect.objectContaining({ text: "1" }),
    });
    expect(hurdles(document)).toEqual([]);
  });

  /** Without an End, only the settings tell what the player enters. */
  const begun: [string, Play, Values][] = [
    ["digits", { answers: { Write: { choices: "12" } } }, [new Map([["g1/f:0,0", 1], ["g1/f:1,0", 2], ["g1/f:0,1", 2], ["g1/f:1,1", 1]])]],
    ["paint in every cell", { answers: { Shade: { choices: [{ paint: "#112233" }, { paint: "#aa2233" }] } } }, [new Map([["g1/f:0,0", 1], ["g1/f:1,0", 2], ["g1/f:0,1", 2], ["g1/f:1,1", 1]])]],
    ["walls", { answers: { Divide: { added: true } } }, [new Map([["g1/e:1,0,W", true], ["g1/e:1,1,W", true], ["g1/e:0,1,N", false], ["g1/e:1,1,N", false]])]],
    ["a loop", { answers: { Trace: { choices: [{ ink: "#112233", width: 0.1, dash: "solid" }] } } }, [new Map([["g1/e:0,0,N", true], ["g1/e:0,0,W", true], ["g1/e:1,0,W", true], ["g1/e:0,1,N", true]])]],
    ["a line", { answers: { Connect: { choices: [line(["0,0", "1,0"]).look] } } }, [new Map([["g1/e:1,0,W", true], ["g1/e:1,1,N", true]])]],
  ];
  it.each(begun)("fills an empty one: %s", (_, play, values) => {
    const document = documentOf(square(2), {});
    document.edit((draft) => draft.set("play", "settings", play), null);
    expect(hurdles(document, values)).toEqual([]);
    copyToEnd(document, propose(document), read(document), values);
    expect(apart(document, values)).toEqual([SAME]);
    expect(hurdles(document)).toEqual([]);
  });
});

describe("What is in a solver's way", () => {
  const digits = { "text|g1/f:0,0": digit("1"), "text|g1/f:1,0": digit("2"), "text|g1/f:0,1": digit("2"), "text|g1/f:1,1": digit("1") };
  const withPlay = (play: Play, end: Record<Key, Mark> = digits, start: Record<Key, Mark> = {}) => {
    const document = documentOf(square(2), start, end);
    document.edit((draft) => {
      draft.set("play", "settings", play);
      if (play.answers?.Write) draft.set("meaning", "all", { marks: {}, rules: [], numbers: { from: 1, to: 2 } });
    }, null);
    return document;
  };
  it("is a key that the keypad lacks, also before End has that answer", () => {
    const document = withPlay({ answers: { Write: { choices: "1" } } });
    const values = shown(read(document));
    expect(hurdles(document)).toEqual(["The keypad in Play lacks 2."]);
    document.edit((draft) => { for (const key of Object.keys(digits)) draft.set("end", key, undefined); }, "end");
    expect(hurdles(document, values)).toEqual(["The keypad in Play lacks 2."]);
  });
  it("is a tool that is off on one of the grids", () => {
    const document = example("two-grids");
    expect(hurdles(document)).toEqual([]);
    const [grid] = document.grids.keys();
    document.edit((draft) => draft.set("play", "settings", { ...document.play, answers: { Write: { grids: [grid!] } } }), null);
    expect(hurdles(document)).toEqual(["Play can't check End: Write is off on this grid."]);
  });
  it("is a mark of End that belongs to no tool", () => {
    const document = withPlay({}, { ...digits, "symbol|g1/f:0,0": dot(), "symbol|g1/f:0,0~1": dot("#aa2233") });
    set(document, "text|@5,5", { ...text("note"), at: "@5,5" } as Mark);
    expect(hurdles(withPlay({}, { ...digits, "text|#1": { ...text("note"), at: "@5,5" } as Mark }))).toEqual(["Play can't check End: Write needs text in a printed cell."]);
  });
  it("is what nobody has said about paint or borders that can be two things", () => {
    const paint = Object.fromEntries(["0,0", "1,0", "0,1", "1,1"].map((cell, i) => [`fill|g1/f:${cell}`, fill(i % 2 ? "#112233" : "#aa2233")]));
    expect(hurdles(withPlay({}, paint))).toEqual(["Say above whether the paint in End is colours or areas. Until then, Play can't check anything."]);
    expect(hurdles(withPlay({ fills: "shade" }, paint))).toEqual([]);
  });
  it("is nothing for a puzzle with a cage and digits", () => {
    expect(hurdles(withPlay({}, digits, { "area|#1": cage("0,0", "1,0") }))).toEqual([]);
  });
  it("is said when there is nothing to enter at all", () => {
    const document = withPlay({ answers: { Shade: { choices: [{ paint: "#112233" }] } } }, {});
    expect(hurdles(document, [new Map([["g1/f:0,0", false]])])).toEqual(["There is nothing to enter, so Play has nothing to check."]);
  });
});
