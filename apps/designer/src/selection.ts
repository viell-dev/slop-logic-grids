/**
 * Geometry for selecting the marks of a drawing: where each one is on screen, which ones a click or a marquee picks,
 * and the drawing left when marks are removed. Everything is in display pixels from the rendered grid origin, the
 * core rectangle's top-left corner, with the layout's spacing already applied, and matches the shapes `GridArtwork`
 * draws. Nothing here touches the DOM, and nothing is edited in place.
 */

import type { Point, Rect } from "./canvasView";
import { type Drawing, type Layout, parseSheetEdge, parseSheetFace } from "./document";
import { regionGeometry } from "./grid";
import { borderGeometry, faceBox, splitEnds, strokePath } from "./artworkGeometry";
import { spacing } from "./spacing";

/**
 * One selectable mark. `key` is a label's id, the cell key of a fill or diagonal, the edge key of a border, or the
 * index in the drawing's list of a line or region, as a string.
 */
export type Mark = { kind: "label" | "fill" | "border" | "diagonal" | "line" | "region"; key: string };

/** A mark with where it is drawn. */
export type SelectionTarget = Mark & {
  /** Path data for a highlight: the outline of a label's or fill's box, or the centreline of a stroked mark. */
  path: string;
  /** The stroke width the mark is drawn with along `path`, or 0 when `path` outlines a box. */
  width: number;
  /** The box a click must land in, for a label or fill. */
  box: Rect | null;
  /** The centrelines a click must land near, for a stroked mark. A closed loop repeats its first point. */
  strokes: readonly (readonly Point[])[];
  /** The points a marquee must hold, all of them, to pick the mark. */
  anchors: readonly Point[];
};

/** How far outside a stroke's ink a click still picks it, in pixels. */
export const HIT_SLOP = 3;

/** Front to back for a click. Borders and diagonals share a tier: the nearer one comes first. */
const TIER: Record<Mark["kind"], number> = { label: 0, border: 1, diagonal: 1, region: 2, line: 3, fill: 4 };

/** A name for the mark that no other mark of the drawing shares. */
export function markId(mark: Mark): string {
  return `${mark.kind}:${mark.key}`;
}

const markOf = ({ kind, key }: Mark): Mark => ({ kind, key });

/** The same rectangle with a width and height that are not negative. */
function normal(box: Rect): Rect {
  return {
    x: Math.min(box.x, box.x + box.width),
    y: Math.min(box.y, box.y + box.height),
    width: Math.abs(box.width),
    height: Math.abs(box.height),
  };
}

/** Whether the point is in the box, sides included. */
export function holds(box: Rect, point: Point): boolean {
  return point.x >= box.x && point.x <= box.x + box.width && point.y >= box.y && point.y <= box.y + box.height;
}

function boxed(mark: Mark, raw: Rect): SelectionTarget {
  const box = normal(raw);
  const path = `M${box.x} ${box.y}h${box.width}v${box.height}h${-box.width}Z`;
  const anchor = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
  return { ...mark, path, width: 0, box, strokes: [], anchors: [anchor] };
}

function traced(mark: Mark, stroke: readonly Point[], width: number, anchors: readonly Point[]): SelectionTarget {
  const path = strokePath(stroke);
  return { ...mark, path, width, box: null, strokes: [stroke], anchors };
}

/**
 * Every mark of the drawing that can be selected, from back to front as drawn: fills, lines, regions, diagonals,
 * borders, then the labels in the order given. `scale` is pixels per cell. A label's box is its rendered hit box,
 * which only the canvas can measure; labels are taken from that list alone.
 */
export function selectionTargets(
  drawing: Drawing,
  { cols, rows, layout }: { cols: number; rows: number; layout: Layout },
  scale: number,
  labels: readonly { id: string; box: Rect }[],
): SelectionTarget[] {
  const axes = spacing(layout);
  const { x, y } = axes;
  const px = (cells: number): number => Math.round(cells * scale);
  const thickness = (cells: number): number => Math.max(1, px(cells));
  const face = (key: string) => parseSheetFace(key, cols, rows, layout);
  const centre = (cell: Point): Point => ({
    x: ((x.start(cell.x) + x.end(cell.x)) / 2) * scale,
    y: ((y.start(cell.y) + y.end(cell.y)) / 2) * scale,
  });
  const targets: SelectionTarget[] = [];

  for (const key of Object.keys(drawing.fills)) {
    const cell = face(key);
    if (!cell) continue;
    const { left, top, right, bottom } = faceBox(cell, axes, scale, layout.gap);
    const fill = boxed({ kind: "fill", key }, { x: left, y: top, width: right - left + 1, height: bottom - top + 1 });
    targets.push({ ...fill, anchors: [centre(cell)] });
  }

  for (const [index, line] of (drawing.lines ?? []).entries()) {
    // The half pixel puts whole coordinates on the centres of the grid lines.
    const ends = [
      { x: x.at(line.x1) * scale + 0.5, y: y.at(line.y1) * scale + 0.5 },
      { x: x.at(line.x2) * scale + 0.5, y: y.at(line.y2) * scale + 0.5 },
    ];
    targets.push(traced({ kind: "line", key: String(index) }, ends, Math.max(1, line.width * scale), ends));
  }

  for (const [index, region] of drawing.regions.entries()) {
    const keys = region.cells.filter((key) => face(key));
    const cells = keys.flatMap((key) => face(key) ?? []);
    if (cells.length === 0) continue;
    const { path, loops } = regionGeometry(keys, scale, layout.gap, layout);
    targets.push({
      kind: "region",
      key: String(index),
      path,
      width: thickness(0.02),
      box: null,
      strokes: loops,
      anchors: cells.map(centre),
    });
  }

  for (const [key, diagonal] of Object.entries(drawing.diagonals)) {
    const cell = face(key);
    if (!cell) continue;
    const ends = splitEnds(faceBox(cell, axes, scale, layout.gap), diagonal.direction);
    targets.push(traced({ kind: "diagonal", key }, ends, Math.max(1, diagonal.width * scale), [centre(cell)]));
  }

  for (const [key, border] of Object.entries(drawing.borders)) {
    const edge = parseSheetEdge(key, cols, rows, layout);
    if (!edge) continue;
    const { stroke, width, midpoint } = borderGeometry(edge, border, axes, scale);
    targets.push(traced({ kind: "border", key }, stroke, width, [midpoint]));
  }

  for (const { id, box } of labels) targets.push(boxed({ kind: "label", key: id }, box));
  return targets;
}

