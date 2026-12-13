import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, expectTypeOf, it } from "vitest";
import {
  decodeDigitPuzzle,
  decodeDocument,
  decodePuzzle,
  decodeRequest,
  digitGroupsOf,
  DIGIT_PUZZLE_VERSION,
  formatDigitPuzzle,
  formatDocument,
  isDigitPuzzle,
  MAX_DIGIT_GROUPS,
  MIN_DIGIT_GROUP_CELLS,
} from "../src/index.ts";
import type {
  DigitPuzzle,
  DigitPuzzleV11,
  DigitPuzzleV12,
  DigitPuzzleV13,
  DigitRules,
  DigitRulesV11,
  DigitRulesV12,
  DigitRulesV13,
} from "../src/index.ts";
import {
  answerOf,
  digitGroups,
  directClash,
  digitStatus,
  gridOf,
  isCompletion,
  solveByCells,
  solveByExactCover,
  solveByRowPermutations,
} from "./enumerate-digits.ts";
import { digitCase, digitChecks, digitGroupCases, digitMalformed, repoRoot } from "./fixtures.ts";

const THREE_AND_TWO = "1234431221433421";
/** The answer to Three and two without custom groups that keeps Group 1 but breaks Group 2. */
const THREE_AND_TWO_FULL = "1234341221434321";
const FOUR_HOOKS = "2431124331244312";
const CROSSING_NINE =
  "314785269785269431269134587697512843821346795453897612546923178978651324132478956";

const THREE_AND_TWO_TEXT = `{
  "version": 12,
  "title": "Three and two",
  "width": 4,
  "height": 4,
  "givens": [
    [6, 1],
    [7, 2],
    [11, 3]
  ],
  "rules": {
    "boxes": { "width": 2, "height": 2 },
    "groups": [
      [5, 9, 14],
      [5, 10]
    ]
  }
}
`;

const puzzleOf = (name: string): DigitPuzzle => decodeDigitPuzzle(digitCase(name).puzzle);

/** Every completion, found by two independent methods that must agree. */
function completions(puzzle: DigitPuzzle): string[] {
  const byCells = solveByCells(puzzle);
  expect(new Set(byCells).size).toBe(byCells.length);
  expect(new Set(solveByExactCover(puzzle))).toEqual(new Set(byCells));
  if (puzzle.width === 4) expect(new Set(solveByRowPermutations(puzzle))).toEqual(new Set(byCells));
  for (const board of byCells) expect(isCompletion(puzzle, board)).toBe(true);
  return byCells;
}

/** The same puzzle with its custom groups replaced. */
const withGroups = (puzzle: DigitPuzzle, groups: number[][]): DigitPuzzleV12 => ({
  ...puzzle,
  version: 12,
  rules: { boxes: puzzle.rules.boxes, groups },
});

function messageOf(decode: (input: unknown) => unknown, input: unknown): string {
  try {
    decode(input);
  } catch (error) {
    return (error as Error).message;
  }
  throw new Error(`${JSON.stringify(input)} decoded`);
}

const problem = (name: string): string => {
  const entry = digitMalformed.find((candidate) => candidate.name === name);
  if (!entry) throw new Error(`No malformed digit input named ${name}`);
  return messageOf(decodeDocument, entry.puzzle);
};

