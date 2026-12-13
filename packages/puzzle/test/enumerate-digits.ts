import type { Answer, DigitPuzzle } from "../src/index.ts";

/**
 * Independent references for digit puzzles. Nothing here shares code with the engine or the package
 * helpers, and the counting methods share nothing with each other beyond the list of groups.
 *
 * A group's digits must all differ. A group of N cells on an N by N board therefore holds each digit
 * once, while a shorter custom group may leave digits out.
 */

/** A grid as N² digits in row-major order, with 0 for an empty cell. */
export type Grid = number[];

/**
 * Every group of cells whose digits must differ: rows, columns, boxes when enabled, then the
 * custom groups of version 12 and later as the file lists them, repeats included.
 */
export function digitGroups(puzzle: DigitPuzzle): number[][] {
  const n = puzzle.width;
  const groups: number[][] = [];
  for (let row = 0; row < n; row += 1) groups.push(Array.from({ length: n }, (_, c) => row * n + c));
  for (let col = 0; col < n; col += 1) groups.push(Array.from({ length: n }, (_, r) => r * n + col));
  const boxes = puzzle.rules.boxes;
  if (boxes !== null) {
    for (let top = 0; top < n; top += boxes.height) {
      for (let left = 0; left < n; left += boxes.width) {
        const group: number[] = [];
        for (let r = 0; r < boxes.height; r += 1) {
          for (let c = 0; c < boxes.width; c += 1) group.push((top + r) * n + left + c);
        }
        groups.push(group);
      }
    }
  }
  // Read the file's field directly rather than through the package's helper.
  if (puzzle.version !== 11) for (const group of puzzle.rules.groups) groups.push([...group]);
  return groups;
}

export const givenGrid = (puzzle: DigitPuzzle): Grid => {
  const grid: Grid = new Array<number>(puzzle.width * puzzle.height).fill(0);
  for (const [cell, digit] of puzzle.givens) grid[cell] = digit;
  return grid;
};

/** Whether two givens share a group and a digit, a conflict a player sees without searching. */
export function directClash(puzzle: DigitPuzzle): boolean {
  const grid = givenGrid(puzzle);
  return digitGroups(puzzle).some((group) => {
    const seen = group.map((cell) => grid[cell]!).filter((digit) => digit !== 0);
    return new Set(seen).size < seen.length;
  });
}

/** A grid as text, one digit per cell, such as the issue's answers. */
export const gridText = (grid: Grid): string => grid.join("");

export const gridOf = (text: string): Grid => [...text].map(Number);

export const answerOf = (text: string): Answer => ({
  colors: [],
  edges: [],
  digits: gridOf(text).map((digit, cell) => [cell, digit]),
});

/**
 * Method 1: depth-first search over cells, each time filling the empty cell with the fewest
 * candidates. Returns up to `cap` completions as text.
 */
export function solveByCells(puzzle: DigitPuzzle, cap = Infinity): string[] {
  const n = puzzle.width;
  const groups = digitGroups(puzzle);
  const groupsOf: number[][] = Array.from({ length: n * n }, () => []);
  groups.forEach((group, index) => group.forEach((cell) => groupsOf[cell]!.push(index)));
  const used = new Array<number>(groups.length).fill(0);
  const grid = givenGrid(puzzle);
  for (const [cell, digit] of puzzle.givens) {
    for (const group of groupsOf[cell]!) {
      if (used[group]! & (1 << digit)) return [];
      used[group]! |= 1 << digit;
    }
  }
  const all = ((1 << (n + 1)) - 1) & ~1;
  const found: string[] = [];
  const search = (): void => {
    let best = -1;
    let bestMask = 0;
    let bestCount = n + 1;
    for (let cell = 0; cell < n * n; cell += 1) {
      if (grid[cell] !== 0) continue;
      let mask = all;
      for (const group of groupsOf[cell]!) mask &= ~used[group]!;
      let count = 0;
      for (let m = mask; m !== 0; m &= m - 1) count += 1;
      if (count < bestCount) {
        best = cell;
        bestMask = mask;
        bestCount = count;
        if (count === 0) return;
      }
    }
    if (best < 0) {
      found.push(gridText(grid));
      return;
    }
    for (let digit = 1; digit <= n && found.length < cap; digit += 1) {
      if (!(bestMask & (1 << digit))) continue;
      grid[best] = digit;
      for (const group of groupsOf[best]!) used[group]! |= 1 << digit;
      search();
      for (const group of groupsOf[best]!) used[group]! &= ~(1 << digit);
      grid[best] = 0;
    }
  };
  search();
  return found;
}

