import { describe, expect, it } from "vitest";
import type { Check, Proof } from "@logic-grids/engine";
import type { BorderMark, Key, LineMark, Mark, MeantRule, Play, SymbolMark } from "../document/design";
import { newBlock } from "../document/clueBlocks";
import { DesignDocument } from "../document/document";
import { newDesign, type Size } from "../document/newDesign";
import { readDesign } from "../document/readFile";
import { writeDesign } from "../document/writeFile";
import type { Field } from "../geometry/fields";
import type { Cell, Place } from "../geometry/names";
import { sidesOf } from "../geometry/shape";
import { engine, withEngine } from "../testing/engine";
import { cage, digit, documentOf, dot, entriesOf, fill, line, meaningOf as read, offersFor, rows, square, take, text } from "../testing/meaning";
import { marksOfRule, type Drawn } from "./drawn";
import { bringTogether, changeMeaning, countAsWalls, fillIn, removeRule, tellApart } from "./edits";
import { layerWords, numberWords, type Entered, type Layer, type Value } from "./entered";
import { Puzzle } from "./puzzle";

const LONG = { ms: 20_000 };
/** The parts of a file for the engine that a drawing decides. */
interface File { layers: Record<string, object>; known: Record<string, Record<Place, Value>>; areas: object }
const wrong = (document: DesignDocument) => {
  const entered = entriesOf(document);
  return "why" in entered ? entered : null;
};

const said = (puzzle: Puzzle, rules: readonly MeantRule[]) => {
  const answer = engine.say(puzzle.file(rules));
  if ("problems" in answer) throw new Error(answer.problems.map((one) => one.text).join("\n"));
  return answer.rules;
};
/** Four by four with some dots and two cages, and one answer. */
const START = {
  "text|g1/f:0,0": digit("1"),
  "text|g1/f:1,1": digit("4"),
  "area|#1": cage("0,1", "0,2"),
  "text|g1/f:0,1#0": text("7", { size: 0.3 }),
  "area|#2": cage("2,2", "3,2"),
  "text|g1/f:2,2#0": text("3", { size: 0.3 }),
  "symbol|g1/e:1,0,W": dot(),
  "symbol|g1/e:3,1,W": dot(),
  "symbol|g1/e:0,3,N": dot(),
  "symbol|g1/e:3,1,N": dot(),
  "symbol|g1/e:2,2,N": dot(),
} satisfies Record<Key, Mark>;
const END = rows(".234", "3.12", "4321", "2143");

function withRules(end: Record<Key, Mark> = END) {
  const document = documentOf(square(4), START, end);
  take(document, "no repeats");
  take(document, "add up", idOf(document, "area"));
  take(document, "so many times", idOf(document, "symbol"));
  return document;
}
const idOf = (document: DesignDocument, kind: string) => read(document).drawn.find(({ sort }) => sort.kind === kind)!.id;
const summary = (drawn: readonly Drawn[]) => drawn.map(({ id, sort, keys }) => [id, sort.kind, sort.on ?? "", keys.length]);

describe("What was drawn", () => {
  it("is sorted by look and by the places that it stands on, without what is printed of the answer", () => {
    const { drawn } = read(documentOf(square(4), { ...START, "symbol|g1/f:3,3": dot(), "symbol|g1/e:3,3,W": dot("#ff0000") }, END));
    expect(summary(drawn)).toEqual([["m1", "area", "", 2], ["m2", "symbol", "side", 5], ["m3", "symbol", "side", 1], ["m4", "symbol", "cell", 1]]);
    expect([...drawn[0]!.labels]).toEqual([["area|#1", "text|g1/f:0,1#0"], ["area|#2", "text|g1/f:2,2#0"]]);
  });

  it.runIf(withEngine)("keeps the marks of a rule together when more are drawn or all of them are gone", () => {
    const document = withRules();
    const before = summary(read(document).drawn);
    document.edit((draft) => draft.set("start", "symbol|g1/e:1,3,W", dot()));
    expect(summary(read(document).drawn).find(([, kind]) => kind === "symbol")![3]).toBe(6);
    document.edit((draft) => { for (const key of read(document).drawn.find(({ sort }) => sort.kind === "symbol")!.keys) draft.set("start", key, undefined); });
    expect(summary(read(document).drawn).map(([id, kind]) => [id, kind]).sort()).toEqual(before.map(([id, kind]) => [id, kind]).sort());
    expect(read(document).drawn.find(({ sort }) => sort.kind === "symbol")!.keys).toEqual([]);
  });
});

