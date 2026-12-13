import { MAX_RUN_LENGTH, MAX_RUNS_PER_LINE, type Puzzle } from "../engine";
import type { Attempt } from "./answers";
import { activeCellIds, cellName, columnName, holeSet, type CellColor, type RunLine, type Runs } from "./geometry";
import { colorClueMap, runsOf } from "./puzzle";
import { backgroundOf, runClue, runLineCells, toolForColor, type RunAxis } from "./runLines";

// Authoring run clues: reading what an author types, and what can be said about clues without
// solving. Run play and line feedback live in `runLines.ts`.

/** One row or column, counted from 0. */
export interface LineRef {
  readonly axis: RunAxis;
  readonly index: number;
}

/** The color as people see it: its run role while runs are on, otherwise its name. */
export function colorWord(puzzle: Puzzle, color: CellColor): string {
  const runs = runsOf(puzzle);
  return runs === null ? color : toolForColor(runs, color);
}

export function lineName(line: LineRef): string {
  return line.axis === "row" ? `row ${line.index + 1}` : `column ${columnName(line.index)}`;
}

/**
 * The text a clue is edited as: empty for no clue, 0 for no ink, otherwise its runs in order,
 * separated by spaces. {@link parseRunText} reads it back, except a run longer than nine cells on a
 * compact line, which cannot fit there; an editor keeps such a clue while its text is unchanged.
 */
export function runText(line: RunLine): string {
  if (line === null) return "";
  return line.length === 0 ? "0" : line.join(" ");
}

export type ParsedLine = { ok: true; line: RunLine } | { ok: false; message: string };

/**
 * The longest line on which every digit an author types is a run of its own. No run longer than
 * nine cells fits on such a line, so writing runs together loses nothing there.
 */
export const COMPACT_RUN_LINE = 9;

/** How many cells a row or column has: the board's width for a row and its height for a column. */
export function lineLength(puzzle: Pick<Puzzle, "width" | "height">, line: LineRef): number {
  return line.axis === "row" ? puzzle.width : puzzle.height;
}

/** Whether every digit typed for a line of this many cells is a run of its own, as in `21`. */
export function isCompactLine(length: number): boolean {
  return length <= COMPACT_RUN_LINE;
}

/**
 * Reads what an author typed for one line of `length` cells. An empty field means no clue and a
 * lone 0 means no ink. Runs may be separated by spaces, commas, semicolons or periods; numeric
 * keypads that lack a space key usually offer a period or comma.
 *
 * On a line of at most {@link COMPACT_RUN_LINE} cells, which includes every board older versions
 * allow, every digit is a run of its own, so "21" and "2 1" are the same clue. On a longer line each
 * number is one run, so "12 3" is a run of twelve then a run of three. The length defaults to a
 * compact line, as on every board before longer sides existed.
 */
export function parseRunText(text: string, length: number = COMPACT_RUN_LINE): ParsedLine {
  const trimmed = text.trim();
  if (trimmed === "") return { ok: true, line: null };
  if (/^0+$/u.test(trimmed)) return { ok: true, line: [] };
  const compact = isCompactLine(length);
  const runs: number[] = [];
  for (const token of trimmed.split(/[\s,;.]+/u)) {
    if (token === "") continue;
    if (!/^\d+$/u.test(token)) {
      return { ok: false, message: `Use numbers from 1 to ${MAX_RUN_LENGTH}, not “${token}”.` };
    }
    for (const number of compact ? [...token] : [token]) {
      const run = Number(number);
      if (run === 0) return { ok: false, message: "Type 0 on its own for a line with no ink." };
      if (run > MAX_RUN_LENGTH) {
        const split = compact ? "" : " Separate runs with a space or comma.";
        return { ok: false, message: `A run is at most ${MAX_RUN_LENGTH} cells long.${split}` };
      }
      runs.push(run);
    }
  }
  if (runs.length === 0) return { ok: false, message: "Type the runs, type 0 or leave the field empty." };
  if (runs.length > MAX_RUNS_PER_LINE) return { ok: false, message: `A line takes at most ${MAX_RUNS_PER_LINE} runs.` };
  return { ok: true, line: runs };
}

export function sameLine(first: RunLine, second: RunLine): boolean {
  if (first === null || second === null) return first === second;
  return first.length === second.length && first.every((length, index) => length === second[index]);
}

