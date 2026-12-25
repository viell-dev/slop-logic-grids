/** Rules in the author's own words: how they change part by part, and what the engine makes of the design's names in them. */
import { describe, expect, it } from "vitest";
import type { Fitting, Path } from "@logic-grids/engine";
import type { Mark, OwnRule, Tree } from "../document/design";
import type { Size } from "../document/newDesign";
import { readDesign } from "../document/readFile";
import { writeDesign } from "../document/writeFile";
import type { Field } from "../geometry/fields";
import type { Cell } from "../geometry/names";
import { sidesOf } from "../geometry/shape";
import { engine, withEngine } from "../testing/engine";
import { cage, digit, documentOf, dot, meaningOf, rows, square, take, text } from "../testing/meaning";
import { addRule, setRule } from "./edits";
import { isEmpty, partAt, put, takeOut } from "./ownRule";
import { ENGINE_WORDS, type Puzzle } from "./puzzle";

const CELLS: Tree = ["every", "cell"];

describe("A rule of the author's own", () => {
  it("gets a part at any path, and a place for whatever is before it", () => {
    let rule: OwnRule = { must: null };
    expect(isEmpty(rule)).toBe(true);
    rule = put(rule, ["each"], ["$a", null]);
    rule = put(rule, ["each", 1], CELLS);
    rule = put(rule, ["must"], ["="]);
    rule = put(rule, ["must", 2], 3);
    expect(rule).toEqual({ each: ["$a", CELLS], must: ["=", null, 3] });
    rule = put(rule, ["must", 0], "<=");
    expect(rule.must).toEqual(["<=", null, 3]);
    expect([partAt(rule, ["each", 1, 1]), partAt(rule, ["must", 2]), partAt(rule, ["must", 1, 4])]).toEqual(["cell", 3, null]);
    expect(isEmpty(rule)).toBe(false);
  });

  it("loses the part at a path, and then what is around it", () => {
    const rule: OwnRule = { must: ["and", ["not", true], false] };
    let out = takeOut(rule, ["must", 1, 1]);
    expect(out).toEqual({ rule: { must: ["and", ["not", null], false] }, path: ["must", 1, 1] });
    out = takeOut(out.rule, out.path);
    expect(out).toEqual({ rule: { must: ["and", null, false] }, path: ["must", 1] });
    // One of any number of parts leaves no gap.
    expect(takeOut(rule, ["must", 1], true)).toEqual({ rule: { must: ["and", false] }, path: ["must"] });
    out = takeOut(takeOut(out.rule, out.path).rule, ["must"]);
    expect(out).toEqual({ rule: { must: null }, path: ["must"] });
  });

  it("forgets the name of its places together with them", () => {
    const rule: OwnRule = { each: ["$a", CELLS], must: ["=", ["value", "@Write", "$a"], ["count", "$b", ["at", "$a", "cell"], ["value", "@Shade", "$b"]]] };
    expect(takeOut(rule, ["each"]).rule).toEqual({ must: ["=", ["value", "@Write", null], ["count", "$b", ["at", null, "cell"], ["value", "@Shade", "$b"]]] });
  });
});

const START = {
  "text|g1/f:0,0": digit("1"),
  "area|#1": cage("0,1", "0,2"),
  "text|g1/f:0,1#0": text("12", { size: 0.3 }),
  "area|#2": cage("1,1", "2,1"),
  "text|g1/f:1,1#0": text("3", { size: 0.3 }),
  "symbol|g1/e:1,0,W": dot(),
} satisfies Record<string, Mark>;
const END = rows(".23", "312", "231");
const RULE: OwnRule = {
  each: ["$a", ["given", "@m1"]],
  must: ["<=", ["sum", "$b", ["at", "$a", "cell"], ["value", "@Write", "$b"]], ["value", "number", "$a"]],
};

describe("The file of a design", () => {
  it("keeps such a rule with the names of the design, finished or not", () => {
    const document = documentOf(square(3), START, END);
    const { drawn, puzzle } = meaningOf(document);
    const unfinished: OwnRule = { must: ["not", null] };
    addRule(document, RULE, drawn, puzzle.sights);
    addRule(document, unfinished, drawn, puzzle.sights);
    const file = writeDesign(document.toDesign());
    const again = readDesign(file);
    expect(again.meaning!.rules).toEqual([RULE, unfinished]);
    expect(writeDesign(again)).toBe(file);
    // The marks that a rule speaks about keep their name.
    expect(Object.keys(again.meaning!.marks)).toEqual(["m1"]);

    const broken = JSON.parse(file) as { meaning: { rules: object[] } };
    broken.meaning.rules = [{ each: ["cell"], must: null }];
    expect(() => readDesign(JSON.stringify(broken))).toThrow("A rule has a name for each of its places.");
  });
});

