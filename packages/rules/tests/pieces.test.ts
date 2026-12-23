import { describe, expect, it } from "vitest";
import { check, readPuzzle, type Answer, type PuzzleFile, type Tree } from "../src/index.ts";
import { PIECES } from "../src/pieces/index.ts";

/**
 * One filled-in board. Every sentence below was worked out by hand from this picture, not by the engine.
 *
 *     digit     shade
 *     1 2 2     # . #
 *     3 . 1     # . .
 *
 * The digit of the middle cell below is missing. A dot lies between the two upper cells on the left, and one between
 * the two on the right. A clue 3 is printed in the first cell, and a clue 0 in the last.
 */
const board: Omit<PuzzleFile, "rules"> = {
  version: 1,
  grid: { kind: "square", wide: 3, high: 2 },
  layers: { digit: { on: "cell", from: 0, to: 3, empty: true }, shade: { on: "cell" }, total: { on: "puzzle", from: 0, to: 20 } },
  marks: { dot: { on: "side", at: ["e:1,0,W", "e:2,0,W"] }, clue: { on: "cell", at: { "f:0,0": 3, "f:2,1": 0 } } },
  sets: { cage: [{ cells: ["f:0,0", "f:1,0"], sum: 3 }, { cells: ["f:2,0", "f:1,1"], sum: 5 }] },
};
const answer: Answer = new Map<string, (number | boolean | null)[]>([
  ["digit", [1, 2, 2, 3, null, 1]],
  ["shade", [true, false, true, true, false, false]],
  ["total", [9]],
]);

function holds(must: Tree, over: Partial<PuzzleFile> = {}): boolean {
  const { puzzle, problems } = readPuzzle({ ...board, ...over, rules: [...(over.rules ?? []), { must }] });
  if (!puzzle) throw new Error(problems.map(({ text }) => text).join("\n"));
  const broken = check(puzzle, answer);
  expect(broken.filter(({ rule }) => rule !== puzzle.rules.length - 1)).toEqual([]);
  return broken.length === 0;
}

const digit = (of: string): Tree => ["value", "digit", of];
const cells: Tree = ["every", "cell"];
const digits: Tree = ["where", "w", cells, ["has", "digit", "w"]];
const row = (k: number): Tree => ["where", "l", ["lines", "row"], ["=", ["count", "x", ["at", "l", "cell"], ["value", "shade", "x"]], k]];

/** What each piece gives on that board. */
const NUMBERS: readonly [Tree, number][] = [
  [["value", "total"], 9],
  [["count", "c", cells], 6],
  [["count", "c", cells, ["value", "shade", "c"]], 3],
  [["count", "s", ["every", "side"]], 17],
  [["count", "s", ["every", "inner side"]], 7],
  [["count", "v", ["every", "corner"]], 12],
  [["count", "v", ["every", "inner corner"]], 2],
  [["count", "d", ["every", "direction"]], 4],
  [["count", "l", ["lines", "row"]], 2],
  [["count", "l", ["lines", "any"]], 5],
  [["count", "s", ["given", "dot"]], 2],
  [["count", "c", ["given", "clue"]], 2],
  [["count", "g", ["given", "cage"]], 2],
  [["sum", "c", digits, digit("c")], 9],
  [["sum", "c", ["given", "clue"], ["value", "clue", "c"]], 3],
  [["sum", "g", ["given", "cage"], ["value", "sum", "g"]], 8],
  [["sum", "c", cells, ["value", "shade", "c"]], 3],
  [["sum", "c", ["where", "w", cells, false], digit("c")], 0],
  [["least", "c", digits, digit("c")], 1],
  [["most", "c", digits, digit("c")], 3],
  [["+", 1, 2, 3], 6],
  [["+", ["value", "total"]], 9],
  [["-", 1, 3], -2],
  [["*", ["value", "total"], -2], -18],
  // Of the seven inner sides, one lies between two shaded cells.
  [["count", "s", ["every", "inner side"], ["all", "c", ["at", "s", "cell"], ["value", "shade", "c"]]], 1],
  // The first cell touches two others with a side, and one more with its corner.
  [["sum", "c", ["given", "clue"], ["count", "d", ["at", "c", "cell"]]], 4],
  [["sum", "c", ["given", "clue"], ["count", "d", ["at", "c", "cell", "by side or corner"]]], 6],
  [["sum", "c", ["given", "clue"], ["count", "d", ["at", "c", "cell", "only by corner"]]], 2],
  [["sum", "s", ["given", "dot"], ["count", "v", ["at", "s", "corner"]]], 4],
  [["sum", "s", ["given", "dot"], ["count", "v", ["at", "s", "inner corner"]]], 2],
  [["sum", "v", ["every", "corner"], ["count", "c", ["at", "v", "cell"]]], 24],
  // The lower row has one shaded cell, and its two digits sum to 4.
  [["sum", "r", row(1), ["sum", "c", ["where", "d", ["at", "r", "cell"], ["has", "digit", "d"]], digit("c")]], 4],
];

