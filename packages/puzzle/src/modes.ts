import type {
  AnswerMode,
  AreaClue,
  ChainClue,
  CountClue,
  DifferenceClue,
  DigitPuzzle,
  DigitShading,
  Puzzle,
  PuzzleDocument,
  RegionShape,
  RelationClue,
  Runs,
  ShapeClue,
  TileRuns,
} from "./types.ts";

/** The puzzle's answer mode. A version 1 puzzle asks for colors and borders. */
export function answerModeOf(puzzle: Puzzle): AnswerMode {
  return puzzle.version === 1 ? "both" : puzzle.answerMode;
}

/** The puzzle's color relation clues. A version 1 puzzle has none. */
export function relationsOf(puzzle: Puzzle): readonly RelationClue[] {
  return puzzle.version === 1 ? [] : puzzle.relations;
}

/** The template every region must match, or `null`. Puzzles before version 3 have none. */
export function regionShapeOf(puzzle: Puzzle): RegionShape | null {
  return puzzle.version === 1 || puzzle.version === 2 ? null : puzzle.rules.regionShape;
}

/** The puzzle's row and column run clues, or `null`. Puzzles before version 4 have none. */
export function runsOf(puzzle: Puzzle): Runs | null {
  return puzzle.version === 1 || puzzle.version === 2 || puzzle.version === 3
    ? null
    : puzzle.rules.runs;
}

/** The puzzle's area clues, in file order. Puzzles before version 5 have none. */
export function areasOf(puzzle: Puzzle): AreaClue[] {
  return puzzle.areas ?? [];
}

/** The puzzle's size difference clues, in file order. Puzzles before version 6 have none. */
export function differencesOf(puzzle: Puzzle): DifferenceClue[] {
  return puzzle.differences ?? [];
}

/** The puzzle's shape clues, in file order. Puzzles before version 7 have none. */
export function shapesOf(puzzle: Puzzle): ShapeClue[] {
  return puzzle.shapes ?? [];
}

/** The puzzle's count clues, in file order. Puzzles before version 8 have none. */
export function countsOf(puzzle: Puzzle): CountClue[] {
  return puzzle.counts ?? [];
}

/** The puzzle's path conditions, in file order. Puzzles before version 9 have none. */
export function chainsOf(puzzle: Puzzle): ChainClue[] {
  return puzzle.chains ?? [];
}

/** The puzzle's tile runs, or `null`. Puzzles before version 10 have none. */
export function tileRunsOf(puzzle: Puzzle): TileRuns | null {
  return puzzle.version === 10 ? puzzle.tileRuns : null;
}

/** Whether a document is a digit puzzle, version 11 to 13, rather than a color and region puzzle. */
export function isDigitPuzzle(document: PuzzleDocument): document is DigitPuzzle {
  return document.version === 11 || document.version === 12 || document.version === 13;
}

/**
 * The puzzle's custom groups, in file order, each with its cells in file order. Version 11 puzzles
 * have none. The lists are the puzzle's own arrays, not copies.
 */
export function digitGroupsOf(puzzle: DigitPuzzle): number[][] {
  return puzzle.version === 11 ? [] : puzzle.rules.groups;
}

/**
 * The puzzle's shading run clues, or `null`. Puzzles before version 13 have none. The object is the
 * puzzle's own, not a copy.
 */
export function digitShadingOf(puzzle: DigitPuzzle): DigitShading | null {
  return puzzle.version === 13 ? puzzle.rules.shading : null;
}
