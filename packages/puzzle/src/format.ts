import type { Answer, Puzzle, RegionShape } from "./types.ts";

const tupleList = (items: ReadonlyArray<ReadonlyArray<unknown>>, indent: string): string =>
  items.length === 0
    ? "[]"
    : `[\n${items.map((item) => `${indent}  [${item.map((value) => JSON.stringify(value)).join(", ")}]`).join(",\n")}\n${indent}]`;

/** A shape's cells, in their original order, share one line. */
function formatShape(shape: RegionShape): string {
  const cells = shape.cells.map(([x, y]) => `[${JSON.stringify(x)}, ${JSON.stringify(y)}]`);
  return `{
      "cells": [${cells.join(", ")}],
      "transformations": ${JSON.stringify(shape.transformations)}
    }`;
}

/** The rules object: one line, unless a region shape spreads it over several. */
function formatRules(puzzle: Puzzle): string {
  const alternate = JSON.stringify(puzzle.rules.alternate);
  const regionSize = JSON.stringify(puzzle.rules.regionSize);
  const fixed = `"alternate": ${alternate}, "regionSize": ${regionSize}`;
  if (puzzle.version !== 3) return `{ ${fixed} }`;
  const shape = puzzle.rules.regionShape;
  if (shape === null) return `{ ${fixed}, "regionShape": null }`;
  return `{
    "alternate": ${alternate},
    "regionSize": ${regionSize},
    "regionShape": ${formatShape(shape)}
  }`;
}

/**
 * Serializes a puzzle as the canonical file text of its own version: fields in a fixed order, one
 * clue per line, and a trailing newline. The output is plain JSON, so any JSON parser reads it.
 */
export function formatPuzzle(puzzle: Puzzle): string {
  // Version 2 adds two fields; a version 1 puzzle keeps its original layout.
  const answerMode =
    puzzle.version !== 1 ? `\n  "answerMode": ${JSON.stringify(puzzle.answerMode)},` : "";
  const relations =
    puzzle.version !== 1 ? `\n  "relations": ${tupleList(puzzle.relations, "  ")},` : "";
  return `{
  "version": ${JSON.stringify(puzzle.version)},
  "title": ${JSON.stringify(puzzle.title)},
  "width": ${JSON.stringify(puzzle.width)},
  "height": ${JSON.stringify(puzzle.height)},${answerMode}
  "holes": [${puzzle.holes.map((cell) => JSON.stringify(cell)).join(", ")}],
  "colors": ${tupleList(puzzle.colors, "  ")},
  "edges": ${tupleList(puzzle.edges, "  ")},${relations}
  "rules": ${formatRules(puzzle)}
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
