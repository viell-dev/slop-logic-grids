import {
  areasOf,
  chainsOf,
  countsOf,
  differencesOf,
  isDigitPuzzle,
  shapesOf,
  tileRunsOf,
} from "./modes.ts";
import type {
  Answer,
  ChainClue,
  CountClue,
  DigitPuzzle,
  DigitShading,
  Puzzle,
  PuzzleDocument,
  RegionShape,
  RunLine,
  Runs,
  ShapeClue,
  Tile,
  TileLine,
  TileRuns,
} from "./types.ts";

const tupleList = (items: ReadonlyArray<ReadonlyArray<unknown>>, indent: string): string =>
  items.length === 0
    ? "[]"
    : `[\n${items.map((item) => `${indent}  [${item.map((value) => JSON.stringify(value)).join(", ")}]`).join(",\n")}\n${indent}]`;

/**
 * The optional written hints after the title, one per line in reveal order, or nothing when there
 * are none. An empty list is written as no field, which is how a file without hints reads.
 */
const formatAuthorHints = (hints: readonly string[] | undefined): string =>
  hints === undefined || hints.length === 0
    ? ""
    : `\n  "authorHints": [\n${hints.map((hint) => `    ${JSON.stringify(hint)}`).join(",\n")}\n  ],`;

/** A shape's cells, in their original order, share one line. */
function formatShape(shape: RegionShape): string {
  const cells = shape.cells.map(([x, y]) => `[${JSON.stringify(x)}, ${JSON.stringify(y)}]`);
  return `{
      "cells": [${cells.join(", ")}],
      "transformations": ${JSON.stringify(shape.transformations)}
    }`;
}

/** Shape clues, one per line: each cell followed by its template on the same line. */
function formatShapeClues(clues: readonly ShapeClue[]): string {
  if (clues.length === 0) return "[]";
  const lines = clues.map(([cell, shape]) => {
    const cells = shape.cells.map(([x, y]) => `[${JSON.stringify(x)}, ${JSON.stringify(y)}]`);
    const transformations = JSON.stringify(shape.transformations);
    const template = `{ "cells": [${cells.join(", ")}], "transformations": ${transformations} }`;
    return `    [${JSON.stringify(cell)}, ${template}]`;
  });
  return `[\n${lines.join(",\n")}\n  ]`;
}

/**
 * Count clues, one per line, with fields in the order color, count, target, display. A path keeps
 * its cells in their drawn order.
 */
function formatCounts(clues: readonly CountClue[]): string {
  if (clues.length === 0) return "[]";
  const lines = clues.map(({ color, count, target, display }) => {
    const where =
      target.kind === "path"
        ? `{ "kind": "path", "cells": [${target.cells.map((cell) => JSON.stringify(cell)).join(", ")}] }`
        : `{ "kind": ${JSON.stringify(target.kind)}, "index": ${JSON.stringify(target.index)} }`;
    return `    { "color": ${JSON.stringify(color)}, "count": ${JSON.stringify(count)}, "target": ${where}, "display": ${JSON.stringify(display)} }`;
  });
  return `[\n${lines.join(",\n")}\n  ]`;
}

/**
 * Path conditions, one per line, with fields in the order cells, steps, join, negate, display. The
 * cells and steps keep their drawn order.
 */
function formatChains(clues: readonly ChainClue[]): string {
  if (clues.length === 0) return "[]";
  const list = (values: readonly unknown[]): string =>
    `[${values.map((value) => JSON.stringify(value)).join(", ")}]`;
  const lines = clues.map(
    ({ cells, steps, join, negate, display }) =>
      `    { "cells": ${list(cells)}, "steps": ${list(steps)}, "join": ${JSON.stringify(join)}, "negate": ${JSON.stringify(negate)}, "display": ${JSON.stringify(display)} }`,
  );
  return `[\n${lines.join(",\n")}\n  ]`;
}

/** A list of line clues on one line, such as `[[2], null, [], [1, 1]]`. */
const formatLines = (lines: readonly RunLine[]): string =>
  `[${lines.map((line) => (line === null ? "null" : `[${line.map((run) => JSON.stringify(run)).join(", ")}]`)).join(", ")}]`;

/** Run clues: the ink, then the row clues and the column clues, each list on its own line. */
function formatRuns(runs: Runs): string {
  return `{
      "ink": ${JSON.stringify(runs.ink)},
      "rows": ${formatLines(runs.rows)},
      "columns": ${formatLines(runs.columns)}
    }`;
}

