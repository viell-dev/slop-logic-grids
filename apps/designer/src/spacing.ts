/**
 * Where columns and rows sit once a layout inserts extra space at chosen boundaries. A boundary is numbered like the
 * lattice line it widens: boundary 3 lies between cells 2 and 3. Logical coordinates are the document's cell units,
 * which never change when space is inserted; display coordinates are cell units on the sheet as drawn. Cell 0 stays
 * where it is, so space at boundary 0 or below pushes the negative cells away from it. The uniform `layout.gap` is
 * not part of this: it shrinks every cell inside its own square and moves nothing. Nothing here touches the DOM,
 * and only types come from the document module.
 */

import type { Layout } from "./document";

/** One direction of the sheet: columns along x, or rows along y. */
export type Axis = {
  /**
   * The display position of a logical coordinate. A position inside a cell keeps its distance from that cell's
   * sides. A whole number names a boundary and lands in the middle of the space inserted there.
   */
  at(value: number): number;
  /** The left or top side of a cell, after any space inserted before it. */
  start(index: number): number;
  /** The right or bottom side of a cell, before any space inserted after it. */
  end(index: number): number;
  /** The logical coordinate drawn at a display position. Anywhere in inserted space is that boundary's number. */
  inverse(value: number): number;
  /** The extra space inserted at a boundary, or 0. */
  gap(boundary: number): number;
};

export type Spacing = { x: Axis; y: Axis };

/** The most extra space one boundary can have, in cells. */
export const MAX_EXTRA_GAP = 3;

type Gaps = Readonly<Record<string, number>>;

const BOUNDARY_KEY = /^(0|-?[1-9][0-9]*)$/;

const IDENTITY: Axis = {
  at: (value) => value,
  start: (index) => index,
  end: (index) => index + 1,
  inverse: (value) => value,
  gap: () => 0,
};

/** A sheet with nothing inserted: display and logical coordinates are the same. */
export const NO_SPACING: Spacing = { x: IDENTITY, y: IDENTITY };

/** The number of sorted values that are at most the limit. */
function countUpTo(sorted: readonly number[], limit: number): number {
  let low = 0;
  let high = sorted.length;
  while (low < high) {
    const middle = (low + high) >>> 1;
    if ((sorted[middle] ?? Number.POSITIVE_INFINITY) <= limit) low = middle + 1;
    else high = middle;
  }
  return low;
}

/** Entries that name no boundary or add no space are skipped: validating a document is not this module's job. */
function axisOf(gaps: Gaps | undefined): Axis {
  const sizes = new Map<number, number>();
  for (const [key, value] of Object.entries(gaps ?? {})) {
    if (!BOUNDARY_KEY.test(key) || typeof value !== "number" || !(value > 0)) continue;
    const boundary = Number(key);
    if (Number.isSafeInteger(boundary)) sizes.set(boundary, Math.min(MAX_EXTRA_GAP, value));
  }
  if (sizes.size === 0) return IDENTITY;

  const boundaries = [...sizes.keys()].sort((a, b) => a - b);
  // before[i] is the space inserted at the first i boundaries, so a cell's shift is a difference of two entries.
  const before = [0];
  for (const boundary of boundaries) before.push((before[before.length - 1] ?? 0) + (sizes.get(boundary) ?? 0));
  const anchor = before[countUpTo(boundaries, 0)] ?? 0;
  /** How far a cell moves: the space at boundaries 1 up to it, or minus the space from boundary 0 down to its far side. */
  const shift = (index: number): number => (before[countUpTo(boundaries, index)] ?? 0) - anchor;

  const gap = (boundary: number): number => sizes.get(boundary) ?? 0;
  const start = (index: number): number => index + shift(index);
  // Measured back from the next cell, so two cells with nothing inserted between them share a side exactly.
  const end = (index: number): number => start(index + 1) - gap(index + 1);
  const at = (value: number): number => {
    const index = Math.floor(value);
    return index === value ? start(index) - gap(index) / 2 : start(index) + (value - index);
  };
  // Each widened boundary's display extent, in the order of `boundaries`, to search by display position.
  const seamEnds = boundaries.map(start);
  const inverse = (value: number): number => {
    if (!Number.isFinite(value)) return value;
    // Space at the boundaries that end at or before this position lies to its left; the next one may contain it.
    const passed = countUpTo(seamEnds, value);
    const next = boundaries[passed];
    if (next !== undefined && value >= (seamEnds[passed] ?? 0) - gap(next)) return next;
    const logical = value - ((before[passed] ?? 0) - anchor);
    // Subtracting the shift can land a hair off a whole number; a cell's own side maps back to it exactly.
    const whole = Math.round(logical);
    return start(whole) === value ? whole : logical;
  };
  return { at, start, end, inverse, gap };
}

/** One lookup per layout. A layout is replaced rather than edited in place, so its answer never changes. */
const cache = new WeakMap<Layout, Spacing>();

/** Where the layout's columns and rows are drawn. Both axes are the identity when it inserts no extra space. */
export function spacing(layout: Layout): Spacing {
  let found = cache.get(layout);
  if (!found) {
    const { columnGaps, rowGaps } = layout;
    found = { x: axisOf(columnGaps), y: axisOf(rowGaps) };
    cache.set(layout, found);
  }
  return found;
}
