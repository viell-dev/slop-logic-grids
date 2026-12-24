import { describe, expect, it } from "vitest";
import { readdirSync } from "node:fs";
import type { Key, LineMark, Mark, Play } from "../document/design";
import type { DesignDocument } from "../document/document";
import { linesThrough, stretchesOf } from "../document/lines";
import { propose } from "../play/proposal";
import { cage, digit, documentOf, dot, entriesOf, fill, line, square, text } from "../testing/meaning";
import { example } from "../testing/pictures";
import type { Layer } from "./entered";
import { withAnswer } from "./onSheet";
import type { Values } from "./puzzle";

const read = (document: DesignDocument) => {
  const entered = entriesOf(document);
  if ("why" in entered) return null;
  return entered;
};
/** What stands in End, without the places where it says that there is nothing. */
const inEnd = ({ end }: Layer) => [...end].filter(([, value]) => value !== false).sort();
/** Puts what End holds on another sheet, as if the engine had found it. */
function again(document: DesignDocument): DesignDocument {
  const entered = read(document)!;
  const values: Values = entered.layers.map(({ printed, end }) => new Map([...printed, ...end]));
  return withAnswer(document, propose(document), entered, values);
}
const marksIn = (document: DesignDocument) => Object.fromEntries(document.marks("end"));

const names = readdirSync(new URL("../../examples", import.meta.url)).filter((file) => file.endsWith(".json")).map((file) => file.replace(".json", ""));
const readable = names.filter((name) => read(example(name)));

describe("An answer on the sheet", () => {
  it("is read back as what it was, in every example that rules can speak about", () => {
    expect(readable.length).toBeGreaterThan(20);
    for (const name of readable) {
      const document = example(name);
      const copy = again(document);
      expect(read(copy)!.layers.map(inEnd), name).toEqual(read(document)!.layers.map(inEnd));
      expect(copy.marks("start"), name).toEqual(document.marks("start"));
    }
  });

  const line2: LineMark = line(["0,0", "1,0", "1,1", "0,1"]);
  const cases: [string, Record<Key, Mark>, Record<Key, Mark>, Play?][] = [
    ["numbers", { "text|g1/f:0,0": digit("1") }, { "text|g1/f:1,0": digit("2") }],
    ["letters", {}, { "text|g1/f:0,0": text("A"), "text|g1/f:1,0": text("B") }],
    ["one letter", {}, { "text|g1/f:0,0": text("X"), "text|g1/f:1,1": text("X") }],
    ["paint", {}, { "fill|g1/f:0,0": fill("#112233") }],
    ["paint in several colours", { "fill|g1/f:1,1": fill("#112233") }, { "fill|g1/f:0,0": fill("#112233"), "fill|g1/f:1,0": fill("#aa2233") }],
    ["symbols", {}, { "symbol|g1/f:0,0": dot("#112233"), "symbol|g1/f:1,0": dot("#aa2233") }],
    ["a symbol on corners", {}, { "symbol|g1/v:1,1": dot() }],
    ["a line", {}, { "line|#1": line2 }],
  ];
  it.each(cases)("has the marks of End: %s", (_, start, end) => {
    const document = documentOf(square(2), start, end);
    expect(marksIn(again(document))).toEqual(end);
  });

  it("has the usual looks when End is empty", () => {
    const play: Play = { answers: { Write: { choices: "12" }, Divide: { added: true } } };
    const document = documentOf(square(2), { "area|#1": cage("0,0", "1,0") });
    document.edit((draft) => draft.set("play", "settings", play));
    const entered = read(document)!;
    const values: Values = [new Map([["g1/f:0,0", 1]]), new Map([["g1/e:1,0,W", true], ["g1/e:0,1,N", false]])];
    expect(marksIn(withAnswer(document, propose(document), entered, values))).toEqual({
      "text|g1/f:0,0": expect.objectContaining({ text: "1" }),
      "border|g1/e:1,0,W": { look: expect.objectContaining({ width: 0.075 }) },
    });
  });
});

describe("Lines through stretches", () => {
  const { look } = line(["0,0", "1,0"]);
  const through = (...stretches: string[]) => linesThrough(stretches.map((one) => one.split("") as [string, string]), look);
  const runs = (...stretches: string[]) => through(...stretches).map((one) => one.runs.map((run) => run.join("")));

  it("are one line for what hangs together, from one end to the other", () => {
    expect(runs("bc", "ab", "cd")).toEqual([["abcd"]]);
    expect(runs("bc", "xy", "ab")).toEqual([["cba"], ["xy"]]);
    expect(runs()).toEqual([]);
  });
  it("come back to where they began when they are closed", () => {
    expect(runs("ab", "bc", "cd", "da")).toEqual([["abcda"]]);
  });
  it("branch where one run isn't enough, and keep every stretch once", () => {
    const stretches = ["ab", "bc", "bd", "de", "eb", "ce"];
    const [one, ...more] = through(...stretches);
    expect(more).toEqual([]);
    expect([...stretchesOf(one!)].sort()).toEqual(stretches.map((two) => [...two].sort().join(" ")).sort());
    expect(one!.runs.reduce((sum, run) => sum + run.length - 1, 0)).toBe(stretches.length);
  });
});
