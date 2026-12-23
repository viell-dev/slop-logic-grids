import { describe, expect, it } from "vitest";
import { readPuzzle, type RuleFile, type Tree } from "../src/index.ts";

const board = {
  version: 1,
  grid: { kind: "square", wide: 3, high: 3 },
  layers: { digit: { on: "cell", from: 1, to: 3 }, shade: { on: "cell" }, wall: { on: "inner side" } },
  marks: { dot: { on: "side", at: ["e:1,0,W"] }, clue: { on: "cell", at: { "f:0,0": 2 } } },
  sets: { cage: [{ cells: ["f:0,0", "f:1,0"], sum: 3 }] },
};
const problems = (rules: unknown, over: object = {}) => readPuzzle({ ...board, ...over, rules }).problems;
const told = (must: Tree, rest: Partial<RuleFile> = {}) => problems([{ ...rest, must }]).map(({ path, text }) => `${path?.join("/") ?? ""}: ${text}`);

describe("Reading a rule", () => {
  it("never mistakes one kind of place for another", () => {
    expect(told(["value", "shade", "s"], { each: ["s", ["every", "side"]] })).toEqual(["must: 'shade' lies on cells, not on a side."]);
    expect(told(["value", "wall", "c"], { each: ["c", ["every", "cell"]] })).toEqual(["must: 'wall' lies on sides, not on a cell."]);
    expect(told(["=", 1, ["value", "sum", "c"]], { each: ["c", ["every", "cell"]] })).toEqual(["must/2: 'sum' is written on every cage, not on a cell."]);
    expect(told(["=", 1, ["value", "total", "c"]], { each: ["c", ["given", "cage"]] })).toHaveLength(1);
  });
  it("tells a number from a yes or no, and one place from several", () => {
    expect(told(["count", "c", ["every", "cell"]])).toEqual(["must: This is a number, but a yes or no is needed here."]);
    expect(told(["not", 3])).toEqual(["must/1: This is a number, but a yes or no is needed here."]);
    expect(told(["value", "shade", ["every", "cell"]])).toHaveLength(1);
    expect(told(["<", true, false])).toHaveLength(1);
  });
  it("names what does not exist", () => {
    expect(told(["frobnicate", 1])).toEqual(["must: There is no piece called 'frobnicate'."]);
    expect(told(["value", "shade", "x"], { each: ["c", ["every", "cell"]] })).toEqual(["must/2: Nothing is called 'x' here. Known names: c."]);
    expect(told(["all", "c", ["given", "cog"], true])).toEqual(["must/2/1: The puzzle has no mark or set called 'cog'."]);
    expect(told(["all", "l", ["lines", "falling strip"], true])).toEqual(["must/2/1: 'falling strip' is not a kind of line here. There are: row, column, any."]);
    expect(told(["not", true, false])).toEqual(["must: 'not' takes 1 parts, not 2."]);
    expect(told(["all", "c", ["given", "constructor"], true])).toHaveLength(1);
    expect(told(["toString"])).toHaveLength(1);
  });
  it("does not let two things have one name", () => {
    expect(told(["all", "c", ["every", "cell"], true], { each: ["c", ["every", "cell"]] })).toEqual(["must/1: 'c' already stands for something else here. Take another name."]);
    expect(problems([{ name: "a", must: true }, { name: "a", must: true }])).toHaveLength(1);
    expect(problems([], { marks: { digit: { on: "cell", at: [] } } })).toHaveLength(1);
  });
  it("reports everything that is wrong at once", () => {
    const list = problems([
      { must: ["and", ["value", "wall", 1], ["frobnicate"], ["=", 1, "x"]] },
      { must: ["not", 1] },
      { each: ["c", ["every", "house"]], must: ["value", "shade", "nobody"] },
    ]);
    expect(list.map(({ rule, path }) => [rule, path?.join("/")])).toEqual(expect.arrayContaining([[0, "must/1/2"], [0, "must/2"], [0, "must/3/2"], [1, "must/1"], [2, "each/1/1"], [2, "must/2"]]));
  });
  it("refuses a rule that asks about itself", () => {
    expect(problems([{ name: "a", must: ["holds", "a"] }]).map(({ text }) => text)).toEqual(["This rule asks whether it holds itself."]);
    expect(problems([{ name: "a", must: ["holds", "b"] }, { name: "b", must: ["not", ["holds", "a"]] }])).toHaveLength(2);
  });
  it("asks for the place that another rule speaks about", () => {
    const cage = { name: "cage", claim: true, each: ["g", ["given", "cage"]] as const, must: true };
    expect(problems([cage, { must: ["holds", "cage"] }])).toHaveLength(1);
    expect(problems([cage, { each: ["c", ["every", "cell"]], must: ["holds", "cage", "c"] }])).toHaveLength(1);
    expect(problems([cage, { each: ["g", ["given", "cage"]], must: ["holds", "cage", "g"] }])).toEqual([]);
  });
});

