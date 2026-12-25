import { describe, expect, it } from "vitest";
import type { BorderMark, Key, LineEnd, LineMark, Mark, SymbolMark, TextMark } from "../document/design";
import { newBlock } from "../document/clueBlocks";
import { DesignDocument } from "../document/document";
import type { Size } from "../document/newDesign";
import { cage, digit, documentOf, fill, line, mean, meaningOf, rows, square, text } from "../testing/meaning";
import { withoutRules } from "../testing/pictures";
import { readText } from "./drawn";
import { addRule } from "./edits";

const wall: BorderMark = { look: { ink: "auto", width: 0.12, dash: "solid" } };
const sign = (turn = 0, shape: SymbolMark["look"]["shape"] = "chevron"): SymbolMark => ({ look: { shape, ink: "auto", size: 0.3 }, ...(turn && { turn }) });
const LATIN = rows("123", "231", "312");
/** What rules find with each sort of marks, with places without their grid. */
const sightsOf = (document: DesignDocument) => {
  const { drawn, puzzle } = meaningOf(document);
  const short = (place: string) => place.slice(place.indexOf("/") + 1);
  return drawn.map((one) => {
    const { places, items, bare, ...sight } = puzzle.sights.get(one.id)!;
    return {
      ...sight, word: puzzle.word(one.id),
      ...(places && { places: [...places].map(([place, number]) => [short(place), number]) }),
      ...(items && { items: items.map(({ cells, numbers }) => [cells.map(short).join(" "), numbers]) }),
      ...(bare && { bare: bare.map((cells) => cells.map(short).join(" ")) }),
    };
  });
};
const sightOf = (size: Size, start: Record<Key, Mark>, end: Record<Key, Mark> = LATIN) => sightsOf(documentOf(size, start, end))[0]!;

describe("What marks are sorted by", () => {
  it.each([
    ["12", { number: 12 }], [" -3 ", { number: -3 }], ["12×", { number: 12, words: "#×" }], ["≥ 4", { number: 4, words: "≥ #" }],
    ["S", { number: null, words: "S" }], ["1/2", { number: null, words: "1/2" }], ["", { number: null }], ["1234567", { number: null, words: "1234567" }],
  ])("%s", (words, found) => expect(readText(words)).toEqual(found));

  it("is also what a text says, but not its number", () => {
    const small = { size: 0.3 };
    const { drawn, puzzle } = meaningOf(documentOf(square(3), {
      "text|g1/e:1,0,W": text("X", small), "text|g1/e:2,0,W": text("V", small), "text|g1/e:1,1,W": text("X", small),
      "text|g1/v:1,1": text("7", small), "text|g1/v:2,2": text("9", small),
      "area|#1": cage("0,0", "0,1"), "text|g1/f:0,0#0": text("3+", small),
      "area|#2": cage("1,0", "2,0"), "text|g1/f:1,0#0": text("6×", small),
      "area|#3": cage("1,2", "2,2"),
    }, LATIN));
    expect(drawn.map(({ id, sort, keys }) => [puzzle.word(id), sort.text, keys.length])).toEqual([
      ["cage with “+”", "#+", 1], ["cage with “×”", "#×", 1], ["cage", undefined, 1], ["“X”", "X", 2], ["clue", undefined, 2], ["“V”", "V", 1],
    ]);
  });

  it("is only the look for the letters of a puzzle, but not where a rule speaks about one of them", () => {
    const letters = Object.fromEntries([..."ABCDEFGHI"].map((letter, i) => [`text|g1/f:${i % 3},${Math.floor(i / 3)}`, text(letter)]));
    const document = documentOf(square(3), letters, { "fill|g1/f:0,0": fill("#22335c") });
    expect(meaningOf(document).drawn.map(({ sort, keys }) => [sort.text, keys.length])).toEqual([[undefined, 9]]);
    document.edit((draft) => draft.set("meaning", "all", { marks: { m1: { kind: "text", look: letters["text|g1/f:0,0"]!.look, on: "cell", text: "A" } }, rules: [{ use: "even or odd", with: { place: ["given", "@m1"] } }] }));
    expect(meaningOf(document).drawn.map(({ id, sort, keys }) => [id, sort.text, keys.length])).toEqual([["m2", undefined, 8], ["m1", "A", 1]]);
  });
});

