import { countCells, type Color, type CountClue, type CountDisplay, type CountTarget, type Puzzle } from "../engine";
import { cellName, columnName } from "../model/geometry";

// Wording and board layout for count clues, kept apart from the components that draw them so each
// rule can be tested on its own. A count clue asks for exactly `count` cells of one color in a row,
// a column, or a drawn path of cells.

/**
 * The symbol a count shows beside its number. Colors keep the board's circle and diamond; on a board
 * with run clues, where cells read as ink and background, the symbol follows that reading instead.
 */
export type CountSymbol = "blue" | "yellow" | "ink" | "background";

export function countSymbol(color: Color, ink: Color | null): CountSymbol {
  if (ink === null) return color;
  return color === ink ? "ink" : "background";
}

/** The word for a count's color, with the stored color named too on a board with run clues. */
export function countColorText(color: Color, ink: Color | null): string {
  if (ink === null) return color;
  return `${color === ink ? "ink" : "background"} (${color})`;
}

export type LineKind = "row" | "column";

export function lineText(kind: LineKind, index: number): string {
  return kind === "row" ? `row ${index + 1}` : `column ${columnName(index)}`;
}

/** A path's cells in order, joined by arrows. */
export function pathText(width: number, cells: readonly number[]): string {
  return cells.map((cell) => cellName(width, cell)).join(" → ");
}

/** A path named by its ends and length, short enough for a button or an undo label. */
export function pathSummary(width: number, cells: readonly number[]): string {
  const first = cells[0];
  const last = cells.at(-1);
  if (first === undefined || last === undefined) return "an empty path";
  if (cells.length <= 3) return `the path ${pathText(width, cells)}`;
  return `the path ${cellName(width, first)} → … → ${cellName(width, last)} (${cells.length} cells)`;
}

export function targetText(width: number, target: CountTarget, short = false): string {
  if (target.kind !== "path") return lineText(target.kind, target.index);
  return short ? pathSummary(width, target.cells) : `the path ${pathText(width, target.cells)}`;
}

/** Where a row or column label sits, or how a path is drawn, in words. */
export function displayText(target: CountTarget, display: CountDisplay): string {
  if (display === "solid" || display === "dashed") return `${display} line`;
  if (target.kind === "column") return display === "start" ? "label above" : "label below";
  return display === "start" ? "label on the left" : "label on the right";
}

const plural = (count: number, noun: string): string => `${count} ${noun}${count === 1 ? "" : "s"}`;

/** What a count clue asks, as a sentence. */
export function countSentence(puzzle: Pick<Puzzle, "width">, clue: CountClue, ink: Color | null): string {
  const color = countColorText(clue.color, ink);
  return `Exactly ${clue.count} ${color} ${clue.count === 1 ? "cell" : "cells"} in ${targetText(puzzle.width, clue.target)}.`;
}

/** A count clue in a few words, for undo labels and announcements. */
export function countShort(puzzle: Pick<Puzzle, "width">, clue: CountClue, ink: Color | null): string {
  return `${clue.count} ${countColorText(clue.color, ink)} in ${targetText(puzzle.width, clue.target, true)}`;
}

/** How a target's cells are colored so far: matching, the other color, and still blank. */
export interface CountTally {
  matched: number;
  other: number;
  blank: number;
  total: number;
}

export function countTally(
  puzzle: Puzzle,
  clue: CountClue,
  colorOf: (cell: number) => Color | null | undefined,
): CountTally {
  const tally: CountTally = { matched: 0, other: 0, blank: 0, total: 0 };
  for (const cell of countCells(puzzle, clue.target)) {
    const color = colorOf(cell) ?? null;
    tally.total += 1;
    if (color === null) tally.blank += 1;
    else if (color === clue.color) tally.matched += 1;
    else tally.other += 1;
  }
  return tally;
}

/** How a tally stands against the clue's number, in words a player can act on. */
export function tallyText(tally: CountTally, clue: CountClue, ink: Color | null): string {
  const color = countSymbol(clue.color, ink);
  const other = countSymbol(clue.color === "blue" ? "yellow" : "blue", ink);
  const parts = `${tally.matched} ${color}, ${tally.other} ${other}, ${tally.blank} blank`;
  if (tally.matched > clue.count) return `So far ${parts}: already more than ${clue.count}.`;
  if (tally.matched + tally.blank < clue.count) return `So far ${parts}: too few cells left for ${clue.count}.`;
  return `So far ${parts}.`;
}

/** The indices of the count clues whose targets include a cell, in clue order. */
export function countsThrough(puzzle: Puzzle, counts: readonly CountClue[], cell: number): number[] {
  const result: number[] = [];
  counts.forEach((clue, index) => {
    if (countCells(puzzle, clue.target).includes(cell)) result.push(index);
  });
  return result;
}

// ----- Badges: a symbol and a number, the same wherever a count is shown -----

export const BADGE_HEIGHT = 30;
const BADGE_PAD = 7;
const BADGE_SYMBOL = 16;
const BADGE_GAP = 4;
const BADGE_DIGIT = 13;

export function badgeWidth(count: number): number {
  return BADGE_PAD + BADGE_SYMBOL + BADGE_GAP + String(count).length * BADGE_DIGIT + BADGE_PAD;
}