/**
 * The rules object: one line, unless a region shape or run clues spread it over several. Fields
 * keep the order alternate, regionSize, regionShape, runs.
 */
function formatRules(puzzle: Puzzle): string {
  const alternate = JSON.stringify(puzzle.rules.alternate);
  const regionSize = JSON.stringify(puzzle.rules.regionSize);
  const fixed = `"alternate": ${alternate}, "regionSize": ${regionSize}`;
  if (puzzle.version === 1 || puzzle.version === 2) return `{ ${fixed} }`;
  const shape = puzzle.rules.regionShape;
  const runs = puzzle.version === 3 ? undefined : puzzle.rules.runs;
  if (shape === null && (runs ?? null) === null) {
    return `{ ${fixed}, "regionShape": null${runs === undefined ? "" : ', "runs": null'} }`;
  }
  const runsField = runs === undefined ? "" : `,\n    "runs": ${runs === null ? "null" : formatRuns(runs)}`;
  return `{
    "alternate": ${alternate},
    "regionSize": ${regionSize},
    "regionShape": ${shape === null ? "null" : formatShape(shape)}${runsField}
  }`;
}

/** Tile line clues on one line, such as `[[[1, "W"], [1, "W"]], null, []]`. */
const formatTileLines = (lines: readonly TileLine[]): string =>
  `[${lines.map((line) => (line === null ? "null" : `[${line.map(([length, tile]) => `[${JSON.stringify(length)}, ${JSON.stringify(tile)}]`).join(", ")}]`)).join(", ")}]`;

/** Objects one per line inside a list indented by `indent`, keeping their order. */
const objectList = (items: readonly string[], indent: string): string =>
  items.length === 0 ? "[]" : `[\n${items.map((item) => `${indent}  ${item}`).join(",\n")}\n${indent}]`;

const formatTile = (tile: Tile): string =>
  tile.kind === "solid"
    ? `{ "id": ${JSON.stringify(tile.id)}, "kind": "solid", "ink": ${JSON.stringify(tile.ink)} }`
    : `{ "id": ${JSON.stringify(tile.id)}, "kind": ${JSON.stringify(tile.kind)}, "top": ${JSON.stringify(tile.top)}, "bottom": ${JSON.stringify(tile.bottom)} }`;

/**
 * The tile layer: the background, then one ink and one tile per line in file order, the fixed
 * values one per line, and the row and column clues each on one line.
 */
function formatTileRuns(layer: TileRuns | null): string {
  if (layer === null) return "null";
  const inks = layer.inks.map(
    ({ id, color }) => `{ "id": ${JSON.stringify(id)}, "color": ${JSON.stringify(color)} }`,
  );
  return `{
    "background": ${JSON.stringify(layer.background)},
    "inks": ${objectList(inks, "    ")},
    "tiles": ${objectList(layer.tiles.map(formatTile), "    ")},
    "fixed": ${tupleList(layer.fixed, "    ")},
    "rows": ${formatTileLines(layer.rows)},
    "columns": ${formatTileLines(layer.columns)}
  }`;
}

/**
 * Serializes a puzzle as the canonical file text of its own version: fields in a fixed order, one
 * clue and one written hint per line, and a trailing newline. The output is plain JSON, so any JSON
 * parser reads it.
 */
