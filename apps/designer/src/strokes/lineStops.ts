/**
 * The stops of Line: the centres of cells, the corners, or the middles of sides, and with Shift all three. Two stops that
 * touch are joined, also slantwise. Where the places of one sort meet only at a point, as the cells round a corner of a
 * square do, no stop lies near that point, so that a path through it goes straight across. While Alt is held a line goes
 * on in one straight piece instead, whose far end lands on a stop only when it is close.
 */
import type { Draft } from "../document/document";
import { toField, toSheet, type Field, type Fields } from "../geometry/fields";
import type { Lattice } from "../geometry/lattice";
import { freeName, readPlace, type Cell, type Place, type Point } from "../geometry/names";
import { closest, cross, depths, distance, dot, pointOf, sidesOf, subtract } from "../geometry/shape";
import type { Decide } from "./steps";
import { traceStops } from "./stops";
import { Stroke } from "./stroke";
import { along, cellular, circleOf, remember, TOUCH, Walk, zeroOf, type Boundary, type Positions } from "./walk";

/** The sort of stop a line runs through. */
export type LineStop = "cell" | "corner" | "side";

/** How far from a point where places meet only there no stop lies, as a part of the cell's width. */
export const DIAGONAL = 0.28;

/** On an exact tie the name that sorts first wins. */
const first = (names: readonly string[]): string => names.reduce((a, b) => (b < a ? b : a));

/** Whether a place is a cell, a corner or a side, as a stop of a line. */
export function stopOf(place: Place): LineStop | null {
  const kind = readPlace(place)?.kind;
  return kind === "cell" || kind === "corner" || kind === "side" ? kind : null;
}

/**
 * The stops of one sort, told cell by cell. In a gap the pointer counts as on the line, at the same point along it, so a
 * cell takes nothing there.
 */
export function lineStops(lattice: Lattice, sort: LineStop): Positions {
  const shape = cellular(lattice);
  const named = remember((cell) => ({ corners: lattice.corners(cell), sides: sidesOf(lattice, cell) }));
  const shareSide = (a: Cell, b: Cell) => sidesOf(lattice, a).some((side) => lattice.beside(side).includes(b));
  // The corners where two of the places round them touch there only: cells that share no side, or sides of no one cell.
  const lonely = remember((cell) => named(cell).corners.map((corner) => {
    if (sort === "cell") return lattice.cells(corner).some((other) => other !== cell && lattice.corners(other).length > 0 && !shareSide(cell, other));
    if (sort === "corner") return false;
    const sides = lattice.cells(corner).flatMap((other) => sidesOf(lattice, other)).filter((side) => lattice.ends(side).includes(corner));
    return sides.some((one) => sides.some((two) => one !== two && !lattice.beside(one).some((cell) => lattice.beside(two).includes(cell))));
  }));
  // Corners or sides across from each other meet only in the centre of a cell with more than three of them.
  const centred = (cell: Cell) => sort !== "cell" && named(cell).corners.length > 3;

  const boundaries = remember((cell): Boundary[] => {
    const { outline, centre, width } = shape(cell);
    const radius = DIAGONAL * width;
    const all: Boundary[] = [];
    const depth = (i: number) => (p: Point) => depths(outline, p)[i]!;
    outline.forEach((a, i) => {
      if (lonely(cell)[i]) all.push(circleOf(a, radius));
      if (sort === "cell") return;
      const b = outline[(i + 1) % outline.length]!;
      const along = subtract(b, a);
      // Beyond a side the nearest point of the rim moves along it, and reaches the corners' room where it does on it.
      const share = radius / distance(a, b);
      for (const t of [0, share, 1 - share, 1]) all.push(zeroOf((p) => dot(subtract(p, a), along) / dot(along, along) - t));
      for (let j = i + 1; j < outline.length; j++) {
        const c = outline[j]!;
        all.push(sort === "corner" ? zeroOf((p) => distance(p, a) ** 2 - distance(p, c) ** 2) : zeroOf((p) => depth(i)(p) - depth(j)(p)));
      }
    });
    if (centred(cell)) all.push(circleOf(centre, radius));
    return all;
  });

  return {
    boundaries,
    at(cell, p) {
      const { outline, centre, width } = shape(cell);
      const { corners, sides } = named(cell);
      const radius = DIAGONAL * width;
      const inGap = Math.min(...depths(outline, p)) < 0;
      if (sort === "cell" && inGap) return null;
      const on = closest(outline, p);
      if (outline.some((corner, i) => lonely(cell)[i] && distance(on, corner) < radius)) return null;
      if (centred(cell) && !inGap && distance(p, centre) < radius) return null;
      if (sort === "cell") return cell;
      if (sort === "corner") {
        const away = outline.map((corner) => distance(on, corner));
        const least = Math.min(...away);
        return first(corners.filter((_, i) => away[i]! <= least + TOUCH));
      }
      const deep = depths(outline, on);
      const least = Math.min(...deep);
      return first(sides.filter((_, i) => deep[i]! <= least + TOUCH));
    },
  };
}

