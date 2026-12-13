import { plainTextProblem } from "./author-hints.ts";
import { formatDigitPuzzle } from "./format.ts";
import { digitGroupsOf, digitShadingOf } from "./modes.ts";
import { decodeDigitPuzzle, MAX_DIGIT_GROUPS, MIN_DIGIT_GROUP_CELLS } from "./schema.ts";
import { allDigitGroups, type DigitGroup } from "./topology.ts";
import type { DigitPuzzle, DigitShading, RunLine } from "./types.ts";

// Rule proposals: a small, closed set of rule edits to a digit puzzle that someone other than the
// author, such as an agent, writes as plain JSON, and that the author reviews before applying. A
// plan names edits only; it carries no code and no description of its own effect. Everything a
// review says about a change is worked out here from the puzzle and the edit.

/** The `kind` of every rule proposal, which tells one apart from a puzzle file. */
export const RULE_PROPOSAL_KIND = "logic-grids-rule-proposal";
/** The only rule proposal version. */
export const RULE_PROPOSAL_VERSION = 1;
/** The most changes one plan may list; the fewest is one. */
export const MAX_RULE_CHANGES = 32;
/** The most assumptions one plan may state. */
export const MAX_RULE_ASSUMPTIONS = 8;
/** The most Unicode scalar values (characters) in one assumption. */
export const MAX_RULE_ASSUMPTION_LENGTH = 300;

/**
 * One rule edit on a board of side N.
 *
 * - `shadeByDigit` shades exactly the cells holding one of 1 to N distinct `digits` from 1 to N. It
 *   adds shading or changes which digits shade their cell. A puzzle with independent shading
 *   keeps that answer layer and cannot use this change.
 * - `setRun` sets the shading run clue of one line: `line` is a row number from 1 or a column
 *   letter from `"A"`, and `runs` lists at most N lengths from 1 to N, `[]` for a line without
 *   shaded cells, or `null` for no clue. A clue that cannot fit its line is allowed, as in the
 *   editor. The puzzle must already have shading, or the same plan must use `shadeByDigit`.
 * - `addGroup` adds a custom group of 2 to N distinct `cells` whose digits must all differ, written
 *   as a column letter and a row number such as `"A1"`, kept in the order given.
 * - `samePositionInBoxes` adds one such group for each position within a box, holding the cell at
 *   that position in every box. Positions and boxes are both read row by row. Groups the puzzle
 *   already has, in any cell order, are left alone. The puzzle must have boxes.
 */
export type RuleChange =
  | { op: "shadeByDigit"; digits: number[] }
  | { op: "setRun"; axis: "row" | "column"; line: number | string; runs: number[] | null }
  | { op: "addGroup"; cells: string[] }
  | { op: "samePositionInBoxes" };

/**
 * What a proposal's writer supplies: 1 to `MAX_RULE_CHANGES` changes and up to
 * `MAX_RULE_ASSUMPTIONS` assumptions. An assumption is plain text in the writer's words, shown to the
 * author apart from the changes and never used to describe them.
 */
export interface RulePlan {
  changes: RuleChange[];
  assumptions: string[];
}

/** A plan together with the whole puzzle it was written for. */
export interface RuleProposal {
  kind: typeof RULE_PROPOSAL_KIND;
  version: typeof RULE_PROPOSAL_VERSION;
  /** The puzzle the plan was checked against, as decoded. */
  base: DigitPuzzle;
  changes: RuleChange[];
  assumptions: string[];
}

/** A proposal checked against the puzzle it would change. */
export interface RuleReview {
  /** The proposal, validated and copied. */
  proposal: RuleProposal;
  /** The puzzle the proposal results in. */
  puzzle: DigitPuzzle;
  /**
   * What each change does to the puzzle, one text per change in the plan's order. Each is derived
   * from the puzzle and the change alone, and none repeats an assumption.
   */
  summaries: string[];
}

type Operation = RuleChange["op"];
type ShadeChange = Extract<RuleChange, { op: "shadeByDigit" }>;
type RunChange = Extract<RuleChange, { op: "setRun" }>;

/** The fields of each operation's change, in the order a proposal writes them. */
const OPERATION_FIELDS = {
  shadeByDigit: ["op", "digits"],
  setRun: ["op", "axis", "line", "runs"],
  addGroup: ["op", "cells"],
  samePositionInBoxes: ["op"],
} as const satisfies Record<Operation, readonly string[]>;

