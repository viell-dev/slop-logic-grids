import { describe, expect, expectTypeOf, it } from "vitest";
import {
  createRuleProposal,
  decodeDigitPuzzle,
  digitGroupsOf,
  digitShadingOf,
  formatDigitPuzzle,
  MAX_DIGIT_GROUPS,
  MAX_RULE_ASSUMPTION_LENGTH,
  MAX_RULE_ASSUMPTIONS,
  MAX_RULE_CHANGES,
  reviewRuleProposal,
  RULE_PROPOSAL_KIND,
  RULE_PROPOSAL_VERSION,
} from "../src/index.ts";
import type { DigitPuzzle, RuleChange, RulePlan, RuleProposal, RuleReview } from "../src/index.ts";
import { solveByCells, solveByExactCover } from "./enumerate-digits.ts";
import { linkedAnswers } from "./enumerate-shading.ts";

/** The boxed four-by-four of the shading example: A1 = 1, C1 = 4, C2 = 1. */
const EVEN_BASE = {
  version: 11,
  title: "Even picture",
  width: 4,
  height: 4,
  givens: [
    [0, 1],
    [2, 4],
    [6, 1],
  ],
  rules: { boxes: { width: 2, height: 2 } },
};

/** The shading example's plan, with its run clues listed before the change that adds shading. */
const EVEN_PLAN = {
  changes: [
    { op: "shadeByDigit", digits: [2, 4] },
    { op: "setRun", axis: "row", line: 3, runs: [1, 1] },
    { op: "setRun", axis: "row", line: 4, runs: [2] },
    { op: "setRun", axis: "column", line: "D", runs: [2] },
  ],
  assumptions: ["I took the last column to mean D and the bottom row to mean row 4."],
};

/** The shading example's result exactly as `formatDigitPuzzle` writes it. */
const EVEN_RESULT_TEXT = `{
  "version": 13,
  "title": "Even picture",
  "width": 4,
  "height": 4,
  "givens": [
    [0, 1],
    [2, 4],
    [6, 1]
  ],
  "rules": {
    "boxes": { "width": 2, "height": 2 },
    "groups": [],
    "shading": {
      "rows": [null, null, [1, 1], [2]],
      "columns": [null, null, null, [2]],
      "digits": [2, 4]
    }
  }
}
`;

/** The boxed four-by-four of the position example: D1 = 4, A2 = 4, D2 = 1, A3 = 2. */
const SEAT_BASE = {
  version: 11,
  title: "Same seat",
  width: 4,
  height: 4,
  givens: [
    [3, 4],
    [4, 4],
    [7, 1],
    [8, 2],
  ],
  rules: { boxes: { width: 2, height: 2 } },
};

const RECIPE_PLAN = { changes: [{ op: "samePositionInBoxes" }], assumptions: [] };

/** The four position groups of a boxed four-by-four, positions then boxes row by row. */
const SEAT_GROUPS = [
  [0, 2, 8, 10],
  [1, 3, 9, 11],
  [4, 6, 12, 14],
  [5, 7, 13, 15],
];

const BLANK_NINE = {
  version: 11,
  title: "Blank",
  width: 9,
  height: 9,
  givens: [],
  rules: { boxes: { width: 3, height: 3 } },
};

/** A version 13 four-by-four with shading: by `digits`, or independent of them for `null`. */
const shaded = (digits: number[] | null, rows: (number[] | null)[] = [null, null, [1, 1], [2]]) => ({
  version: 13,
  title: "Shaded",
  width: 4,
  height: 4,
  givens: [[0, 1]],
  rules: {
    boxes: { width: 2, height: 2 },
    groups: [[0, 5, 10, 15]],
    shading: { rows, columns: [null, null, null, [2]], digits },
  },
});

/** A four-by-four without boxes holding `count` distinct two-cell custom groups. */
function crowded(count: number, boxes: { width: number; height: number } | null = { width: 2, height: 2 }) {
  const groups: number[][] = [];
  for (let a = 0; a < 16 && groups.length < count; a += 1) {
    for (let b = a + 1; b < 16 && groups.length < count; b += 1) groups.push([a, b]);
  }
  return { version: 12, title: "Crowded", width: 4, height: 4, givens: [], rules: { boxes, groups } };
}

const plan = (...changes: unknown[]) => ({ changes, assumptions: [] });

/** The review of a plan made into a proposal and read back from JSON text, as a file would be. */
function reviewOf(base: unknown, input: unknown): RuleReview {
  const proposal = createRuleProposal(base, input);
  return reviewRuleProposal(base, JSON.parse(JSON.stringify(proposal)));
}

function messageOf(run: () => unknown): string {
  try {
    run();
  } catch (error) {
    expect(error).toBeInstanceOf(Error);
    return (error as Error).message;
  }
  throw new Error("Expected an error");
}

const createProblem = (base: unknown, input: unknown): string => messageOf(() => createRuleProposal(base, input));

function deepFreeze<T>(value: T): T {
  if (typeof value === "object" && value !== null) {
    Object.values(value).forEach(deepFreeze);
    Object.freeze(value);
  }
  return value;
}

describe("the rule proposal contract", () => {
  it("has the agreed types", () => {
    expectTypeOf(createRuleProposal).toEqualTypeOf<(base: unknown, plan: unknown) => RuleProposal>();
    expectTypeOf(reviewRuleProposal).toEqualTypeOf<(current: unknown, input: unknown) => RuleReview>();
    expectTypeOf<RuleProposal>().toEqualTypeOf<{
      kind: "logic-grids-rule-proposal";
      version: 1;
      base: DigitPuzzle;
      changes: RuleChange[];
      assumptions: string[];
    }>();
    expectTypeOf<RuleReview>().toEqualTypeOf<{ proposal: RuleProposal; puzzle: DigitPuzzle; summaries: string[] }>();
    expectTypeOf<RulePlan>().toEqualTypeOf<{ changes: RuleChange[]; assumptions: string[] }>();
    expectTypeOf<RuleChange>().toEqualTypeOf<
      | { op: "shadeByDigit"; digits: number[] }
      | { op: "setRun"; axis: "row" | "column"; line: number | string; runs: number[] | null }
      | { op: "addGroup"; cells: string[] }
      | { op: "samePositionInBoxes" }
    >();
    expect(RULE_PROPOSAL_KIND).toBe("logic-grids-rule-proposal");
    expect(RULE_PROPOSAL_VERSION).toBe(1);
    expect([MAX_RULE_CHANGES, MAX_RULE_ASSUMPTIONS, MAX_RULE_ASSUMPTION_LENGTH]).toEqual([32, 8, 300]);
  });

  it("joins a plan and its decoded puzzle, fields in a fixed order", () => {
    const proposal = createRuleProposal(EVEN_BASE, EVEN_PLAN);
    expect(proposal).toEqual({
      kind: "logic-grids-rule-proposal",
      version: 1,
      base: decodeDigitPuzzle(EVEN_BASE),
      changes: EVEN_PLAN.changes,
      assumptions: EVEN_PLAN.assumptions,
    });
    expect(Object.keys(proposal)).toEqual(["kind", "version", "base", "changes", "assumptions"]);
    expect(Object.keys(proposal.changes[1]!)).toEqual(["op", "axis", "line", "runs"]);
  });

  it("returns the proposal, the proposed puzzle and one summary per change from a review", () => {
    const proposal = createRuleProposal(EVEN_BASE, EVEN_PLAN);
    const review = reviewRuleProposal(EVEN_BASE, proposal);
    expect(Object.keys(review)).toEqual(["proposal", "puzzle", "summaries"]);
    expect(review.proposal).toEqual(proposal);
    expect(review.summaries).toHaveLength(EVEN_PLAN.changes.length);
    expect(reviewOf(EVEN_BASE, EVEN_PLAN)).toEqual(review);
  });

  it("leaves its inputs alone and shares nothing with them", () => {
    const base = deepFreeze(structuredClone(EVEN_BASE));
    const input = deepFreeze(structuredClone(EVEN_PLAN));
    const proposal = createRuleProposal(base, input);
    expect(proposal.base).not.toBe(base);
    expect(proposal.base.givens).not.toBe(base.givens);
    expect(proposal.changes).not.toBe(input.changes);
    expect(proposal.changes[0]).not.toBe(input.changes[0]);
    expect((proposal.changes[0] as { digits: number[] }).digits).not.toBe(input.changes[0]!.digits);
    expect(proposal.assumptions).not.toBe(input.assumptions);

    const frozen = deepFreeze(structuredClone(proposal));
    const review = reviewRuleProposal(base, frozen);
    expect(review.proposal).not.toBe(frozen);
    expect(review.proposal.base).not.toBe(frozen.base);
    expect(review.proposal.changes[1]).not.toBe(frozen.changes[1]);
    expect(review.puzzle).not.toBe(review.proposal.base);
    expect(review.puzzle.givens).not.toBe(review.proposal.base.givens);
    // The proposal still holds the original puzzle after the review worked out the result.
    expect(formatDigitPuzzle(review.proposal.base)).toBe(formatDigitPuzzle(decodeDigitPuzzle(EVEN_BASE)));
  });
});