describe("version 12 digit documents", () => {
  it("exposes the group limits and both digit versions in the types", () => {
    expect(MAX_DIGIT_GROUPS).toBe(64);
    expect(MIN_DIGIT_GROUP_CELLS).toBe(2);
    expect(DIGIT_PUZZLE_VERSION).toBe(13);
    expectTypeOf<DigitPuzzle>().toEqualTypeOf<DigitPuzzleV11 | DigitPuzzleV12 | DigitPuzzleV13>();
    expectTypeOf<DigitRules>().toEqualTypeOf<DigitRulesV11 | DigitRulesV12 | DigitRulesV13>();
    expectTypeOf<DigitPuzzleV12["rules"]["groups"]>().toEqualTypeOf<number[][]>();
    expectTypeOf<DigitPuzzleV11["rules"]["groups"]>().toEqualTypeOf<undefined>();
    expectTypeOf<DigitPuzzle["version"]>().toEqualTypeOf<11 | 12 | 13>();
  });

  it("puts the three acceptance examples first in the shared fixture", () => {
    expect(digitGroupCases.slice(0, 3).map(({ name, status }) => [name, status])).toEqual([
      ["Three and two", "unique"],
      ["Four hooks", "unique"],
      ["Crossing nine", "unique"],
    ]);
    expect(new Set(digitGroupCases.map(({ name }) => name)).size).toBe(digitGroupCases.length);
  });

  it("decodes and writes Three and two unchanged, one group per line in file order", () => {
    const puzzle = decodeDocument(JSON.parse(THREE_AND_TWO_TEXT));
    expect(isDigitPuzzle(puzzle)).toBe(true);
    expect(puzzle).toEqual(digitCase("Three and two").puzzle);
    expect(formatDocument(puzzle)).toBe(THREE_AND_TWO_TEXT);
    expect(formatDigitPuzzle(decodeDigitPuzzle(JSON.parse(THREE_AND_TWO_TEXT)))).toBe(
      THREE_AND_TWO_TEXT,
    );
  });

  it("writes an empty group list on one line and keeps version 11 without the field", () => {
    const empty = puzzleOf("Three and two without groups");
    expect(formatDigitPuzzle(empty)).toContain(
      '"rules": {\n    "boxes": { "width": 2, "height": 2 },\n    "groups": []\n  }\n}\n',
    );
    const legacy = puzzleOf("Three and two as version 11");
    expect(legacy.version).toBe(11);
    expect("groups" in legacy.rules).toBe(false);
    expect(formatDigitPuzzle(legacy)).not.toContain("groups");
    expect(formatDigitPuzzle(legacy)).toContain('"rules": {\n    "boxes": { "width": 2, "height": 2 }\n  }\n}\n');
  });

  it("writes every digit example file in the repository exactly as it is stored", () => {
    const dir = join(repoRoot, "examples");
    let digitFiles = 0;
    for (const file of readdirSync(dir).filter((name) => name.endsWith(".json"))) {
      const text = readFileSync(join(dir, file), "utf8").replace(/\r\n/g, "\n");
      const document = decodeDocument(JSON.parse(text));
      if (!isDigitPuzzle(document)) continue;
      digitFiles += 1;
      expect(formatDocument(document), file).toBe(text);
    }
    expect(digitFiles).toBeGreaterThanOrEqual(2);
  });

  it.each(digitGroupCases.map((entry) => [entry.name, entry] as const))(
    "round-trips %s, keeping group and cell order",
    (_name, entry) => {
      const puzzle = decodeDocument(entry.puzzle);
      expect(puzzle).toEqual(entry.puzzle);
      const text = formatDocument(puzzle);
      expect(decodeDocument(JSON.parse(text))).toEqual(puzzle);
      expect(formatDocument(decodeDocument(JSON.parse(text)))).toBe(text);
      if (puzzle.version === 12) {
        const lines = text.split("\n");
        const start = lines.indexOf('    "groups": [');
        if (puzzle.rules.groups.length > 0) {
          expect(lines.slice(start + 1, start + 1 + puzzle.rules.groups.length)).toEqual(
            puzzle.rules.groups.map(
              (group, index) =>
                `      [${group.join(", ")}]${index < puzzle.rules.groups.length - 1 ? "," : ""}`,
            ),
          );
        }
      }
    },
  );

  it("returns groups that share no arrays with the input", () => {
    const input = digitCase("Three and two").puzzle as DigitPuzzleV12;
    const puzzle = decodeDigitPuzzle(input) as DigitPuzzleV12;
    expect(puzzle.rules.groups).not.toBe(input.rules.groups);
    expect(puzzle.rules.groups[0]).not.toBe(input.rules.groups[0]);
    puzzle.rules.groups[0]![0] = 6;
    expect(input.rules.groups[0]![0]).toBe(5);
  });

  it("lists custom groups with digitGroupsOf, none before version 12", () => {
    const three = puzzleOf("Three and two");
    expect(digitGroupsOf(three)).toEqual([
      [5, 9, 14],
      [5, 10],
    ]);
    expect(digitGroupsOf(three)).toBe((three as DigitPuzzleV12).rules.groups);
    expect(digitGroupsOf(puzzleOf("Three and two, cells of each group permuted"))).toEqual([
      [14, 5, 9],
      [10, 5],
    ]);
    expect(digitGroupsOf(puzzleOf("Three and two as version 11"))).toEqual([]);
    expect(digitGroupsOf(puzzleOf("Three and two without groups"))).toEqual([]);
    expect(digitGroupsOf(puzzleOf("Morning squares"))).toEqual([]);
    expect(digitGroupsOf(puzzleOf("Morning squares with 64 two-cell groups"))).toHaveLength(64);
  });

  it("reads both digit versions as digit puzzles and refuses them as color and region puzzles", () => {
    for (const name of ["Three and two", "Three and two as version 11"]) {
      expect(isDigitPuzzle(puzzleOf(name)), name).toBe(true);
    }
    expect(messageOf(decodePuzzle, digitCase("Three and two").puzzle)).toBe(
      "Puzzle version 12 is a digit puzzle, not a color and region puzzle (versions 1, 2, 3, 4, 5, 6, 7, 8, 9, 10 and 14); read it with decodeDocument or decodeDigitPuzzle",
    );
    const puzzle = puzzleOf("Four hooks");
    expect(decodeRequest({ op: "solve", puzzle, limit: 5 })).toEqual({ op: "solve", puzzle, limit: 5 });
    const answer = answerOf(FOUR_HOOKS);
    expect(decodeRequest({ op: "check", puzzle, answer })).toEqual({ op: "check", puzzle, answer });
    expect(messageOf(decodeRequest, { op: "check", puzzle, answer: { colors: [], edges: [] } })).toContain(
      "- answer.digits: An answer to a digit puzzle must list its digits",
    );
  });
});

