import type { AnswerMode, Puzzle, RelationClue } from "./types.ts";

/** The puzzle's answer mode. A version 1 puzzle asks for colors and borders. */
export function answerModeOf(puzzle: Puzzle): AnswerMode {
  return puzzle.version === 1 ? "both" : puzzle.answerMode;
}

/** The puzzle's color relation clues. A version 1 puzzle has none. */
export function relationsOf(puzzle: Puzzle): readonly RelationClue[] {
  return puzzle.version === 1 ? [] : puzzle.relations;
}