describe("What a rule finds with", () => {
  it("signs: the two cells beside them, the one that they point to last", () => {
    const { items, way, ordered, lost } = sightOf(square(3), { "symbol|g1/e:1,0,W": sign(90), "symbol|g1/e:1,1,W": sign(270), "symbol|g1/e:0,1,N": sign(180), "symbol|g1/e:0,2,N": sign() });
    expect({ way, ordered, lost }).toEqual({ way: "points", ordered: true, lost: 0 });
    expect(items).toEqual([["f:0,0 f:0,1", {}], ["f:0,2 f:0,1", {}], ["f:0,0 f:1,0", {}], ["f:1,1 f:0,1", {}]]);
    // Written signs do the same. One at the rim, or one that is turned along its side, points to no cell.
    expect(sightOf(square(3), { "text|g1/e:1,0,W": text("<"), "text|g1/e:1,1,W": text(">") })).toMatchObject({ word: "“<”", items: [["f:1,0 f:0,0", {}], ["f:0,1 f:1,1", {}]] });
    expect(sightOf(square(3), { "symbol|g1/e:1,0,W": sign(), "symbol|g1/e:0,0,N": sign(), "symbol|g1/e:2,0,W": sign(90, "arrow") })).toMatchObject({ lost: 2 });
    // Without a way to point, a mark stands on its side.
    expect(sightOf(square(3), { "symbol|g1/e:1,0,W": sign(0, "diamond") })).toMatchObject({ way: "place", on: "side", places: [["e:1,0,W", null]] });
  });

  it("a small block of cells: its shape as it is turned, if that is the same for all of them", () => {
    const block = (turn?: number): SymbolMark => ({ look: { shape: { cells: [[0, 0], [1, 0], [2, 0], [0, 1]] }, ink: "auto", size: 0.7 }, ...(turn && { turn }) });
    const shapeOf = (size: Size, start: Record<Key, Mark>, end: Record<Key, Mark> = LATIN) => {
      const { drawn: [one], puzzle } = meaningOf(documentOf(size, start, end));
      const { marks } = JSON.parse(puzzle.file([])) as { marks: Record<string, { shape?: number[][] }> };
      return marks[puzzle.word(one!.id)]!.shape;
    };
    // The engine counts the line first, and then the cells along it.
    expect(shapeOf(square(3), { "symbol|g1/f:0,0": block() })).toEqual([[0, 0, 0], [0, 1, 1], [0, 2, 2], [1, 0, 0]]);
    expect(shapeOf(square(3), { "symbol|g1/f:0,0": block(90), "symbol|g1/f:2,1": block(90) })).toEqual([[0, 0, 0], [1, 0, 0], [2, 0, 0], [0, -1, -1]]);
    expect(shapeOf(square(3), { "symbol|g1/f:0,0": block(90), "symbol|g1/f:2,1": block() })).toBeUndefined();
    expect(shapeOf(square(3), { "symbol|g1/f:0,0": block(45) })).toBeUndefined();
    const triangle: Size = { kind: "triangle", side: 3 };
    const [cell] = documentOf(triangle, {}).fields.list[0]!.cells;
    expect(shapeOf(triangle, { [`symbol|${cell}`]: block() }, { [`text|${cell}`]: digit("1") })).toBeUndefined();
  });

  it("the heavier lines of a grid: the boxes between them", () => {
    const document = withoutRules("four-elements");
    const { drawn } = meaningOf(document);
    expect(drawn.map(({ sort: { on }, keys, parts }) => [on, keys, parts!.map((cells) => cells.length)])).toEqual([["heavy", [], [4, 4, 4, 4]]]);
    expect(sightsOf(document)[0]).toMatchObject({ way: "parts", word: "box", ordered: false, items: [["f:0,0 f:1,0 f:0,1 f:1,1", {}], {}, {}, {}] });
    // They are gone when nothing divides the grid any more.
    const grid = document.grids.get("g1")!;
    if (grid.kind === "clues") throw new Error("g1 is a grid");
    document.edit((draft) => draft.set("grids", "g1", { ...grid, look: { ...grid.look, lines: "none" } }));
    expect(meaningOf(document).drawn).toEqual([]);
  });

  it("borders: the regions between them, if they divide the grid", () => {
    const [a, b, c] = ["border|g1/e:1,0,W", "border|g1/e:1,1,W", "border|g1/e:1,2,W"] as [Key, Key, Key];
    expect(sightOf(square(3), { [a]: wall, [b]: wall, [c]: wall, "border|g1/e:0,0,N": wall })).toMatchObject({
      way: "parts", word: "region", items: [["f:0,0 f:0,1 f:0,2", {}], ["f:1,0 f:2,0 f:1,1 f:2,1 f:1,2 f:2,2", {}]],
    });
    // Two halves are a whole side, and one half is none.
    expect(sightOf(square(3), { [a]: wall, [b]: wall, "border|g1/h:1,2,W,0": wall, "border|g1/h:1,2,W,1": wall })).toMatchObject({ word: "border" });
    expect(sightOf(square(3), { [a]: wall, [b]: wall })).toMatchObject({ way: "place", on: "side", word: "border" });
    const more = { "border|g1/e:2,1,N": wall };
    expect(sightOf(square(3), { [a]: wall, [b]: wall, [c]: wall, ...more })).toMatchObject({ way: "place" });
  });

  it("a number in half a cell: the cells that follow, up to one that stays empty", () => {
    const dark = Object.fromEntries(["0,0", "1,0", "2,0", "0,1", "0,2", "2,2"].map((cell) => [`fill|g1/f:${cell}`, fill("#1a2030")]));
    const end = rows("...", ".12", ".3.");
    const cell = (place: string, number: string) => ({ [`text|g1/p:${place}`]: text(number, { size: 0.3 }) });
    const found = sightsOf(documentOf(square(3), { ...dark, ...cell("0,1,0-3", "3"), ...cell("1,0,4-7", "4"), ...cell("2,0,4-7", "2"), ...cell("0,2,0-3", "3") }, end));
    expect(found[0]).toMatchObject({ way: "after", word: "clue", ordered: true, lost: 0, idle: false });
    expect(found[0]!.items).toEqual([["f:1,1 f:2,1", { number: 3 }], ["f:1,2", { number: 3 }], ["f:1,1 f:1,2", { number: 4 }], ["f:2,1", { number: 2 }]]);
    // No rule has to say anything about the dark cells.
    expect(found[1]).toMatchObject({ way: "place", idle: true });
    // One in a cell that is filled in belongs to that cell.
    expect(sightOf(square(3), cell("0,0,0-3", "3"))).toMatchObject({ way: "place", places: [["f:0,0", 3]] });
    // Nothing follows a number at the edge.
    expect(sightsOf(documentOf(square(3), { ...dark, ...cell("2,2,0-3", "3") }, end))[0]).toMatchObject({ way: "after", lost: 1, items: [] });
  });

  describe("a number in a cell:", () => {
    const walls = Object.fromEntries([0, 1, 2].map((y) => [`border|g1/e:1,${y},W`, wall]));
    const shaded = { "fill|g1/f:0,1": fill("#22335c"), "fill|g1/f:1,0": fill("#22335c") };
    const numbers = (...cells: string[]) => Object.fromEntries(cells.map((cell, i) => [`text|g1/f:${cell}`, text(String(i + 1))]));
    const ways = (document: DesignDocument) => sightsOf(document).filter(({ word }) => word === "clue").map(({ way, subject, subjects }) => [way, subject, subjects]);

    it("the cell, or the region around it if there is one in the first cell of each", () => {
      expect(sightsOf(documentOf(square(3), { ...walls, ...numbers("0,0", "1,0") }, shaded))[0]).toMatchObject({
        way: "region", word: "clue", ordered: false, lost: 0, subjects: ["region", "self"],
        items: [["f:0,0 f:0,1 f:0,2", { number: 1 }], ["f:1,0 f:2,0 f:1,1 f:2,1 f:1,2 f:2,2", { number: 2 }]],
      });
      for (const cells of [["0,0"], ["0,0", "2,0"], ["1,0", "2,0"]]) {
        expect(ways(documentOf(square(3), { ...walls, ...numbers(...cells) }, shaded)), cells.join(" ")).toEqual([["place", "self", ["self", "region"]]]);
      }
      expect(ways(documentOf(square(3), numbers("0,0", "1,0"), shaded))).toEqual([["place", undefined, []]]);
    });

    it("what the author chooses, and what a rule was given for, whatever is drawn later", () => {
      const document = documentOf(square(3), { ...walls, ...numbers("0,0", "1,0") }, shaded);
      const { drawn, puzzle } = meaningOf(document);
      const { id } = drawn.find(({ sort }) => sort.kind === "text")!;
      addRule(document, { use: "count in it", with: { group: ["given", `@${id}`], number: "number", star: "@Shade" } }, drawn, puzzle.sights);
      document.edit((draft) => draft.set("start", "text|g1/f:2,2", text("3")));
      expect(ways(document)).toEqual([["region", "region", ["self", "region"]]]);
      mean(document, id, "self");
      expect(ways(document)).toEqual([["place", "self", ["self", "region"]]]);
      // It can still be taken back when the regions are gone.
      mean(document, id, "region");
      document.edit((draft) => { for (const key of Object.keys(walls)) draft.set("start", key as Key, undefined); });
      expect(sightsOf(document)[0]).toMatchObject({ way: "region", lost: 3, subjects: ["self", "region"] });
    });

    it("the cage around it rather than the larger region", () => {
      const document = documentOf(square(3), { ...walls, "area|#1": cage("1,1", "1,0"), "area|#2": cage("0,1", "0,0"), ...numbers("0,0", "1,0") }, shaded);
      expect(sightsOf(document).find(({ way }) => way === "region")!.items).toEqual([["f:0,0 f:0,1", { number: 1 }], ["f:1,0 f:1,1", { number: 2 }]]);
    });
  });

  it("borders that divide the grid but are meant as single walls: the two cells beside each", () => {
    const document = documentOf(square(3), Object.fromEntries([0, 1, 2].map((y) => [`border|g1/e:1,${y},W`, wall])), LATIN);
    mean(document, "m1", "self");
    expect(document.meaning).toEqual({ marks: { m1: { kind: "border", look: wall.look, on: "side", about: "self" } }, rules: [] });
    expect(sightsOf(document)[0]).toMatchObject({ way: "place", on: "side", word: "border", subject: "self", places: [["e:1,0,W", null], ["e:1,1,W", null], ["e:1,2,W", null]] });
    mean(document, "m1", "region");
    expect(document.meaning).toEqual({ marks: {}, rules: [] });
    expect(sightsOf(document)[0]).toMatchObject({ way: "parts", subjects: ["region", "self"] });
  });

  it("a line: its cells from a bulb or a ring on, towards an arrow, or else as it was drawn", () => {
    const from = (first: LineEnd, last: LineEnd) => {
      const { items, alike, told } = sightOf(square(3), { "line|#1": line(["0,0", "1,0"], [first, last]) });
      return [items![0]![0], alike ? "alike" : told];
    };
    const [as, back] = ["f:0,0 f:1,0", "f:1,0 f:0,0"];
    for (const [first, last, told] of [["bulb", "none", "bulb"], ["none", "arrow", "arrow"], ["ring", "arrow", "ring"], ["bar", "arrow", "arrow"]] as const) {
      expect([from(first, last), from(last, first)], `${first} ${last}`).toEqual([[as, told], [back, told]]);
    }
    expect([from("none", "none"), from("arrow", "arrow")]).toEqual([[as, "alike"], [as, "alike"]]);
  });

  it("lines of which one begins with several cells: with how many each begins, from its ring on", () => {
    const arrow = (stops: string[], ends: [LineEnd, LineEnd], over?: 2 | 3): LineMark => ({ ...line(stops, ends), ...(over && { over }) });
    const itemsOf = (...lines: LineMark[]) => sightOf(square(3), Object.fromEntries(lines.map((one, i) => [`line|#${i + 1}`, one]))).items;
    const short = arrow(["0,1", "1,1"], ["ring", "arrow"]);
    expect(itemsOf(short)).toEqual([["f:0,1 f:1,1", { number: null }]]);
    const told = (count: number) => ({ number: null, "number of start cells": count });
    expect(itemsOf(short, arrow(["0,0", "1,0", "2,0"], ["ring", "arrow"], 2))).toEqual([["f:0,1 f:1,1", told(1)], ["f:0,0 f:1,0 f:2,0", told(2)]]);
    expect(itemsOf(arrow(["0,0", "1,0", "2,0"], ["arrow", "ring"], 2))).toEqual([["f:2,0 f:1,0 f:0,0", told(2)]]);
    expect(itemsOf(arrow(["0,0", "1,0"], ["ring", "arrow"], 3))).toEqual([["f:0,0 f:1,0", told(2)]]);
  });

  it("a line with branches: its cells, in no order", () => {
    const branched: LineMark = { ...line(["0,0", "1,0"]), runs: [["g1/f:0,0", "g1/f:1,0"], ["g1/f:0,0", "g1/f:0,1"]] };
    expect(sightOf(square(3), { "line|#1": line(["0,0", "1,0"]) })).toMatchObject({ way: "cells", ordered: true });
    expect(sightOf(square(3), { "line|#1": branched })).toMatchObject({ ordered: false, items: [["f:0,0 f:1,0 f:0,1", {}]] });
  });

  it("marks beside the grid: nothing", () => {
    expect(sightOf(square(3), { "symbol|g1/f:0,0": sign(), "symbol|g1/f:5,0": sign() })).toMatchObject({ lost: 1, places: [["f:0,0", null]] });
    expect(sightOf(square(3), { "text|#1": { ...text("Title"), at: "@1,-1" } })).toMatchObject({ lost: 1, idle: true });
  });
});

