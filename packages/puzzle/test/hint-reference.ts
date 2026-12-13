import type { CellDigit, DigitPuzzle, HintTechnique, NoHintReason } from "../src/index.ts";
import { digitGroups, givenGrid, solveByCells, type Grid } from "./enumerate-digits.ts";

/**
 * An independent reference for hint requests. It shares no code with the engine or the package
 * helpers: groups and completions come from the test enumerators, and the techniques are written
 * here from their player-facing definitions.
 *
 * - A naked single is an empty cell with one digit left after removing every digit already placed in
 *   a row, column, box or group that contains it.
 * - A hidden single is a digit with one possible empty cell in a full group (one of N cells on an N
 *   by N board), which must hold every digit. A shorter group can rule digits out but never forces
 *   one in.
 * - A contradiction assumes one digit of a two-candidate cell and applies at most
 *   {@link MAX_FORCED_STEPS} singles until a cell has no digit left or a full group has nowhere for
 *   a digit it still needs. The cell's other digit is then forced.
 */

/** The longest chain of forced placements a contradiction may use. */
export const MAX_FORCED_STEPS = 8;

/** A placement `[cell, digit]` that a technique proves. */
export type Step = CellDigit;

/** What an engine with these techniques must report for a board, before any budget applies. */
export type ReferenceResult =
  | { status: "hint"; technique: HintTechnique; steps: Step[] }
  | { status: "no-hint"; reason: Exclude<NoHintReason, "limit"> };

/** The givens and entries as one grid, 0 for an empty cell. */
export function boardOf(puzzle: DigitPuzzle, entries: readonly CellDigit[]): Grid {
  const grid = givenGrid(puzzle);
  for (const [cell, digit] of entries) grid[cell] = digit;
  return grid;
}

/** The puzzle with its entries turned into givens, for counting completions of the board. */
export function withEntries(puzzle: DigitPuzzle, entries: readonly CellDigit[]): DigitPuzzle {
  const givens = [...puzzle.givens, ...entries].map(([cell, digit]): CellDigit => [cell, digit]);
  return { ...puzzle, givens };
}

export class Board {
  readonly n: number;
  readonly groups: number[][];
  readonly full: number[][];
  readonly groupsOf: number[][][];

  constructor(puzzle: DigitPuzzle) {
    this.n = puzzle.width;
    this.groups = digitGroups(puzzle);
    this.full = this.groups.filter((group) => group.length === this.n);
    this.groupsOf = Array.from({ length: this.n * this.n }, () => []);
    for (const group of this.groups) for (const cell of group) this.groupsOf[cell]!.push(group);
  }

  candidates(grid: Grid, cell: number): number[] {
    const seen = new Set<number>();
    for (const group of this.groupsOf[cell]!) for (const other of group) seen.add(grid[other]!);
    return Array.from({ length: this.n }, (_, index) => index + 1).filter((digit) => !seen.has(digit));
  }

  clash(grid: Grid): boolean {
    return this.groups.some((group) => {
      const digits = group.map((cell) => grid[cell]!).filter((digit) => digit !== 0);
      return new Set(digits).size < digits.length;
    });
  }

  nakedSingles(grid: Grid): Step[] {
    const steps: Step[] = [];
    grid.forEach((digit, cell) => {
      if (digit !== 0) return;
      const options = this.candidates(grid, cell);
      if (options.length === 1) steps.push([cell, options[0]!]);
    });
    return steps;
  }

  hiddenSingles(grid: Grid): Step[] {
    const found = new Map<string, Step>();
    for (const group of this.full) {
      for (let digit = 1; digit <= this.n; digit += 1) {
        if (group.some((cell) => grid[cell] === digit)) continue;
        const places = group.filter(
          (cell) => grid[cell] === 0 && this.candidates(grid, cell).includes(digit),
        );
        if (places.length === 1) found.set(`${places[0]}:${digit}`, [places[0]!, digit]);
      }
    }
    return [...found.values()];
  }