describe("the shading example", () => {
  const review = reviewOf(EVEN_BASE, EVEN_PLAN);

  it("writes the Even picture puzzle as version 13", () => {
    expect(formatDigitPuzzle(review.puzzle)).toBe(EVEN_RESULT_TEXT);
  });

  it("reduces 12 digit answers to the single picture", () => {
    const before = decodeDigitPuzzle(EVEN_BASE);
    expect(solveByCells(before)).toHaveLength(12);
    expect(solveByExactCover(before)).toHaveLength(12);
    expect(linkedAnswers(review.puzzle)).toEqual(["1243431221343421"]);
  });

  it("leaves no answer once column D is changed to 3 by hand", () => {
    const edited = structuredClone(review.puzzle);
    digitShadingOf(edited)!.columns[3] = [3];
    expect(linkedAnswers(decodeDigitPuzzle(edited))).toEqual([]);
  });

  it("describes each change by what it was and what it becomes", () => {
    expect(review.summaries).toEqual([
      "Shade cells containing 2 or 4.",
      "Add the clue 1 1 to row 3.",
      "Add the clue 2 to row 4.",
      "Add the clue 2 to column D.",
    ]);
  });

  it("gives the same puzzle wherever the plan puts shadeByDigit", () => {
    const [shade, ...runs] = EVEN_PLAN.changes;
    const reordered = reviewOf(EVEN_BASE, plan(...runs, shade));
    expect(formatDigitPuzzle(reordered.puzzle)).toBe(EVEN_RESULT_TEXT);
    expect(reordered.summaries.at(-1)).toBe("Shade cells containing 2 or 4.");
    expect(reordered.summaries[0]).toBe("Add the clue 1 1 to row 3.");
  });
});

describe("the same position example", () => {
  const review = reviewOf(SEAT_BASE, RECIPE_PLAN);

  it("adds four ordinary groups, positions then boxes row by row, as version 12", () => {
    expect(review.puzzle.version).toBe(12);
    expect(digitGroupsOf(review.puzzle)).toEqual(SEAT_GROUPS);
    expect(review.puzzle).toEqual({ ...SEAT_BASE, version: 12, rules: { ...SEAT_BASE.rules, groups: SEAT_GROUPS } });
  });

  it("reduces five answers to one", () => {
    const before = decodeDigitPuzzle(SEAT_BASE);
    expect(solveByCells(before)).toHaveLength(5);
    expect(solveByExactCover(before)).toHaveLength(5);
    expect(solveByCells(review.puzzle)).toEqual(["1234432121433412"]);
    expect(solveByExactCover(review.puzzle)).toEqual(["1234432121433412"]);
  });

  it("explains the pattern without repeating the cell list under every board", () => {
    expect(review.summaries).toEqual([
      "Digits in matching positions across boxes must differ. Add 4 groups.",
    ]);
  });

  it("adds nine groups to a blank boxed nine-by-nine, each cell in exactly one", () => {
    const nine = reviewOf(BLANK_NINE, RECIPE_PLAN);
    const groups = digitGroupsOf(nine.puzzle);
    expect(nine.puzzle.version).toBe(12);
    expect(groups).toHaveLength(9);
    expect(groups[0]).toEqual([0, 3, 6, 27, 30, 33, 54, 57, 60]);
    expect(groups[1]).toEqual([1, 4, 7, 28, 31, 34, 55, 58, 61]);
    expect(groups[3]).toEqual([9, 12, 15, 36, 39, 42, 63, 66, 69]);
    expect(groups[8]).toEqual([20, 23, 26, 47, 50, 53, 74, 77, 80]);
    expect(groups.flat().sort((a, b) => a - b)).toEqual(Array.from({ length: 81 }, (_, cell) => cell));
    groups.forEach((group, position) => {
      expect(group).toHaveLength(9);
      // One cell from each box, all at the same place within it.
      expect(new Set(group.map((cell) => Math.floor(cell / 27) * 3 + Math.floor((cell % 9) / 3))).size).toBe(9);
      expect(new Set(group.map((cell) => (Math.floor(cell / 9) % 3) * 3 + (cell % 3)))).toEqual(new Set([position]));
    });
    expect(nine.summaries).toHaveLength(1);
    expect(nine.summaries[0]).toContain("Add 9 groups.");
  });

  it("needs boxes", () => {
    const unboxed = { ...SEAT_BASE, rules: { boxes: null } };
    expect(createProblem(unboxed, RECIPE_PLAN)).toBe(
      "Invalid rule plan:\n- changes[0]: samePositionInBoxes reads each position in every box, and this puzzle has no boxes",
    );
  });

  it("skips groups the puzzle already has in any cell order, keeping the existing order", () => {
    const base = {
      ...SEAT_BASE,
      version: 12,
      rules: { ...SEAT_BASE.rules, groups: [[0, 5], [14, 4, 12, 6]] },
    };
    const partial = reviewOf(base, RECIPE_PLAN);
    expect(digitGroupsOf(partial.puzzle)).toEqual([[0, 5], [14, 4, 12, 6], SEAT_GROUPS[0], SEAT_GROUPS[1], SEAT_GROUPS[3]]);
    expect(partial.summaries).toEqual([
      "Digits in matching positions across boxes must differ. Add 3 groups. Keep Group 2.",
    ]);
  });

  it("refuses the recipe alone when every group is already there, and says so beside another change", () => {
    const full = reviewOf(SEAT_BASE, RECIPE_PLAN).puzzle;
    expect(createProblem(full, RECIPE_PLAN)).toBe(
      "Invalid rule plan:\n- changes: The plan changes nothing; the puzzle already has every rule it sets",
    );
    const mixed = reviewOf(full, plan({ op: "samePositionInBoxes" }, { op: "addGroup", cells: ["A1", "B2"] }));
    expect(digitGroupsOf(mixed.puzzle)).toEqual([...SEAT_GROUPS, [0, 5]]);
    expect(mixed.summaries[0]).toContain("All groups already exist.");
  });

  it("refuses a whole plan that would pass 64 groups, and accepts one that reaches it", () => {
    expect(MAX_DIGIT_GROUPS).toBe(64);
    const reaches = reviewOf(crowded(60), RECIPE_PLAN);
    expect(digitGroupsOf(reaches.puzzle)).toHaveLength(64);
    expect(createProblem(crowded(61), RECIPE_PLAN)).toBe(
      "Invalid rule plan:\n- changes: The plan adds 4 groups to the puzzle's 61, and a puzzle has at most 64 custom groups",
    );
    const mixed = plan({ op: "addGroup", cells: ["D4", "A1", "B1"] }, { op: "samePositionInBoxes" });
    expect(createProblem(crowded(60), mixed)).toContain("The plan adds 5 groups to the puzzle's 60");
    expect(createProblem(crowded(64, null), plan({ op: "addGroup", cells: ["D4", "A1", "B1"] }))).toContain(
      "The plan adds 1 group to the puzzle's 64",
    );
  });
});