const PLAN_FIELDS = ["changes", "assumptions"] as const;
const PROPOSAL_FIELDS = ["kind", "version", "base", ...PLAN_FIELDS] as const;

/** One problem and where it is, such as `changes[0].digits[1]`; an empty path means the whole input. */
interface Issue {
  readonly path: string;
  readonly message: string;
}

/** Throws every problem found in `subject`, one `- path: message` line each, as the decoders do. */
function fail(subject: string, issues: readonly Issue[]): never {
  const lines = issues.map(({ path, message }) => (path === "" ? `- ${message}` : `- ${path}: ${message}`));
  throw new Error(`Invalid ${subject}:\n${lines.join("\n")}`);
}

/** "2", "2 and 4" or "2, 4, 6 and 8". */
const wordList = (items: readonly (string | number)[], joiner = "and"): string =>
  items.length < 2 ? items.join("") : `${items.slice(0, -1).join(", ")} ${joiner} ${items.at(-1)}`;

const plural = (count: number, noun: string): string => `${count} ${noun}${count === 1 ? "" : "s"}`;

/** The longest text quoted back from the input in a message. */
const MAX_QUOTED = 40;

/** An input value as a message names it, without repeating long or structured input. */
function show(value: unknown): string {
  if (typeof value === "string") {
    const scalars = [...value];
    return JSON.stringify(scalars.length > MAX_QUOTED ? `${scalars.slice(0, MAX_QUOTED).join("")}…` : value);
  }
  if (typeof value === "number" || typeof value === "boolean" || value === null) return String(value);
  if (value === undefined) return "nothing";
  if (Array.isArray(value)) return "a list";
  return typeof value === "object" ? "an object" : `a ${typeof value}`;
}

/** The path of a field: `changes[0].digits`, or `changes[0]["odd key"]` for a key that needs quoting. */
const fieldPath = (path: string, key: string): string =>
  /^[A-Za-z_$][\w$]*$/.test(key) ? (path === "" ? key : `${path}.${key}`) : `${path}[${show(key)}]`;

/** An object as JSON parsing makes one: not a list, and not an instance of any class. */
function isPlainRecord(value: unknown): value is Record<string, unknown> {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return false;
  const prototype: unknown = Object.getPrototypeOf(value);
  return prototype === Object.prototype || prototype === null;
}

/** Reports every field of `record` that `what` does not have, and every one it lacks. */
function checkFields(
  record: Record<string, unknown>,
  path: string,
  what: string,
  fields: readonly string[],
  issues: Issue[],
): void {
  for (const key of Object.keys(record)) {
    if (!fields.includes(key)) {
      issues.push({ path: fieldPath(path, key), message: `Unexpected field; ${what} has only ${wordList(fields)}` });
    }
  }
  for (const key of fields) {
    if (!Object.hasOwn(record, key)) issues.push({ path: fieldPath(path, key), message: "Missing field" });
  }
}

/**
 * A copy of a list field holding `min` to `max` items, or `null` after reporting why it is not one.
 * A missing field is the caller's to report. Gaps in the list are copied as `undefined`, so each
 * fails its item's check.
 */
function readList(
  record: Record<string, unknown>,
  key: string,
  path: string,
  { min, max, items, orNull = false }: { min: number; max: number; items: string; orNull?: boolean },
  issues: Issue[],
): unknown[] | null {
  if (!Object.hasOwn(record, key)) return null;
  const value = record[key];
  if (!Array.isArray(value)) {
    issues.push({
      path: fieldPath(path, key),
      message: `Expected ${orNull ? "null or " : ""}a list of ${items}, not ${show(value)}`,
    });
    return null;
  }
  if (value.length < min || value.length > max) {
    const range = min === 0 ? `at most ${max}` : `${min} to ${max}`;
    issues.push({ path: fieldPath(path, key), message: `Expected ${range} ${items}, not ${value.length}` });
    return null;
  }
  return Array.from(value as ArrayLike<unknown>);
}

/** "A" for the first column, as the board labels it. */
const columnName = (index: number): string => String.fromCharCode(65 + index);

/** A cell as the board labels it: its column letter, then its row number from 1, such as `B2`. */
const cellName = (size: number, cell: number): string => `${columnName(cell % size)}${Math.floor(cell / size) + 1}`;