describe.runIf(withEngine)("The engine", () => {
  const LONG = { ms: 20_000 };
  const build = (puzzle: Puzzle, rule: OwnRule) => {
    const told = engine.build(puzzle.file([rule]), { rule: 0 });
    if ("problems" in told) throw new Error(told.problems.map((one) => one.text).join("\n"));
    return told;
  };

  it("reads such a rule and names its parts as the design does", () => {
    const { puzzle } = meaningOf(documentOf(square(3), START, END));
    const file = puzzle.file([RULE]);
    expect(engine.read(file).problems).toEqual([]);
    expect(engine.check(file, puzzle.answer(), LONG)).toEqual({ verdict: "right" });
    expect(puzzle.keepOwn(build(puzzle, RULE).rule as OwnRule)).toEqual(RULE);
  });

  it("takes a ready-made rule apart into one that says the same", () => {
    const document = documentOf(square(3), START, END);
    take(document, "add up", "m1");
    let { puzzle, drawn } = meaningOf(document);
    const own = puzzle.keepOwn(build(puzzle, document.meaning.rules[0] as unknown as OwnRule).rule as OwnRule);
    const broken = { verdict: "wrong", broken: [{ rule: 0, places: ["cage 1"] }] };
    expect(engine.check(puzzle.file(document.meaning.rules), puzzle.answer(), LONG)).toMatchObject(broken);
    setRule(document, 0, own, drawn, puzzle.sights);
    ({ puzzle, drawn } = meaningOf(document));
    expect(document.meaning.rules).toEqual([own]);
    expect(engine.check(puzzle.file(document.meaning.rules), puzzle.answer(), LONG)).toMatchObject(broken);
  });

  /** Puts everything that fits into every gap, some gaps deep, and tells which words of its own the engine uses. */
  function wordsOf(puzzle: Puzzle): Set<string> {
    const words = new Set<string>();
    const listen = (tree: Tree, isHead = false): void => {
      if (Array.isArray(tree)) tree.forEach((part, i) => listen(part, i === 0));
      // What a list begins with is the name of a piece.
      else if (typeof tree === "string" && !isHead && !tree.startsWith("$") && !puzzle.meant(tree)) words.add(tree);
    };
    const tried = new Set<string>();
    const fill = (rule: OwnRule, path: Path, depth: number): void => {
      const told = engine.fill(puzzle.file([rule]), { rule: 0, path });
      if ("problems" in told) throw new Error(told.problems.map((one) => one.text).join("\n"));
      for (const { with: part } of told.fits as (Fitting & { with: Tree })[]) {
        listen(part);
        // Each piece is looked into once, wherever it is offered.
        const name = JSON.stringify(part);
        if (!Array.isArray(part) || tried.has(name) || !depth) continue;
        tried.add(name);
        const next = put(rule, path, puzzle.keepPart(part));
        const seek = (parts: readonly unknown[]): void => {
          for (const one of parts as { path: Path; gap?: string; choices?: { with: Tree }[]; parts?: unknown[] }[]) {
            for (const { with: word } of one.choices ?? []) listen(word, one.path.at(-1) === 0);
            if (one.gap !== undefined && !one.choices) fill(next, one.path, depth - 1);
            if (one.parts) seek(one.parts);
          }
        };
        seek(build(puzzle, next).blocks);
      }
    };
    fill({ each: ["$z", CELLS], must: null }, ["must"], 3);
    fill({ must: null }, ["each"], 2);
    return words;
  }

  const boards: [string, Size][] = [["square", square(3)], ["triangle", { kind: "triangle", side: 2 }]];
  it.each(boards)("has no word that a mark could be called by, on a %s", (_, size) => {
    const [{ cells, lattice }] = documentOf(size, {}).fields.list as [Field];
    const [one, two] = [...cells] as [Cell, Cell];
    const document = documentOf(size, {
      "area|#1": { ...cage(), cells: [one] }, [`text|${one}#0`]: text("3", { size: 0.3 }), [`symbol|${sidesOf(lattice, one)[0]}`]: dot(),
    }, { [`text|${two}`]: digit("1") });
    const words = wordsOf(meaningOf(document).puzzle);
    expect(words.size).toBeGreaterThan(15);
    expect([...words].filter((word) => !ENGINE_WORDS.has(word))).toEqual([]);
  });
});
