import { digitShadingOf, type DigitPuzzle, type DigitShading, type RunLine } from "../engine";
import { columnName } from "../model/geometry";

// Run clues on a digit board (version 13). Each row and column may carry a nonogram clue about the
// shaded cells. Shading either follows the digits, so a cell is shaded exactly when its digit is in
// `digits`, or is a separate answer the player marks cell by cell. This module reads and describes
// that rule without solving; the engine checks and counts answers.

export type ShadeAxis = "row" | "column";

/** How shading is decided: by a set of digits, or by the player as a separate answer. */
export type ShadeRule = { kind: "digits"; digits: readonly number[] } | { kind: "independent" };

/** The puzzle's run clues and shading rule, or null for an ordinary digit puzzle. */
export function shadingOf(puzzle: DigitPuzzle): DigitShading | null {
  return digitShadingOf(puzzle);
}

/** Whether the player marks shading as its own answer. */
export function hasIndependentShading(puzzle: DigitPuzzle): boolean {
  const shading = shadingOf(puzzle);
  return shading !== null && shading.digits === null;
}

/** The set of digits whose cells are shaded, or null when shading is independent or absent. */
export function shadedDigits(puzzle: DigitPuzzle): ReadonlySet<number> | null {
  const shading = shadingOf(puzzle);
  return shading === null || shading.digits === null ? null : new Set(shading.digits);
}

export function ruleOf(shading: DigitShading): ShadeRule {
  return shading.digits === null ? { kind: "independent" } : { kind: "digits", digits: shading.digits };
}

/** The even digits of a board: 2 and 4, or 2, 4, 6 and 8. */
export function evenDigits(size: number): number[] {
  return Array.from({ length: Math.floor(size / 2) }, (_, index) => (index + 1) * 2);
}

/** A copy without reactive proxies, for files, storage and the worker. */
export function cloneShading(shading: DigitShading): DigitShading {
  const line = (clue: RunLine): RunLine => (clue === null ? null : [...clue]);
  return {
    rows: shading.rows.map(line),
    columns: shading.columns.map(line),
    digits: shading.digits === null ? null : [...shading.digits],
  };
}

/** A sorted copy of a digit set, so the same set always reads and stores the same way. */
export function normalizeDigits(digits: Iterable<number>): number[] {
  return [...new Set(digits)].sort((a, b) => a - b);
}

export function lineName(axis: ShadeAxis, index: number): string {
  return axis === "row" ? `Row ${index + 1}` : `Column ${columnName(index)}`;
}

/** The cells of one line, in reading order. */
export function shadeLineCells(size: number, axis: ShadeAxis, index: number): number[] {
  return Array.from({ length: size }, (_, step) => (axis === "row" ? index * size + step : step * size + index));
}

/** The text a clue is edited as: empty for no clue, 0 for an explicitly unshaded line. */
export function runInputText(clue: RunLine): string {
  if (clue === null) return "";
  return clue.length === 0 ? "0" : clue.join(" ");
}

/** A clue as people read it, for summaries and announcements. */
export function runClueText(clue: RunLine): string {
  if (clue === null) return "no clue";
  return clue.length === 0 ? "no shaded cells" : clue.join(" ");
}

export type ParsedRuns = { ok: true; clue: RunLine } | { ok: false; message: string };

/**
 * Reads what an author typed for one line. An empty field leaves the line unclued, and a lone 0
 * says no cell of the line is shaded. Runs may be separated by spaces or commas; since no run is
 * longer than the board, each digit is a run of its own, so "11" and "1 1" are the same clue.
 * A clue that cannot fit is still accepted: it makes the puzzle impossible, which analysis shows.
 */
export function parseRunInput(text: string, size: number): ParsedRuns {
  const trimmed = text.trim();
  if (trimmed === "") return { ok: true, clue: null };
  if (/^0+$/u.test(trimmed)) return { ok: true, clue: [] };
  const runs: number[] = [];
  for (const token of trimmed.split(/[\s,]+/u)) {
    if (!/^\d+$/u.test(token)) return { ok: false, message: `Use run lengths from 1 to ${size}, not “${token}”.` };
    for (const symbol of token) {
      const length = Number(symbol);
      if (length === 0) return { ok: false, message: "Type 0 on its own for a line with no shaded cells." };
      if (length > size) return { ok: false, message: `A run is at most ${size} cells long on this board.` };
      runs.push(length);
    }
  }
  if (runs.length > size) return { ok: false, message: `A line of ${size} cells takes at most ${size} runs.` };
  return { ok: true, clue: runs };
}