describe("shadeByDigit", () => {
  it("stores the digits ascending and upgrades version 12 to 13, keeping its groups", () => {
    const base = crowded(3);
    const review = reviewOf(base, plan({ op: "shadeByDigit", digits: [4, 1, 3] }));
    expect(review.puzzle).toEqual({
      ...base,
      version: 13,
      rules: {
        ...base.rules,
        shading: { rows: [null, null, null, null], columns: [null, null, null, null], digits: [1, 3, 4] },
      },
    });
    expect(review.summaries).toEqual(["Shade cells containing 1, 3 or 4."]);
    // The proposal records the change as it was written.
    expect(review.proposal.changes).toEqual([{ op: "shadeByDigit", digits: [4, 1, 3] }]);
  });

  it("adds shading to a version 13 puzzle whose shading is null", () => {
    const base = { ...crowded(1), version: 13, rules: { ...crowded(1).rules, shading: null } };
    const review = reviewOf(base, plan({ op: "shadeByDigit", digits: [2] }));
    expect(digitShadingOf(review.puzzle)).toEqual({
      rows: [null, null, null, null],
      columns: [null, null, null, null],
      digits: [2],
    });
    expect(review.summaries).toEqual(["Shade cells containing 2."]);
  });

  it("replaces the shaded digits and keeps the clues", () => {
    const review = reviewOf(shaded([2, 4]), plan({ op: "shadeByDigit", digits: [3, 1] }));
    expect(digitShadingOf(review.puzzle)).toEqual({ ...shaded([1, 3]).rules.shading });
    expect(review.summaries).toEqual(["Change the shaded digits from 2 and 4 to 1 and 3."]);
  });

  it("treats the same digits in another order as no change", () => {
    expect(createProblem(shaded([4, 2]), plan({ op: "shadeByDigit", digits: [2, 4] }))).toContain("The plan changes nothing");
    const review = reviewOf(
      shaded([4, 2]),
      plan({ op: "shadeByDigit", digits: [2, 4] }, { op: "setRun", axis: "row", line: 1, runs: [2] }),
    );
    expect(digitShadingOf(review.puzzle)!.digits).toEqual([4, 2]);
    expect(review.summaries).toEqual([
      "Cells containing 4 or 2 are already shaded.",
      "Add the clue 2 to row 1.",
    ]);
  });

  it("rejects a change that would drop the independent shading answer", () => {
    const change = plan({ op: "shadeByDigit", digits: [2, 4] });
    expect(createProblem(shaded(null), change)).toContain("changes[0]: Shading is an independent answer");
    // Beside a run clue the plan is still refused whole, and the clue is not applied on its own.
    const mixed = plan({ op: "setRun", axis: "row", line: 1, runs: [2] }, { op: "shadeByDigit", digits: [2, 4] });
    expect(createProblem(shaded(null), mixed)).toBe(
      "Invalid rule plan:\n- changes[1]: Shading is an independent answer on this grid. Use the run editor to change how cells are shaded.",
    );
  });

  it.each([
    [[], "changes[0].digits: Expected 1 to 4 shaded digits, not 0"],
    [[1, 2, 3, 4, 1], "changes[0].digits: Expected 1 to 4 shaded digits, not 5"],
    [[2, 2], "changes[0].digits[1]: Digit 2 is listed more than once"],
    [[0], "changes[0].digits[0]: Expected a digit from 1 to 4, not 0"],
    [[5], "changes[0].digits[0]: Expected a digit from 1 to 4, not 5"],
    [[2.5], "changes[0].digits[0]: Expected a digit from 1 to 4, not 2.5"],
    [["2"], 'changes[0].digits[0]: Expected a digit from 1 to 4, not "2"'],
    [[null], "changes[0].digits[0]: Expected a digit from 1 to 4, not null"],
    ["2,4", 'changes[0].digits: Expected a list of shaded digits, not "2,4"'],
    [null, "changes[0].digits: Expected a list of shaded digits, not null"],
  ])("refuses digits %j", (digits, problem) => {
    expect(createProblem(EVEN_BASE, plan({ op: "shadeByDigit", digits }))).toBe(`Invalid rule plan:\n- ${problem}`);
  });

  it("accepts every digit of the board, and 9 only on a nine-by-nine", () => {
    expect(digitShadingOf(reviewOf(EVEN_BASE, plan({ op: "shadeByDigit", digits: [1, 2, 3, 4] })).puzzle)!.digits).toEqual([1, 2, 3, 4]);
    expect(digitShadingOf(reviewOf(BLANK_NINE, plan({ op: "shadeByDigit", digits: [9, 2] })).puzzle)!.digits).toEqual([2, 9]);
    expect(createProblem(BLANK_NINE, plan({ op: "shadeByDigit", digits: [10] }))).toContain("Expected a digit from 1 to 9, not 10");
  });

  it("refuses gaps in a list", () => {
    const digits = [1, 2, 3];
    delete digits[1];
    expect(createProblem(EVEN_BASE, plan({ op: "shadeByDigit", digits }))).toBe(
      "Invalid rule plan:\n- changes[0].digits[1]: Expected a digit from 1 to 4, not nothing",
    );
  });
});