/** The cell ID a name such as `B2` stands for on a board of side `size`, or `null`. */
function cellNamed(size: number, name: unknown): number | null {
  if (typeof name !== "string") return null;
  const match = /^([A-I])([1-9])$/.exec(name);
  if (match === null) return null;
  const column = match[1]!.charCodeAt(0) - 65;
  const row = Number(match[2]) - 1;
  return column < size && row < size ? row * size + column : null;
}

const isInteger = (value: unknown, min: number, max: number): value is number =>
  typeof value === "number" && Number.isInteger(value) && value >= min && value <= max;

function readShade(record: Record<string, unknown>, path: string, size: number, issues: Issue[]): ShadeChange {
  const digits = readList(record, "digits", path, { min: 1, max: size, items: "shaded digits" }, issues) ?? [];
  const seen = new Set<unknown>();
  digits.forEach((digit, index) => {
    const at = `${fieldPath(path, "digits")}[${index}]`;
    if (!isInteger(digit, 1, size)) {
      issues.push({ path: at, message: `Expected a digit from 1 to ${size}, not ${show(digit)}` });
    } else if (seen.has(digit)) {
      issues.push({ path: at, message: `Digit ${digit} is listed more than once` });
    }
    seen.add(digit);
  });
  return { op: "shadeByDigit", digits: digits as number[] };
}

function readRun(record: Record<string, unknown>, path: string, size: number, issues: Issue[]): RunChange {
  const { axis, line } = record;
  const lastColumn = columnName(size - 1);
  if (Object.hasOwn(record, "axis") && axis !== "row" && axis !== "column") {
    issues.push({ path: fieldPath(path, "axis"), message: `Expected "row" or "column", not ${show(axis)}` });
  } else if (Object.hasOwn(record, "line")) {
    if (axis === "row" && !isInteger(line, 1, size)) {
      issues.push({
        path: fieldPath(path, "line"),
        message: `Expected a row number from 1 to ${size}, not ${show(line)}`,
      });
    }
    if (axis === "column" && !(typeof line === "string" && /^[A-I]$/.test(line) && line <= lastColumn)) {
      issues.push({
        path: fieldPath(path, "line"),
        message: `Expected a column letter from "A" to "${lastColumn}", not ${show(line)}`,
      });
    }
  }
  let runs: number[] | null = null;
  if (Object.hasOwn(record, "runs") && record.runs !== null) {
    const bounds = { min: 0, max: size, items: "run lengths", orNull: true };
    const lengths = readList(record, "runs", path, bounds, issues) ?? [];
    lengths.forEach((length, index) => {
      if (!isInteger(length, 1, size)) {
        issues.push({
          path: `${fieldPath(path, "runs")}[${index}]`,
          message: `Expected a run length from 1 to ${size}, not ${show(length)}`,
        });
      }
    });
    runs = lengths as number[];
  }
  return { op: "setRun", axis: axis as RunChange["axis"], line: line as RunChange["line"], runs };
}

function readGroup(record: Record<string, unknown>, path: string, size: number, issues: Issue[]): RuleChange {
  const bounds = { min: MIN_DIGIT_GROUP_CELLS, max: size, items: "cells" };
  const cells = readList(record, "cells", path, bounds, issues) ?? [];
  const seen = new Set<number>();
  cells.forEach((name, index) => {
    const at = `${fieldPath(path, "cells")}[${index}]`;
    const cell = cellNamed(size, name);
    if (cell === null) {
      issues.push({
        path: at,
        message: `Expected a cell from "A1" to "${cellName(size, size * size - 1)}" (a column letter, then a row number), not ${show(name)}`,
      });
    } else if (seen.has(cell)) {
      issues.push({ path: at, message: `Cell ${cellName(size, cell)} is listed more than once` });
    } else {
      seen.add(cell);
    }
  });
  return { op: "addGroup", cells: cells as string[] };
}

