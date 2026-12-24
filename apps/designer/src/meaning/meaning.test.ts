import { describe, expect, it } from "vitest";
import type { Check, Offers, Proof, Sentences } from "@logic-grids/engine";
import type { AreaMark, BorderMark, Design, FillMark, Ink, Key, LineMark, Mark, MeantRule, SymbolMark, TextMark } from "../document/design";
import { DesignDocument } from "../document/document";
import { newDesign, type Size } from "../document/newDesign";
import { readDesign } from "../document/readFile";
import { writeDesign } from "../document/writeFile";
import type { Cell } from "../geometry/names";
import { sidesOf } from "../geometry/shape";
import { propose } from "../play/proposal";
import { engine, withEngine } from "../testing/engine";
import { drawnIn, printedIn, type Drawn } from "./drawn";
import { addRule, changeMeaning, fillIn, removeRule } from "./edits";
import { enteredIn, numberWords, type Entered } from "./entered";
import { Puzzle } from "./puzzle";

const LONG = { ms: 20_000 };
const text = (words: string, look: object = {}): TextMark => ({ look: { ink: "auto", size: 0.6, weight: 400, face: "sans", ...look }, text: words });
const digit = (words: string) => text(words, { ink: "#2f6fbf" });
const dot = (ink: Ink = "auto"): SymbolMark => ({ look: { shape: "dot", ink, size: 0.24 } });
const cage = (...cells: string[]): AreaMark => ({ look: { outline: "dashes", ink: "auto", width: 0.04 }, cells: cells.map((cell) => `g1/f:${cell}`) });
const line = (stops: string[], ends: [LineMark["look"]["ends"][0], LineMark["look"]["ends"][1]] = ["none", "none"]): LineMark =>
  ({ look: { ink: "auto", width: 0.1, dash: "solid", ends }, runs: [stops.map((stop) => `g1/f:${stop}`)] });

function documentOf(size: Size, start: Record<Key, Mark>, end: Record<Key, Mark> = {}): DesignDocument {
  return new DesignDocument({ ...newDesign(size), start: new Map(Object.entries(start)), end: new Map(Object.entries(end)) } as Design);
}
const square = (size: number): Size => ({ kind: "square", columns: size, rows: size });
/** The digits of an answer, row by row. */
const rows = (...lines: string[]): Record<Key, Mark> =>
  Object.fromEntries(lines.flatMap((digits, y) => [...digits].flatMap((one, x) => (one === "." ? [] : [[`text|g1/f:${x},${y}`, digit(one)]]))));

/** Everything that the view works out, with the word of a kind as the word for its marks. */
function read(document: DesignDocument) {
  const proposal = propose(document);
  const drawn = drawnIn(document, printedIn(proposal));
  const entered = enteredIn(document, proposal);
  if ("why" in entered) throw new Error(entered.why);
  return { drawn, entered, puzzle: new Puzzle(document, entered, drawn.map((one) => ({ ...one, word: one.sort.kind === "symbol" ? "dot" : one.sort.kind === "area" ? "cage" : one.sort.kind }))) };
}
const wrong = (document: DesignDocument) => {
  const proposal = propose(document);
  const entered = enteredIn(document, proposal);
  return "why" in entered ? entered : null;
};

const said = (puzzle: Puzzle, rules: readonly MeantRule[]) => {
  const answer = engine.say(puzzle.file(rules));
  if ("problems" in answer) throw new Error(answer.problems.map((one) => one.text).join("\n"));
  return answer.rules;
};
const offersFor = (puzzle: Puzzle, id?: string) => (engine.offer(puzzle.file([]), puzzle.about(id)) as Offers).offers;
/** Takes up an offer, as a click on it does. */
function take(document: DesignDocument, use: string, id?: string): void {
  const { drawn, puzzle } = read(document);
  const offer = offersFor(puzzle, id).find((one) => one.use === use);
  if (!offer) throw new Error(`${use} is not offered`);
  const choices = new Set(offer.parts.flatMap((part) => (typeof part === "object" && part.choices ? [part.blank] : [])));
  addRule(document, puzzle.keep(offer, choices), drawn);
}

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
    let { entered } = read(document);
    expect(numberWords(entered.numbers)).toBe("1 to 4");
    expect([...entered.printed]).toEqual([["g1/f:0,0", 1], ["g1/f:1,1", 4]]);
    expect(entered.end.size).toBe(14);
    expect([entered.misprinted, entered.odd, entered.open]).toEqual([[], [], []]);
    changeMeaning(document, (meaning) => ({ ...meaning, numbers: { from: 1, to: 3 }, empty: true }));
    ({ entered } = read(document));
    expect(entered.numbers).toEqual([1, 2, 3]);
    expect(entered.empty).toBe(true);
    expect(entered.misprinted).toEqual(["g1/f:1,1"]);
    expect(entered.odd).toHaveLength(3);
    document.undo();
    expect(read(document).entered.numbers).toEqual([1, 2, 3, 4]);
  });

  it("can be something that rules can't speak about, and says so", () => {
    expect(wrong(documentOf(square(3), {}))).toMatchObject({ nothing: true });
    expect(wrong(documentOf(square(3), {}, rows("AB", "BA")))!.why).toContain("whole numbers");
    expect(wrong(documentOf(square(3), {}, { "fill|g1/f:0,0": { look: { paint: "#223355" } } as FillMark }))!.why).toContain("draws");
    expect(wrong(documentOf(square(3), {}, { "border|g1/e:1,0,W": { look: { ink: "#223355", width: 0.1, dash: "solid" } } as BorderMark }))!.why).toContain("draws");
  });
});