/**
 * Method 2: the same question as an exact cover problem, solved with Knuth's Algorithm X. Each
 * choice is one digit in one cell; each constraint is one cell filled or one digit placed in one
 * group. A group of N cells must hold every digit, so its constraints are primary: covered exactly
 * once. A shorter group's constraints are secondary: covered at most once, so a digit may be absent.
 * Returns up to `cap` completions as text.
 */
export function solveByExactCover(puzzle: DigitPuzzle, cap = Infinity): string[] {
  const n = puzzle.width;
  const groups = digitGroups(puzzle);
  const groupsOf: number[][] = Array.from({ length: n * n }, () => []);
  groups.forEach((group, index) => group.forEach((cell) => groupsOf[cell]!.push(index)));
  // Constraint IDs: cells first, then one per group and digit.
  const constraintsOf = (cell: number, digit: number): number[] => [
    cell,
    ...groupsOf[cell]!.map((group) => n * n + group * n + (digit - 1)),
  ];
  const columns = new Map<number, Set<number>>();
  const rows = new Map<number, number[]>();
  const primary = new Set<number>(Array.from({ length: n * n }, (_, cell) => cell));
  groups.forEach((group, index) => {
    if (group.length !== n) return;
    for (let digit = 1; digit <= n; digit += 1) primary.add(n * n + index * n + (digit - 1));
  });
  for (let cell = 0; cell < n * n; cell += 1) {
    for (let digit = 1; digit <= n; digit += 1) {
      const choice = cell * n + (digit - 1);
      const constraints = constraintsOf(cell, digit);
      rows.set(choice, constraints);
      for (const constraint of constraints) {
        if (!columns.has(constraint)) columns.set(constraint, new Set());
        columns.get(constraint)!.add(choice);
      }
    }
  }
  const select = (choice: number): Array<Set<number>> => {
    const removed: Array<Set<number>> = [];
    for (const constraint of rows.get(choice)!) {
      for (const other of columns.get(constraint)!) {
        for (const otherConstraint of rows.get(other)!) {
          if (otherConstraint !== constraint) columns.get(otherConstraint)?.delete(other);
        }
      }
      removed.push(columns.get(constraint)!);
      columns.delete(constraint);
    }
    return removed;
  };
  const deselect = (choice: number, removed: Array<Set<number>>): void => {
    const constraints = rows.get(choice)!;
    for (let index = constraints.length - 1; index >= 0; index -= 1) {
      const constraint = constraints[index]!;
      const column = removed[index]!;
      columns.set(constraint, column);
      for (const other of column) {
        for (const otherConstraint of rows.get(other)!) {
          if (otherConstraint !== constraint) columns.get(otherConstraint)?.add(other);
        }
      }
    }
  };
  const chosen: number[] = [];
  for (const [cell, digit] of puzzle.givens) {
    const choice = cell * n + (digit - 1);
    // A given whose constraints are already covered conflicts with an earlier given.
    if (rows.get(choice)!.some((constraint) => !columns.get(constraint)?.has(choice))) return [];
    select(choice);
    chosen.push(choice);
  }
  const found: string[] = [];
  const search = (): void => {
    let smallest: Set<number> | undefined;
    for (const [constraint, column] of columns) {
      if (!primary.has(constraint)) continue;
      if (smallest === undefined || column.size < smallest.size) smallest = column;
    }
    if (smallest === undefined) {
      const grid: Grid = new Array<number>(n * n).fill(0);
      for (const choice of chosen) grid[Math.floor(choice / n)] = (choice % n) + 1;
      found.push(gridText(grid));
      return;
    }
    for (const choice of [...smallest]) {
      if (found.length >= cap) return;
      chosen.push(choice);
      const removed = select(choice);
      search();
      deselect(choice, removed);
      chosen.pop();
    }
  };
  search();
  return found;
}