/** A fresh, validated copy of one change for a board of side `size`, or `null` after reporting it. */
function readChange(input: unknown, path: string, size: number, issues: Issue[]): RuleChange | null {
  if (!isPlainRecord(input)) {
    issues.push({ path, message: `Expected a change object, not ${show(input)}` });
    return null;
  }
  const operations = wordList(Object.keys(OPERATION_FIELDS));
  if (!Object.hasOwn(input, "op")) {
    issues.push({ path: fieldPath(path, "op"), message: `Missing field; a change names one of ${operations}` });
    return null;
  }
  const { op } = input;
  if (typeof op !== "string" || !Object.hasOwn(OPERATION_FIELDS, op)) {
    issues.push({
      path: fieldPath(path, "op"),
      message: `Unsupported operation ${show(op)}; a plan can only use ${operations}`,
    });
    return null;
  }
  const operation = op as Operation;
  const before = issues.length;
  checkFields(input, path, `a ${operation} change`, OPERATION_FIELDS[operation], issues);
  const change: RuleChange =
    operation === "shadeByDigit"
      ? readShade(input, path, size, issues)
      : operation === "setRun"
        ? readRun(input, path, size, issues)
        : operation === "addGroup"
          ? readGroup(input, path, size, issues)
          : { op: "samePositionInBoxes" };
  return issues.length === before ? change : null;
}

/** Why `text` cannot be an assumption, or `null`. The rules are those of a written hint, but shorter. */
function assumptionProblem(text: unknown): string | null {
  if (typeof text !== "string") return `Expected text, not ${show(text)}`;
  return plainTextProblem(text, "assumption", MAX_RULE_ASSUMPTION_LENGTH);
}

/**
 * Reads the `changes` and `assumptions` of a plan or proposal for a board of side `size`, reporting
 * every problem in them. Missing fields are the caller's to report.
 */
function readPlan(record: Record<string, unknown>, size: number, issues: Issue[]): RulePlan {
  const changeBounds = { min: 1, max: MAX_RULE_CHANGES, items: "changes" };
  const changes = (readList(record, "changes", "", changeBounds, issues) ?? []).flatMap((change, index) => {
    const read = readChange(change, `changes[${index}]`, size, issues);
    return read === null ? [] : [read];
  });
  const assumptionBounds = { min: 0, max: MAX_RULE_ASSUMPTIONS, items: "assumptions" };
  const assumptions = readList(record, "assumptions", "", assumptionBounds, issues) ?? [];
  assumptions.forEach((text, index) => {
    const problem = assumptionProblem(text);
    if (problem !== null) issues.push({ path: `assumptions[${index}]`, message: problem });
  });
  return { changes, assumptions: assumptions as string[] };
}

/** Decodes a digit puzzle, naming which puzzle it is when it fails. */
function decodeNamed(input: unknown, what: string): DigitPuzzle {
  try {
    return decodeDigitPuzzle(input);
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    throw new Error(`The ${what} is not a valid digit puzzle. ${reason}`, { cause: error });
  }
}

/** The index of the line a run change names. The change has been validated. */
const lineIndex = (change: RunChange): number =>
  change.axis === "row" ? (change.line as number) - 1 : (change.line as string).charCodeAt(0) - 65;

const lineName = (change: RunChange): string =>
  change.axis === "row" ? `Row ${change.line}` : `Column ${change.line}`;

/** A clue as a summary reads it. */
const clueText = (clue: RunLine): string =>
  clue === null ? "no clue" : clue.length === 0 ? "0 (no shaded cells)" : clue.join(" ");

function runSummary(change: RunChange, before: RunLine): string {
  const where = `${change.axis} ${change.line}`;
  const from = clueText(before);
  const to = clueText(change.runs);
  if (from === to) return `${lineName(change)} already has ${to}.`;
  if (before === null) return `Add the clue ${to} to ${where}.`;
  if (change.runs === null) return `Remove the clue ${from} from ${where}.`;
  return `Change the clue on ${where} from ${from} to ${to}.`;
}

/** Numbers as one text however they are ordered, so equal sets of cells or digits compare equal. */
const setKey = (values: readonly number[]): string => [...values].sort((a, b) => a - b).join(",");

const groupName = (group: DigitGroup): string =>
  group.kind === "row"
    ? `Row ${group.index + 1}`
    : group.kind === "column"
      ? `Column ${columnName(group.index)}`
      : `${group.kind === "box" ? "Box" : "Group"} ${group.index + 1}`;

/**
 * One group per position within a box, each holding the cell at that position in every box.
 * Positions are read row by row within a box, and boxes row by row across the board.
 */
