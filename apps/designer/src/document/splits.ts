/**
 * A two-colour paint is split from a corner to the opposite one, or on a triangle from a corner to the middle of the
 * side across. A mark stores `from`, the spoke where the half of the first colour starts. A tool keeps instead the way
 * that half faces, in degrees clockwise from up, and each cell takes the split that faces most nearly that way. So a
 * picture keeps its direction across cells that point different ways, as the triangles of a row do.
 */
import type { Paint } from "./design";
import type { Point } from "../geometry/names";
import { mean, middleOfSlices, slicesFrom, subtract } from "../geometry/shape";

/** A cell of a square grid, corners first from the top left and clockwise as the grid lists them. */
export const SQUARE: readonly Point[] = [[0, 0], [1, 0], [1, 1], [0, 1]];

/** Whether a paint is two colours. */
export const isSplit = (paint: Paint | undefined): paint is Extract<Paint, { split: unknown }> => typeof paint === "object" && "split" in paint;

/** The way that R first sets: the first colour to the upper right, where a split from the first corner puts it. */
export const FACING = 45;

/** The spokes where a split may start: the corners, and on triangles the middles of sides as well. */
const startsOf = (outline: readonly Point[]): number[] =>
  Array.from({ length: 2 * outline.length }, (_, spoke) => spoke).filter((spoke) => outline.length === 3 || spoke % 2 === 0);

/** The way the half of the first colour faces from the centre when the split starts at a spoke. */
export function facingOf(outline: readonly Point[], from: number): number {
  const count = 2 * outline.length;
  const half = slicesFrom(from, (from + outline.length - 1) % count, count);
  const [x, y] = subtract(middleOfSlices(outline, half), mean(outline));
  const degrees = (Math.atan2(x, -y) * 180) / Math.PI;
  return (Math.round(degrees * 1e4) / 1e4 + 360) % 360;
}

/** How far apart two ways are, either way round. */
const apart = (a: number, b: number): number => Math.abs((((a - b) % 360) + 540) % 360 - 180);

/** The spoke where the split starts whose first half faces most nearly that way. */
export function splitFrom(outline: readonly Point[], facing: number): number {
  const starts = startsOf(outline);
  return starts.reduce((best, spoke) => (apart(facingOf(outline, spoke), facing) < apart(facingOf(outline, best), facing) - 1e-6 ? spoke : best), starts[0]!);
}

/** The way after one press of R: the next split of the cell clockwise, or back with Shift. */
export function turnedFacing(outline: readonly Point[], facing: number, back: boolean): number {
  const ways = startsOf(outline).map((spoke) => facingOf(outline, spoke)).sort((a, b) => a - b);
  const now = facingOf(outline, splitFrom(outline, facing));
  const at = ways.findIndex((way) => apart(way, now) < 1e-6);
  return ways[(at + (back ? ways.length - 1 : 1)) % ways.length]!;
}

/**
 * A paint as a mark on this cell stores it, with `from` for two colours, made anew so that the mark shares nothing with
 * the settings. A tile with its colours swapped and turned half way round is the same tile, so the ink that sorts first
 * comes first. Two halves of one colour are that colour.
 */
export function paintOn(paint: Paint, outline: readonly Point[], facing: number): { paint: Paint; from?: number } {
  if (typeof paint === "string") return { paint };
  if (!("split" in paint)) return { paint: { pattern: paint.pattern, ink: paint.ink } };
  const [first, second] = paint.split;
  if (first === second) return { paint: first };
  const from = splitFrom(outline, facing);
  if (first < second) return { paint: { split: [first, second] }, ...(from ? { from } : {}) };
  const turned = (from + outline.length) % (2 * outline.length);
  return { paint: { split: [second, first] }, ...(turned ? { from: turned } : {}) };
}
