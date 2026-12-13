import type { Answer, DigitPuzzle } from "../src/index.ts";
import { isCompletion, solveByCells, solveByExactCover } from "./enumerate-digits.ts";

/**
 * Independent references for version 13 shading. Nothing here shares code with the engine or the
 * package helpers; the file's fields are read directly.
 *
 * A line's clue lists the lengths of its maximal stretches of shaded cells in reading order. `null`
 * accepts any line and `[]` only a line with no shaded cell.
 */

type Line = readonly number[] | null;

interface Shading {
  rows: Line[];
  columns: Line[];
  digits: number[] | null;
}

/** The puzzle's shading, read from the file's field, or `null`. */
export const shadingOf = (puzzle: DigitPuzzle): Shading | null =>
  puzzle.version === 13 ? puzzle.rules.shading : null;

/** The run lengths of a line of 0s and 1s. */
export function runsIn(line: readonly number[]): number[] {
  const runs: number[] = [];
  let length = 0;
  for (const bit of line) {
    if (bit) {
      length += 1;
    } else if (length > 0) {
      runs.push(length);
      length = 0;
    }
  }
  if (length > 0) runs.push(length);
  return runs;
}

const sameRuns = (line: readonly number[], clue: Line): boolean =>
  clue === null || JSON.stringify(runsIn(line)) === JSON.stringify(clue);

const rowOf = (bits: readonly number[], n: number, row: number): number[] => bits.slice(row * n, row * n + n);
const columnOf = (bits: readonly number[], n: number, column: number): number[] =>
  Array.from({ length: n }, (_, row) => bits[row * n + column]!);

/** Whether a board of 0s and 1s, row-major, matches every clued row and column. */
export function fitsShading(n: number, shading: Shading, bits: readonly number[]): boolean {
  for (let index = 0; index < n; index += 1) {
    if (!sameRuns(rowOf(bits, n, index), shading.rows[index]!)) return false;
    if (!sameRuns(columnOf(bits, n, index), shading.columns[index]!)) return false;
  }
  return true;
}

/** Every line of length `n` that matches `clue`, by trying all 2^n lines. */
function linesFor(n: number, clue: Line): number[][] {
  const lines: number[][] = [];
  for (let mask = 0; mask < 1 << n; mask += 1) {
    const line = Array.from({ length: n }, (_, index) => (mask >> index) & 1);
    if (sameRuns(line, clue)) lines.push(line);
  }
  return lines;
}

/**
 * Whether the first cells of a line can still be extended to match `clue` within `n` cells:
 * finished runs agree with the clue, the open run is not too long, and the rest still fits.
 */
function canExtend(prefix: readonly number[], clue: Line, n: number): boolean {
  if (clue === null) return true;
  const finished: number[] = [];
  let open = 0;
  for (const bit of prefix) {
    if (bit) {
      open += 1;
    } else if (open > 0) {
      finished.push(open);
      open = 0;
    }
  }
  if (finished.some((run, index) => clue[index] !== run)) return false;
  if (open > 0 && (finished.length >= clue.length || open > clue[finished.length]!)) return false;
  const remaining = clue.slice(finished.length + (open > 0 ? 1 : 0));
  let needed = open > 0 ? clue[finished.length]! - open : 0;
  if (remaining.length > 0) {
    needed += remaining.reduce((sum, run) => sum + run, 0) + remaining.length - 1 + (open > 0 ? 1 : 0);
  }
  return needed <= n - prefix.length;
}

/**
 * Method 1: choose each row from the lines that match its clue, top to bottom, abandoning a choice
 * once a column can no longer match. Returns up to `cap` boards as text of 0s and 1s.
 */
export function shadingByRows(n: number, shading: Shading, cap = Infinity): string[] {
  const options = shading.rows.map((clue) => linesFor(n, clue));
  const chosen: number[][] = [];
  const found: string[] = [];
  const search = (): void => {
    if (chosen.length === n) {
      const bits = chosen.flat();
      if (fitsShading(n, shading, bits)) found.push(bits.join(""));
      return;
    }
    for (const line of options[chosen.length]!) {
      if (found.length >= cap) return;
      chosen.push(line);
      const open = shading.columns.every((clue, column) =>
        canExtend(chosen.map((row) => row[column]!), clue, n),
      );
      if (open) search();
      chosen.pop();
    }
  };
  search();
  return found;
}