/** The lengths of the stretches of active cells along a line, which holes separate. */
export function lineSegments(puzzle: Puzzle, line: LineRef): number[] {
  const holes = holeSet(puzzle);
  const segments: number[] = [];
  let length = 0;
  for (const id of runLineCells(puzzle, line.axis, line.index)) {
    if (!holes.has(id)) {
      length += 1;
      continue;
    }
    if (length > 0) segments.push(length);
    length = 0;
  }
  if (length > 0) segments.push(length);
  return segments;
}

/** How many cells a clue takes at the least: its runs plus one cell between each pair. */
export function clueSpan(runs: readonly number[]): number {
  return runs.length === 0 ? 0 : runs.reduce((sum, length) => sum + length, 0) + runs.length - 1;
}

/**
 * Whether the runs fit the stretches between holes in order, ignoring every other rule. Placing
 * each run as early as possible never blocks a later one, so one pass decides it.
 */
export function clueFits(runs: readonly number[], segments: readonly number[]): boolean {
  let segment = 0;
  let used = 0;
  for (const length of runs) {
    for (;;) {
      const size = segments[segment];
      if (size === undefined) return false;
      const start = used === 0 ? 0 : used + 1;
      if (start + length <= size) {
        used = start + length;
        break;
      }
      segment += 1;
      used = 0;
    }
  }
  return true;
}

/** Every row, top to bottom, then every column, left to right: the order clues are edited in. */
export function allLines(puzzle: Pick<Puzzle, "width" | "height">): LineRef[] {
  return [
    ...Array.from({ length: puzzle.height }, (_, index): LineRef => ({ axis: "row", index })),
    ...Array.from({ length: puzzle.width }, (_, index): LineRef => ({ axis: "column", index })),
  ];
}

export function clueOf(runs: Runs, line: LineRef): RunLine {
  return runClue(runs, line.axis, line.index);
}

/** The marks with every blank active cell that has no fixed color marked as background. */
export function withBlanksAsBackground(puzzle: Puzzle, attempt: Attempt): { attempt: Attempt; filled: number } {
  const runs = runsOf(puzzle);
  if (runs === null) return { attempt, filled: 0 };
  const background = backgroundOf(runs);
  const givens = colorClueMap(puzzle);
  const colors = new Map(attempt.colors);
  let filled = 0;
  for (const id of activeCellIds(puzzle)) {
    if (givens.has(id) || colors.has(id)) continue;
    colors.set(id, background);
    filled += 1;
  }
  if (filled === 0) return { attempt, filled };
  return { attempt: { ...attempt, colors }, filled };
}

const nameList = (names: readonly string[]): string =>
  names.length <= 1 ? (names[0] ?? "") : `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`;
const capitalize = (text: string): string => text.charAt(0).toUpperCase() + text.slice(1);

/**
 * Problems an author can see without solving: clues that cannot fit between the ends of their line
 * and its holes, clues the alternating colors rule rules out, and lines marked 0 that hold a fixed
 * ink cell. Each leaves the puzzle without an answer. The engine still decides everything else.
 */
export function runWarnings(puzzle: Puzzle): string[] {
  const runs = runsOf(puzzle);
  if (runs === null) return [];
  const givens = colorClueMap(puzzle);
  const tooLong: string[] = [];
  const alternation: string[] = [];
  const inked: string[] = [];
  for (const line of allLines(puzzle)) {
    const clue = clueOf(runs, line);
    if (clue === null) continue;
    if (!clueFits(clue, lineSegments(puzzle, line))) tooLong.push(lineName(line));
    if (puzzle.rules.alternate && clue.some((length) => length > 1)) alternation.push(lineName(line));
    if (clue.length > 0) continue;
    const cell = runLineCells(puzzle, line.axis, line.index).find((id) => givens.get(id) === runs.ink);
    if (cell !== undefined) inked.push(`${lineName(line)} (${cellName(puzzle.width, cell)})`);
  }
  const warnings: string[] = [];
  const one = (names: readonly string[], single: string, several: string): string =>
    names.length === 1 ? single : several;
  if (tooLong.length > 0) {
    warnings.push(
      `${capitalize(nameList(tooLong))} ${one(tooLong, "asks", "ask")} for more ink than fits between the ends and holes, so the puzzle has no answer.`,
    );
  }
  if (alternation.length > 0) {
    warnings.push(
      `Alternating colors allows no run longer than 1, but ${nameList(alternation)} ${one(alternation, "asks", "ask")} for one, so the puzzle has no answer.`,
    );
  }
  if (inked.length > 0) {
    warnings.push(
      `${capitalize(nameList(inked))} ${one(inked, "is", "are")} marked 0 but ${one(inked, "holds", "hold")} a fixed ink cell, so the puzzle has no answer.`,
    );
  }
  return warnings;
}