describe("What the player enters", () => {
  it("is read from End, and the author can say something else", () => {
    const document = documentOf(square(4), START, END);
    let [layer] = read(document).entered.layers as [Layer];
    expect(layerWords(layer)).toBe("Digits: 1 to 4");
    expect([...layer.printed]).toEqual([["g1/f:0,0", 1], ["g1/f:1,1", 4]]);
    expect(layer.end.size).toBe(14);
    expect([layer.misprinted, layer.odd, layer.open]).toEqual([[], [], []]);
    changeMeaning(document, (meaning) => ({ ...meaning, numbers: { from: 1, to: 3 }, empty: true }));
    [layer] = read(document).entered.layers as [Layer];
    expect(layer.numbers).toEqual([1, 2, 3]);
    expect(layer.empty).toBe(true);
    expect(layer.misprinted).toEqual(["g1/f:1,1"]);
    expect(layer.odd).toHaveLength(3);
    document.undo();
    expect(read(document).entered.layers[0]!.numbers).toEqual([1, 2, 3, 4]);
  });

  it("keeps what is printed, also where End has something else", () => {
    const document = documentOf(square(4), START, { ...END, "text|g1/f:0,0": digit("3"), "text|g1/f:1,1": digit("4") });
    const { entered: { layers: [layer] }, puzzle } = read(document);
    expect([...layer!.printed]).toEqual([["g1/f:0,0", 1], ["g1/f:1,1", 4]]);
    expect(layer!.odd).toEqual(["g1/f:0,0"]);
    expect((JSON.parse(puzzle.file([])) as File).known).toEqual({ digit: { "f:0,0": 1, "f:1,1": 4 } });
    expect(puzzle.answer().digit).not.toHaveProperty("f:0,0");
  });

  /** What the engine is told, of a grid of three by three. */
  const told = (start: Record<Key, Mark>, end: Record<Key, Mark>, play?: Play) => {
    const document = documentOf(square(3), start, end);
    if (play) document.edit((draft) => draft.set("play", "settings", play));
    const { entered, puzzle } = read(document);
    return { entered, words: entered.layers.map(layerWords), file: JSON.parse(puzzle.file([])) as File, answer: puzzle.answer() };
  };

  it("can be letters, or symbols that are written", () => {
    const letters = told({ "text|g1/f:0,0": digit("B") }, rows(".AC", "CBA", "ACB"));
    expect(letters.words).toEqual(["Letters: A, B, and C"]);
    expect(letters.file.layers).toEqual({ letter: { on: "cell", names: ["A", "B", "C"] } });
    expect(letters.file.known).toEqual({ letter: { "f:0,0": 2 } });
    expect(letters.answer.letter).toMatchObject({ "f:1,0": 1, "f:2,0": 3 });
    // With one key there is nothing to choose from.
    const tents = told({}, rows("▲..", "..▲", "..."), { answers: { Write: { name: "Tent" } } });
    expect(tents.words).toEqual(["Tent: in cells"]);
    expect([tents.file.layers, tents.answer]).toEqual([{ tent: { on: "cell" } }, { tent: { "f:0,0": true, "f:2,1": true } }]);
  });

  it("can be cells that are shaded, in one colour or in several", () => {
    const start = { "fill|g1/f:0,0": fill("#223355"), "fill|g1/f:2,2": fill("#888888") };
    const one = told(start, { "fill|g1/f:1,1": fill("#223355") });
    expect(one.words).toEqual(["Shade: in cells"]);
    expect(one.file).toMatchObject({ layers: { shade: { on: "cell" } }, known: { shade: { "f:0,0": true } } });
    expect(one.answer).toEqual({ shade: { "f:1,1": true } });
    // The grey cell is one that the player can't shade, if everything else is.
    const all = Object.fromEntries(["1,0", "2,0", "0,1", "1,1", "2,1", "0,2", "1,2"].map((cell) => [`fill|g1/f:${cell}`, fill("#223355")]));
    expect(told(start, all).file.known).toEqual({ shade: { "f:0,0": true, "f:2,2": false } });

    const two = told({}, { "fill|g1/f:0,0": fill("#c8452f"), "fill|g1/f:1,0": fill("#22335c") });
    expect(two.words).toEqual(["Colours: red and navy"]);
    expect(two.file.layers).toEqual({ colour: { on: "cell", names: ["red", "navy"], empty: true } });
    expect(two.answer).toEqual({ colour: { "f:0,0": 1, "f:1,0": 2 } });
  });

  it("can be symbols in cells, on sides or on corners", () => {
    const star = { look: { shape: "star", ink: "auto", size: 0.6 } } as SymbolMark;
    expect(told({}, { "symbol|g1/f:1,1": star })).toMatchObject({ words: ["Star: in cells"], answer: { star: { "f:1,1": true } } });
    expect(told({}, { "symbol|g1/v:1,1": dot() })).toMatchObject({ words: ["Dot: on corners"], file: { layers: { dot: { on: "corner" } } } });
    expect(told({}, { "symbol|g1/f:1,1": star, "symbol|g1/f:0,1": dot() }).file.layers).toMatchObject({ symbol: { names: ["automatic dot", "automatic star"], empty: true } });
  });

  it("can be a line along sides, a line from cell to cell, or walls", () => {
    const side = { look: { ink: "#223355", width: 0.1, dash: "solid" } } as BorderMark;
    const along = told({ "border|g1/e:0,0,N": side }, { "border|g1/e:0,0,W": side });
    expect(along.words).toEqual(["Line: along the sides of cells"]);
    expect(along.file).toMatchObject({ layers: { line: { on: "side" } }, known: { line: { "e:0,0,N": true } } });
    expect(along.answer).toEqual({ line: { "e:0,0,W": true } });

    const through = told({ "line|#1": line(["0,0", "1,0"]) }, { "line|#1": line(["1,0", "1,1", "0,1"]) });
    expect(through.words).toEqual(["Line: from cell to cell"]);
    expect(through.file).toMatchObject({ layers: { line: { on: "inner side" } }, known: { line: { "e:1,0,W": true } } });
    expect(through.answer).toEqual({ line: { "e:1,1,N": true, "e:1,1,W": true } });

    const walls = Object.fromEntries(["e:1,0,W", "e:1,1,W", "e:1,2,W"].map((place) => [`border|g1/${place}`, side]));
    const areas = told({ "border|g1/e:1,0,W": side }, walls, { borders: "divide", answers: { Divide: { name: "Room" } } });
    expect(areas.words).toEqual(["Walls that divide the grid into rooms"]);
    expect(areas.file).toMatchObject({ layers: { wall: { on: "inner side" } }, areas: { room: { walls: "wall" } }, known: { wall: { "e:1,0,W": true } } });
    expect(areas.answer).toEqual({ wall: { "e:1,1,W": true, "e:1,2,W": true } });
  });

  it("can go on from printed walls that look different, if the author says so", () => {
    const wall = (ink: BorderMark["look"]["ink"]): BorderMark => ({ look: { ink, width: 0.1, dash: "solid" } });
    const document = documentOf(square(3), { "border|g1/e:1,0,W": wall("#c8452f") }, { "border|g1/e:0,1,N": wall("#223355"), "border|g1/e:1,1,N": wall("#223355"), "border|g1/e:2,1,N": wall("#223355") });
    const locks = [{ look: wall("#c8452f").look, role: "scenery" as const }];
    document.edit((draft) => draft.set("play", "settings", { borders: "divide", answers: { Divide: { name: "Room", locks } } }));
    const printed = () => [...read(document).entered.layers[0]!.printed.keys()];
    const { drawn } = read(document);
    expect([drawn.map(({ sort, keys }) => [sort.kind, keys.length]), printed()]).toEqual([[["border", 1]], []]);
    countAsWalls(document, drawn[0]!);
    expect([read(document).drawn, printed()]).toEqual([[], ["g1/e:1,0,W"]]);
    expect(document.play).toEqual({ borders: "divide", answers: { Divide: { name: "Room", locks: [{ look: wall("#c8452f").look, role: "given" }] } } });
    document.undo();
    expect(printed()).toEqual([]);
  });

  it("can be several things at once", () => {
    const { words, answer, file } = told({}, { ...rows("12.", "...", "..."), "fill|g1/f:1,0": fill("#223355"), "line|#1": line(["1,1", "2,1"]) });
    expect(words).toEqual(["Digits: 1 and 2", "Shade: in cells", "Line: from cell to cell"]);
    expect(Object.keys(file.layers)).toEqual(["digit", "shade", "line"]);
    // Every cell needs a digit, and the others don't have one yet.
    const unknown = Object.fromEntries(["2,0", "0,1", "1,1", "2,1", "0,2", "1,2", "2,2"].map((cell) => [`f:${cell}`, null]));
    expect(answer).toEqual({ digit: { ...unknown, "f:0,0": 1, "f:1,0": 2 }, shade: { "f:1,0": true }, line: { "e:2,1,W": true } });
  });

  it("can be something that rules can't speak about, and says so", () => {
    expect(wrong(documentOf(square(3), {}))).toMatchObject({ nothing: true });
    const look: LineMark["look"] = { ink: "auto", width: 0.1, dash: "solid", ends: ["none", "none"] };
    for (const [end, why] of [
      [rows("AB", "BA"), null],
      [{ "text|g1/f:0,0": digit("CAT") }, "Write: The player writes whole words."],
      [{ "line|#1": { look: { ...look, apart: true }, runs: [["g1/f:0,0", "g1/f:1,0"]] } }, "Connect: Each line counts on its own."],
      [{ "line|#1": { look, runs: [["g1/f:0,0", "g1/f:1,1"]] } }, "Connect: It also goes through corners."],
      [{ "border|g1/h:1,0,W,0": { look: { ink: "auto", width: 0.1, dash: "solid" } } }, "Trace: It also draws half a side, or cuts through cells."],
      [{ "symbol|g1/f:0,0#1": dot() }, "Place: It goes on spots."],
    ] as [Record<Key, Mark>, string | null][]) {
      const found = wrong(documentOf(square(3), {}, end));
      expect(found?.why ?? null, JSON.stringify(end)).toBe(why && `${why} Rules can't speak about that yet.`);
    }
  });
});