/**
 * Method 3, for 4 by 4 only: try every combination of four row permutations that keep the givens,
 * skipping a combination as soon as two rows repeat a digit in a column, and keep those whose boxes
 * and custom groups hold too. Needs no choice of search order.
 */
export function solveByRowPermutations(puzzle: DigitPuzzle): string[] {
  if (puzzle.width !== 4) throw new Error("Row permutations are only practical on 4 by 4");
  const permutations: number[][] = [];
  const permute = (prefix: number[]): void => {
    if (prefix.length === 4) permutations.push(prefix);
    for (let digit = 1; digit <= 4; digit += 1) {
      if (!prefix.includes(digit)) permute([...prefix, digit]);
    }
  };
  permute([]);
  const givens = givenGrid(puzzle);
  const rowsFor = [0, 1, 2, 3].map((row) =>
    permutations.filter((rowDigits) =>
      rowDigits.every((digit, col) => givens[row * 4 + col] === 0 || givens[row * 4 + col] === digit),
    ),
  );
  const fits = (above: number[][], next: number[]): boolean =>
    above.every((row) => row.every((digit, col) => digit !== next[col]));
  const groups = digitGroups(puzzle);
  const found: string[] = [];
  for (const a of rowsFor[0]!) {
    for (const b of rowsFor[1]!) {
      if (!fits([a], b)) continue;
      for (const c of rowsFor[2]!) {
        if (!fits([a, b], c)) continue;
        for (const d of rowsFor[3]!) {
          if (!fits([a, b, c], d)) continue;
          const grid = [...a, ...b, ...c, ...d];
          if (groups.every((group) => new Set(group.map((cell) => grid[cell])).size === group.length)) {
            found.push(gridText(grid));
          }
        }
      }
    }
  }
  return found;
}

/** Whether a complete grid keeps every given and holds different digits in every group. */
export function isCompletion(puzzle: DigitPuzzle, text: string): boolean {
  const grid = gridOf(text);
  const n = puzzle.width;
  if (grid.length !== n * n || grid.some((digit) => !(digit >= 1 && digit <= n))) return false;
  if (puzzle.givens.some(([cell, digit]) => grid[cell] !== digit)) return false;
  return digitGroups(puzzle).every(
    (group) => new Set(group.map((cell) => grid[cell])).size === group.length,
  );
}

/**
 * Fills cells one at a time, each time choosing a cell with exactly one possible digit. Returns the
 * grid it reaches, which is complete only if such a cell exists at every step.
 */
export function fillSingles(puzzle: DigitPuzzle): Grid {
  const n = puzzle.width;
  const grid = givenGrid(puzzle);
  const groups = digitGroups(puzzle);
  for (;;) {
    let progressed = false;
    for (let cell = 0; cell < n * n; cell += 1) {
      if (grid[cell] !== 0) continue;
      const seen = new Set<number>();
      for (const group of groups) {
        if (group.includes(cell)) for (const other of group) seen.add(grid[other]!);
      }
      const options = Array.from({ length: n }, (_, i) => i + 1).filter((digit) => !seen.has(digit));
      if (options.length === 1) {
        grid[cell] = options[0]!;
        progressed = true;
      }
    }
    if (!progressed) return grid;
  }
}

/** Reads a digit answer as text, failing unless it lists N² cells in order. */
export function answerText(puzzle: DigitPuzzle, answer: Answer): string {
  const digits = answer.digits ?? [];
  if (answer.colors.length > 0 || answer.edges.length > 0 || answer.tiles !== undefined) {
    throw new Error("A digit answer has only digits");
  }
  if (digits.length !== puzzle.width * puzzle.height || digits.some(([cell], index) => cell !== index)) {
    throw new Error(`A digit answer lists every cell once, in order: ${JSON.stringify(digits)}`);
  }
  return digits.map(([, digit]) => digit).join("");
}

/** The status a solve must report for a puzzle with these completions, given at most two. */
export const digitStatus = (count: number): "none" | "unique" | "multiple" =>
  count === 0 ? "none" : count === 1 ? "unique" : "multiple";