/** The cells that hold a stop: a cell itself, the cells round a corner, the two beside a side. */
function holders(lattice: Lattice, stop: Place): Cell[] {
  const sort = stopOf(stop);
  const cells = sort === "cell" ? [stop] : sort === "corner" ? lattice.cells(stop) : sort === "side" ? lattice.beside(stop) : [];
  return cells.filter((cell) => lattice.corners(cell).length > 0);
}

/**
 * Whether two stops that follow each other are joined: cells that touch, also at a corner only, and otherwise stops of
 * one cell, or sides that meet at a corner.
 */
export function linked(lattice: Lattice, a: Place, b: Place): boolean {
  if (a === b) return false;
  const [one, two] = [stopOf(a), stopOf(b)];
  if (one === "cell" && two === "cell") return lattice.corners(a).some((corner) => lattice.corners(b).includes(corner));
  if (one === "side" && two === "side" && lattice.ends(a).some((corner) => lattice.ends(b).includes(corner))) return true;
  const cells = holders(lattice, b);
  return holders(lattice, a).some((cell) => cells.includes(cell));
}

/** The stops joined to one, of its own sort, or with Shift of every sort, for the keyboard's cursor. */
export function stopsBeside(lattice: Lattice, stop: Place, fine: boolean): Place[] {
  const cells = holders(lattice, stop);
  const near = [...new Set(cells.flatMap((cell) => [...lattice.corners(cell).flatMap((corner) => lattice.cells(corner)), cell]))]
    .filter((cell) => lattice.corners(cell).length > 0);
  const all = new Set<Place>([
    ...near,
    ...near.flatMap((cell) => lattice.corners(cell)),
    ...near.flatMap((cell) => sidesOf(lattice, cell)),
  ]);
  return [...all].filter((other) => (fine || stopOf(other) === stopOf(stop)) && linked(lattice, stop, other)).sort();
}

/** Where a stop lies. In a gap that is the middle between its edges. */
export const linePoint = (lattice: Lattice, stop: Place): Point => pointOf(lattice, stop);

/**
 * A drag of Line. It traces from stop to stop: each stop that the pointer reaches from one it is joined to draws the
 * stretch between them. With Shift the stops of a border trace with Shift count, of every sort, so one line can run
 * through cells, corners and middles. While Alt is held, from the moment it is pressed, the line goes on in one straight
 * piece from the last stop reached, or from the press, to where the pointer is. Letting go of Alt keeps the piece, and
 * the trace goes on from its end, also from a free one. The stretches of a piece are steps of the drag as traced ones
 * are, so backing up takes them back too, and the first stretch of the drag decides for all of it.
 */
export class LineStroke extends Stroke {
  /** While Alt is held: how many steps came before the piece, where it starts, and where it ends now. */
  private straight: { count: number; from: Place; to: Place } | null = null;
  private readonly endOf: (p: Point) => Place;

  constructor(
    draft: Draft,
    private readonly fields: Fields,
    field: Field,
    press: Point,
    sort: LineStop,
    keys: { shift: boolean; alt: boolean },
    private readonly draw: (from: Place, to: Place, decide: Decide) => void,
  ) {
    const { lattice } = field;
    const near = lattice.cellAt(press) ?? undefined;
    const walks = { plain: new Walk(lattice, lineStops(lattice, sort), near), fine: new Walk(lattice, traceStops(lattice, true), near) };
    super(draft, walks, press, keys.shift, (steps, stop) => {
      steps.arrive(stop, (from) => {
        // After a piece that ended on a free point the trace goes on from there, in a straight stretch.
        if (from !== undefined && (readPlace(from)?.kind === "free" || linked(lattice, from, stop))) draw(from, stop, steps.decide);
      });
    });
    this.endOf = (p) => endAt(fields, toSheet(field, p), field);
    if (keys.alt) this.straighten();
  }

