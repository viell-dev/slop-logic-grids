/**
 * The path of an outline whose corners turn in arcs, and the same path with the stretches left out that lie under boxes,
 * as where the total of a cage stands on its outline.
 */
import type { Point } from "../geometry/names";
import { add, cross, distance, dot, scale, subtract } from "../geometry/shape";
import { pixels } from "./units";

export const unitOf = (p: Point): Point => scale(p, 1 / Math.hypot(p[0], p[1]));

/** Twice the area a loop encloses, positive or negative by the way it goes round. */
export const areaOf = (loop: readonly Point[]): number => loop.reduce((sum, p, i) => sum + cross(p, loop[(i + 1) % loop.length]!), 0);

/**
 * A loop moved inward by a distance. The cells lie on the same side of every loop of a group, because the rims of holes
 * go the other way round, so one side serves them all: the left of the way with the outer rims going round positively.
 */
export function insetBy(loop: readonly Point[], by: number, side: number): Point[] {
  if (!by) return [...loop];
  const inward = (from: Point, to: Point): Point => {
    const [x, y] = unitOf(subtract(to, from));
    return scale([-y, x], side);
  };
  return loop.map((p, i) => {
    const before = loop[(i + loop.length - 1) % loop.length]!;
    const after = loop[(i + 1) % loop.length]!;
    const [one, two] = [inward(before, p), inward(p, after)];
    // Where the two sides meet once both have moved in.
    return add(p, scale(add(one, two), by / (1 + dot(one, two))));
  });
}

const at = ([x, y]: Point): string => `${pixels(x)} ${pixels(y)}`;

/** How a loop turns a corner: in an arc from one side to the next, around a middle, by an angle. */
interface Turn { from: Point; to: Point; radius: number; sweep: 0 | 1; middle: Point; start: number; by: number }

/** A stretch of a path between two corners or around one. */
interface Piece { from: Point; to: Point; turn: Turn | null }

/** The turns of a loop, each of up to a radius, as far as half of each side allows. */
function turnsOf(loop: readonly Point[], radius: number): Turn[] {
  return loop.map((p, i) => {
    const before = loop[(i + loop.length - 1) % loop.length]!;
    const after = loop[(i + 1) % loop.length]!;
    const [u, v] = [unitOf(subtract(p, before)), unitOf(subtract(after, p))];
    const angle = Math.acos(Math.max(-1, Math.min(1, dot(u, v))));
    // The arc touches both sides at the same distance from the corner, which a sharper turn makes longer.
    const half = Math.tan(angle / 2);
    const reach = Math.min(radius * half, distance(before, p) / 2, distance(p, after) / 2);
    const own = reach / half;
    const sweep = cross(u, v) > 0 ? 1 : 0;
    const from = subtract(p, scale(u, reach));
    const middle: Point = sweep ? [from[0] - u[1] * own, from[1] + u[0] * own] : [from[0] + u[1] * own, from[1] - u[0] * own];
    return {
      from, to: add(p, scale(v, reach)), radius: own, sweep, middle,
      start: Math.atan2(from[1] - middle[1], from[0] - middle[0]), by: sweep ? angle : -angle,
    };
  });
}

/** A closed path along a loop, each corner turned in an arc of up to a radius, as far as half of each side allows. */
export function roundedPath(loop: readonly Point[], radius: number): string {
  if (!radius) return `M${loop.map(at).join("L")}Z`;
  const turns = turnsOf(loop, radius);
  return `M${at(turns.at(-1)!.to)}${turns.map((turn) => `L${at(turn.from)}${arcTo(turn, turn.to)}`).join("")}Z`;
}

const arcTo = ({ radius, sweep }: Turn, to: Point): string => `A${pixels(radius)} ${pixels(radius)} 0 0 ${sweep} ${at(to)}`;

/** One stretch of an outline, and how long it is on the sheet. */
export interface Stretch { d: string; length: number }

