import type { Puzzle } from "../engine";
import { sanitizeAttempt, type Attempt } from "./answers";
import { edgeKey, fitSide, remapCell, type CellColor } from "./geometry";
import {
  areasOf,
  chainsOf,
  countsOf,
  differencesOf,
  relationsOf,
  runsOf,
  shapesOf,
  tileRunsOf,
  withSize,
} from "./puzzle";
import type { Paint } from "./regions";

// Resizing keeps everything by row and column from the top-left corner. `withSize` in `puzzle.ts`
// resizes the puzzle; this module moves the player's marks with it and lists what a resize would
// remove, so the editor can warn before cropping work.

const plural = (count: number, noun: string, nouns = `${noun}s`): string => `${count} ${count === 1 ? noun : nouns}`;

/**
 * The player's marks on a board resized with {@link withSize}: each cell color, tile and paint mark
 * keeps its row and column, and each drawn border keeps the side between the same two cells. Marks
 * on cells or sides the new board no longer holds are dropped, as are any the resized puzzle would
 * not accept anyway, such as marks on fixed cells. The result never shares a collection with
 * `marks`, so the attempt before the resize stays intact for undo.
 */
export function resizeMarks(puzzle: Puzzle, marks: Attempt, width: number, height: number): Attempt {
  const nextWidth = fitSide(width);
  const nextHeight = fitSide(height);
  const remap = (id: number): number | null => remapCell(puzzle.width, nextWidth, nextHeight, id);
  const cells = puzzle.width * puzzle.height;
  const moveCells = <T>(marked: ReadonlyMap<number, T>): Map<number, T> => {
    const moved = new Map<number, T>();
    for (const [id, value] of marked) {
      // Marks are read from storage defensively, so a stray ID off the old board is dropped too.
      if (!Number.isInteger(id) || id < 0 || id >= cells) continue;
      const next = remap(id);
      if (next !== null) moved.set(next, value);
    }
    return moved;
  };
  const borders = new Set<string>();
  for (const key of marks.borders) {
    const match = /^(\d+)-(\d+)$/u.exec(key);
    if (match === null) continue;
    const a = Number(match[1]);
    const b = Number(match[2]);
    if (a >= cells || b >= cells) continue;
    const nextA = remap(a);
    const nextB = remap(b);
    if (nextA !== null && nextB !== null) borders.add(edgeKey(nextA, nextB));
  }
  const moved: Attempt = {
    colors: moveCells<CellColor>(marks.colors),
    borders,
    paint: moveCells<Paint>(marks.paint),
    tiles: moveCells<string>(marks.tiles),
  };
  // `sanitizeAttempt` returns its argument when nothing changes, which here is already a fresh copy.
  return sanitizeAttempt(withSize(puzzle, nextWidth, nextHeight), moved);
}

/** How many row and column clues a list of lines holds past a new length. An empty clue counts. */
function cluedPast(lines: readonly (readonly unknown[] | null)[], length: number): number {
  return lines.slice(length).filter((line) => line !== null).length;
}

/**
 * Describes what resizing to `width` by `height` would remove, for a confirmation before cropping:
 * cutouts, clues and rules on cells, sides, rows and columns that leave the board, count paths and
 * path conditions that lose any cell, and the player's marks there. Each entry reads like the answer
 * mode losses, such as `3 fixed color clues` or `2 borders drawn in Play`. The list is empty when
 * nothing would be lost, including whenever the board only grows.
 */
export function resizeLosses(puzzle: Puzzle, marks: Attempt, width: number, height: number): string[] {
  const nextWidth = fitSide(width);
  const nextHeight = fitSide(height);
  const next = withSize(puzzle, nextWidth, nextHeight);
  const losses: string[] = [];
  const lost = (before: number, after: number, noun: string, nouns?: string, suffix = ""): void => {
    const count = before - after;
    if (count > 0) losses.push(`${plural(count, noun, nouns)}${suffix}`);
  };
  lost(puzzle.holes.length, next.holes.length, "cutout");
  lost(puzzle.colors.length, next.colors.length, "fixed color clue");
  lost(relationsOf(puzzle).length, relationsOf(next).length, "same or different color clue");
  lost(puzzle.edges.length, next.edges.length, "fixed side clue", undefined, " (border or open)");
  lost(areasOf(puzzle).length, areasOf(next).length, "area size clue");
  lost(differencesOf(puzzle).length, differencesOf(next).length, "area difference clue");
  lost(shapesOf(puzzle).length, shapesOf(next).length, "cell shape clue");
  lost(countsOf(puzzle).length, countsOf(next).length, "color count clue");
  lost(chainsOf(puzzle).length, chainsOf(next).length, "path condition");
  const runs = runsOf(puzzle);
  if (runs !== null) {
    const clues = cluedPast(runs.rows, nextHeight) + cluedPast(runs.columns, nextWidth);
    if (clues > 0) losses.push(plural(clues, "row or column run clue"));
  }
  const tiles = tileRunsOf(puzzle);
  const nextTiles = tileRunsOf(next);
  if (tiles !== null) {
    const clues = cluedPast(tiles.rows, nextHeight) + cluedPast(tiles.columns, nextWidth);
    if (clues > 0) losses.push(plural(clues, "row or column tile clue"));
    lost(tiles.fixed.length, nextTiles?.fixed.length ?? 0, "fixed tile");
  }
  // Compare the marks the puzzle accepts now with those that survive, so only the resize is counted.
  const before = sanitizeAttempt(puzzle, marks);
  const after = resizeMarks(puzzle, marks, nextWidth, nextHeight);
  lost(before.colors.size, after.colors.size, "cell color", undefined, " marked in Play");
  lost(before.borders.size, after.borders.size, "border", undefined, " drawn in Play");
  lost(before.paint.size, after.paint.size, "cell", undefined, " painted in Play");
  lost(before.tiles.size, after.tiles.size, "tile", undefined, " placed in Play");
  return losses;
}