describe.runIf(withEngine)("A drawing with rules", () => {
  it("has the verdict that the puzzle deserves", () => {
    const document = withRules();
    const { puzzle, entered } = read(document);
    const file = puzzle.file(document.meaning.rules);
    expect(engine.read(file).problems).toEqual([]);
    expect(said(puzzle, document.meaning.rules)).toEqual([
      "No digit repeats in a row or column.", "The digits in a cage add up to its number.", "Where there is a dot between two cells, one digit is 2 times the other.",
    ]);
    expect(engine.check(file, puzzle.answer(), LONG)).toEqual({ verdict: "right" });
    const proof = engine.prove(file, LONG) as Proof;
    expect(proof.verdict).toBe("one");
    const [{ printed, end }] = entered.layers as [Layer];
    expect(new Map([...puzzle.values(proof.answers[0]!)[0]!].sort())).toEqual(new Map([...printed, ...end].sort()));
  });

  it("has more than one answer without one of them, and none with a wrong one", () => {
    const document = withRules();
    removeRule(document, 1);
    let { puzzle } = read(document);
    expect((engine.prove(puzzle.file(document.meaning.rules), LONG) as Proof).verdict).toBe("more");
    document.undo();
    fillIn(document, 2, "times", 4);
    ({ puzzle } = read(document));
    expect((engine.prove(puzzle.file(document.meaning.rules), LONG) as Proof).verdict).toBe("none");
  });

  it("names what End breaks by its cells and marks", () => {
    const document = withRules();
    const { puzzle, entered } = read(document);
    const check = engine.check(puzzle.file(document.meaning.rules), puzzle.answer(), LONG) as Check;
    expect(check).toEqual({ verdict: "right" });
    document.edit((draft) => { draft.set("end", "text|g1/f:2,2", digit("1")); draft.set("end", "text|g1/f:3,2", digit("4")); });
    const now = read(document);
    const { broken } = engine.check(now.puzzle.file(document.meaning.rules), now.puzzle.answer(), LONG) as Check & { broken: { rule: number; places: string[] }[] };
    expect(broken.map(({ rule }) => rule)).toEqual([0, 1, 2]);
    expect(broken[1]!.places.map((place) => now.puzzle.spot(place))).toEqual([{ cells: ["g1/f:2,2", "g1/f:3,2"], keys: ["area|#2", "text|g1/f:2,2#0"] }]);
    expect(broken[0]!.places.map((place) => now.puzzle.spot(place).cells.length)).toEqual(broken[0]!.places.map(() => 4));
  });

  it("offers only rules about the marks that were asked for", () => {
    const { puzzle } = read(documentOf(square(4), START, END));
    expect(offersFor(puzzle, "m2").map(({ use }) => use)).toEqual(expect.arrayContaining(["differ by", "so many times", "two add up"]));
    expect(offersFor(puzzle, "m2").map(({ use }) => use)).not.toContain("add up");
    expect(offersFor(puzzle, "m1").map(({ use }) => use)).toContain("add up");
    expect(offersFor(puzzle).map(({ use }) => use)).toContain("no repeats");
  });

  it("tells the clues at each side apart when they mean different things", () => {
    const design = documentOf(square(3), { "text|left/f:0;0": text("2"), "text|left/f:1;0": text("1"), "text|top/f:0;0": text("3") }, rows("132", "321", "213")).toDesign();
    for (const [id, axis] of [["left", "x"], ["top", "y"]] as const) design.grids.set(id, newBlock("g1", "square", { axis, end: "start" }, 1, { lines: "solid", frame: "thin" }));
    const document = new DesignDocument(design);
    const sentences = () => said(read(document).puzzle, document.meaning.rules);
    const clue = () => read(document).drawn[0]!;
    take(document, "visible from the start", "m1");
    expect(clue().sides).toEqual(["left", "top"]);
    tellApart(document, clue(), read(document).drawn);
    expect(sentences()).toEqual(["left", "top"].map((side) => `The number of a ${side} clue is how many of its digits are larger than all before them.`));
    removeRule(document, 1);
    expect(document.meaning.marks).toMatchObject({ m1: { side: "left" }, m2: { side: "top" } });
    expect(readDesign(writeDesign(document.toDesign())).meaning).toEqual(document.meaning);
    take(document, "add up", "m2");
    // One that is drawn at another side is of a sort of its own.
    document.edit((draft) => {
      draft.set("grids", "right", newBlock("g1", "square", { axis: "x", end: "end" }, 1, { lines: "solid", frame: "thin" }));
      draft.set("start", "text|right/f:0;0", text("2"));
    });
    expect(read(document).drawn.map(({ id, sort }) => [id, sort.side])).toEqual([["m1", "left"], ["m2", "top"], ["m3", "right"]]);
    bringTogether(document, clue());
    expect(Object.keys(document.meaning.marks)).toEqual(["m1"]);
    expect(sentences()).toEqual(["The number of a clue is how many of its digits are larger than all before them.", "The digits in a clue add up to its number."]);
    expect(clue()).toMatchObject({ keys: { length: 4 }, sides: ["left", "right", "top"] });
  });

  it("only knows that a line without a clue has no run when a rule says so", () => {
    const design = documentOf(square(3), { "text|start/f:0;0": text("1·1"), "text|start/f:1;0": text("1") }, { "fill|g1/f:0,0": fill("#22335c"), "fill|g1/f:2,0": fill("#22335c"), "fill|g1/f:1,1": fill("#22335c") }).toDesign();
    design.grids.set("start", newBlock("g1", "square", { axis: "x", end: "start" }, 1, { lines: "solid", frame: "thin" }));
    const document = new DesignDocument(design);
    expect(take(document, "runs", "m1")).toBe(0);
    const file = () => read(document).puzzle.file(document.meaning.rules);
    expect(engine.read(file()).notes).toEqual([expect.objectContaining({ about: "line without a clue" })]);
    expect(offersFor(read(document).puzzle, "m1").map(({ use }) => use)).not.toContain("nothing in it");
    expect(take(document, "none in it", "m1")).toBe(1);
    const { puzzle } = read(document);
    expect(said(puzzle, document.meaning.rules)[1]).toBe("No cell of a line without a clue has shade.");
    expect(engine.read(file()).notes ?? []).toEqual([]);
    expect(marksOfRule(document.meaning.rules[1]!)).toEqual(["m1"]);
    // With all clues gone, the rule stays and says nothing.
    document.edit((draft) => { for (const y of [0, 1]) draft.set("start", `text|start/f:${y};0`, undefined); });
    expect(engine.read(file()).problems).toEqual([]);
  });

  it("knows which cells a line passes, from its bulb on", () => {
    const document = documentOf(square(3), {
      "line|#1": line(["0,0", "1,0", "2,0"], ["none", "bulb"]),
      "line|#2": line(["0,2", "1,2"], ["none", "bulb"]),
    }, rows("321", "...", "21."));
    const { drawn, puzzle, entered } = read(document);
    expect(drawn).toHaveLength(1);
    expect(puzzle.about("m1")).toEqual([{ about: "line", ordered: true }]);
    take(document, "in order", "m1");
    // Nothing is wrong, though something is missing. From the other end on, the digits would fall.
    const file = read(document).puzzle.file(document.meaning.rules);
    expect(engine.check(file, puzzle.answer(), LONG)).toEqual({ verdict: "open", open: [] });
    expect(puzzle.spot("line 1")).toEqual({ cells: ["g1/f:2,0", "g1/f:1,0", "g1/f:0,0"], keys: ["line|#1"] });
  });
});