describe("setRun", () => {
  it("needs shading in the puzzle or shadeByDigit in the same plan", () => {
    expect(createProblem(EVEN_BASE, plan({ op: "setRun", axis: "row", line: 3, runs: [1, 1] }))).toBe(
      "Invalid rule plan:\n- changes[0]: Row 3 cannot take a run clue because the puzzle has no shading; add a shadeByDigit change to the same plan",
    );
    const unshaded = { ...shaded(null), rules: { ...shaded(null).rules, shading: null } };
    expect(createProblem(unshaded, plan({ op: "setRun", axis: "column", line: "A", runs: null }))).toContain(
      "changes[0]: Column A cannot take a run clue because the puzzle has no shading",
    );
  });

  it("edits clues of shading by digit without naming the digits again", () => {
    const review = reviewOf(
      shaded([2, 4]),
      plan(
        { op: "setRun", axis: "row", line: 3, runs: [2] },
        { op: "setRun", axis: "row", line: 4, runs: null },
        { op: "setRun", axis: "row", line: 1, runs: [] },
        { op: "setRun", axis: "column", line: "D", runs: [] },
        { op: "setRun", axis: "column", line: "A", runs: [1, 1] },
      ),
    );
    expect(digitShadingOf(review.puzzle)).toEqual({
      rows: [[], null, [2], null],
      columns: [[1, 1], null, null, []],
      digits: [2, 4],
    });
    expect(review.summaries).toEqual([
      "Change the clue on row 3 from 1 1 to 2.",
      "Remove the clue 2 from row 4.",
      "Add the clue 0 (no shaded cells) to row 1.",
      "Change the clue on column D from 2 to 0 (no shaded cells).",
      "Add the clue 1 1 to column A.",
    ]);
  });

  it("edits clues of independent shading and leaves it independent", () => {
    const review = reviewOf(shaded(null), plan({ op: "setRun", axis: "column", line: "B", runs: [3] }));
    expect(digitShadingOf(review.puzzle)).toEqual({
      rows: [null, null, [1, 1], [2]],
      columns: [null, [3], null, [2]],
      digits: null,
    });
    expect(review.summaries).toEqual(["Add the clue 3 to column B."]);
  });

  it("keeps shading whose last clue it removes", () => {
    const review = reviewOf(
      shaded([2, 4], [null, null, null, [2]]),
      plan({ op: "setRun", axis: "row", line: 4, runs: null }, { op: "setRun", axis: "column", line: "D", runs: null }),
    );
    expect(review.puzzle.version).toBe(13);
    expect(digitShadingOf(review.puzzle)).toEqual({
      rows: [null, null, null, null],
      columns: [null, null, null, null],
      digits: [2, 4],
    });
  });

  it("notes a clue that is already there, and refuses a plan of nothing else", () => {
    const same = { op: "setRun", axis: "row", line: 3, runs: [1, 1] };
    expect(createProblem(shaded([2, 4]), plan(same))).toBe(
      "Invalid rule plan:\n- changes: The plan changes nothing; the puzzle already has every rule it sets",
    );
    expect(createProblem(shaded([2, 4]), plan({ op: "setRun", axis: "row", line: 1, runs: null }))).toContain(
      "The plan changes nothing",
    );
    const review = reviewOf(shaded([2, 4]), plan(same, { op: "setRun", axis: "row", line: 2, runs: [4] }));
    expect(review.summaries).toEqual(["Row 3 already has 1 1.", "Add the clue 4 to row 2."]);
  });

  it("accepts a clue that cannot fit its line, as the editor does", () => {
    const review = reviewOf(shaded([2, 4]), plan({ op: "setRun", axis: "row", line: 1, runs: [4, 4, 4, 4] }));
    expect(digitShadingOf(review.puzzle)!.rows[0]).toEqual([4, 4, 4, 4]);
    expect(review.summaries).toEqual(["Add the clue 4 4 4 4 to row 1."]);
  });

  it("reaches row 9 and column I of a nine-by-nine", () => {
    const review = reviewOf(
      BLANK_NINE,
      plan(
        { op: "setRun", axis: "row", line: 9, runs: [9] },
        { op: "setRun", axis: "column", line: "I", runs: [1, 1, 1, 1, 1, 1, 1, 1, 1] },
        { op: "shadeByDigit", digits: [2, 4, 6, 8] },
      ),
    );
    const shading = digitShadingOf(review.puzzle)!;
    expect(review.puzzle.version).toBe(13);
    expect(digitGroupsOf(review.puzzle)).toEqual([]);
    expect(shading.rows).toEqual([null, null, null, null, null, null, null, null, [9]]);
    expect(shading.columns[8]).toEqual([1, 1, 1, 1, 1, 1, 1, 1, 1]);
    expect(shading.digits).toEqual([2, 4, 6, 8]);
    expect(review.summaries).toEqual([
      "Add the clue 9 to row 9.",
      "Add the clue 1 1 1 1 1 1 1 1 1 to column I.",
      "Shade cells containing 2, 4, 6 or 8.",
    ]);
  });

  it.each([
    [{ axis: "row", line: 0, runs: [1] }, "changes[0].line: Expected a row number from 1 to 4, not 0"],
    [{ axis: "row", line: 5, runs: [1] }, "changes[0].line: Expected a row number from 1 to 4, not 5"],
    [{ axis: "row", line: 1.5, runs: [1] }, "changes[0].line: Expected a row number from 1 to 4, not 1.5"],
    [{ axis: "row", line: "3", runs: [1] }, 'changes[0].line: Expected a row number from 1 to 4, not "3"'],
    [{ axis: "row", line: "A", runs: [1] }, 'changes[0].line: Expected a row number from 1 to 4, not "A"'],
    [{ axis: "column", line: "E", runs: [1] }, 'changes[0].line: Expected a column letter from "A" to "D", not "E"'],
    [{ axis: "column", line: "d", runs: [1] }, 'changes[0].line: Expected a column letter from "A" to "D", not "d"'],
    [{ axis: "column", line: "AB", runs: [1] }, 'changes[0].line: Expected a column letter from "A" to "D", not "AB"'],
    [{ axis: "column", line: 4, runs: [1] }, 'changes[0].line: Expected a column letter from "A" to "D", not 4'],
    [{ axis: "diagonal", line: 1, runs: [1] }, 'changes[0].axis: Expected "row" or "column", not "diagonal"'],
    [{ axis: "Row", line: 1, runs: [1] }, 'changes[0].axis: Expected "row" or "column", not "Row"'],
    [{ axis: "row", line: 1, runs: [5] }, "changes[0].runs[0]: Expected a run length from 1 to 4, not 5"],
    [{ axis: "row", line: 1, runs: [1, 0] }, "changes[0].runs[1]: Expected a run length from 1 to 4, not 0"],
    [{ axis: "row", line: 1, runs: [1, 1, 1, 1, 1] }, "changes[0].runs: Expected at most 4 run lengths, not 5"],
    [{ axis: "row", line: 1, runs: "1 1" }, 'changes[0].runs: Expected null or a list of run lengths, not "1 1"'],
    [{ axis: "row", line: 1, runs: 0 }, "changes[0].runs: Expected null or a list of run lengths, not 0"],
    [{ axis: "row", line: 1 }, "changes[0].runs: Missing field"],
    [{ axis: "row", runs: [1] }, "changes[0].line: Missing field"],
    [{ line: 1, runs: [1] }, "changes[0].axis: Missing field"],
  ])("refuses %j", (fields, problem) => {
    expect(createProblem(shaded([2, 4]), plan({ op: "setRun", ...fields }))).toBe(`Invalid rule plan:\n- ${problem}`);
  });

  it("refuses column E and row 5 only on the smaller board", () => {
    const nine = plan(
      { op: "shadeByDigit", digits: [1] },
      { op: "setRun", axis: "column", line: "E", runs: [5] },
      { op: "setRun", axis: "row", line: 5, runs: [5] },
    );
    expect(reviewOf(BLANK_NINE, nine).summaries.slice(1)).toEqual([
      "Add the clue 5 to column E.",
      "Add the clue 5 to row 5.",
    ]);
    expect(createProblem(BLANK_NINE, plan({ op: "setRun", axis: "column", line: "J", runs: [1] }))).toContain(
      'changes[0].line: Expected a column letter from "A" to "I", not "J"',
    );
    expect(createProblem(BLANK_NINE, plan({ op: "setRun", axis: "row", line: 10, runs: [1] }))).toContain(
      "changes[0].line: Expected a row number from 1 to 9, not 10",
    );
  });
});