describe.runIf(withEngine)("A drawing with rules", () => {
  it("has the verdict that the puzzle deserves", () => {
    const document = withRules();
    const { puzzle, entered } = read(document);
    const file = puzzle.file(document.meaning.rules);
    expect(engine.read(file)).toEqual({ problems: [] });
    expect(said(puzzle, document.meaning.rules)).toEqual([
      "No digit repeats in a line.", "The digits in a cage add up to its number.", "Where there is a dot between two cells, one digit is 2 times the other.",
    ]);
    expect(engine.check(file, puzzle.answer(entered.end), LONG)).toEqual({ verdict: "right" });
    const proof = engine.prove(file, LONG) as Proof;
    expect(proof.verdict).toBe("one");
    expect(new Map([...puzzle.numbers(proof.answers[0]!)].sort())).toEqual(new Map([...entered.printed, ...entered.end].sort()));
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
    const check = engine.check(puzzle.file(document.meaning.rules), puzzle.answer(entered.end), LONG) as Check;
    expect(check).toEqual({ verdict: "right" });
    document.edit((draft) => { draft.set("end", "text|g1/f:2,2", digit("1")); draft.set("end", "text|g1/f:3,2", digit("4")); });
    const now = read(document);
    const { broken } = engine.check(now.puzzle.file(document.meaning.rules), now.puzzle.answer(now.entered.end), LONG) as Check & { broken: { rule: number; places: string[] }[] };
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

  it("knows which cells a line passes, from its bulb on", () => {
    const document = documentOf(square(3), {
      "line|#1": line(["0,0", "1,0", "2,0"], ["none", "bulb"]),
      "line|#2": line(["0,2", "1,2"], ["none", "bulb"]),
    }, rows("321", "...", "21."));
    const { drawn, puzzle, entered } = read(document);
    expect(drawn).toHaveLength(1);
    expect(puzzle.about("m1")).toEqual({ about: "line (2)", ordered: true });
    take(document, "in order", "m1");
    // Only the empty cells are wrong. From the other end on, the digits would fall.
    const { broken } = engine.check(read(document).puzzle.file(document.meaning.rules), puzzle.answer(entered.end), LONG) as { broken: object[] };
    expect(broken).toEqual([{ layer: "digit", places: ["f:0,1", "f:1,1", "f:2,1", "f:2,2"] }]);
    expect(puzzle.spot("line (2) 1")).toEqual({ cells: ["g1/f:2,0", "g1/f:1,0", "g1/f:0,0"], keys: ["line|#1"] });
  });
});

/** Every line of the engine is asked for its cells by breaking a rule there, on boards that also have holes. */
describe.runIf(withEngine)("Places have the names of the engine", () => {
  const boards: [string, Size][] = [["square", square(4)], ["triangle", { kind: "triangle", side: 2 }]];
  it.each(boards)("cells, sides and corners of a %s", (kind, size) => {
    const document = documentOf(size, {}, { "text|x": digit("1") });
    const [grid] = document.fields.list;
    const cells = [...grid!.cells];
    const full: Entered = { grid: grid!, numbers: [1, 2], cells, empty: false, printed: new Map(), end: new Map(), misprinted: [], odd: [], open: cells };
    const puzzle = new Puzzle(document, full, []);
    const names = (each: string) => {
      const file = JSON.parse(puzzle.file([])) as Record<string, unknown>;
      const rule = { each: ["c", ["every", each]], must: ["=", 1, 2] };
      const { broken } = engine.check(JSON.stringify({ ...file, rules: [rule] }), puzzle.answer(new Map(cells.map((cell) => [cell, 1]))), LONG) as { broken: { places: string[] }[] };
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
    const puzzle = new Puzzle(document, { grid: field, numbers: [1, 2], cells, empty: false, printed: new Map(), end: new Map(), misprinted: [], odd: [], open: cells }, []);
    const families = field.grid.kind === "square" ? ["row", "column"] : ["row", "falling strip", "rising strip"];
    const base = JSON.parse(puzzle.file([])) as Record<string, unknown>;
    for (const family of families) {
      const count = new Set(cells.map((cell) => puzzle.spot(`${family} 1`).cells.includes(cell))).size;
      expect(count).toBeGreaterThan(0);
      // A line breaks this exactly when it has the cell that holds the only 2.
      const rule = { each: ["g", ["lines", family]], must: ["=", 0, ["count", "x", ["where", "y", ["at", "g", "cell"], ["=", 2, ["value", "digit", "y"]]]]] };
      for (const cell of cells) {
        const answer = puzzle.answer(new Map(cells.map((one): [Cell, number] => [one, one === cell ? 2 : 1])));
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