function positionGroups(size: number, boxes: { width: number; height: number }): number[][] {
  const groups: number[][] = [];
  for (let y = 0; y < boxes.height; y += 1) {
    for (let x = 0; x < boxes.width; x += 1) {
      const cells: number[] = [];
      for (let top = 0; top < size; top += boxes.height) {
        for (let left = 0; left < size; left += boxes.width) cells.push((top + y) * size + left + x);
      }
      groups.push(cells);
    }
  }
  return groups;
}

/** What a change edits, the same for two changes that would edit the same thing. */
function targetOf(size: number, change: RuleChange): string {
  if (change.op === "setRun") return `${change.op} ${change.axis} ${change.line}`;
  if (change.op !== "addGroup") return change.op;
  return `${change.op} ${setKey(change.cells.map((name) => cellNamed(size, name)!))}`;
}

/** Why a change may not edit what the change at `earlier` already edits. */
function repeatProblem(change: RuleChange, earlier: number): string {
  if (change.op === "setRun") {
    return `${lineName(change)} already has its clue set by changes[${earlier}]; a plan sets each line once`;
  }
  if (change.op === "addGroup") {
    return `These cells are the group changes[${earlier}] adds, in any order; a plan adds each group once`;
  }
  return `${change.op} is already used by changes[${earlier}]; a plan uses it once`;
}

/**
 * Applies validated changes to `base` and describes each. Shading is settled first, so a plan may
 * set runs before the change that adds shading; groups are added in the plan's order. Throws every
 * reason the changes do not fit this puzzle, and nothing is applied unless all of them do.
 */