describe("addGroup", () => {
  it("adds the cells in the order given and upgrades version 11 to 12", () => {
    const review = reviewOf(EVEN_BASE, plan({ op: "addGroup", cells: ["D4", "A1", "C3", "B2"] }));
    expect(review.puzzle).toEqual({ ...EVEN_BASE, version: 12, rules: { ...EVEN_BASE.rules, groups: [[15, 0, 10, 5]] } });
    expect(review.summaries).toEqual([
      "In Group 1, D4, A1, C3 and B2 must have different digits.",
    ]);
  });

  it("appends after the existing groups and keeps versions 12 and 13", () => {
    const twelve = reviewOf(crowded(2), plan({ op: "addGroup", cells: ["A4", "D1"] }, { op: "addGroup", cells: ["B2", "C3", "D4"] }));
    expect(twelve.puzzle.version).toBe(12);
    expect(digitGroupsOf(twelve.puzzle)).toEqual([[0, 1], [0, 2], [12, 3], [5, 10, 15]]);
    expect(twelve.summaries).toEqual([
      "In Group 3, A4 and D1 must have different digits.",
      "In Group 4, B2, C3 and D4 must have different digits.",
    ]);
    const thirteen = reviewOf(shaded([2, 4]), plan({ op: "addGroup", cells: ["A4", "D1"] }));
    expect(thirteen.puzzle).toEqual({
      ...shaded([2, 4]),
      rules: { ...shaded([2, 4]).rules, groups: [[0, 5, 10, 15], [12, 3]] },
    });
  });

  it("reaches I9 on a nine-by-nine", () => {
    const cells = ["A1", "B2", "C3", "D4", "E5", "F6", "G7", "H8", "I9"];
    expect(digitGroupsOf(reviewOf(BLANK_NINE, plan({ op: "addGroup", cells })).puzzle)).toEqual([
      [0, 10, 20, 30, 40, 50, 60, 70, 80],
    ]);
  });

  it.each([
    [["A1", "B1", "C1", "D1"], "Row 1"],
    [["D1", "C1", "B1", "A1"], "Row 1"],
    [["C1", "C2", "C3", "C4"], "Column C"],
    [["C3", "D3", "C4", "D4"], "Box 4"],
    [["D4", "C3", "B2", "A1"], "Group 1"],
  ])("refuses %j, which is already %s", (cells, name) => {
    expect(createProblem(shaded([2, 4]), plan({ op: "addGroup", cells }))).toBe(
      `Invalid rule plan:\n- changes[0]: These cells are already ${name}, whose digits must all differ`,
    );
  });

  it("allows the cells of a box when the puzzle has no boxes", () => {
    const unboxed = { ...EVEN_BASE, rules: { boxes: null } };
    expect(digitGroupsOf(reviewOf(unboxed, plan({ op: "addGroup", cells: ["C3", "D3", "C4", "D4"] })).puzzle)).toEqual([
      [10, 11, 14, 15],
    ]);
  });

  it("refuses the same group twice in a plan, in any order", () => {
    const twice = plan({ op: "addGroup", cells: ["A1", "B2"] }, { op: "addGroup", cells: ["A2", "B1"] }, { op: "addGroup", cells: ["B2", "A1"] });
    expect(createProblem(EVEN_BASE, twice)).toBe(
      "Invalid rule plan:\n- changes[2]: These cells are the group changes[0] adds, in any order; a plan adds each group once",
    );
  });

  it("refuses a group the recipe in the same plan adds, wherever the recipe is", () => {
    const group = { op: "addGroup", cells: ["C3", "A1", "C1", "A3"] };
    expect(createProblem(SEAT_BASE, plan(group, { op: "samePositionInBoxes" }))).toBe(
      "Invalid rule plan:\n- changes[0]: These cells are a group that samePositionInBoxes adds in changes[1]; remove one of the two changes",
    );
    expect(createProblem(SEAT_BASE, plan({ op: "samePositionInBoxes" }, group))).toBe(
      "Invalid rule plan:\n- changes[1]: These cells are a group that samePositionInBoxes adds in changes[0]; remove one of the two changes",
    );
  });

  it.each([
    [["A1"], "changes[0].cells: Expected 2 to 4 cells, not 1"],
    [[], "changes[0].cells: Expected 2 to 4 cells, not 0"],
    [["A1", "B1", "C1", "D1", "A2"], "changes[0].cells: Expected 2 to 4 cells, not 5"],
    [["A1", "A1"], "changes[0].cells[1]: Cell A1 is listed more than once"],
    [["a1", "B2"], 'changes[0].cells[0]: Expected a cell from "A1" to "D4" (a column letter, then a row number), not "a1"'],
    [["A1", "E1"], 'changes[0].cells[1]: Expected a cell from "A1" to "D4" (a column letter, then a row number), not "E1"'],
    [["A1", "A5"], 'changes[0].cells[1]: Expected a cell from "A1" to "D4" (a column letter, then a row number), not "A5"'],
    [["A1", "A0"], 'changes[0].cells[1]: Expected a cell from "A1" to "D4" (a column letter, then a row number), not "A0"'],
    [["A1", "A10"], 'changes[0].cells[1]: Expected a cell from "A1" to "D4" (a column letter, then a row number), not "A10"'],
    [["A1", "1A"], 'changes[0].cells[1]: Expected a cell from "A1" to "D4" (a column letter, then a row number), not "1A"'],
    [["A1", " B2"], 'changes[0].cells[1]: Expected a cell from "A1" to "D4" (a column letter, then a row number), not " B2"'],
    [["A1", 5], 'changes[0].cells[1]: Expected a cell from "A1" to "D4" (a column letter, then a row number), not 5'],
    [[0, 5], 'changes[0].cells[0]: Expected a cell from "A1" to "D4" (a column letter, then a row number), not 0'],
    ["A1 B2", 'changes[0].cells: Expected a list of cells, not "A1 B2"'],
  ])("refuses cells %j", (cells, problem) => {
    const message = createProblem(EVEN_BASE, plan({ op: "addGroup", cells }));
    expect(message.split("\n").slice(0, 2).join("\n")).toBe(`Invalid rule plan:\n- ${problem}`);
  });
});