/** How many cells a clue needs at the least: its runs plus one unshaded cell between each pair. */
export function runSpan(clue: readonly number[]): number {
  return clue.length === 0 ? 0 : clue.reduce((sum, length) => sum + length, 0) + clue.length - 1;
}

/** Lines whose clue cannot fit in the line however the cells are shaded. */
export function overfullLines(shading: DigitShading, size: number): string[] {
  const names: string[] = [];
  const check = (axis: ShadeAxis, lines: readonly RunLine[]): void => {
    lines.forEach((clue, index) => {
      if (clue !== null && runSpan(clue) > size) names.push(lineName(axis, index));
    });
  };
  check("row", shading.rows);
  check("column", shading.columns);
  return names;
}

export function cluedLineCount(shading: DigitShading): number {
  return [...shading.rows, ...shading.columns].filter((clue) => clue !== null).length;
}

export function shadeCount(clue: readonly number[]): number {
  return clue.reduce((sum, length) => sum + length, 0);
}

/** Every row and column contains each selected digit exactly once. */
export function shadingTotalProblem(shading: DigitShading): string | null {
  const required = shading.digits?.length;
  if (!required) return null;
  for (const axis of ["row", "column"] as const) {
    const lines = axis === "row" ? shading.rows : shading.columns;
    for (const [index, clue] of lines.entries()) {
      if (clue === null) continue;
      const count = shadeCount(clue);
      if (count !== required) {
        return `${lineName(axis, index)} calls for ${count} shaded ${count === 1 ? "cell" : "cells"}. ` +
          `Each selected digit appears once in every line, so this line needs ${required}. Change the clue or the selected digits.`;
      }
    }
  }
  return null;
}

/** The lengths of the shaded stretches along a line. */
export function readShadedRuns(shaded: readonly boolean[]): number[] {
  const runs: number[] = [];
  let length = 0;
  for (const cell of shaded) {
    if (cell) {
      length += 1;
      continue;
    }
    if (length > 0) runs.push(length);
    length = 0;
  }
  if (length > 0) runs.push(length);
  return runs;
}

export function sameRuns(first: readonly number[], second: readonly number[]): boolean {
  return first.length === second.length && first.every((length, index) => length === second[index]);
}

const list = (items: readonly string[]): string => {
  if (items.length <= 1) return items.join("");
  return `${items.slice(0, -1).join(", ")} and ${items.at(-1)!}`;
};

/** "2 and 4", "even digits" or "1, 3 and 5", for sentences. */
export function digitSetText(digits: readonly number[], size: number): string {
  const even = evenDigits(size);
  if (sameRuns(normalizeDigits(digits), even)) return `${list(even.map(String))} (the even digits)`;
  return list(normalizeDigits(digits).map(String));
}

/**
 * One plain-language explanation of the rule, shown to authors while they edit and to players
 * beside the board.
 */
export function shadingSentence(rule: ShadeRule, size: number): string {
  if (rule.kind === "independent") {
    return "Shading is a separate answer: mark every cell, givens included, as shaded or clear. Digits do not decide it.";
  }
  if (rule.digits.length === 0) return "Choose at least one digit to shade.";
  if (rule.digits.length === size) return `Every cell is shaded, because every digit from 1 to ${size} is chosen.`;
  const single = rule.digits.length === 1;
  return `A cell is shaded exactly when its digit is ${single ? "" : "one of "}${digitSetText(rule.digits, size)}. Every other cell stays clear.`;
}

/** What run clues mean, in one sentence. */
export const RUNS_SENTENCE =
  "A clue lists the lengths of the shaded runs along its row or column, in order, with at least one clear cell between runs. A line without a clue can be shaded in any way.";

export function shadingRulesText(shading: DigitShading, size: number): string {
  return `${RUNS_SENTENCE} ${shadingSentence(ruleOf(shading), size)}`;
}

/** A short summary of the clues, such as "Row 3: 1 1 · Column D: 2". */
export function clueSummary(shading: DigitShading): string[] {
  const parts: string[] = [];
  shading.rows.forEach((clue, index) => {
    if (clue !== null) parts.push(`${lineName("row", index)}: ${runClueText(clue)}`);
  });
  shading.columns.forEach((clue, index) => {
    if (clue !== null) parts.push(`${lineName("column", index)}: ${runClueText(clue)}`);
  });
  return parts;
}

export function sameShading(first: DigitShading | null, second: DigitShading | null): boolean {
  return JSON.stringify(first) === JSON.stringify(second);
}
