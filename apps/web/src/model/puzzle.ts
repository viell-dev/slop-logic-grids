import type { Puzzle } from "../engine";
import {
  MAX_REGION_SIZE,
  MAX_SIDE,
  MIN_SIDE,
  activeCellIds,
  cellColumn,
  cellCount,
  cellRow,
  clampTitle,
  edgeKey,
  holeSet,
  type CellColor,
  type EdgeState,
  type Rules,
} from "./geometry";

/**
 * Puzzles are plain data. Every edit returns a fresh, normalized object, so a puzzle can be stored,
 * exported, or posted to the worker without carrying reactive proxies.
 */
export function clonePuzzle(puzzle: Puzzle): Puzzle {
  return {
    version: 1,
    title: puzzle.title,
    width: puzzle.width,
    height: puzzle.height,
    holes: [...puzzle.holes],
    colors: puzzle.colors.map(([id, color]): [number, CellColor] => [id, color]),
    edges: puzzle.edges.map(([a, b, state]): [number, number, EdgeState] => [a, b, state]),
    rules: { alternate: puzzle.rules.alternate, regionSize: puzzle.rules.regionSize },
  };
}

export function normalizePuzzle(puzzle: Puzzle): Puzzle {
  const next = clonePuzzle(puzzle);
  next.holes.sort((x, y) => x - y);
  next.colors.sort((x, y) => x[0] - y[0]);
  next.edges.sort((x, y) => x[0] - y[0] || x[1] - y[1]);
  return next;
}

/** A stable identity for the puzzle's content, used to detect stale results. */
export function puzzleKey(puzzle: Puzzle): string {
  return JSON.stringify(normalizePuzzle(puzzle));
}

export function blankPuzzle(width = 3, height = 2): Puzzle {
  return {
    version: 1,
    title: "Untitled puzzle",
    width,
    height,
    holes: [],
    colors: [],
    edges: [],
    rules: { alternate: false, regionSize: null },
  };
}

export function colorClue(puzzle: Puzzle, id: number): CellColor | null {
  return puzzle.colors.find(([cell]) => cell === id)?.[1] ?? null;
}

export function edgeClue(puzzle: Puzzle, a: number, b: number): EdgeState | null {
  const low = Math.min(a, b);
  const high = Math.max(a, b);
  return puzzle.edges.find(([x, y]) => x === low && y === high)?.[2] ?? null;
}

export function colorClueMap(puzzle: Puzzle): Map<number, CellColor> {
  return new Map(puzzle.colors.map(([id, color]) => [id, color]));
}

export function edgeClueMap(puzzle: Puzzle): Map<string, EdgeState> {
  return new Map(puzzle.edges.map(([a, b, state]) => [edgeKey(a, b), state]));
}

export function withColorClue(puzzle: Puzzle, id: number, color: CellColor | null): Puzzle {
  const next = clonePuzzle(puzzle);
  next.colors = next.colors.filter(([cell]) => cell !== id);
  if (color !== null) next.colors.push([id, color]);
  return normalizePuzzle(next);
}

export function withEdgeClue(puzzle: Puzzle, a: number, b: number, state: EdgeState | null): Puzzle {
  const low = Math.min(a, b);
  const high = Math.max(a, b);
  const next = clonePuzzle(puzzle);
  next.edges = next.edges.filter(([x, y]) => !(x === low && y === high));
  if (state !== null) next.edges.push([low, high, state]);
  return normalizePuzzle(next);
}

export type EditResult = { ok: true; puzzle: Puzzle } | { ok: false; message: string };

/** Cuts an active cell out of the board, or restores a hole. Clues on a cut cell are removed. */
export function withHoleToggled(puzzle: Puzzle, id: number): EditResult {
  const holes = holeSet(puzzle);
  const next = clonePuzzle(puzzle);
  if (holes.has(id)) {
    next.holes = next.holes.filter((hole) => hole !== id);
    return { ok: true, puzzle: normalizePuzzle(next) };
  }
  if (activeCellIds(puzzle).length <= 1) {
    return { ok: false, message: "A puzzle needs at least one cell, so the last cell cannot be cut." };
  }
  next.holes.push(id);
  next.colors = next.colors.filter(([cell]) => cell !== id);
  next.edges = next.edges.filter(([a, b]) => a !== id && b !== id);
  return { ok: true, puzzle: normalizePuzzle(next) };
}

/** Resizes the board, keeping holes and clues whose cells remain on it. */
export function withSize(puzzle: Puzzle, width: number, height: number): Puzzle {
  const nextWidth = Math.min(MAX_SIDE, Math.max(MIN_SIDE, Math.round(width)));
  const nextHeight = Math.min(MAX_SIDE, Math.max(MIN_SIDE, Math.round(height)));
  const remap = (id: number): number | null => {
    const row = cellRow(puzzle.width, id);
    const column = cellColumn(puzzle.width, id);
    return row < nextHeight && column < nextWidth ? row * nextWidth + column : null;
  };
  let holes = puzzle.holes.map(remap).filter((id): id is number => id !== null);
  // A board made only of holes is invalid; restore every cell rather than refuse the resize.
  if (holes.length >= nextWidth * nextHeight) holes = [];
  const holeIds = new Set(holes);
  const keep = (id: number | null): id is number => id !== null && !holeIds.has(id);

  const colors: [number, CellColor][] = [];
  for (const [id, color] of puzzle.colors) {
    const next = remap(id);
    if (keep(next)) colors.push([next, color]);
  }
  const edges: [number, number, EdgeState][] = [];
  for (const [a, b, state] of puzzle.edges) {
    const nextA = remap(a);
    const nextB = remap(b);
    if (keep(nextA) && keep(nextB)) edges.push([nextA, nextB, state]);
  }
  return normalizePuzzle({ ...clonePuzzle(puzzle), width: nextWidth, height: nextHeight, holes, colors, edges });
}

export function withRules(puzzle: Puzzle, rules: Rules): Puzzle {
  const next = clonePuzzle(puzzle);
  const size = rules.regionSize;
  next.rules = {
    alternate: rules.alternate,
    regionSize: size === null ? null : Math.min(MAX_REGION_SIZE, Math.max(1, Math.round(size))),
  };
  return next;
}

export function withTitle(puzzle: Puzzle, title: string): Puzzle {
  const next = clonePuzzle(puzzle);
  next.title = clampTitle(title);
  return next;
}

export function describeRules(puzzle: Puzzle): string[] {
  const lines: string[] = [];
  if (puzzle.rules.alternate) lines.push("Cells that share a side have opposite colors, even across a border.");
  if (puzzle.rules.regionSize !== null) {
    const size = puzzle.rules.regionSize;
    lines.push(`Every region of cells joined through open sides has exactly ${size} ${size === 1 ? "cell" : "cells"}.`);
  }
  lines.push("Every border separates two different regions.");
  return lines;
}

export function activeCount(puzzle: Puzzle): number {
  return cellCount(puzzle) - puzzle.holes.length;
}