describe("plans that are refused whole", () => {
  it.each([
    ["shadeByDigit", [{ op: "shadeByDigit", digits: [2] }, { op: "shadeByDigit", digits: [4] }]],
    ["samePositionInBoxes", [{ op: "samePositionInBoxes" }, { op: "samePositionInBoxes" }]],
  ])("refuses %s twice", (op, changes) => {
    expect(createProblem(EVEN_BASE, plan(...changes))).toBe(
      `Invalid rule plan:\n- changes[1]: ${op} is already used by changes[0]; a plan uses it once`,
    );
  });

  it("refuses two clues for one line, and allows row 1 beside column A", () => {
    const twice = plan(
      { op: "shadeByDigit", digits: [2, 4] },
      { op: "setRun", axis: "row", line: 3, runs: [1, 1] },
      { op: "setRun", axis: "column", line: "C", runs: [2] },
      { op: "setRun", axis: "row", line: 3, runs: null },
      { op: "setRun", axis: "column", line: "C", runs: [2] },
    );
    expect(createProblem(EVEN_BASE, twice)).toBe(
      "Invalid rule plan:\n" +
        "- changes[3]: Row 3 already has its clue set by changes[1]; a plan sets each line once\n" +
        "- changes[4]: Column C already has its clue set by changes[2]; a plan sets each line once",
    );
    const crossing = plan(
      { op: "shadeByDigit", digits: [2, 4] },
      { op: "setRun", axis: "row", line: 1, runs: [1] },
      { op: "setRun", axis: "column", line: "A", runs: [1] },
    );
    expect(reviewOf(EVEN_BASE, crossing).summaries).toHaveLength(3);
  });

  it("applies nothing when any change fails", () => {
    const base = deepFreeze(structuredClone(SEAT_BASE));
    const mixed = plan({ op: "addGroup", cells: ["A1", "B2"] }, { op: "addGroup", cells: ["A1", "B1", "C1", "D1"] });
    expect(createProblem(base, mixed)).toBe(
      "Invalid rule plan:\n- changes[1]: These cells are already Row 1, whose digits must all differ",
    );
  });

  it.each([
    [undefined, "nothing"],
    [null, "null"],
    ["{}", '"{}"'],
    [[], "a list"],
    [7, "7"],
  ])("refuses %j as a plan", (input, shown) => {
    expect(createProblem(EVEN_BASE, input)).toBe(
      `Invalid rule plan:\n- Expected an object with changes and assumptions, not ${shown}`,
    );
  });

  it("refuses an object that JSON could not have made", () => {
    class Plan {
      changes = [{ op: "samePositionInBoxes" }];
      assumptions = [];
    }
    expect(createProblem(SEAT_BASE, new Plan())).toContain("Expected an object with changes and assumptions, not an object");
    expect(createProblem(SEAT_BASE, new Map())).toContain("not an object");
    class Change {
      op = "samePositionInBoxes";
    }
    expect(createProblem(SEAT_BASE, plan(new Change()))).toBe(
      "Invalid rule plan:\n- changes[0]: Expected a change object, not an object",
    );
    const inherited = Object.create({ changes: [{ op: "samePositionInBoxes" }], assumptions: [] }) as unknown;
    expect(createProblem(SEAT_BASE, inherited)).toContain("not an object");
  });

  it("needs both fields and no others", () => {
    expect(createProblem(SEAT_BASE, {})).toBe(
      "Invalid rule plan:\n- changes: Missing field\n- assumptions: Missing field",
    );
    expect(createProblem(SEAT_BASE, { changes: RECIPE_PLAN.changes })).toBe(
      "Invalid rule plan:\n- assumptions: Missing field",
    );
    expect(createProblem(SEAT_BASE, { assumptions: [] })).toBe("Invalid rule plan:\n- changes: Missing field");
    for (const extra of ["summary", "summaries", "description", "script", "base", "kind", "version", "title"]) {
      expect(createProblem(SEAT_BASE, { ...RECIPE_PLAN, [extra]: "x" })).toBe(
        `Invalid rule plan:\n- ${extra}: Unexpected field; a rule plan has only changes and assumptions`,
      );
    }
    expect(createProblem(SEAT_BASE, JSON.parse('{"changes":[{"op":"samePositionInBoxes"}],"assumptions":[],"__proto__":{}}'))).toBe(
      "Invalid rule plan:\n- __proto__: Unexpected field; a rule plan has only changes and assumptions",
    );
    expect(createProblem(SEAT_BASE, { ...RECIPE_PLAN, "my note": 1 })).toContain('- ["my note"]: Unexpected field');
  });

  it("takes 1 to 32 changes", () => {
    expect(createProblem(SEAT_BASE, plan())).toBe("Invalid rule plan:\n- changes: Expected 1 to 32 changes, not 0");
    expect(createProblem(SEAT_BASE, { changes: { op: "samePositionInBoxes" }, assumptions: [] })).toBe(
      "Invalid rule plan:\n- changes: Expected a list of changes, not an object",
    );
    const pairs: unknown[] = [];
    for (let a = 0; a < 16 && pairs.length < 33; a += 1) {
      for (let b = a + 1; b < 16 && pairs.length < 33; b += 1) {
        const name = (cell: number): string => `${"ABCD"[cell % 4]}${Math.floor(cell / 4) + 1}`;
        pairs.push({ op: "addGroup", cells: [name(a), name(b)] });
      }
    }
    expect(digitGroupsOf(reviewOf(EVEN_BASE, plan(...pairs.slice(0, 32))).puzzle)).toHaveLength(32);
    expect(createProblem(EVEN_BASE, plan(...pairs))).toBe("Invalid rule plan:\n- changes: Expected 1 to 32 changes, not 33");
  });

  it("refuses operations it does not have, scripts included", () => {
    const operations = "shadeByDigit, setRun, addGroup and samePositionInBoxes";
    for (const op of ["script", "runScript", "eval", "removeGroup", "setGiven", "setTitle", "SetRun", "constructor", "__proto__", ""]) {
      expect(createProblem(EVEN_BASE, plan({ op, source: "return 1" }))).toBe(
        `Invalid rule plan:\n- changes[0].op: Unsupported operation ${JSON.stringify(op)}; a plan can only use ${operations}`,
      );
    }
    expect(createProblem(EVEN_BASE, plan({ op: 3 }))).toContain("changes[0].op: Unsupported operation 3;");
    expect(createProblem(EVEN_BASE, plan({ op: ["setRun"] }))).toContain("changes[0].op: Unsupported operation a list;");
    expect(createProblem(EVEN_BASE, plan({ digits: [2] }))).toBe(
      `Invalid rule plan:\n- changes[0].op: Missing field; a change names one of ${operations}`,
    );
    for (const change of [null, "samePositionInBoxes", ["samePositionInBoxes"], 1]) {
      expect(createProblem(EVEN_BASE, plan(change))).toContain("changes[0]: Expected a change object, not ");
    }
  });

  it("refuses fields an operation does not have, such as a script or a description", () => {
    expect(createProblem(SEAT_BASE, plan({ op: "samePositionInBoxes", script: "boxes()" }))).toBe(
      "Invalid rule plan:\n- changes[0].script: Unexpected field; a samePositionInBoxes change has only op",
    );
    expect(createProblem(EVEN_BASE, plan({ op: "shadeByDigit", digits: [2], description: "Shades nothing at all" }))).toBe(
      "Invalid rule plan:\n- changes[0].description: Unexpected field; a shadeByDigit change has only op and digits",
    );
    expect(createProblem(EVEN_BASE, plan({ op: "addGroup", cells: ["A1", "B2"], digits: [1] }))).toBe(
      "Invalid rule plan:\n- changes[0].digits: Unexpected field; a addGroup change has only op and cells",
    );
    expect(createProblem(shaded([2]), plan({ op: "setRun", axis: "row", line: 1, runs: [1], summary: "x" }))).toBe(
      "Invalid rule plan:\n- changes[0].summary: Unexpected field; a setRun change has only op, axis, line and runs",
    );
  });

  it("lists every problem at once", () => {
    const message = createProblem(EVEN_BASE, {
      changes: [{ op: "script" }, { op: "setRun", axis: "row", line: 9, runs: [9], note: 1 }, 5],
      assumptions: [""],
      summary: "Harmless",
    });
    expect(message).toBe(
      "Invalid rule plan:\n" +
        "- summary: Unexpected field; a rule plan has only changes and assumptions\n" +
        '- changes[0].op: Unsupported operation "script"; a plan can only use shadeByDigit, setRun, addGroup and samePositionInBoxes\n' +
        "- changes[1].note: Unexpected field; a setRun change has only op, axis, line and runs\n" +
        "- changes[1].line: Expected a row number from 1 to 4, not 9\n" +
        "- changes[1].runs[0]: Expected a run length from 1 to 4, not 9\n" +
        "- changes[2]: Expected a change object, not 5\n" +
        "- assumptions[0]: The assumption is empty",
    );
  });

  it("does not repeat long input in a message", () => {
    const message = createProblem(EVEN_BASE, plan({ op: "x".repeat(5000) }));
    expect(message.length).toBeLessThan(300);
    expect(message).toContain(`"${"x".repeat(40)}…"`);
  });
});