  /** Whether an empty cell has no digit left or a full group has nowhere for a missing digit. */
  dead(grid: Grid): boolean {
    if (grid.some((digit, cell) => digit === 0 && this.candidates(grid, cell).length === 0)) {
      return true;
    }
    return this.full.some((group) => {
      for (let digit = 1; digit <= this.n; digit += 1) {
        if (group.some((cell) => grid[cell] === digit)) continue;
        if (!group.some((cell) => grid[cell] === 0 && this.candidates(grid, cell).includes(digit))) {
          return true;
        }
      }
      return false;
    });
  }

  /**
   * Whether assuming `digit` at `cell` reaches a dead board within the step limit, placing one
   * single at a time: a naked single when there is one, otherwise a hidden single.
   */
  refutes(grid: Grid, cell: number, digit: number): boolean {
    const trial = [...grid];
    trial[cell] = digit;
    for (let step = 0; ; step += 1) {
      if (this.dead(trial)) return true;
      if (step === MAX_FORCED_STEPS) return false;
      const next = this.nakedSingles(trial)[0] ?? this.hiddenSingles(trial)[0];
      if (next === undefined) return false;
      trial[next[0]] = next[1];
    }
  }

  contradictions(grid: Grid): Step[] {
    const steps: Step[] = [];
    grid.forEach((digit, cell) => {
      if (digit !== 0) return;
      const options = this.candidates(grid, cell);
      if (options.length !== 2) return;
      const [a, b] = options as [number, number];
      if (this.refutes(grid, cell, a)) steps.push([cell, b]);
      if (this.refutes(grid, cell, b)) steps.push([cell, a]);
    });
    return steps;
  }
}

/** The result the hint contract requires when the search budget is not a concern. */
export function referenceHint(puzzle: DigitPuzzle, entries: readonly CellDigit[]): ReferenceResult {
  const board = new Board(puzzle);
  const grid = boardOf(puzzle, entries);
  if (board.clash(grid)) return { status: "no-hint", reason: "conflict" };
  if (grid.every((digit) => digit !== 0)) return { status: "no-hint", reason: "complete" };
  if (solveByCells(withEntries(puzzle, entries), 1).length === 0) {
    return { status: "no-hint", reason: "impossible" };
  }
  const naked = board.nakedSingles(grid);
  if (naked.length > 0) return { status: "hint", technique: "naked-single", steps: naked };
  const hidden = board.hiddenSingles(grid);
  if (hidden.length > 0) return { status: "hint", technique: "hidden-single", steps: hidden };
  const refuted = board.contradictions(grid);
  if (refuted.length > 0) return { status: "hint", technique: "contradiction", steps: refuted };
  return { status: "no-hint", reason: "stuck" };
}

/** The digits each empty cell takes across every completion of the board, by cell. */
export function digitsAcrossCompletions(
  puzzle: DigitPuzzle,
  entries: readonly CellDigit[],
): Map<number, Set<number>> {
  const grid = boardOf(puzzle, entries);
  const seen = new Map<number, Set<number>>();
  grid.forEach((digit, cell) => {
    if (digit === 0) seen.set(cell, new Set());
  });
  for (const text of solveByCells(withEntries(puzzle, entries))) {
    for (const [cell, digits] of seen) digits.add(Number(text[cell]));
  }
  return seen;
}

/** Candidates of one cell from the placed digits alone, as a player would eliminate them. */
export function candidatesOf(puzzle: DigitPuzzle, entries: readonly CellDigit[], cell: number): number[] {
  return new Board(puzzle).candidates(boardOf(puzzle, entries), cell);
}

/**
 * Places naked and hidden singles until none is left or the board is dead, and says whether it
 * died. A board without a completion that survives this needs a search to be refuted.
 */
export function singlesReachDeadEnd(puzzle: DigitPuzzle, entries: readonly CellDigit[]): boolean {
  const board = new Board(puzzle);
  const grid = boardOf(puzzle, entries);
  for (;;) {
    if (board.clash(grid) || board.dead(grid)) return true;
    const next = board.nakedSingles(grid)[0] ?? board.hiddenSingles(grid)[0];
    if (next === undefined) return false;
    grid[next[0]] = next[1];
  }
}

/** Whether assuming `digit` at `cell` is refuted by a short chain of singles. */
export function refutedByChain(
  puzzle: DigitPuzzle,
  entries: readonly CellDigit[],
  cell: number,
  digit: number,
): boolean {
  return new Board(puzzle).refutes(boardOf(puzzle, entries), cell, digit);
}