function applyChanges(
  base: DigitPuzzle,
  changes: readonly RuleChange[],
  subject: string,
): { puzzle: DigitPuzzle; summaries: string[] } {
  const size = base.width;
  const issues: Issue[] = [];

  const targets = new Map<string, number>();
  changes.forEach((change, index) => {
    const target = targetOf(size, change);
    const earlier = targets.get(target);
    if (earlier === undefined) targets.set(target, index);
    else issues.push({ path: `changes[${index}]`, message: repeatProblem(change, earlier) });
  });
  if (issues.length > 0) fail(subject, issues);

  const summaries = changes.map(() => "");

  const shadingBefore = digitShadingOf(base);
  const copyLine = (line: RunLine): RunLine => (line === null ? null : [...line]);
  let shading: DigitShading | null =
    shadingBefore === null
      ? null
      : {
          rows: shadingBefore.rows.map(copyLine),
          columns: shadingBefore.columns.map(copyLine),
          digits: shadingBefore.digits === null ? null : [...shadingBefore.digits],
        };
  const shadeAt = changes.findIndex((change) => change.op === "shadeByDigit");
  if (shadeAt >= 0 && shading?.digits === null) {
    issues.push({
      path: `changes[${shadeAt}]`,
      message: "Shading is an independent answer on this grid. Use the run editor to change how cells are shaded.",
    });
  } else if (shadeAt >= 0) {
    // Stored ascending, as the editor stores a set of digits; an unchanged set keeps its file order.
    const wanted = [...(changes[shadeAt] as ShadeChange).digits].sort((a, b) => a - b);
    const current = shading?.digits ?? null;
    if (current !== null && setKey(current) === setKey(wanted)) {
      summaries[shadeAt] = `Cells containing ${wordList(current, "or")} are already shaded.`;
    } else {
      summaries[shadeAt] = current === null
        ? `Shade cells containing ${wordList(wanted, "or")}.`
        : `Change the shaded digits from ${wordList(current)} to ${wordList(wanted)}.`;
      if (shading === null) {
        const unclued = (): RunLine[] => Array.from({ length: size }, () => null);
        shading = { rows: unclued(), columns: unclued(), digits: wanted };
      } else {
        shading.digits = wanted;
      }
    }
  }

  const groups = digitGroupsOf(base).map((group) => [...group]);
  const groupsBefore = groups.length;
  const boxes = base.rules.boxes;
  // Every group the puzzle already has, built in or custom, under the first name it goes by.
  const defined = new Map<string, string>();
  for (const group of allDigitGroups(base)) {
    const key = setKey(group.cells);
    if (!defined.has(key)) defined.set(key, groupName(group));
  }
  const recipeAt = changes.findIndex((change) => change.op === "samePositionInBoxes");
  const recipe = recipeAt < 0 || boxes === null ? [] : positionGroups(size, boxes);
  const recipeKeys = new Set(recipe.map(setKey));

  changes.forEach((change, index) => {
    const path = `changes[${index}]`;
    if (change.op === "setRun") {
      if (shading === null) {
        issues.push({
          path,
          message: `${lineName(change)} cannot take a run clue because the puzzle has no shading; add a shadeByDigit change to the same plan`,
        });
        return;
      }
      const lines = change.axis === "row" ? shading.rows : shading.columns;
      const at = lineIndex(change);
      summaries[index] = runSummary(change, lines[at] ?? null);
      lines[at] = copyLine(change.runs);
    } else if (change.op === "addGroup") {
      const cells = change.cells.map((name) => cellNamed(size, name)!);
      const key = setKey(cells);
      const existing = defined.get(key);
      if (existing !== undefined) {
        issues.push({ path, message: `These cells are already ${existing}, whose digits must all differ` });
      } else if (recipeKeys.has(key)) {
        issues.push({
          path,
          message: `These cells are a group that samePositionInBoxes adds in changes[${recipeAt}]; remove one of the two changes`,
        });
      } else {
        groups.push(cells);
        summaries[index] = `In Group ${groups.length}, ${wordList(change.cells)} must have different digits.`;
      }
    } else if (change.op === "samePositionInBoxes") {
      if (boxes === null) {
        issues.push({
          path,
          message: "samePositionInBoxes reads each position in every box, and this puzzle has no boxes",
        });
        return;
      }
      const from = groups.length;
      const kept: string[] = [];
      for (const cells of recipe) {
        const existing = defined.get(setKey(cells));
        if (existing === undefined) groups.push(cells);
        else kept.push(existing);
      }
      const count = groups.length - from;
      const added = count ? `Add ${plural(count, "group")}.` : "All groups already exist.";
      const existing = count && kept.length ? ` Keep ${wordList(kept)}.` : "";
      summaries[index] = `Digits in matching positions across boxes must differ. ${added}${existing}`;
    }
  });

  if (groups.length > groupsBefore && groups.length > MAX_DIGIT_GROUPS) {
    issues.push({
      path: "changes",
      message: `The plan adds ${plural(groups.length - groupsBefore, "group")} to the puzzle's ${groupsBefore}, and a puzzle has at most ${MAX_DIGIT_GROUPS} custom groups`,
    });
  }
  if (issues.length > 0) fail(subject, issues);

  // The oldest version that can hold the result: 13 for shading, 12 for groups.
  const version = base.version === 13 || shading !== null ? 13 : groups.length > 0 ? 12 : base.version;
  const puzzle = decodeDigitPuzzle({
    version,
    title: base.title,
    ...(base.authorHints === undefined ? {} : { authorHints: base.authorHints }),
    width: base.width,
    height: base.height,
    givens: base.givens,
    rules: {
      boxes,
      ...(version === 11 ? {} : { groups }),
      ...(version === 13 ? { shading } : {}),
    },
  });
  if (formatDigitPuzzle(puzzle) === formatDigitPuzzle(base)) {
    fail(subject, [{ path: "changes", message: "The plan changes nothing; the puzzle already has every rule it sets" }]);
  }
  return { puzzle, summaries };
}

/**
 * Checks a plan of rule changes against the digit puzzle it is for and joins the two as a proposal.
 * Both inputs are untrusted parsed JSON. The plan is `{ changes, assumptions }` and nothing else;
 * see `RuleChange` and `RulePlan` for what each may hold. The result shares nothing with the inputs
 * and holds the puzzle as `decodeDigitPuzzle` returns it.
 *
 * Throws an `Error` listing every problem with its location, such as
 * `- changes[1].line: Expected a row number from 1 to 4, not 5`: an invalid puzzle, a field or
 * operation the plan may not have, a value that does not fit the board, two changes to the same
 * thing, a run clue without shading, shaded digits for independent shading, a group the puzzle
 * already has, more groups than a puzzle holds, or a plan that changes nothing.
 */
export function createRuleProposal(base: unknown, plan: unknown): RuleProposal {
  const subject = "rule plan";
  const puzzle = decodeNamed(base, "base puzzle");
  if (!isPlainRecord(plan)) {
    fail(subject, [{ path: "", message: `Expected an object with ${wordList(PLAN_FIELDS)}, not ${show(plan)}` }]);
  }
  const issues: Issue[] = [];
  checkFields(plan, "", "a rule plan", PLAN_FIELDS, issues);
  const { changes, assumptions } = readPlan(plan, puzzle.width, issues);
  if (issues.length > 0) fail(subject, issues);
  applyChanges(puzzle, changes, subject);
  return { kind: RULE_PROPOSAL_KIND, version: RULE_PROPOSAL_VERSION, base: puzzle, changes, assumptions };
}

