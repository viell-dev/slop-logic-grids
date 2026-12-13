// The rule part of the catalog that `node scripts/rules.mjs catalog` prints: what a rule plan may
// ask for, with bounds and examples that the package tests run through the command.
import {
  DIGIT_BOXES,
  DIGIT_PUZZLE_VERSIONS,
  DIGIT_SIZES,
  MAX_DIGIT_GROUPS,
  MAX_RULE_ASSUMPTION_LENGTH,
  MAX_RULE_ASSUMPTIONS,
  MAX_RULE_CHANGES,
  MIN_DIGIT_GROUP_CELLS,
  RULE_PROPOSAL_KIND,
  RULE_PROPOSAL_VERSION,
} from "../packages/puzzle/src/index.ts";

/** Bounds on a plan, enforced by the puzzle package when it builds a proposal. */
const PLAN_LIMITS = {
  minChanges: 1,
  maxChanges: MAX_RULE_CHANGES,
  maxAssumptions: MAX_RULE_ASSUMPTIONS,
  minAssumptionLength: 1,
  maxAssumptionLength: MAX_RULE_ASSUMPTION_LENGTH,
};

const boxes = { width: 2, height: 2 };

/** Small original puzzles that the examples start from. */
const bases = {
  "even-picture": {
    version: 11,
    title: "Even picture",
    width: 4,
    height: 4,
    givens: [[0, 1], [2, 4], [6, 1]],
    rules: { boxes },
  },
  "same-seat": {
    version: 11,
    title: "Same seat",
    width: 4,
    height: 4,
    givens: [[3, 4], [4, 4], [7, 1], [8, 2]],
    rules: { boxes },
  },
  "blank-nine": {
    version: 11,
    title: "Blank nine",
    width: 9,
    height: 9,
    givens: [],
    rules: { boxes: { width: 3, height: 3 } },
  },
  "no-boxes": {
    version: 11,
    title: "No boxes",
    width: 4,
    height: 4,
    givens: [[0, 1]],
    rules: { boxes: null },
  },
  "free-shading": {
    version: 13,
    title: "Free shading",
    width: 4,
    height: 4,
    givens: [[0, 1]],
    rules: {
      boxes,
      groups: [],
      shading: { rows: [[1], null, null, null], columns: [null, null, null, null], digits: null },
    },
  },
};

const plan = (changes, assumptions = []) => ({ changes, assumptions });