describe("malformed version 12 groups", () => {
  it("refuses the field outside version 12 and requires it there", () => {
    expect(problem("version 12 without groups")).toContain("- rules.groups: Missing key");
    expect(problem("version 11 with groups")).toContain("- rules.groups: Expected no excess property");
    expect(problem("version 11 with empty groups")).toContain("- rules.groups: Expected no excess property");
    expect(problem("version 10 with digit groups")).toContain("- rules.groups: Expected no excess property");
    expect(problem("version 12 with the version 10 fields")).toContain("- holes: Expected no excess property");
    expect(problem("rules with groups and an extra field")).toContain(
      "- rules.diagonals: Expected no excess property",
    );
    expect(problem("rules with groups but no boxes")).toContain("- rules.boxes: Missing key");
    expect(problem("version 12 written as a string")).toMatch(/^Unsupported puzzle version "12"/);
    // Version 14 is a color and region version, so a digit file claiming it is invalid there.
    expect(problem("version 14")).toContain("- givens: Expected no excess property");
    const version15 = { ...(digitMalformed.find((entry) => entry.name === "version 14")!.puzzle as object), version: 15 };
    expect(messageOf(decodeDocument, version15)).toMatch(/^Unsupported puzzle version 15/);
  });

  it("locates problems with the list and its groups, numbering groups from 1", () => {
    expect(problem("groups as null")).toContain("- rules.groups: Expected array");
    expect(problem("groups as an object")).toContain("- rules.groups: Expected array");
    expect(problem("group as a bare number")).toContain("- rules.groups[0]: Expected array");
    expect(problem("group as null")).toContain("- rules.groups[0]: Expected array");
    expect(problem("empty group")).toContain(
      "- rules.groups[0]: Group 1 lists 0 cells; a group on a 4 by 4 board lists 2 to 4 cells",
    );
    expect(problem("group of one cell")).toContain(
      "- rules.groups[1]: Group 2 lists 1 cell; a group on a 4 by 4 board lists 2 to 4 cells",
    );
    expect(problem("group of five cells on 4 by 4")).toContain("Group 1 lists 5 cells");
    expect(problem("group of ten cells on 9 by 9")).toContain(
      "- rules.groups[0]: Group 1 lists 10 cells; a group on a 9 by 9 board lists 2 to 9 cells",
    );
    expect(problem("group cell 16 on 4 by 4")).toContain(
      "- rules.groups[0][1]: Cell 16 in group 1 is outside the board (0 to 15)",
    );
    expect(problem("group cell 81 on 9 by 9")).toContain("Cell 81 in group 1 is outside the board (0 to 80)");
    expect(problem("negative group cell")).toContain("- rules.groups[0][1]: Expected a cell ID");
    expect(problem("fractional group cell")).toContain("- rules.groups[0][1]: Expected an integer");
    expect(problem("a cell listed twice in a group")).toContain(
      "- rules.groups[1][2]: Cell 5 is listed more than once in group 2",
    );
    expect(problem("a cell listed twice in a full group")).toContain(
      "- rules.groups[0][8]: Cell 0 is listed more than once in group 1",
    );
    expect(problem("65 groups")).toContain(`- rules.groups: Expected at most ${MAX_DIGIT_GROUPS} groups`);
  });

  it("accepts exactly 64 groups and full-length groups", () => {
    const sixtyFour = puzzleOf("Morning squares with 64 two-cell groups");
    expect(digitGroupsOf(sixtyFour)).toHaveLength(MAX_DIGIT_GROUPS);
    expect(digitGroupsOf(puzzleOf("Crossing nine")).map((group) => group.length)).toEqual([9, 9]);
  });
});