describe.runIf(withEngine)("An arrow whose ring covers two cells", () => {
  const arrow = (stops: string[], over?: 2): LineMark => ({ ...line(stops, ["ring", "arrow"]), ...(over && { over }) });
  const latin = rows("12345", "23451", "34512", "45123", "51234");
  /** 12 = 3 + 4 + 5, and 5 = 1 + 2 + 2. */
  const arrows = { "line|#1": arrow(["0,0", "1,0", "2,0", "3,0", "4,0"], 2), "line|#2": arrow(["0,4", "1,4", "2,4", "3,3"]) };

  it("gets the rule that reads the number in it, and one that covers a single cell has it as well", () => {
    const document = documentOf(square(5), arrows, latin);
    expect(read(document).drawn).toHaveLength(1);
    expect(take(document, "start is the sum", "m1")).toBe(0);
    const { puzzle } = read(document);
    const file = puzzle.file(document.meaning.rules);
    expect(said(puzzle, document.meaning.rules)).toEqual(["The number at the start of a line is the sum of the digits after it."]);
    expect(engine.read(file)).toMatchObject({ problems: [] });
    expect(engine.check(file, puzzle.answer(), LONG)).toMatchObject({ verdict: "right" });
    // 21 isn't the sum of 3, 4 and 5.
    document.edit((draft) => { for (const [key, mark] of Object.entries(rows("21"))) draft.set("end", key, mark); });
    expect(engine.check(file, read(document).puzzle.answer(), LONG)).toMatchObject({ verdict: "wrong" });
  });

  it("reads the number as it stands on the page, whichever way the arrow goes", () => {
    // 12 = 5 + 4 + 3, and the ring begins at the 2.
    const document = documentOf(square(5), { "line|#1": arrow(["1,0", "0,0", "1,1", "2,1", "3,1"], 2) }, rows("12345", "15432", "11111", "11111", "11111"));
    take(document, "start is the sum", "m1");
    const { puzzle } = read(document);
    expect(engine.check(puzzle.file(document.meaning.rules), puzzle.answer(), LONG)).toMatchObject({ verdict: "right" });
  });

  it("is no clue by that, so a rule about cells that stay empty can be about it", () => {
    const { puzzle } = read(documentOf(square(5), { "line|#1": arrow(["0,0", "1,0", "2,0"], 2) }, { "fill|g1/f:4,4": fill("#22335c") }));
    expect(offersFor(puzzle, "m1").map(({ use }) => use)).toContain("none in it");
  });
});