export function formatPuzzle(puzzle: Puzzle): string {
  // Version 2 adds two fields; a version 1 puzzle keeps its original layout.
  const answerMode =
    puzzle.version !== 1 ? `\n  "answerMode": ${JSON.stringify(puzzle.answerMode)},` : "";
  const relations =
    puzzle.version !== 1 ? `\n  "relations": ${tupleList(puzzle.relations, "  ")},` : "";
  // Version 5 adds area clues, in their original order, after the relations.
  const areas = puzzle.version >= 5 ? `\n  "areas": ${tupleList(areasOf(puzzle), "  ")},` : "";
  // Version 6 adds size difference clues, in their original order, after the areas.
  const differences =
    puzzle.version >= 6 ? `\n  "differences": ${tupleList(differencesOf(puzzle), "  ")},` : "";
  // Version 7 adds shape clues, in their original order, after the differences.
  const shapes = puzzle.version >= 7 ? `\n  "shapes": ${formatShapeClues(shapesOf(puzzle))},` : "";
  // Version 8 adds count clues, in their original order, after the shapes.
  const counts = puzzle.version >= 8 ? `\n  "counts": ${formatCounts(countsOf(puzzle))},` : "";
  // Version 9 adds path conditions, in their original order, after the counts.
  const chains = puzzle.version >= 9 ? `\n  "chains": ${formatChains(chainsOf(puzzle))},` : "";
  // Version 10 adds the tile layer, or null, after the path conditions.
  const tileRuns =
    puzzle.version >= 10 ? `\n  "tileRuns": ${formatTileRuns(tileRunsOf(puzzle))},` : "";
  return `{
  "version": ${JSON.stringify(puzzle.version)},
  "title": ${JSON.stringify(puzzle.title)},${formatAuthorHints(puzzle.authorHints)}
  "width": ${JSON.stringify(puzzle.width)},
  "height": ${JSON.stringify(puzzle.height)},${answerMode}
  "holes": [${puzzle.holes.map((cell) => JSON.stringify(cell)).join(", ")}],
  "colors": ${tupleList(puzzle.colors, "  ")},
  "edges": ${tupleList(puzzle.edges, "  ")},${relations}${areas}${differences}${shapes}${counts}${chains}${tileRuns}
  "rules": ${formatRules(puzzle)}
}
`;
}

/** Custom groups, one per line in file order, each keeping its cells in file order. */
const formatGroups = (groups: readonly (readonly number[])[]): string =>
  objectList(
    groups.map((group) => `[${group.map((cell) => JSON.stringify(cell)).join(", ")}]`),
    "    ",
  );

/** Shading clues: the row clues, the column clues and the shaded digits, each on its own line. */
function formatShading(shading: DigitShading | null): string {
  if (shading === null) return "null";
  const digits =
    shading.digits === null
      ? "null"
      : `[${shading.digits.map((digit) => JSON.stringify(digit)).join(", ")}]`;
  return `{
      "rows": ${formatLines(shading.rows)},
      "columns": ${formatLines(shading.columns)},
      "digits": ${digits}
    }`;
}

/**
 * Serializes a digit puzzle as the canonical file text of its own version: fields in a fixed order,
 * one written hint and one given per line in file order, the boxes on their own line, then from
 * version 12 one group per line in file order, from version 13 the shading, and a trailing newline.
 */
export function formatDigitPuzzle(puzzle: DigitPuzzle): string {
  const { boxes } = puzzle.rules;
  const box =
    boxes === null
      ? "null"
      : `{ "width": ${JSON.stringify(boxes.width)}, "height": ${JSON.stringify(boxes.height)} }`;
  const groups =
    puzzle.version === 11 ? "" : `,\n    "groups": ${formatGroups(puzzle.rules.groups)}`;
  const shading =
    puzzle.version === 13 ? `,\n    "shading": ${formatShading(puzzle.rules.shading)}` : "";
  return `{
  "version": ${JSON.stringify(puzzle.version)},
  "title": ${JSON.stringify(puzzle.title)},${formatAuthorHints(puzzle.authorHints)}
  "width": ${JSON.stringify(puzzle.width)},
  "height": ${JSON.stringify(puzzle.height)},
  "givens": ${tupleList(puzzle.givens, "  ")},
  "rules": {
    "boxes": ${box}${groups}${shading}
  }
}
`;
}

/** Serializes any puzzle document as the canonical file text of its own version. */
export function formatDocument(document: PuzzleDocument): string {
  return isDigitPuzzle(document) ? formatDigitPuzzle(document) : formatPuzzle(document);
}

/**
 * Serializes an answer in the same layout as {@link formatPuzzle}. An answer to a tile puzzle lists
 * its tiles after the edges, and an answer to a digit puzzle its digits, then any shaded cells on one
 * line.
 */
export function formatAnswer(answer: Answer, indent = ""): string {
  const list = (field: string, items: ReadonlyArray<ReadonlyArray<unknown>> | undefined): string =>
    items === undefined ? "" : `,\n${indent}  "${field}": ${tupleList(items, `${indent}  `)}`;
  const shaded =
    answer.shaded === undefined
      ? ""
      : `,\n${indent}  "shaded": [${answer.shaded.map((cell) => JSON.stringify(cell)).join(", ")}]`;
  return `{
${indent}  "colors": ${tupleList(answer.colors, `${indent}  `)},
${indent}  "edges": ${tupleList(answer.edges, `${indent}  `)}${list("tiles", answer.tiles)}${list("digits", answer.digits)}${shaded}
${indent}}`;
}