describe("An unfinished rule", () => {
  const gaps: [Tree, string][] = [
    [null, "must"], [["not", null], "must/1"], [["not"], "must/1"], [["=", 1, ["count", "c", null, null]], "must/2/2"],
    [["all", null, ["every", "cell"], true], "must/1"], [["value", null, null], "must/1"], [["every", null], "must/1"], [[], "must"], [[null, 1], "must"],
  ];
  it.each(gaps)("%j has a gap at %s", (must, path) => {
    const { puzzle, problems: found } = readPuzzle({ ...board, rules: [{ must }] });
    expect(puzzle).toBeNull();
    expect(found.every(({ gap }) => gap)).toBe(true);
    expect(found.map((one) => one.path?.join("/"))).toContain(path);
  });
  it("can miss its places, and the rest is still read", () => {
    const found = problems([{ each: ["c", null], must: ["and", ["value", "shade", "c"], null] }]);
    expect(found.map(({ path, gap }) => [path?.join("/"), gap])).toEqual([["each/1", true], ["must/2", true]]);
  });
});

describe("A file that is no puzzle", () => {
  it.each<[string, unknown]>([
    ["nothing", null], ["a list", []], ["a later version", { ...board, version: 2, rules: [] }],
    ["no grid", { ...board, grid: undefined, rules: [] }],
    ["an unknown grid", { ...board, grid: { kind: "hexagon", wide: 2, high: 2 }, rules: [] }],
    ["a grid named after something of JavaScript", { ...board, grid: { kind: "constructor", wide: 2, high: 2 }, rules: [] }],
    ["a set with a number named after something of JavaScript", { ...board, sets: { cage: [{ constructor: "x" }] }, rules: [] }],
    ["a huge grid", { ...board, grid: { kind: "square", wide: 1e6, high: 1e6 }, rules: [] }],
    ["a huge stretch", { ...board, grid: { kind: "square", cells: [[0, 0, 1e6]] }, rules: [] }],
    ["no layers", { ...board, layers: {}, rules: [] }],
    ["a mark outside of the grid", { ...board, marks: { dot: { on: "cell", at: ["f:9,9"] } }, rules: [] }],
    ["a mark with a side where cells are named", { ...board, marks: { dot: { on: "cell", at: ["e:0,0,N"] } }, rules: [] }],
    ["a printed digit that cannot be", { ...board, known: { digit: { "f:0,0": 7 } }, rules: [] }],
    ["a printed digit of another layer", { ...board, known: { digits: { "f:0,0": 1 } }, rules: [] }],
    ["no rules", board],
  ])("%s", (_, file) => {
    const { puzzle, problems: found } = readPuzzle(file);
    expect(puzzle).toBeNull();
    expect(found).toHaveLength(1);
    expect(found[0]!.text).toMatch(/^[A-Z'].*\.$/);
  });
});
