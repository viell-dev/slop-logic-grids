/**
 * Label placement and legibility, in cell units and without the DOM: where a click puts text, how typed text is
 * tidied, how much room a label takes, and when it needs a knockout to stay readable over grid lines and borders.
 */

import { describeKey } from "./canvasPaint";
import type { Point, Rect } from "./canvasView";
import { MAX_LABEL_OFFSET, type Layout, type Paint } from "./document";
import { hasCell } from "./grid";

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

/** Centre a small clue in the clicked quadrant, including cells above and left of the original grid. */
export function cornerPoint(point: Point): Point {
  const snap = (value: number) => storable(Math.floor(value * 2) / 2 + 0.25);
  return { x: snap(point.x), y: snap(point.y) };
}

export function isCornerPoint({ x, y }: Point): boolean {
  return Number.isInteger(2 * x - 0.5) && Number.isInteger(2 * y - 0.5);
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
  if (isCornerPoint(point)) {
    return `Inside corner at ${x},${y}`;
  }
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

/** Include author-drawn edges even where there is no printed grid under them. */
export function crossesGridLine(
  box: Rect, cols: number, rows: number, layout?: Layout, borders?: Paint["borders"],
): boolean {
  const right = box.x + box.width;
  const bottom = box.y + box.height;
  if (borders) {
    const minX = Math.max(-MAX_LABEL_OFFSET, Math.floor(box.x));
    const minY = Math.max(-MAX_LABEL_OFFSET, Math.floor(box.y));
    for (let y = minY; y < Math.min(bottom, MAX_LABEL_OFFSET + 1); y++) {
      for (let x = minX; x < Math.min(right, MAX_LABEL_OFFSET + 1); x++) {
        if (x > box.x && borders[`v,${x},${y}`]) return true;
        if (y > box.y && borders[`h,${x},${y}`]) return true;
      }
    }
  }
  if (layout && (layout.added.length || layout.removed.length || layout.gap)) {
    const inset = layout.gap / 2;
    // Test only faces under the label. Very long text can extend beyond the editable area.
    for (let y = Math.max(-MAX_LABEL_OFFSET, Math.floor(box.y)); y < Math.min(bottom, MAX_LABEL_OFFSET); y++) {
      for (let x = Math.max(-MAX_LABEL_OFFSET, Math.floor(box.x)); x < Math.min(right, MAX_LABEL_OFFSET); x++) {
        if (!hasCell(x, y, cols, rows, layout)) continue;
        if (box.x >= x + 1 - inset || right <= x + inset || box.y >= y + 1 - inset || bottom <= y + inset) continue;
        if (box.x < x + inset || right > x + 1 - inset || box.y < y + inset || bottom > y + 1 - inset) return true;
      }
    }
    return false;
  }
  const crosses = (from: number, to: number, count: number): boolean => {
    const first = Math.max(0, Math.floor(from) + 1);
    return first < to && first <= count;
  };
  const overColumns = right > 0 && box.x < cols;
  const overRows = bottom > 0 && box.y < rows;
  return (crosses(box.x, right, cols) && overRows) || (crosses(box.y, bottom, rows) && overColumns);
}

/** Clear lines behind text with the shared fill around its anchor, or paper where the fills differ. */
export function knockoutColor(
  box: Rect,
  anchor: Point,
  fills: Readonly<Record<string, string>>,
  cols: number,
  rows: number,
  paper: string,
  layout?: Layout,
  borders?: Paint["borders"],
): string | null {
  if (!crossesGridLine(box, cols, rows, layout, borders)) return null;
  if (Number.isInteger(anchor.x) && (layout?.gap || layout?.columnGaps?.[anchor.x])) return paper;
  if (Number.isInteger(anchor.y) && (layout?.gap || layout?.rowGaps?.[anchor.y])) return paper;
  const around = (value: number): number[] => {
    const nearest = Math.round(value);
    return Math.abs(value - nearest) < 1e-6 ? [nearest - 1, nearest] : [Math.floor(value)];
  };
  let shared: string | undefined;
  for (const x of around(anchor.x)) {
    for (const y of around(anchor.y)) {
      const fill = fills[`${x},${y}`];
      if (fill === undefined || (shared !== undefined && fill !== shared)) return paper;
      shared = fill;
    }
  }
  return shared ?? paper;
}
