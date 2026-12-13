import type { Answer, Puzzle } from "./types.ts";

const tupleList = (items: ReadonlyArray<ReadonlyArray<unknown>>, indent: string): string =>
  items.length === 0
    ? "[]"
    : `[\n${items.map((item) => `${indent}  [${item.map((value) => JSON.stringify(value)).join(", ")}]`).join(",\n")}\n${indent}]`;

/**
 * Serializes a puzzle as the canonical file text of its own version: fields in a fixed order, one
 * clue per line, and a trailing newline. The output is plain JSON, so any JSON parser reads it.
 */
export function formatPuzzle(puzzle: Puzzle): string {
  const { rules } = puzzle;
  // Version 2 adds two fields; a version 1 puzzle keeps its original layout.
  const answerMode =
    puzzle.version === 2 ? `\n  "answerMode": ${JSON.stringify(puzzle.answerMode)},` : "";
  const relations =
    puzzle.version === 2 ? `\n  "relations": ${tupleList(puzzle.relations, "  ")},` : "";
  return `{
  "version": ${JSON.stringify(puzzle.version)},
  "title": ${JSON.stringify(puzzle.title)},
  "width": ${JSON.stringify(puzzle.width)},
  "height": ${JSON.stringify(puzzle.height)},${answerMode}
  "holes": [${puzzle.holes.map((cell) => JSON.stringify(cell)).join(", ")}],
  "colors": ${tupleList(puzzle.colors, "  ")},
  "edges": ${tupleList(puzzle.edges, "  ")},${relations}
  "rules": { "alternate": ${JSON.stringify(rules.alternate)}, "regionSize": ${JSON.stringify(rules.regionSize)} }
}
`;
}

/** Serializes an answer in the same layout as {@link formatPuzzle}. */
export function formatAnswer(answer: Answer, indent = ""): string {
  return `{
${indent}  "colors": ${tupleList(answer.colors, `${indent}  `)},
${indent}  "edges": ${tupleList(answer.edges, `${indent}  `)}
${indent}}`;
}