/**
 * Method 2: the same with rows and columns exchanged, choosing whole columns left to right. Returns
 * up to `cap` boards as row-major text.
 */
export function shadingByColumns(n: number, shading: Shading, cap = Infinity): string[] {
  const transposed = { rows: shading.columns, columns: shading.rows, digits: shading.digits };
  return shadingByRows(n, transposed, cap).map((text) =>
    Array.from({ length: n * n }, (_, cell) => text[(cell % n) * n + Math.floor(cell / n)]).join(""),
  );
}

/** Method 3, for 4 by 4 only: every one of the 65,536 boards. */
export function shadingByBoards(shading: Shading): string[] {
  const found: string[] = [];
  for (let mask = 0; mask < 1 << 16; mask += 1) {
    const bits = Array.from({ length: 16 }, (_, cell) => (mask >> cell) & 1);
    if (fitsShading(4, shading, bits)) found.push(bits.join(""));
  }
  return found;
}

/** The board of 0s and 1s a digit grid shades when `digits` lists the shaded digits. */
export const shadeDigits = (grid: string, digits: readonly number[]): string =>
  [...grid].map((digit) => (digits.includes(Number(digit)) ? "1" : "0")).join("");

/**
 * A linked puzzle's answers: digit completions found by two independent methods, kept when the
 * board their digits shade matches every clue.
 */
export function linkedAnswers(puzzle: DigitPuzzle): string[] {
  const shading = shadingOf(puzzle);
  if (shading === null || shading.digits === null) throw new Error("Expected shading linked to digits");
  const digits = shading.digits;
  const keep = (grid: string): boolean => fitsShading(puzzle.width, shading, [...shadeDigits(grid, digits)].map(Number));
  const byCells = solveByCells(puzzle).filter(keep);
  const byCover = solveByExactCover(puzzle).filter(keep);
  if (JSON.stringify([...byCells].sort()) !== JSON.stringify([...byCover].sort())) {
    throw new Error("The two digit methods disagree");
  }
  return byCells;
}

/**
 * How many answers a version 13 puzzle has, capped at `cap`: linked shading counts digit grids,
 * and independent shading multiplies the digit grids by the shading boards. Other puzzles count
 * digit grids alone.
 */
export function shadingAnswerCount(puzzle: DigitPuzzle, cap = 3): number {
  const shading = shadingOf(puzzle);
  if (shading === null) return Math.min(solveByCells(puzzle, cap).length, cap);
  if (shading.digits !== null) return Math.min(linkedAnswers(puzzle).length, cap);
  const grids = solveByCells(puzzle, cap).length;
  if (grids === 0) return 0;
  const boards = shadingByRows(puzzle.width, shading, cap).length;
  if (Math.min(shadingByColumns(puzzle.width, shading, cap).length, cap) !== Math.min(boards, cap)) {
    throw new Error("The two shading methods disagree");
  }
  return Math.min(grids * boards, cap);
}

/** The shaded cell IDs of a board of 0s and 1s, ascending. */
export const shadedCells = (bits: string): number[] =>
  [...bits].flatMap((bit, cell) => (bit === "1" ? [cell] : []));

/**
 * Whether an answer of digits, and of shaded cells for independent shading, solves the puzzle. It
 * must already have the right shape: every cell once in order, shaded cells only when independent.
 */
export function solvesShading(puzzle: DigitPuzzle, answer: Answer): boolean {
  const text = (answer.digits ?? []).map(([, digit]) => digit).join("");
  if (!isCompletion(puzzle, text)) return false;
  const shading = shadingOf(puzzle);
  if (shading === null) return true;
  const n = puzzle.width;
  const bits =
    shading.digits === null
      ? Array.from({ length: n * n }, (_, cell) => ((answer.shaded ?? []).includes(cell) ? 1 : 0))
      : [...shadeDigits(text, shading.digits)].map(Number);
  return fitsShading(n, shading, bits);
}
