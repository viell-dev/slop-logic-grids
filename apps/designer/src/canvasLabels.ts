/**
 * Label placement and legibility, in cell units and without the DOM: where a click puts text, how typed text is
 * tidied, how much room a label takes, and when it needs a knockout to stay readable over grid lines and borders.
 */

import { describeKey } from "./canvasPaint";
import type { Point, Rect } from "./canvasView";
import { MAX_LABEL_OFFSET } from "./document";

/** Labels snap to cell centres, edge midpoints and corners: every half cell. */
const LATTICE = 0.5;
/** Free positions are kept to a thousandth of a cell, far finer than any zoom shows. */
const FREE_STEP = 1000;
/** A label's line box as a share of its size. */
const LINE = 1.2;

/** Keeps a coordinate within what a document can store, the only limit on where a label may sit. */
const storable = (value: number): number => Math.min(MAX_LABEL_OFFSET, Math.max(-MAX_LABEL_OFFSET, value)) + 0;

/**
 * The nearest label lattice point: a multiple of half a cell. The lattice carries on outside the grid as far as the
 * author cares to write, so clues can be stacked as deep as a puzzle needs on any side.
 */
export function snapPoint(point: Point): Point {
  const snap = (value: number): number => storable(Math.round(value / LATTICE) * LATTICE);
  return { x: snap(point.x), y: snap(point.y) };
}

/** A free position: exactly where the pointer is, to a sensible precision. */
export function freePoint(point: Point): Point {
  const free = (value: number): number => storable(Math.round(value * FREE_STEP) / FREE_STEP);
  return { x: free(point.x), y: free(point.y) };
}

const tidy = (value: number): string => String(Number(value.toFixed(2)));

/** Says what a label position is attached to: a cell, an edge, a corner, the margin, or nothing. */
export function describePoint(point: Point, cols: number, rows: number, free = false): string {
  const { x, y } = point;
  if (free) return `Free position ${tidy(x)},${tidy(y)}`;
  if (x < 0 || y < 0 || x > cols || y > rows) return `Outside the grid at ${tidy(x)},${tidy(y)}`;
  const wholeX = Number.isInteger(x);
  const wholeY = Number.isInteger(y);
  if (wholeX && wholeY) return `Corner ${x},${y}`;
  if (wholeX) return describeKey(`v,${x},${Math.floor(y)}`, cols, rows);
  if (wholeY) return describeKey(`h,${Math.floor(x)},${y}`, cols, rows);
  return `Cell ${Math.floor(x) + 1},${Math.floor(y) + 1} centre`;
}

/**
 * Tidies typed or pasted text into a label: one line, with line breaks and control characters read as spaces and no
 * space at either end. Everything else is kept exactly as entered, so combining marks, joined emoji and scripts
 * without spaces survive unchanged.
 */
export function cleanText(raw: string): string {
  return raw.replace(/[\u0000-\u001f\u007f-\u009f\u2028\u2029]+/g, " ").trim();
}

/** An id no label in the drawing uses yet. */
export function nextLabelId(labels: readonly { id: string }[]): string {
  let highest = 0;
  for (const label of labels) {
    const match = /^label-([1-9][0-9]*)$/.exec(label.id);
    if (match) highest = Math.max(highest, Number(match[1]));
  }
  return `label-${highest + 1}`;
}

const WIDE = /\p{Extended_Pictographic}|\p{Script=Han}|\p{Script=Hiragana}|\p{Script=Katakana}|\p{Script=Hangul}|[！-｠]/u;
let segmenter: Intl.Segmenter | undefined;

/**
 * A rough width for text in ems, for when it cannot be measured. It counts what a reader sees as characters, so a
 * letter with combining marks or a joined emoji is one, and gives ideographs and emoji a full em.
 */
export function estimateWidth(text: string): number {
  segmenter ??= new Intl.Segmenter(undefined, { granularity: "grapheme" });
  let width = 0;
  for (const { segment } of segmenter.segment(text)) {
    width += WIDE.test(segment) ? 1 : /^\s$/u.test(segment) ? 0.3 : 0.6;
  }
  return width;
}

/** The room a label takes around its position, given its text width in ems. */
export function labelBox(label: { x: number; y: number; size: number }, widthEm: number): Rect {
  const width = Math.max(widthEm, 0.5) * label.size;
  const height = LINE * label.size;
  return { x: label.x - width / 2, y: label.y - height / 2, width, height };
}

/** The labels whose position is the given point, topmost first. */
export function labelsAt<T extends Point>(labels: readonly T[], point: Point): T[] {
  const near = (a: number, b: number): boolean => Math.abs(a - b) < 1e-6;
  return labels.filter((label) => near(label.x, point.x) && near(label.y, point.y)).reverse();
}

/**
 * Decides whether a label needs a knockout: a small halo that clears the grid line or border running behind its
 * text. A label that stays inside one cell, or outside the grid, has nothing behind it but a flat colour and gets
 * null. Otherwise the result is the colour to clear with: the fill shared by every cell around the label's position,
 * or the paper where those cells differ, are unfilled, or lie outside the grid.
 */
export function knockoutColor(
  box: Rect,
  anchor: Point,
  fills: Readonly<Record<string, string>>,
  cols: number,
  rows: number,
  paper: string,
): string | null {
  const right = box.x + box.width;
  const bottom = box.y + box.height;
  const crosses = (from: number, to: number, count: number): boolean => {
    const first = Math.max(0, Math.floor(from) + 1);
    return first < to && first <= count;
  };
  const overColumns = right > 0 && box.x < cols;
  const overRows = bottom > 0 && box.y < rows;
  const crossesLine = (crosses(box.x, right, cols) && overRows) || (crosses(box.y, bottom, rows) && overColumns);
  if (!crossesLine) return null;

  const around = (value: number): number[] => {
    const nearest = Math.round(value);
    return Math.abs(value - nearest) < 1e-6 ? [nearest - 1, nearest] : [Math.floor(value)];
  };
  let shared: string | undefined;
  for (const x of around(anchor.x)) {
    for (const y of around(anchor.y)) {
      const fill = x >= 0 && y >= 0 && x < cols && y < rows ? fills[`${x},${y}`] : undefined;
      if (fill === undefined || (shared !== undefined && fill !== shared)) return paper;
      shared = fill;
    }
  }
  return shared ?? paper;
}