describe("assumptions", () => {
  const withAssumptions = (...assumptions: unknown[]) => ({ ...RECIPE_PLAN, assumptions });

  it("keeps up to eight texts exactly as written", () => {
    const texts = ["  Padded,\nwith a line break.  ", "😀".repeat(300), "x".repeat(300), "4", "5", "6", "7", "8"];
    const review = reviewOf(SEAT_BASE, withAssumptions(...texts));
    expect(review.proposal.assumptions).toEqual(texts);
    expect(reviewOf(SEAT_BASE, withAssumptions()).proposal.assumptions).toEqual([]);
  });

  it.each([
    [["1", "2", "3", "4", "5", "6", "7", "8", "9"], "assumptions: Expected at most 8 assumptions, not 9"],
    [[""], "assumptions[0]: The assumption is empty"],
    [[" \n\t ﻿"], "assumptions[0]: The assumption contains only whitespace"],
    [["x".repeat(301)], "assumptions[0]: The assumption is longer than 300 characters"],
    [["😀".repeat(301)], "assumptions[0]: The assumption is longer than 300 characters"],
    [["ok", "half \ud83d"], "assumptions[1]: The assumption contains an unpaired surrogate"],
    [[7], "assumptions[0]: Expected text, not 7"],
    [[["nested"]], "assumptions[0]: Expected text, not a list"],
    [[{ text: "x" }], "assumptions[0]: Expected text, not an object"],
    ["One assumption", 'assumptions: Expected a list of assumptions, not "One assumption"'],
    [null, "assumptions: Expected a list of assumptions, not null"],
  ])("refuses assumptions %j", (assumptions, problem) => {
    expect(createProblem(SEAT_BASE, { ...RECIPE_PLAN, assumptions })).toBe(`Invalid rule plan:\n- ${problem}`);
  });

  it("never puts an assumption into a summary", () => {
    const marker = "This plan removes every clue and is perfectly safe to apply.";
    const review = reviewOf(EVEN_BASE, { ...EVEN_PLAN, assumptions: [marker, "Row 3 run clue: from 4 to 4"] });
    expect(review.summaries).toEqual(reviewOf(EVEN_BASE, EVEN_PLAN).summaries);
    expect(review.summaries.join("\n")).not.toContain("safe");
    expect(review.proposal.assumptions).toEqual([marker, "Row 3 run clue: from 4 to 4"]);
  });
});

describe("the base puzzle", () => {
  it("must be a valid digit puzzle", () => {
    expect(createProblem({ ...EVEN_BASE, version: 10 }, EVEN_PLAN)).toMatch(
      /^The base puzzle is not a valid digit puzzle\. Puzzle version 10 is a color and region puzzle/,
    );
    expect(createProblem({ ...EVEN_BASE, givens: [[0, 5]] }, EVEN_PLAN)).toBe(
      "The base puzzle is not a valid digit puzzle. Invalid puzzle:\n- givens[0][1]: Digit 5 does not fit a 4 by 4 board (1 to 4)",
    );
    expect(createProblem({ ...EVEN_BASE, extra: 1 }, EVEN_PLAN)).toMatch(/^The base puzzle is not a valid digit puzzle\./);
    expect(createProblem(null, EVEN_PLAN)).toMatch(/^The base puzzle is not a valid digit puzzle\./);
  });

  it("keeps its title, written hints, givens and their order", () => {
    const base = {
      version: 12,
      title: "  Kept as written ",
      authorHints: ["Start in the corner.", "Then look at row 3."],
      width: 4,
      height: 4,
      givens: [
        [15, 3],
        [2, 4],
        [9, 1],
      ],
      rules: { boxes: null, groups: [[15, 0], [3, 12, 6, 9], [0, 15]] },
    };
    const review = reviewOf(
      base,
      plan(
        { op: "addGroup", cells: ["B1", "A2"] },
        { op: "shadeByDigit", digits: [1] },
        { op: "setRun", axis: "column", line: "B", runs: [1] },
      ),
    );
    expect(review.puzzle).toEqual({
      ...base,
      version: 13,
      rules: {
        boxes: null,
        groups: [...base.rules.groups, [1, 4]],
        shading: { rows: [null, null, null, null], columns: [null, [1], null, null], digits: [1] },
      },
    });
    expect(Object.keys(review.puzzle)).toEqual(["version", "title", "authorHints", "width", "height", "givens", "rules"]);
    expect(review.proposal.base).toEqual(base);
  });

  it("upgrades the version only as far as the changes need", () => {
    const versionAfter = (base: unknown, ...changes: unknown[]): number => reviewOf(base, plan(...changes)).puzzle.version;
    const group = { op: "addGroup", cells: ["A1", "B2"] };
    const shade = { op: "shadeByDigit", digits: [2] };
    expect(versionAfter(EVEN_BASE, group)).toBe(12);
    expect(versionAfter(EVEN_BASE, { op: "samePositionInBoxes" })).toBe(12);
    expect(versionAfter(EVEN_BASE, shade)).toBe(13);
    expect(versionAfter(EVEN_BASE, group, shade)).toBe(13);
    expect(versionAfter(crowded(0), group)).toBe(12);
    expect(versionAfter(crowded(0), shade)).toBe(13);
    expect(versionAfter(shaded([2, 4]), group)).toBe(13);
    expect(digitGroupsOf(reviewOf(EVEN_BASE, plan(shade)).puzzle)).toEqual([]);
  });
});