/** A copy sorted by its JSON text, to tell a reordering from a change of content. */
const sortedText = (items: readonly unknown[]): string =>
  JSON.stringify(items.map((item) => JSON.stringify(item)).sort());

/** The parts of two puzzles whose canonical text differs, as a message names them. */
function differences(base: DigitPuzzle, current: DigitPuzzle): string[] {
  const parts: string[] = [];
  const compare = (name: string, before: unknown, now: unknown): void => {
    if (JSON.stringify(before) === JSON.stringify(now)) return;
    const reordered =
      Array.isArray(before) && Array.isArray(now) && sortedText(before) === sortedText(now);
    parts.push(reordered ? `the order of the ${name}` : `the ${name}`);
  };
  compare("file version", base.version, current.version);
  compare("title", base.title, current.title);
  compare("written hints", base.authorHints ?? [], current.authorHints ?? []);
  compare("board size", base.width, current.width);
  compare("given digits", base.givens, current.givens);
  compare("boxes", base.rules.boxes, current.rules.boxes);
  compare("custom groups", digitGroupsOf(base), digitGroupsOf(current));
  compare("shading", digitShadingOf(base), digitShadingOf(current));
  return parts;
}

/**
 * Checks a proposal against the puzzle as it is now and works out what applying it would do. Both
 * inputs are untrusted parsed JSON. Revalidate every change even if the proposal was prepared
 * locally. A proposal can be edited by hand and carries no proof of who wrote it.
 *
 * The proposal applies only to the exact puzzle it was made from: the canonical text of `current`
 * and of the proposal's `base` must be equal, which covers the title, the written hints, and the
 * order of givens and groups. Otherwise the `Error` starts with `Stale rule proposal` and names
 * what differs.
 *
 * The result shares nothing with the inputs. Its summaries are derived here; a proposal cannot
 * supply them.
 */
export function reviewRuleProposal(current: unknown, input: unknown): RuleReview {
  const subject = "rule proposal";
  if (!isPlainRecord(input)) {
    fail(subject, [{ path: "", message: `Expected a rule proposal object, not ${show(input)}` }]);
  }
  const issues: Issue[] = [];
  checkFields(input, "", "a rule proposal", PROPOSAL_FIELDS, issues);
  if (Object.hasOwn(input, "kind") && input.kind !== RULE_PROPOSAL_KIND) {
    issues.push({ path: "kind", message: `Expected "${RULE_PROPOSAL_KIND}", not ${show(input.kind)}` });
  }
  if (Object.hasOwn(input, "version") && input.version !== RULE_PROPOSAL_VERSION) {
    issues.push({
      path: "version",
      message: `Unsupported rule proposal version ${show(input.version)}; this reads version ${RULE_PROPOSAL_VERSION}`,
    });
  }
  // Another kind or version of file may have other fields, and without its puzzle a proposal's
  // changes cannot be checked against a board, so neither is read any further.
  const unreadable = issues.some(({ path }) => path === "kind" || path === "version" || path === "base");
  if (unreadable) fail(subject, issues);
  const base = decodeNamed(input.base, "proposal's base puzzle (base)");
  const { changes, assumptions } = readPlan(input, base.width, issues);
  if (issues.length > 0) fail(subject, issues);
  const { puzzle, summaries } = applyChanges(base, changes, subject);

  const now = decodeNamed(current, "current puzzle");
  if (formatDigitPuzzle(now) !== formatDigitPuzzle(base)) {
    const parts = differences(base, now);
    const what = parts.length === 0 ? "They differ" : `They differ in ${wordList(parts)}`;
    throw new Error(
      `Stale rule proposal:\n- base: The puzzle is no longer the one this proposal was made from. ${what}. Make a new proposal from the current puzzle.`,
    );
  }
  return {
    proposal: { kind: RULE_PROPOSAL_KIND, version: RULE_PROPOSAL_VERSION, base, changes, assumptions },
    puzzle,
    summaries,
  };
}