  override move(to: Point, shift = false, alt?: boolean): void {
    if (alt && !this.straight) this.straighten();
    // Letting go of Alt keeps the piece, and the trace goes on from where the pointer was then.
    if (alt === false) this.straight = null;
    if (!this.straight) return super.move(to, shift);
    this.at = to;
    const end = this.endOf(to);
    if (end === this.straight.to) return;
    const { count, from } = this.straight;
    this.straight.to = end;
    // The piece is taken back and drawn anew, stretch by stretch through the stops it runs exactly through.
    this.steps.backTo(count);
    if (end === from) return;
    const stops = [from, ...stopsBetween(this.fields, from, end), end];
    for (let i = 1; i < stops.length; i++) this.steps.add(stops[i]!, () => this.draw(stops[i - 1]!, stops[i]!, this.steps.decide));
  }

  /** Alt is pressed: a piece starts from the last stop reached, or from the press where nothing was reached yet. */
  private straighten(): void {
    if (this.steps.last === undefined) this.steps.add(this.endOf(this.at), () => {});
    const from = this.steps.last!;
    this.straight = { count: this.steps.count, from, to: from };
  }
}

/** How near a stop of a grid an end of a straight piece lands on it, as a part of the cell's width. */
export const ON_STOP = 0.15;
/** How far from a straight piece a stop may lie and still be exactly on it, in cells. */
const EXACT = 1e-6;

/**
 * Where an end of a straight piece lands, for a point on the sheet: the centre, corner or middle of a side nearest to it
 * on the grid there, when that is within reach and belongs to a printed cell, and otherwise the point itself, free.
 */
export function endAt(fields: Fields, at: Point, last: Field): Place {
  const field = fields.at(at, last);
  return (field && stopNear(field, toField(field, at))) ?? freeName(at);
}

/** Whether a stop belongs to a printed cell of its grid. */
const printed = ({ lattice, cells }: Pick<Field, "lattice" | "cells">, stop: Place): boolean => holders(lattice, stop).some((cell) => cells.has(cell));

/** The stop of a grid nearest to one of its points, of any sort, within reach and on a printed cell. */
function stopNear({ lattice, cells }: Field, p: Point): Place | null {
  const cell = lattice.nearest(p);
  if (!cell) return null;
  const reach = ON_STOP * cellular(lattice)(cell).width;
  const near = [cell, ...lattice.corners(cell), ...sidesOf(lattice, cell)]
    .filter((stop) => printed({ lattice, cells }, stop))
    .map((stop) => ({ stop, away: distance(pointOf(lattice, stop), p) }))
    .filter(({ away }) => away <= reach);
  return near.sort((a, b) => a.away - b.away || (a.stop < b.stop ? -1 : 1))[0]?.stop ?? null;
}

/** Where an end of a straight piece lies on the sheet: a free point where it is, a stop where its grid has it. */
function endPoint(fields: Fields, end: Place): Point {
  const read = readPlace(end);
  if (read?.kind === "free") return read.at;
  const field = fields.of(end)!;
  return toSheet(field, pointOf(field.lattice, end));
}

/**
 * The stops that a straight piece runs exactly through between its ends, in order: on the printed cells of the grids of
 * its ends, and of the sorts its ends land on, so that it is the same line as one traced through them.
 */
export function stopsBetween(fields: Fields, a: Place, b: Place): Place[] {
  const sorts = new Set([stopOf(a), stopOf(b)].filter((sort) => sort !== null));
  const grids = new Set([fields.of(a), fields.of(b)].filter((field) => field !== undefined));
  const found = new Map<Place, number>();
  for (const field of grids) {
    const { lattice } = field;
    const [from, to] = [toField(field, endPoint(fields, a)), toField(field, endPoint(fields, b))];
    const length = distance(from, to);
    if (length < EXACT) continue;
    // Every stop on the piece belongs to a cell that it passes.
    const walk = new Walk(lattice, lineStops(lattice, "cell"), lattice.cellAt(from) ?? undefined);
    for (const cell of walk.passed(from, to)) {
      for (const stop of [cell, ...lattice.corners(cell), ...sidesOf(lattice, cell)]) {
        const sort = stopOf(stop);
        if (sort === null || !sorts.has(sort) || found.has(stop) || stop === a || stop === b || !printed(field, stop)) continue;
        const p = pointOf(lattice, stop);
        const t = along(from, to, p);
        if (t > 0 && t < 1 && Math.abs(cross(subtract(to, from), subtract(p, from))) / length < EXACT) found.set(stop, t);
      }
    }
  }
  return [...found].sort((x, y) => x[1] - y[1]).map(([stop]) => stop);
}