const TRUTHS: readonly [Tree, boolean][] = [
  [["=", ["value", "total"], 9], true],
  [["!=", ["value", "total"], 9], false],
  [["<", ["value", "total"], 9], false],
  [["<=", ["value", "total"], 9], true],
  [[">", ["value", "total"], 8], true],
  [[">=", ["value", "total"], 10], false],
  [["=", true, false], false],
  [["!=", true, false], true],
  [["and", true, true, false], false],
  [["or", false, false, true], true],
  [["not", false], true],
  [["if", false, false], true],
  [["if", true, false], false],
  [["if", true, true], true],
  [["all", "c", cells, ["or", ["value", "shade", "c"], ["not", ["value", "shade", "c"]]]], true],
  [["all", "c", cells, ["has", "digit", "c"]], false],
  [["some", "c", cells, ["=", digit("c"), 3]], true],
  [["some", "c", cells, ["=", digit("c"), 0]], false],
  [["all", "c", ["where", "w", cells, false], false], true],
  [["some", "c", ["where", "w", cells, false], true], false],
  [["distinct", "c", ["where", "w", digits, ["value", "shade", "w"]], digit("c")], true],
  [["distinct", "c", digits, digit("c")], false],
  // The three shaded cells do not hang together: the one on the right touches no other.
  [["connected", "c", cells, ["value", "shade", "c"]], false],
  [["connected", "c", cells, ["not", ["value", "shade", "c"]]], true],
  [["connected", "c", cells, false], true],
  [["connected", "s", ["given", "dot"]], false],
  [["connected", "s", ["every", "side"]], true],
  [["connected", "v", ["every", "inner corner"]], true],
  [["connected", "c", ["given", "clue"]], false],
];

/** A missing number is not a zero. Nothing can be said about it, except that it is not there. */
const middle = (must: Tree): Tree => ["all", "m", ["where", "w", cells, ["not", ["has", "digit", "w"]]], must];
const MISSING: readonly [Tree, boolean][] = [
  [["=", digit("m"), 0], false],
  [["!=", digit("m"), 0], false],
  [["<", digit("m"), 5], false],
  [[">=", digit("m"), 0], false],
  [["=", digit("m"), digit("m")], false],
  [["not", ["=", digit("m"), 0]], true],
  [["=", ["+", digit("m"), 1], 1], false],
  [["=", ["*", digit("m"), 0], 0], false],
  [["=", ["sum", "c", ["at", "m", "cell"], digit("c")], 6], true],
  [["=", ["value", "clue", "m"], 0], false],
  [["has", "clue", "m"], false],
];

describe("The pieces", () => {
  it.each(NUMBERS)("%j is %i", (tree, value) => {
    expect(holds(["=", tree, value])).toBe(true);
    expect(holds(["=", tree, value + 1])).toBe(false);
  });
  it.each(TRUTHS)("%j is %s", (tree, value) => {
    expect(holds(tree)).toBe(value);
    expect(holds(["not", tree])).toBe(!value);
  });
  it.each(MISSING)("where the digit is missing, %j is %s", (tree, value) => { expect(holds(middle(tree))).toBe(value); });

  it("ignore nothing when a number is missing among others", () => {
    expect(holds(["=", ["sum", "c", cells, digit("c")], 9])).toBe(false);
    expect(holds(["=", ["most", "c", cells, digit("c")], 3])).toBe(false);
    expect(holds(["distinct", "c", ["given", "cage"], ["sum", "d", ["at", "c", "cell"], digit("d")]])).toBe(false);
    expect(holds(["=", ["least", "c", ["where", "w", cells, false], digit("c")], 0])).toBe(false);
  });

  it("can ask whether another rule holds", () => {
    const rules = [{ name: "cage", claim: true, each: ["g", ["given", "cage"]] as const, must: ["=", ["value", "sum", "g"], ["sum", "c", ["at", "g", "cell"], digit("c")]] as Tree }];
    expect(holds(["=", 1, ["count", "g", ["given", "cage"], ["holds", "cage", "g"]]], { rules })).toBe(true);
    expect(holds(["all", "g", ["given", "cage"], ["holds", "cage", "g"]], { rules })).toBe(false);
  });

  it("are all in these lists", () => {
    const used = new Set<unknown>(["holds"]);
    const go = (tree: Tree) => { if (Array.isArray(tree)) { used.add(tree[0]); (tree as readonly Tree[]).slice(1).forEach(go); } };
    for (const [tree] of [...NUMBERS, ...TRUTHS]) go(tree);
    expect([...PIECES.keys()].filter((name) => !used.has(name))).toEqual([]);
  });
});
