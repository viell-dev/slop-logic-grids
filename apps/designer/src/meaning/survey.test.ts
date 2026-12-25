import { describe, expect, it } from "vitest";
import type { Options, Possible } from "@logic-grids/engine";
import type { TextMark } from "../document/design";
import type { DesignDocument } from "../document/document";
import { propose } from "../play/proposal";
import { engine, withEngine } from "../testing/engine";
import { digit, documentOf, dot, fill, line, meaningOf, rows, square, take } from "../testing/meaning";
import { setNumbers } from "./edits";
import type { Layer } from "./entered";
import { drawnFrom, joined, runsOf, surveyOf } from "./survey";

const cell = (at: string) => `g1/f:${at}`;
const layerOf = (document: DesignDocument): Layer => meaningOf(document).entered.layers[0]!;
const known = (places: Record<string, Options>) => new Map(Object.entries(places).map(([at, one]) => [cell(at), one]));

describe("What all answers have together", () => {
  it("is sorted into what is the same, what differs, and what nobody knows", () => {
    const layer = layerOf(documentOf(square(3), { [`text|${cell("0,0")}`]: digit("1") }, rows("123", "231", "312")));
    const told = known({
      "1,0": { can: [2] }, "2,0": { can: [2, 3] }, "0,1": { can: [null] }, "1,1": { can: [1, null] },
      "2,1": { can: [3], open: [1, 2] }, "0,2": { can: [], open: [1, 2, 3] }, "1,2": { can: [1, 2, 3] },
    });
    expect(surveyOf(layer, told)).toEqual({
      same: new Map([[cell("1,0"), 2]]),
      never: [cell("0,1")],
      some: [],
      // One that is seen in every answer so far can still differ. The last cell isn't in the report at all.
      several: [
        { place: cell("2,0"), values: [2, 3], empty: false, open: false },
        { place: cell("1,1"), values: [1], empty: true, open: false },
        { place: cell("2,1"), values: [3], empty: false, open: true },
        { place: cell("0,2"), values: [], empty: false, open: true },
        { place: cell("1,2"), values: [1, 2, 3], empty: false, open: false },
        { place: cell("2,2"), values: [], empty: false, open: true },
      ].sort((a, b) => layer.places.indexOf(a.place) - layer.places.indexOf(b.place)),
    });
  });

  it("tells for a shade whether it is in every answer, in some or in none", () => {
    const layer = layerOf(documentOf(square(2), {}, { [`fill|${cell("0,0")}`]: fill("#112233") }));
    const told = known({ "0,0": { can: [true] }, "1,0": { can: [false, true] }, "0,1": { can: [false] }, "1,1": { can: [true], open: [false] } });
    expect(surveyOf(layer, told)).toEqual({
      same: new Map([[cell("0,0"), true]]), some: [cell("1,0")], never: [cell("0,1")],
      several: [{ place: cell("1,1"), values: [], empty: false, open: true }],
    });
  });

  it("comes from two reports about the same puzzle, and nothing of either is lost", () => {
    const one: Possible["layers"] = { "@Write": { a: { can: [2] }, b: { can: [1, 3], open: [2, null] }, c: { can: [], open: [1, 2] } } };
    const other: Possible["layers"] = { "@Write": { a: { can: [], open: [1, 2, 3] }, b: { can: [2, null], open: [1, 3] }, c: { can: [2], open: [1] }, d: { can: [1] } } };
    const both = { "@Write": { a: { can: [2] }, b: { can: [1, 2, 3, null] }, c: { can: [2], open: [1] }, d: { can: [1] } } };
    expect(joined(one, other)).toEqual(both);
    expect(joined(other, one)).toEqual(both);
    expect(joined({}, one)).toEqual(one);
    expect(joined(one, {})).toEqual(one);
  });

  it("shows many numbers as runs", () => {
    expect(runsOf([1, 3, 4, 5, 6, 8, 9, 12])).toEqual(["1", "3–6", "8", "9", "12"]);
    const document = documentOf(square(3), {}, rows("123", "231", "312"));
    setNumbers(document, { from: 1, to: 12 }, false);
    const layer = layerOf(document);
    const texts = (values: number[]) =>
      drawnFrom(document, propose(document), layer, { place: cell("0,0"), values, empty: true, open: false }).marks.map(([, mark]) => (mark as TextMark).text);
    expect(texts([1, 2, 3, 4, 5, 6, 7, 8, 9])).toEqual(["1", "2", "3", "4", "5", "6", "7", "8", "9"]);
    expect(texts([1, 2, 3, 4, 5, 6, 7, 8, 9, 11])).toEqual(["1–9", "11"]);
  });

  it("has the paint or symbol of each value", () => {
    const document = documentOf(square(2), {}, { [`symbol|${cell("0,0")}`]: dot("#112233"), [`symbol|${cell("1,0")}`]: dot("#aa2233") });
    const layer = layerOf(document);
    const { marks } = drawnFrom(document, propose(document), layer, { place: cell("1,1"), values: [1, 2], empty: false, open: false });
    expect(marks).toEqual([[`symbol|${cell("1,1")}`, dot("#112233")], [`symbol|${cell("1,1")}`, dot("#aa2233")]]);
  });
});

describe.skipIf(!withEngine)("What the engine says about all answers", () => {
  const ask = (document: DesignDocument) => {
    const { puzzle, entered } = meaningOf(document);
    const told = engine.possible(puzzle.question(document.meaning.rules), { ms: 20_000 });
    if ("problems" in told) throw new Error(told.problems.map(({ text }) => text).join("\n"));
    expect(told.verdict).toBe("known");
    const options = puzzle.options(told.layers);
    return entered.layers.map((layer, i) => surveyOf(layer, options[i]!));
  };

  it("finds its way back to the cells of the drawing", () => {
    // With 1 2 3 in the first row there are two ways to fill the rest.
    const document = documentOf(square(3), { [`text|${cell("0,0")}`]: digit("1"), [`text|${cell("1,0")}`]: digit("2") }, rows("..3", "231", "312"));
    take(document, "no repeats");
    const [digits] = ask(document);
    expect(digits!.several.map(({ place, values }) => [place, values])).toEqual([
      [cell("0,1"), [2, 3]], [cell("1,1"), [1, 3]], [cell("2,1"), [1, 2]],
      [cell("0,2"), [2, 3]], [cell("1,2"), [1, 3]], [cell("2,2"), [1, 2]],
    ]);
    expect(digits!.same).toEqual(new Map([[cell("2,0"), 3]]));
  });

  it("knows the sides that a line can cross", () => {
    const document = documentOf(square(2), {}, { "line|#1": line(["0,0", "1,0", "1,1", "0,1", "0,0"]) });
    take(document, "one loop");
    const [sides] = ask(document);
    // One loop through all four cells is the only one that there is room for.
    expect([sides!.same.size, sides!.never, sides!.some, sides!.several]).toEqual([4, [], [], []]);
  });
});
