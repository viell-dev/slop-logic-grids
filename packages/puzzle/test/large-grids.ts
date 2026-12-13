import {
  activeCells,
  answerModeOf,
  decodePuzzle,
  internalEdges,
  tileRunsOf,
  type Answer,
  type Color,
  type EdgeState,
  type Puzzle,
  type TileValue,
} from "../src/index.ts";
import { satisfies } from "./enumerate.ts";
import { largeGrids, type LargeGridCase } from "./fixtures.ts";

/** The large grid case named `name`. */
export function largeCase(name: string): LargeGridCase {
  const entry = largeGrids.find((candidate) => candidate.name === name);
  if (!entry) throw new Error(`No large grid case named ${name}`);
  return entry;
}

/** The decoded puzzle of the large grid case named `name`. */
export const largePuzzle = (name: string): Puzzle => decodePuzzle(largeCase(name).puzzle);

const same = (a: unknown, b: unknown): boolean => JSON.stringify(a) === JSON.stringify(b);

/**
 * Why `answer` is not an answer to `puzzle`, or `undefined` when it is: it must list exactly the
 * variables the answer mode enables, in answer order, and meet every rule. It shares no code with
 * the engine, so it checks engine witnesses on boards too large to enumerate.
 */
export function witnessIssue(puzzle: Puzzle, answer: Answer): string | undefined {
  const mode = answerModeOf(puzzle);
  const cells = mode === "borders" ? [] : activeCells(puzzle);
  const tiled = tileRunsOf(puzzle) !== null;
  const colorCells = tiled ? [] : cells;
  if (!same(answer.colors.map(([cell]) => cell), colorCells)) return "colors do not list the active cells";
  if (tiled && !same((answer.tiles ?? []).map(([cell]) => cell), cells)) return "tiles do not list the active cells";
  if (!tiled && answer.tiles !== undefined) return "an answer without a tile layer lists tiles";
  const sides = mode === "colors" ? [] : internalEdges(puzzle);
  if (!same(answer.edges.map(([a, b]) => [a, b]), sides)) return "edges do not list the internal edges";
  if (answer.digits !== undefined || answer.shaded !== undefined) return "a color puzzle's answer lists digits";
  return satisfies(puzzle, answer) ? undefined : "the answer breaks a rule or clue";
}

/** An answer built from a value for each active cell and a state for each internal edge. */
function answerOf(
  puzzle: Puzzle,
  cell: (id: number, row: number, column: number) => Color | TileValue,
  edge: (a: number, b: number) => EdgeState = () => "border",
): Answer {
  const mode = answerModeOf(puzzle);
  const values = (mode === "borders" ? [] : activeCells(puzzle)).map(
    (id) => [id, cell(id, Math.floor(id / puzzle.width), id % puzzle.width)] as const,
  );
  const edges = mode === "colors" ? [] : internalEdges(puzzle).map(([a, b]) => [a, b, edge(a, b)] as [number, number, EdgeState]);
  if (tileRunsOf(puzzle) !== null) {
    return { colors: [], edges, tiles: values.map(([id, value]) => [id, value]) };
  }
  return { colors: values.map(([id, value]) => [id, value as Color]), edges };
}

/** Blue on the outer rows and columns of a board, yellow inside. */
const frame = (puzzle: Puzzle) => (_id: number, row: number, column: number): Color =>
  row === 0 || row === puzzle.height - 1 || column === 0 || column === puzzle.width - 1 ? "blue" : "yellow";

/**
 * The one answer of each `"unique"` case, built from the clues by hand. The solver must return
 * exactly this answer.
 */
export const uniqueAnswers: Record<string, (puzzle: Puzzle) => Answer> = {
  "Blue frame, twenty by fifteen": (puzzle) => answerOf(puzzle, frame(puzzle)),
  "Blue frame with counts and paths": (puzzle) => answerOf(puzzle, frame(puzzle)),
  "Blue frame in single cells": (puzzle) => answerOf(puzzle, frame(puzzle)),
  "Single cells, twenty by fifteen": (puzzle) => answerOf(puzzle, () => "blue"),
  "Single cells with clues at the far corner": (puzzle) => answerOf(puzzle, () => "blue"),
  "Row of twenty-five in fives": (puzzle) => answerOf(puzzle, () => "blue", (a) => (a % 5 === 4 ? "border" : "open")),
  "Column of twenty-five as one area": (puzzle) => answerOf(puzzle, () => "blue", () => "open"),
  "Hole in the last of six hundred and twenty-five cells": (puzzle) => answerOf(puzzle, () => "blue"),
  "Holes down the middle of twenty-five by two": (puzzle) => answerOf(puzzle, () => "blue"),
  "Run of twenty-five": (puzzle) => answerOf(puzzle, () => "blue"),
  "Thirteen runs of one in twenty-five": (puzzle) => answerOf(puzzle, (id) => (id % 2 === 0 ? "yellow" : "blue")),
  "Tile run of twenty-five": (puzzle) => answerOf(puzzle, () => "A"),
  "Twenty-five alternating tiles": (puzzle) => answerOf(puzzle, (id) => (id % 2 === 0 ? "A" : "B")),
  "Tiles on twenty-five by twenty-five fixed at the far corner": (puzzle) => answerOf(puzzle, () => "A"),
  "One cell, fixed yellow": (puzzle) => answerOf(puzzle, () => "yellow"),
  "Three by two as version 14": (puzzle) => answerOf(puzzle, (id) => "W.WAB."[id]!),
};

/** A blank board's answers: all blue in one region, and single cells with the last one yellow. */
const blank = (puzzle: Puzzle): [Answer, Answer] => {
  const last = puzzle.width * puzzle.height - 1;
  return [answerOf(puzzle, () => "blue", () => "open"), answerOf(puzzle, (id) => (id === last ? "yellow" : "blue"))];
};

/** The far corner's clues with single cells, except 599 and 624, which form one region. */
const farCorner = (puzzle: Puzzle, also: number): Answer =>
  answerOf(
    puzzle,
    (id) => (id === 0 || id === 623 || id === also ? "yellow" : "blue"),
    (a, b) => (a === 599 && b === 624 ? "open" : "border"),
  );

/**
 * Two distinct answers of each `"multiple"` case, built from the clues by hand, which show that the
 * case has more than one answer without enumerating its board.
 */
export const multipleAnswers: Record<string, (puzzle: Puzzle) => [Answer, Answer]> = {
  "Blue frame, rows only": (puzzle) => [
    answerOf(puzzle, frame(puzzle)),
    // Row 2's two blue cells move in by one; no column has a clue.
    answerOf(puzzle, (id, row, column) => (row === 1 ? (column === 1 || column === 18 ? "blue" : "yellow") : frame(puzzle)(id, row, column))),
  ],
  "One cell": (puzzle) => [answerOf(puzzle, () => "blue"), answerOf(puzzle, () => "yellow")],
  "Blank twenty-five by twenty-five colors": blank,
  "Blank twenty-five by twenty-five borders": blank,
  "Clues at the far corner in both mode": (puzzle) => [farCorner(puzzle, 0), farCorner(puzzle, 1)],
};