/** A grid where every cell takes a 1 or a 2. */
const onesAndTwos = (grid: Field): Entered => ({
  grids: [grid], layers: [{ tool: "Write", word: "digit", on: "cell", places: [...grid.cells], numbers: [1, 2], empty: false, printed: new Map(), end: new Map(), misprinted: [], odd: [], open: [] }],
});

/** Every line of the engine is asked for its cells by breaking a rule there, on boards that also have holes. */
describe.runIf(withEngine)("Places have the names of the engine", () => {
  const boards: [string, Size][] = [["square", square(4)], ["triangle", { kind: "triangle", side: 2 }]];
  it.each(boards)("cells, sides and corners of a %s", (kind, size) => {
    const document = documentOf(size, {}, { "text|x": digit("1") });
    const [grid] = document.fields.list;
    const cells = [...grid!.cells];
    const puzzle = new Puzzle(document, onesAndTwos(grid!), []);
    const names = (each: string) => {
      const file = JSON.parse(puzzle.file([])) as Record<string, unknown>;
      const rule = { each: ["c", ["every", each]], must: ["=", 1, 2] };
      const { broken } = engine.check(JSON.stringify({ ...file, rules: [rule] }), puzzle.answer([new Map(cells.map((cell) => [cell, 1]))]), LONG) as { broken: { places: string[] }[] };
      return broken[0]!.places;
    };
    const { lattice } = grid!;
    expect(new Set(names("cell").flatMap((name) => puzzle.spot(name).cells))).toEqual(new Set(cells));
    const sides = new Set(cells.flatMap((cell) => sidesOf(lattice, cell)));
    expect(new Set(names("side").map((name) => `g1/${name}`))).toEqual(sides);
    for (const name of names("side")) expect(puzzle.spot(name).cells).toEqual(lattice.beside(`g1/${name}`).filter((cell) => cells.includes(cell)));
    const corners = new Set(cells.flatMap((cell) => lattice.corners(cell)));
    expect(new Set(names("corner").map((name) => `g1/${name}`))).toEqual(corners);
    expect(kind).toBe(grid!.grid.kind);
  });

  it.each(boards)("lines of a %s", (_, size) => {
    const design = newDesign(size);
    const [id, grid] = [...design.grids][0]!;
    // A row that is cut in two still is one line, and one without any cell is none.
    if (grid.kind === "square") grid.cells = [[0, 0, 0], [0, 2, 3], [2, 0, 3], [3, 1, 3]];
    else if (grid.kind === "triangle") grid.cells = [[0, 3, 4], [0, 6, 7], [1, 1, 7], [3, 2, 5]];
    const document = new DesignDocument({ ...design, grids: new Map([[id, grid]]) });
    const field = document.fields.get("g1")!;
    const cells = [...field.cells];
    const puzzle = new Puzzle(document, onesAndTwos(field), []);
    const families = field.grid.kind === "square" ? ["row", "column"] : ["row", "falling strip", "rising strip"];
    const base = JSON.parse(puzzle.file([])) as Record<string, unknown>;
    for (const family of families) {
      const count = new Set(cells.map((cell) => puzzle.spot(`${family} 1`).cells.includes(cell))).size;
      expect(count).toBeGreaterThan(0);
      // A line breaks this exactly when it has the cell that holds the only 2.
      const rule = { each: ["g", ["lines", family]], must: ["=", 0, ["count", "x", ["where", "y", ["at", "g", "cell"], ["=", 2, ["value", "digit", "y"]]]]] };
      for (const cell of cells) {
        const answer = puzzle.answer([new Map(cells.map((one): [Cell, number] => [one, one === cell ? 2 : 1]))]);
        const { broken } = engine.check(JSON.stringify({ ...base, rules: [rule] }), answer, LONG) as { broken: { places: string[] }[] };
        expect(broken[0]!.places).toHaveLength(1);
        expect(puzzle.spot(broken[0]!.places[0]!).cells, `${family} of ${cell}`).toContain(cell);
      }
    }
  });
});

describe.runIf(withEngine)("The file of a design", () => {
  it("keeps the rules, and is as old as it can be without them", () => {
    const document = withRules();
    changeMeaning(document, (meaning) => ({ ...meaning, numbers: { from: 1, to: 4 } }));
    const file = writeDesign(document.toDesign());
    expect(JSON.parse(file).version).toBe(13);
    const again = readDesign(file);
    expect(again.meaning).toEqual(document.meaning);
    expect(writeDesign(again)).toBe(file);
    for (let i = 0; i < 4; i++) document.undo();
    expect(document.toDesign().meaning).toBeUndefined();
    expect(JSON.parse(writeDesign(document.toDesign())).version).toBe(6);
  });
});