/** The stretches of a loop that don't lie in boxes, or null when it lies clear of them all. A box is any convex outline. */
export function partedPaths(loop: readonly Point[], radius: number, boxes: readonly (readonly Point[])[]): Stretch[] | null {
  const pieces: Piece[] = radius
    ? turnsOf(loop, radius).flatMap((turn, i, turns) => [
      { from: turns[(i + turns.length - 1) % turns.length]!.to, to: turn.from, turn: null },
      { from: turn.from, to: turn.to, turn },
    ])
    : loop.map((from, i) => ({ from, to: loop[(i + 1) % loop.length]!, turn: null }));
  const kept = pieces.map((piece) => outside(boxes.flatMap((box) => spansIn(piece, box))));
  if (kept.every((spans) => spans.length === 1 && spans[0]![0] === 0 && spans[0]![1] === 1)) return null;
  // Stretches go on from one piece to the next while nothing is left out between them.
  const runs: { piece: Piece; span: Span }[][] = [];
  let goesOn = false;
  kept.forEach((spans, i) => {
    const piece = pieces[i]!;
    if (distance(piece.from, piece.to) < 1e-9) return;
    for (const span of spans) {
      if (goesOn && span[0] === 0) runs.at(-1)!.push({ piece, span });
      else runs.push([{ piece, span }]);
      goesOn = span[1] === 1;
    }
    if (!spans.length) goesOn = false;
  });
  // The loop is closed, so its last stretch may go on into its first.
  if (runs.length > 1 && goesOn && runs[0]![0]!.span[0] === 0) runs[0]!.unshift(...runs.pop()!);
  return runs.map((run) => ({
    d: `M${at(pointOn(run[0]!.piece, run[0]!.span[0]))}${run.map(({ piece, span }) => {
      const end = pointOn(piece, span[1]);
      return piece.turn ? arcTo(piece.turn, end) : `L${at(end)}`;
    }).join("")}`,
    length: run.reduce((sum, { piece: { from, to, turn }, span }) => sum + (span[1] - span[0]) * (turn ? turn.radius * Math.abs(turn.by) : distance(from, to)), 0),
  }));
}

/** A part of a piece, from one part of its length to another. */
type Span = readonly [from: number, to: number];

function pointOn({ from, to, turn }: Piece, part: number): Point {
  if (part === 0) return from;
  if (part === 1) return to;
  if (!turn) return add(from, scale(subtract(to, from), part));
  const angle = turn.start + turn.by * part;
  return [turn.middle[0] + turn.radius * Math.cos(angle), turn.middle[1] + turn.radius * Math.sin(angle)];
}

/** What is left of a piece between the spans that are taken out. Slivers are neither taken out nor left. */
function outside(taken: readonly Span[]): Span[] {
  const SLIVER = 1e-4;
  const left: Span[] = [];
  let from = 0;
  for (const [low, high] of taken.filter(([a, b]) => b - a > SLIVER).sort((a, b) => a[0] - b[0])) {
    if (low - from > SLIVER) left.push([from, low]);
    from = Math.max(from, high > 1 - SLIVER ? 1 : high);
  }
  if (1 - from > SLIVER) left.push([from, 1]);
  return left;
}

const signOf = (box: readonly Point[]): number =>
  Math.sign(box.reduce((sum, p, i) => sum + cross(p, box[(i + 1) % box.length]!), 0)) || 1;

/** The spans of a piece that lie in a convex box. */
function spansIn(piece: Piece, box: readonly Point[]): Span[] {
  const sign = signOf(box);
  // How far a point is inside each side of the box, negative outside it.
  const depth = (p: Point, i: number) => sign * cross(subtract(box[(i + 1) % box.length]!, box[i]!), subtract(p, box[i]!));
  if (!piece.turn) {
    let [low, high] = [0, 1];
    for (let i = 0; i < box.length; i++) {
      const [start, end] = [depth(piece.from, i), depth(piece.to, i)];
      if (start < 0 && end < 0) return [];
      if (start < 0) low = Math.max(low, start / (start - end));
      if (end < 0) high = Math.min(high, start / (start - end));
    }
    return high > low ? [[low, high]] : [];
  }
  // An arc crosses the sides of the box where its circle does, and between two crossings it lies all in or all out.
  const { middle, radius, start, by } = piece.turn;
  const crossings = box.flatMap((a, i) => {
    const b = box[(i + 1) % box.length]!;
    const [way, off] = [subtract(b, a), subtract(a, middle)];
    const [p, q, r] = [dot(way, way), dot(way, off), dot(off, off) - radius * radius];
    const root = q * q - p * r;
    if (root < 0) return [];
    return [-1, 1].flatMap((side) => {
      const along = (-q + side * Math.sqrt(root)) / p;
      if (along < 0 || along > 1) return [];
      const [x, y] = subtract(add(a, scale(way, along)), middle);
      const part = (((Math.atan2(y, x) - start) / by) % ((2 * Math.PI) / Math.abs(by)) + (2 * Math.PI) / Math.abs(by)) % ((2 * Math.PI) / Math.abs(by));
      return part > 0 && part < 1 ? [part] : [];
    });
  });
  const parts = [0, ...crossings.sort((a, b) => a - b), 1];
  return parts.slice(1).flatMap((to, i): Span[] => {
    const from = parts[i]!;
    const inside = box.every((_, side) => depth(pointOn(piece, (from + to) / 2), side) >= 0);
    return to - from > 1e-9 && inside ? [[from, to]] : [];
  });
}