function distance(point: Point, a: Point, b: Point): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const length = dx * dx + dy * dy;
  const along = length === 0 ? 0 : ((point.x - a.x) * dx + (point.y - a.y) * dy) / length;
  const t = Math.min(1, Math.max(0, along));
  return Math.hypot(point.x - a.x - t * dx, point.y - a.y - t * dy);
}

/** How far the point is from the mark's ink: 0 on it, and infinite outside a box. */
function missBy(target: SelectionTarget, point: Point): number {
  if (target.box) return holds(target.box, point) ? 0 : Infinity;
  let nearest = Infinity;
  for (const stroke of target.strokes) {
    for (const [index, end] of stroke.entries()) {
      const start = stroke[index - 1];
      if (start) nearest = Math.min(nearest, distance(point, start, end));
    }
  }
  return Math.max(0, nearest - target.width / 2);
}

/**
 * The marks under a point, the one a click means first: labels, then borders and diagonals, region outlines, lines,
 * and last the fill of the cell. A region counts on its outline only, never inside it. A stroke counts up to
 * `HIT_SLOP` pixels outside its ink. Within a tier the mark whose ink is nearer comes first, and of marks equally
 * near, such as two under the point, the one drawn in front.
 */
export function hitsAt(targets: readonly SelectionTarget[], point: Point): Mark[] {
  const hits: { target: SelectionTarget; miss: number }[] = [];
  for (const target of targets.toReversed()) {
    const miss = missBy(target, point);
    if (miss <= HIT_SLOP) hits.push({ target, miss });
  }
  hits.sort((a, b) => TIER[a.target.kind] - TIER[b.target.kind] || a.miss - b.miss);
  return hits.map(({ target }) => markOf(target));
}

/**
 * The marks a marquee holds whole, in the order of the targets. The box may have a negative width or height, and its
 * sides count as inside. A label needs the centre of its hit box in the box; a fill or diagonal the centre of its
 * cell; a border, notched or not, the midpoint of its edge; a line both of its ends; a region the centre of every one
 * of its cells, so dragging over part of a region never picks it.
 */
export function inMarquee(targets: readonly SelectionTarget[], box: Rect): Mark[] {
  const area = normal(box);
  return targets.filter((target) => target.anchors.every((anchor) => holds(area, anchor))).map(markOf);
}

/**
 * The drawing without the given marks, or the drawing itself when it holds none of them. Parts that lose nothing keep
 * their identity. Line and region keys are indexes into the drawing passed in, so all of them are taken out in one
 * pass; the lines and regions that stay move down to close the holes, which makes every line or region mark made
 * for the old drawing stale. `lines` is left out when none stay.
 */
export function removeMarks(drawing: Drawing, marks: readonly Mark[]): Drawing {
  const gone = new Set(marks.map(markId));
  const stays = (kind: Mark["kind"], key: string): boolean => !gone.has(markId({ kind, key }));
  const record = <T>(held: Record<string, T>, kind: Mark["kind"]): Record<string, T> => {
    const kept = Object.entries(held).filter(([key]) => stays(kind, key));
    return kept.length === Object.keys(held).length ? held : Object.fromEntries(kept);
  };
  const list = <T>(held: T[], kind: Mark["kind"], keyOf: (item: T, index: number) => string): T[] => {
    const kept = held.filter((item, index) => stays(kind, keyOf(item, index)));
    return kept.length === held.length ? held : kept;
  };
  const byIndex = (_: unknown, index: number): string => String(index);

  const { lines: heldLines, ...rest } = drawing;
  const lines = heldLines && list(heldLines, "line", byIndex);
  const next: Drawing = {
    ...rest,
    fills: record(drawing.fills, "fill"),
    borders: record(drawing.borders, "border"),
    diagonals: record(drawing.diagonals, "diagonal"),
    labels: list(drawing.labels, "label", (label) => label.id),
    regions: list(drawing.regions, "region", byIndex),
  };
  if (lines && lines.length > 0) next.lines = lines;
  const same =
    lines === heldLines &&
    next.fills === drawing.fills &&
    next.borders === drawing.borders &&
    next.diagonals === drawing.diagonals &&
    next.labels === drawing.labels &&
    next.regions === drawing.regions;
  return same ? drawing : next;
}
