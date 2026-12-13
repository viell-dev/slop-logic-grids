import { countCells, countsOf, MAX_PATH_CELLS, MIN_PATH_CELLS, type CountClue, type CountTarget, type Puzzle } from "../engine";
import { cellName, columnName, holeSet } from "./geometry";

export { MAX_PATH_CELLS, MIN_PATH_CELLS };

const plural = (count: number, noun: string, nouns = `${noun}s`): string => `${count} ${count === 1 ? noun : nouns}`;

/** How a count clue's target reads in labels and messages, such as "row 1" or "column B". */
export function countTargetName(puzzle: Puzzle, target: CountTarget): string {
  if (target.kind !== "path") {
    return target.kind === "row" ? `row ${target.index + 1}` : `column ${columnName(target.index)}`;
  }
  const first = target.cells[0];
  const last = target.cells.at(-1);
  if (first === undefined || last === undefined) return "an empty path";
  return `the path from ${cellName(puzzle.width, first)} to ${cellName(puzzle.width, last)}`;
}

/** How a count clue reads in messages, such as "2 blue in row 1". */
export function countText(puzzle: Puzzle, clue: CountClue): string {
  return `${clue.count} ${clue.color} in ${countTargetName(puzzle, clue.target)}`;
}

/**
 * Explains why a target cannot be stored on this board, or returns `null` when it can. A row or
 * column must exist. A path names 2 to 64 distinct active cells, each sharing a side with the one
 * before it. The file format refuses anything else.
 */
export function countTargetProblem(puzzle: Puzzle, target: CountTarget): string | null {
  const { width, height } = puzzle;
  if (target.kind !== "path") {
    const lines = target.kind === "row" ? height : width;
    return Number.isInteger(target.index) && target.index >= 0 && target.index < lines
      ? null
      : `The board has no ${target.kind} ${target.index}.`;
  }
  const { cells } = target;
  if (cells.length < MIN_PATH_CELLS) return `A path needs at least ${MIN_PATH_CELLS} cells.`;
  if (cells.length > MAX_PATH_CELLS) return `A path can have at most ${MAX_PATH_CELLS} cells.`;
  const holes = holeSet(puzzle);
  const seen = new Set<number>();
  for (const [step, cell] of cells.entries()) {
    if (!Number.isInteger(cell) || cell < 0 || cell >= width * height) return `Cell ${cell} is not on the board.`;
    const name = cellName(width, cell);
    if (holes.has(cell)) return `${name} is a hole, so a path cannot visit it.`;
    if (seen.has(cell)) return `The path visits ${name} twice.`;
    seen.add(cell);
    const previous = cells[step - 1];
    if (previous !== undefined) {
      const apart = Math.abs(previous % width - cell % width) + Math.abs(Math.floor(previous / width) - Math.floor(cell / width));
      if (apart !== 1) return `${cellName(width, previous)} and ${name} do not share a side.`;
    }
  }
  return null;
}

/**
 * Explains count clues that no answer can satisfy, judging each clue by its own cells: a number
 * larger than the target's active cells, fixed colors that already exceed it or leave too little
 * room, and clues on exactly the same cells that ask for different totals. Interactions with other
 * clues and rules are left to the solver.
 */
export function countWarnings(puzzle: Puzzle): string[] {
  const warnings: string[] = [];
  const givens = new Map(puzzle.colors);
  /** Each clue's blue total by the set of cells it counts, for clues that fit their target. */
  const totals = new Map<string, { clue: CountClue; blue: number }>();
  const reported = new Set<string>();
  for (const clue of countsOf(puzzle)) {
    const cells = countCells(puzzle, clue.target);
    const text = countText(puzzle, clue);
    const noun = clue.target.kind === "path" ? "path" : clue.target.kind;
    if (clue.count > cells.length) {
      warnings.push(
        `${text} cannot fit: the ${noun} has ${plural(cells.length, clue.target.kind === "path" ? "cell" : "active cell")}. The puzzle has no answer.`,
      );
      continue;
    }
    const matching = cells.filter((cell) => givens.get(cell) === clue.color).length;
    const other = cells.filter((cell) => givens.has(cell) && givens.get(cell) !== clue.color).length;
    const opposite = clue.color === "blue" ? "yellow" : "blue";
    if (matching > clue.count) {
      warnings.push(
        `${text} cannot hold: ${matching} of its cells ${matching === 1 ? "is" : "are"} fixed ${clue.color}. The puzzle has no answer.`,
      );
    } else if (cells.length - other < clue.count) {
      warnings.push(
        `${text} cannot hold: ${other} of its ${plural(cells.length, "cell")} ${other === 1 ? "is" : "are"} fixed ${opposite}. The puzzle has no answer.`,
      );
    }
    const key = [...cells].sort((a, b) => a - b).join(",");
    const blue = clue.color === "blue" ? clue.count : cells.length - clue.count;
    const earlier = totals.get(key);
    if (earlier === undefined) {
      totals.set(key, { clue, blue });
    } else if (earlier.blue !== blue && !reported.has(key)) {
      reported.add(key);
      warnings.push(
        `${countText(puzzle, earlier.clue)} and ${text} count the same cells but disagree. The puzzle has no answer.`,
      );
    }
  }
  return warnings;
}