export const ruleCatalog = {
  targets: [
    {
      family: "digit",
      versions: [...DIGIT_PUZZLE_VERSIONS],
      sizes: [...DIGIT_SIZES],
      boxes: Object.fromEntries(Object.entries(DIGIT_BOXES).map(([size, box]) => [size, { ...box }])),
      upgrades: [
        "Adding groups to a version 11 puzzle makes it version 12.",
        "Adding shading to a version 11 or 12 puzzle makes it version 13.",
        "Otherwise the version stays the same.",
      ],
    },
  ],
  cells: {
    names: "A column letter then a row number, uppercase: A1 is the top-left cell.",
    columns: { 4: "A to D", 9: "A to I" },
    rows: { 4: "1 to 4", 9: "1 to 9" },
  },
  plan: {
    fields: {
      changes: `${PLAN_LIMITS.minChanges} to ${PLAN_LIMITS.maxChanges} changes, applied together`,
      assumptions: `0 to ${PLAN_LIMITS.maxAssumptions} plain-text notes for the author, each ${PLAN_LIMITS.minAssumptionLength} to ${PLAN_LIMITS.maxAssumptionLength} Unicode characters and not blank`,
    },
    limits: { ...PLAN_LIMITS },
    rules: [
      "Both fields are required and no other field is allowed, here or in any change.",
      "The whole plan is accepted or rejected; nothing is applied in part.",
      "Each target may be changed once: one shadeByDigit, one samePositionInBoxes, one setRun per line, and no group twice.",
      "Existing rules, their order, the title, givens and written hints are kept. Nothing is removed unless a change says so.",
      "A plan that would leave the puzzle unchanged is rejected.",
    ],
  },
  operations: [
    {
      op: "shadeByDigit",
      summary: "Shade every cell whose digit is in the list, so shading follows the digits.",
      arguments: {
        digits: "1 to N distinct digits from 1 to N, where N is the board side",
      },
      notes: [
        "Starts shading with no run clues when the puzzle has none; otherwise keeps the clues and replaces the shaded digits.",
        "Digits are stored in ascending order.",
        "Cannot replace independent shading. Use setRun to edit the clues on that grid.",
        "Allowed once per plan.",
      ],
    },
    {
      op: "setRun",
      summary: "Set the run clue beside one row or column.",
      arguments: {
        axis: '"row" or "column"',
        line: 'For a row, its number from 1. For a column, its uppercase letter such as "D".',
        runs: "The shaded run lengths in reading order: 1 to N lengths from 1 to N, [] for a line with no shaded cell, or null to remove the clue",
      },
      notes: [
        "The puzzle must already have shading, or the same plan must include shadeByDigit.",
        "Setting a clue never changes whether shading follows digits.",
        "Run clues are the only change a plan can make to independent shading.",
        "A clue that cannot fit its line is allowed, as in the editor; the puzzle then has no answer.",
      ],
    },
    {
      op: "addGroup",
      summary: "Add a custom group of cells whose digits must all differ.",
      arguments: {
        cells: `${MIN_DIGIT_GROUP_CELLS} to N distinct cell names`,
      },
      notes: [
        "The group must not already exist as a row, column, box or custom group, or be added elsewhere in the plan, in any order.",
        "Cells are kept in the order given.",
        `A puzzle holds at most ${MAX_DIGIT_GROUPS} custom groups.`,
      ],
    },
    {
      op: "samePositionInBoxes",
      summary:
        "For each position within a box, add a custom group of the cells at that position in every box.",
      arguments: {},
      notes: [
        "The puzzle must have boxes.",
        "Adds N groups: positions in reading order, each listing its cells box by box in reading order.",
        "Groups that already exist, in any order, are skipped.",
        `Rejected as a whole if the puzzle would have more than ${MAX_DIGIT_GROUPS} custom groups.`,
      ],
    },
  ],
  proposal: {
    fields: {
      kind: JSON.stringify(RULE_PROPOSAL_KIND),
      version: RULE_PROPOSAL_VERSION,
      base: "The complete puzzle the plan was checked against, including its title and written hints",
      changes: "The plan's changes",
      assumptions: "The plan's assumptions",
    },
    privacy:
      "A proposal contains the whole base puzzle. Share it only where you would share the puzzle itself.",
  },
  cannot: [
    "Edit color and region puzzles (versions 1 to 10).",
    "Change the size, boxes, givens, title or written hints.",
    "Remove, reorder or edit existing custom groups.",
    "Run scripts, formulas or code, or refer to other files or drafts.",
    "Solve or analyze the puzzle: open the proposal in Design to check its answers.",
    "Publish or save the puzzle: the author applies a proposal in Design.",
  ],
  bases,
  examples: [
    {
      name: "shading",
      description:
        "Shade the 2s and 4s, with runs of 1 and 1 in row 3, 2 in row 4 and 2 in column D.",
      base: "even-picture",
      plan: plan(
        [
          { op: "shadeByDigit", digits: [2, 4] },
          { op: "setRun", axis: "row", line: 3, runs: [1, 1] },
          { op: "setRun", axis: "row", line: 4, runs: [2] },
          { op: "setRun", axis: "column", line: "D", runs: [2] },
        ],
        ["The bottom row is row 4 and the last column is D."],
      ),
    },
    {
      name: "same-position",
      description: "Require the cells at each position within the boxes to differ.",
      base: "same-seat",
      plan: plan([{ op: "samePositionInBoxes" }]),
    },
    {
      name: "same-position-nine",
      description: "The same recipe on a nine by nine board adds nine groups.",
      base: "blank-nine",
      plan: plan([{ op: "samePositionInBoxes" }]),
    },
    {
      name: "diagonal",
      description: "Require the main diagonal to hold different digits.",
      base: "even-picture",
      plan: plan([{ op: "addGroup", cells: ["A1", "B2", "C3", "D4"] }]),
    },
    {
      name: "edit-free-shading",
      description: "Change and remove clues of shading that does not follow digits.",
      base: "free-shading",
      plan: plan([
        { op: "setRun", axis: "row", line: 1, runs: null },
        { op: "setRun", axis: "column", line: "B", runs: [] },
      ]),
    },
  ],
  rejected: [
    {
      name: "script",
      reason: "Unsupported operations, scripts included, are rejected.",
      base: "even-picture",
      plan: plan([{ op: "script", source: "shadeEvenDigits()" }]),
    },
    {
      name: "extra-field",
      reason: "Changes may not carry fields the catalog does not list.",
      base: "even-picture",
      plan: plan([{ op: "addGroup", cells: ["A1", "B2"], color: "red" }]),
    },
    {
      name: "run-without-shading",
      reason: "A run clue needs shading, either already in the puzzle or from shadeByDigit.",
      base: "even-picture",
      plan: plan([{ op: "setRun", axis: "row", line: 1, runs: [1] }]),
    },
    {
      name: "repeated-line",
      reason: "Each line's clue may be set once per plan.",
      base: "free-shading",
      plan: plan([
        { op: "setRun", axis: "row", line: 2, runs: [1] },
        { op: "setRun", axis: "row", line: 2, runs: [2] },
      ]),
    },
    {
      name: "relink-free-shading",
      reason: "shadeByDigit cannot replace shading that is independent of the digits.",
      base: "free-shading",
      plan: plan([{ op: "shadeByDigit", digits: [1, 2] }]),
    },
    {
      name: "row-as-group",
      reason: "A group may not repeat a row, column, box or existing group.",
      base: "even-picture",
      plan: plan([{ op: "addGroup", cells: ["A1", "B1", "C1", "D1"] }]),
    },
    {
      name: "no-boxes",
      reason: "samePositionInBoxes needs boxes.",
      base: "no-boxes",
      plan: plan([{ op: "samePositionInBoxes" }]),
    },
    {
      name: "unchanged",
      reason: "A plan that changes nothing is rejected.",
      base: "free-shading",
      plan: plan([{ op: "setRun", axis: "row", line: 1, runs: [1] }]),
    },
  ],
};