describe("What a rule finds with clues", () => {
  /** A grid with a block of two slots on its left and one of two on its right. */
  const withBlocks = (clues: Record<string, TextMark>, end: Record<Key, Mark> = LATIN) => {
    const design = documentOf(square(3), Object.fromEntries(Object.entries(clues).map(([slot, mark]) => [`text|${slot}`, mark])), end).toDesign();
    for (const side of ["start", "end"] as const) design.grids.set(side, newBlock("g1", "square", { axis: "x", end: side }, 2, { lines: "solid", frame: "thin" }));
    return sightsOf(new DesignDocument(design));
  };

  it("single ones: the cells of their line, seen from there", () => {
    const [found, more] = withBlocks({ "start/f:0;0": text("3"), "end/f:0;0": text("2"), "end/f:2;0": text("0") });
    expect(more).toBeUndefined();
    expect(found).toMatchObject({ way: "along", word: "clue", ordered: true, lost: 0 });
    // Nobody has to say anything about a line without a clue.
    expect(found).not.toHaveProperty("bare");
    expect(found!.items).toEqual([
      ["f:0,0 f:1,0 f:2,0", { number: 3, "run number": 1, "number of runs": 1, "clue colour": null }],
      ["f:2,0 f:1,0 f:0,0", { number: 2, "run number": 1, "number of runs": 1, "clue colour": null }],
      ["f:2,2 f:1,2 f:0,2", { number: 0, "run number": 0, "number of runs": 0, "clue colour": null }],
    ]);
  });

  it("the first cells of their line, if the author says so", () => {
    const design = documentOf(square(3), { "text|start/f:0;0": text("3"), "text|end/f:0;0": text("2") }, LATIN).toDesign();
    for (const side of ["start", "end"] as const) design.grids.set(side, newBlock("g1", "square", { axis: "x", end: side }, 1, { lines: "solid", frame: "thin" }));
    const document = new DesignDocument(design);
    expect(sightsOf(document)[0]).toMatchObject({ subject: "line", subjects: ["line", 1, 2] });
    mean(document, "m1", 2);
    expect(sightsOf(document)[0]).toMatchObject({ way: "along", subject: 2, items: [["f:0,0 f:1,0", { number: 3 }], ["f:2,0 f:1,0", { number: 2 }]] });
  });

  it("several on a line: their order from the outside, what isn't a number, and the lines without any", () => {
    const [found] = withBlocks({ "end/f:0;0": text("2"), "end/f:0;1": text("1"), "end/f:1;0": text("?") });
    expect(found!.items!.map(([cells, numbers]) => [cells, ...Object.values(numbers as object)])).toEqual([
      ["f:2,0 f:1,0 f:0,0", 1, 1, 2, null], ["f:2,0 f:1,0 f:0,0", 2, 2, 2, null],
      ["f:2,1 f:1,1 f:0,1", null, 1, 1, null],
    ]);
    expect(found).toMatchObject({ bare: ["f:2,2 f:1,2 f:0,2"], unread: ["?"] });
  });

  it("several numbers in one text: a clue for each, as they are read", () => {
    const [found] = withBlocks({ "start/f:0;0": text("3·1"), "end/f:1;0": text("2 1"), "end/f:2;0": text("12") });
    expect(found!.items!.map(([cells, numbers]) => [cells, ...Object.values(numbers as object)])).toEqual([
      ["f:0,0 f:1,0 f:2,0", 3, 1, 2, null], ["f:0,0 f:1,0 f:2,0", 1, 2, 2, null],
      ["f:2,1 f:1,1 f:0,1", 1, 1, 2, null], ["f:2,1 f:1,1 f:0,1", 2, 2, 2, null],
      ["f:2,2 f:1,2 f:0,2", 12, 1, 1, null],
    ]);
    expect(found).toMatchObject({ joined: "3·1", lost: 0 });
    // Each end of a line can have clues of its own.
    expect(found).not.toHaveProperty("bare");
  });

  it("painted ones: the paint that they count, whatever it is", () => {
    const clue = (number: string, backingPaint: "#c8452f" | "#22335c") => text(number, { backing: "place", backingPaint });
    const end = { "fill|g1/f:0,0": fill("#c8452f"), "fill|g1/f:1,0": fill("#22335c") };
    const found = withBlocks({ "start/f:0;1": clue("1", "#c8452f"), "start/f:0;0": clue("", "#22335c"), "start/f:1;0": text("0") }, end);
    // All of them are of one sort, also the 0 without a paint.
    expect(found).toHaveLength(1);
    expect(found[0]!.items!.map(([, numbers]) => Object.values(numbers as object))).toEqual([[1, 1, 2, 1], [1, 2, 2, 2], [0, 0, 0, null]]);
    expect(found[0]!.bare).toEqual(["f:0,2 f:1,2 f:2,2"]);
  });

  it("two looks: each has its own, and both count", () => {
    const found = withBlocks({ "start/f:0;1": digit("1"), "start/f:0;0": text("2") });
    expect(found.map(({ word, items, bare }) => [word, items!.map(([, numbers]) => Object.values(numbers as object).slice(0, 3)), bare!.length])).toEqual([
      ["clue", [[2, 2, 2]], 2], ["clue (2)", [[1, 1, 2]], 2],
    ]);
  });
});