/** Where the symbol and the number go inside a badge centered on a point. */
export function badgeParts(count: number, cx: number, cy: number) {
  const width = badgeWidth(count);
  const left = cx - width / 2;
  return {
    x: left,
    y: cy - BADGE_HEIGHT / 2,
    width,
    height: BADGE_HEIGHT,
    symbol: { x: left + BADGE_PAD + BADGE_SYMBOL / 2, y: cy, size: BADGE_SYMBOL },
    text: { x: left + BADGE_PAD + BADGE_SYMBOL + BADGE_GAP + (String(count).length * BADGE_DIGIT) / 2, y: cy + 1 },
  };
}

// ----- Margin labels for rows and columns -----

export type CountSide = "left" | "right" | "top" | "bottom";

export function countSide(target: CountTarget, display: CountDisplay): CountSide | null {
  if (target.kind === "path") return null;
  const start = display !== "end";
  if (target.kind === "row") return start ? "left" : "right";
  return start ? "top" : "bottom";
}

export interface MarginLabel {
  /** The clue's position in the puzzle's list. */
  index: number;
  side: CountSide;
  /** The row or column the label belongs to. */
  line: number;
  /** The label's place counted outward from the grid, when several share a line end. */
  slot: number;
}

/** The step between labels sharing a row end, and between labels sharing a column end. */
export const ROW_LABEL_STEP = 66;
export const COLUMN_LABEL_STEP = 38;
/** Space between the grid's own margin and the first label, and after the last. */
export const LABEL_BAND_PAD = 6;

/**
 * Places every row and column label, outward from the grid in clue order, and measures how deep
 * each margin must be to hold them. Keep at most three at one end so the board stays in view.
 * The key lists every clue and can bring any of the rest into the outermost slot.
 */
export function marginLabels(counts: readonly CountClue[], highlight: number | null = null) {
  const outermost = new Map<string, MarginLabel>();
  const depth: Record<CountSide, number> = { left: 0, right: 0, top: 0, bottom: 0 };
  const labels: MarginLabel[] = [];
  counts.forEach((clue, index) => {
    const side = countSide(clue.target, clue.display);
    if (side === null || clue.target.kind === "path") return;
    const key = `${side}:${clue.target.index}`;
    const previous = outermost.get(key);
    if (previous?.slot === 2) {
      if (index === highlight) previous.index = index;
      return;
    }
    const slot = previous ? previous.slot + 1 : 0;
    depth[side] = Math.max(depth[side], slot + 1);
    const label = { index, side, line: clue.target.index, slot };
    labels.push(label);
    outermost.set(key, label);
  });
  const band = (side: CountSide, step: number): number => (depth[side] === 0 ? 0 : depth[side] * step + LABEL_BAND_PAD * 2);
  return {
    labels,
    band: {
      left: band("left", ROW_LABEL_STEP),
      right: band("right", ROW_LABEL_STEP),
      top: band("top", COLUMN_LABEL_STEP),
      bottom: band("bottom", COLUMN_LABEL_STEP),
    },
  };
}

// ----- Paths: lanes keep shared stretches apart, and badges share space with shape clues -----

const segmentKey = (a: number, b: number): string => (a < b ? `${a}-${b}` : `${b}-${a}`);

/** How far, in board units, each lane moves a path off the cell centers. */
export const LANE_OFFSETS = [0, 14, -14, 27, -27, 38, -38] as const;

/**
 * A lane for each path, so two paths along the same side-by-side cells are drawn as parallel lines
 * rather than one on top of the other. Paths that only cross keep lane 0. Entries that are not paths
 * get lane 0 too.
 */
export function pathLanes(paths: readonly (readonly number[] | null)[]): number[] {
  const segments = paths.map((cells) => {
    const keys = new Set<string>();
    if (cells === null) return keys;
    for (let step = 1; step < cells.length; step += 1) keys.add(segmentKey(cells[step - 1]!, cells[step]!));
    return keys;
  });
  const lanes: number[] = [];
  paths.forEach((cells, index) => {
    if (cells === null) {
      lanes.push(0);
      return;
    }
    const taken = new Set<number>();
    for (let earlier = 0; earlier < index; earlier += 1) {
      if (paths[earlier] === null) continue;
      for (const key of segments[index]!) {
        if (segments[earlier]!.has(key)) {
          taken.add(lanes[earlier]!);
          break;
        }
      }
    }
    let lane = 0;
    while (taken.has(lane)) lane += 1;
    lanes.push(lane);
  });
  return lanes;
}

export function laneOffset(lane: number): number {
  return LANE_OFFSETS[lane % LANE_OFFSETS.length]!;
}

/** Path starts by cell, in clue order. The board reserves the lower band of each such cell. */
export function pathStarts(counts: readonly CountClue[]): Map<number, number[]> {
  const starts = new Map<number, number[]>();
  counts.forEach(({ target }, index) => {
    if (target.kind !== "path") return;
    const first = target.cells[0]!;
    const entries = starts.get(first);
    if (entries) entries.push(index);
    else starts.set(first, [index]);
  });
  return starts;
}

/**
 * The lower band fits a wide count or two narrow badges. A shape takes the left place.
 * The key always lists every clue. Picking one there brings its number onto the board
 * even when dozens of paths start in the same cell.
 */
export function badgeSpots(indices: readonly number[], shape: boolean, highlight: number | null) {
  const visible = indices.slice(0, shape ? 1 : 2);
  if (highlight !== null && indices.includes(highlight) && !visible.includes(highlight)) {
    visible[visible.length - 1] = highlight;
  }
  const compact = shape || visible.length > 1;
  return visible.map((index, i) => ({
    index,
    x: compact ? (shape || i === 1 ? 65 : 35) : 50,
    width: compact ? 27 : 50,
  }));
}