describe("custom groups, counted independently of the engine", () => {
  it("counts Three and two as in the issue", () => {
    const three = puzzleOf("Three and two");
    expect(completions(puzzleOf("Three and two without groups"))).toHaveLength(6);
    expect(completions(puzzleOf("Three and two as version 11"))).toHaveLength(6);
    expect(completions(puzzleOf("Three and two, Group 1 only"))).toHaveLength(2);
    expect(completions(puzzleOf("Three and two, Group 2 only"))).toHaveLength(4);
    expect(completions(three)).toEqual([THREE_AND_TWO]);
    const movedPair = puzzleOf("Three and two with Group 2 as B2 and A4");
    expect(digitGroupsOf(movedPair)[1]).toEqual([5, 12]);
    expect(completions(movedPair)).toEqual([]);
    expect(completions(withGroups(three, [[5, 9, 14], [5, 12]]))).toEqual([]);
  });

  it("finds that the full answer keeps Group 1 and breaks only Group 2, at B2 and C3", () => {
    const three = puzzleOf("Three and two");
    expect(completions(puzzleOf("Three and two, Group 1 only"))).toContain(THREE_AND_TWO_FULL);
    expect(isCompletion(three, THREE_AND_TWO_FULL)).toBe(false);
    const grid = gridOf(THREE_AND_TWO_FULL);
    const broken = digitGroups(three).filter(
      (group) => new Set(group.map((cell) => grid[cell])).size < group.length,
    );
    expect(broken).toEqual([[5, 10]]);
    // B2 is cell 5 and C3 is cell 10; both hold 4.
    expect([grid[5], grid[10]]).toEqual([4, 4]);
  });

  it("counts Four hooks as in the issue", () => {
    expect(completions(puzzleOf("Four hooks without boxes or groups"))).toHaveLength(6);
    expect(completions(puzzleOf("Four hooks"))).toEqual([FOUR_HOOKS]);
    expect(completions(puzzleOf("Four hooks with boxes"))).toEqual([]);
    expect(completions(puzzleOf("Four hooks, boxes and no groups"))).toHaveLength(2);
    expect(completions(puzzleOf("Four hooks without givens"))).toHaveLength(144);
  });

  it("counts Crossing nine as in the issue", () => {
    expect(completions(puzzleOf("Crossing nine without groups"))).toHaveLength(217);
    expect(completions(puzzleOf("Crossing nine as version 11"))).toHaveLength(217);
    expect(completions(puzzleOf("Crossing nine, first diagonal only"))).toHaveLength(2);
    expect(completions(puzzleOf("Crossing nine, second diagonal only"))).toHaveLength(14);
    expect(completions(puzzleOf("Crossing nine"))).toEqual([CROSSING_NINE]);
    // The diagonals cross at E5, cell 40.
    const [first, second] = digitGroupsOf(puzzleOf("Crossing nine"));
    expect(first!.filter((cell) => second!.includes(cell))).toEqual([40]);
  });

  it("never requires a short group to hold every digit", () => {
    const short = puzzleOf("4 by 4, a short diagonal holding 1, 2 and 4");
    const all = completions(short);
    expect(all).toHaveLength(8);
    for (const board of all) expect([0, 5, 10].map((cell) => board[cell]).join("")).toBe("124");
    expect(completions(puzzleOf("4 by 4, a short diagonal of 1, 2 and 4 beside a 1 at D4"))).toHaveLength(2);
    expect(completions(puzzleOf("4 by 4, the full diagonal through a 1 at D4"))).toEqual([]);
    expect(completions(puzzleOf("4 by 4, two cells far apart"))).toHaveLength(3);
  });

  it("treats a full custom group like a built-in one", () => {
    expect(completions(puzzleOf("Blank 4 by 4, boxes written as groups"))).toHaveLength(288);
    expect(new Set(completions(puzzleOf("Blank 4 by 4, boxes written as groups")))).toEqual(
      new Set(completions(puzzleOf("Blank 4 by 4"))),
    );
  });

  it("gives the same answers whatever the order of groups, cells and givens, or repeated groups", () => {
    for (const [base, variants] of [
      [
        "Three and two",
        [
          "Three and two, groups listed in reverse",
          "Three and two, cells of each group permuted",
          "Three and two, givens listed in reverse",
          "Three and two, Group 1 repeated",
          "Three and two with row 2, column B and box 1 repeated as groups",
        ],
      ],
      ["Four hooks", ["Four hooks, groups and their cells in reverse"]],
      ["Crossing nine", ["Crossing nine, diagonals swapped and reversed", "Crossing nine, both diagonals repeated"]],
      ["Three and two without groups", ["Three and two as version 11"]],
    ] as const) {
      const expected = new Set(completions(puzzleOf(base)));
      for (const name of variants) expect(new Set(completions(puzzleOf(name))), name).toEqual(expected);
    }
  });

  it("separates group clashes among givens from hidden contradictions", () => {
    expect(directClash(puzzleOf("Three and two with 4s at B2 and C3, repeated only in Group 2"))).toBe(true);
    expect(directClash(puzzleOf("Three and two with 4s at B2 and C3, without Group 2"))).toBe(false);
    expect(completions(puzzleOf("Three and two with 4s at B2 and C3, without Group 2"))).toEqual([
      THREE_AND_TWO_FULL,
    ]);
    expect(directClash(puzzleOf("Crossing nine with a 2 at D4, repeating the 2 at H8 on the first diagonal"))).toBe(
      true,
    );
    expect(directClash(puzzleOf("Crossing nine with a 2 at D4, without the first diagonal"))).toBe(false);
    expect(directClash(puzzleOf("Three and two with Group 2 as B2 and A4"))).toBe(false);
    expect(directClash(puzzleOf("4 by 4, the full diagonal through a 1 at D4"))).toBe(true);
  });

  it.each(digitGroupCases.map((entry) => [entry.name, entry] as const))(
    "confirms the %s status with two methods",
    (_name, entry) => {
      const puzzle = decodeDigitPuzzle(entry.puzzle);
      const byCells = solveByCells(puzzle, 2);
      const byCover = solveByExactCover(puzzle, 2);
      expect(digitStatus(byCells.length)).toBe(entry.status);
      expect(digitStatus(byCover.length)).toBe(entry.status);
      for (const board of [...byCells, ...byCover]) expect(isCompletion(puzzle, board)).toBe(true);
      if (puzzle.width === 4) {
        expect(digitStatus(Math.min(solveByRowPermutations(puzzle).length, 2))).toBe(entry.status);
      }
    },
  );

  it("includes version 12 answers in the shared check fixture", () => {
    const groupChecks = digitChecks.filter((entry) => entry.puzzle.version === 12);
    expect(groupChecks.length).toBeGreaterThanOrEqual(15);
    expect(new Set(groupChecks.map((entry) => entry.status))).toEqual(new Set(["valid", "invalid", "error"]));
  });
});