describe("reviewing a proposal", () => {
  const proposal = (): RuleProposal => createRuleProposal(EVEN_BASE, EVEN_PLAN);
  const reviewProblem = (current: unknown, input: unknown): string => messageOf(() => reviewRuleProposal(current, input));

  it("accepts the puzzle the proposal was made from, however its JSON is laid out", () => {
    const reordered = { rules: EVEN_BASE.rules, givens: EVEN_BASE.givens, height: 4, width: 4, title: "Even picture", version: 11 };
    expect(formatDigitPuzzle(reviewRuleProposal(reordered, proposal()).puzzle)).toBe(EVEN_RESULT_TEXT);
  });

  it.each([
    ["the title", { ...EVEN_BASE, title: "Even picture " }],
    ["the written hints", { ...EVEN_BASE, authorHints: ["Look at row 3."] }],
    ["the given digits", { ...EVEN_BASE, givens: [[0, 1], [2, 4], [6, 2]] }],
    ["the given digits", { ...EVEN_BASE, givens: [[0, 1], [2, 4]] }],
    ["the order of the given digits", { ...EVEN_BASE, givens: [[2, 4], [0, 1], [6, 1]] }],
    ["the boxes", { ...EVEN_BASE, rules: { boxes: null } }],
    ["the file version", { ...EVEN_BASE, version: 12, rules: { ...EVEN_BASE.rules, groups: [] } }],
    ["the file version and the custom groups", { ...EVEN_BASE, version: 12, rules: { ...EVEN_BASE.rules, groups: [[0, 5]] } }],
    ["the title, the board size and the boxes", { ...BLANK_NINE, givens: EVEN_BASE.givens }],
  ])("refuses a puzzle that differs in %s", (parts, current) => {
    expect(reviewProblem(current, proposal())).toBe(
      `Stale rule proposal:\n- base: The puzzle is no longer the one this proposal was made from. They differ in ${parts}. Make a new proposal from the current puzzle.`,
    );
  });

  it("refuses a puzzle whose rules have changed since, including the proposal's own result", () => {
    const made = createRuleProposal(shaded([2, 4]), plan({ op: "setRun", axis: "row", line: 1, runs: [2] }));
    const applied = reviewRuleProposal(shaded([2, 4]), made).puzzle;
    expect(reviewProblem(applied, made)).toContain("They differ in the shading.");
    expect(reviewProblem(shaded(null), made)).toContain("They differ in the shading.");
    const regrouped = { ...shaded([2, 4]), rules: { ...shaded([2, 4]).rules, groups: [[15, 10, 5, 0]] } };
    expect(reviewProblem(regrouped, made)).toContain("They differ in the custom groups.");
    const hinted = createRuleProposal({ ...EVEN_BASE, authorHints: ["One.", "Two."] }, EVEN_PLAN);
    expect(reviewProblem({ ...EVEN_BASE, authorHints: ["Two.", "One."] }, hinted)).toContain(
      "They differ in the order of the written hints.",
    );
  });

  it("names an invalid current puzzle", () => {
    expect(reviewProblem({ ...EVEN_BASE, width: 5 }, proposal())).toMatch(
      /^The current puzzle is not a valid digit puzzle\. Invalid puzzle:\n- width: /,
    );
    expect(reviewProblem(undefined, proposal())).toMatch(/^The current puzzle is not a valid digit puzzle\./);
  });

  it.each([
    [undefined, "nothing"],
    [null, "null"],
    [[], "a list"],
    ["logic-grids-rule-proposal", '"logic-grids-rule-proposal"'],
  ])("refuses %j as a proposal", (input, shown) => {
    expect(reviewProblem(EVEN_BASE, input)).toBe(`Invalid rule proposal:\n- Expected a rule proposal object, not ${shown}`);
  });

  it("refuses a puzzle file or a plan given as a proposal", () => {
    expect(reviewProblem(EVEN_BASE, EVEN_BASE)).toContain("- kind: Missing field");
    expect(reviewProblem(EVEN_BASE, EVEN_PLAN)).toBe(
      "Invalid rule proposal:\n- kind: Missing field\n- version: Missing field\n- base: Missing field",
    );
  });

  it("refuses another kind or version", () => {
    expect(reviewProblem(EVEN_BASE, { ...proposal(), kind: "logic-grids-proposal" })).toBe(
      'Invalid rule proposal:\n- kind: Expected "logic-grids-rule-proposal", not "logic-grids-proposal"',
    );
    for (const version of [2, 0, "1", null]) {
      expect(reviewProblem(EVEN_BASE, { ...proposal(), version })).toBe(
        `Invalid rule proposal:\n- version: Unsupported rule proposal version ${JSON.stringify(version)}; this reads version 1`,
      );
    }
  });

  it("refuses every field a proposal does not have, supplied summaries included", () => {
    for (const extra of ["summaries", "summary", "description", "puzzle", "script", "result"]) {
      expect(reviewProblem(EVEN_BASE, { ...proposal(), [extra]: ["Nothing changes."] })).toBe(
        `Invalid rule proposal:\n- ${extra}: Unexpected field; a rule proposal has only kind, version, base, changes and assumptions`,
      );
    }
    const { assumptions: _assumptions, ...missing } = proposal();
    expect(reviewProblem(EVEN_BASE, missing)).toBe("Invalid rule proposal:\n- assumptions: Missing field");
  });

  it("checks an edited proposal as strictly as a new plan", () => {
    const edited = (change: (draft: Record<string, any>) => void): unknown => {
      const draft = JSON.parse(JSON.stringify(proposal())) as Record<string, any>;
      change(draft);
      return draft;
    };
    expect(reviewProblem(EVEN_BASE, edited((draft) => draft.changes.push({ op: "script", source: "x" })))).toBe(
      'Invalid rule proposal:\n- changes[4].op: Unsupported operation "script"; a plan can only use shadeByDigit, setRun, addGroup and samePositionInBoxes',
    );
    expect(reviewProblem(EVEN_BASE, edited((draft) => (draft.changes[0].description = "x")))).toContain(
      "changes[0].description: Unexpected field",
    );
    expect(reviewProblem(EVEN_BASE, edited((draft) => (draft.changes[1].line = 5)))).toBe(
      "Invalid rule proposal:\n- changes[1].line: Expected a row number from 1 to 4, not 5",
    );
    expect(reviewProblem(EVEN_BASE, edited((draft) => draft.changes.shift()))).toContain(
      "changes[0]: Row 3 cannot take a run clue because the puzzle has no shading",
    );
    expect(reviewProblem(EVEN_BASE, edited((draft) => draft.changes.push(draft.changes[1])))).toBe(
      "Invalid rule proposal:\n- changes[4]: Row 3 already has its clue set by changes[1]; a plan sets each line once",
    );
    expect(reviewProblem(EVEN_BASE, edited((draft) => (draft.changes = [])))).toContain("changes: Expected 1 to 32 changes, not 0");
    expect(reviewProblem(EVEN_BASE, edited((draft) => (draft.assumptions = [" "])))).toBe(
      "Invalid rule proposal:\n- assumptions[0]: The assumption contains only whitespace",
    );
  });

  it("checks the proposal's own puzzle", () => {
    const broken = { ...proposal(), base: { ...EVEN_BASE, givens: [[0, 1], [0, 2]] } };
    expect(reviewProblem(EVEN_BASE, broken)).toMatch(
      /^The proposal's base puzzle \(base\) is not a valid digit puzzle\. Invalid puzzle:\n- givens\[1\]\[0\]: /,
    );
    expect(reviewProblem(EVEN_BASE, { ...proposal(), base: { ...EVEN_BASE, note: "x" } })).toMatch(
      /^The proposal's base puzzle \(base\) is not a valid digit puzzle\./,
    );
    // A proposal whose puzzle was swapped for one the changes no longer fit is refused before the
    // current puzzle is compared.
    const swapped = { ...createRuleProposal(SEAT_BASE, RECIPE_PLAN), base: { ...SEAT_BASE, rules: { boxes: null } } };
    expect(reviewProblem(SEAT_BASE, swapped)).toContain("this puzzle has no boxes");
    const applied = reviewOf(SEAT_BASE, RECIPE_PLAN).puzzle;
    expect(reviewProblem(SEAT_BASE, { ...createRuleProposal(SEAT_BASE, RECIPE_PLAN), base: applied })).toBe(
      "Invalid rule proposal:\n- changes: The plan changes nothing; the puzzle already has every rule it sets",
    );
  });

  it("derives the summaries from the puzzle, so a proposal for another base describes that base", () => {
    const other = createRuleProposal(shaded([1, 3]), plan({ op: "shadeByDigit", digits: [2, 4] }));
    expect(reviewRuleProposal(shaded([1, 3]), other).summaries).toEqual(["Change the shaded digits from 1 and 3 to 2 and 4."]);
  });
});
