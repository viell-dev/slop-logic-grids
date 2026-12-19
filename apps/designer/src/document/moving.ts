/**
 * Where marks are after a step. A step goes from one cell to another, and every place takes it the way its grid says, so
 * it can be one that a place cannot take: an upright triangle never becomes a hanging one. Then another step is taken that
 * works for all the marks.
 */
import { toField, toSheet, type Field, type Fields } from "../geometry/fields";
import type { Lattice } from "../geometry/lattice";
import { freeName, halfName, onCell, readPlace, withinLimit, type Cell, type Place, type Point, type Side } from "../geometry/names";
import { add, around, centreOf, distance, dot, pointOf, subtract } from "../geometry/shape";
import { keyOf, kindOf, placeOf, type Key, type LineMark, type Mark, type SymbolMark, type TextMark } from "./design";
import type { Placed } from "./placed";
import { compareKeys } from "./writeFile";

/** How far the step that another grid takes may be from the one that was asked for, in its cells. */
const NEAR = 0.25;

/** A place of a grid, moved as one cell moves to another of that grid. */
function shifted(lattice: Lattice, place: Place, from: Cell, to: Cell): Place | null {
  const read = readPlace(place);
  if (!read || read.kind === "free") return null;
  if (read.kind === "cell" || read.kind === "side" || read.kind === "corner") return lattice.shift(place, from, to);
  if (read.kind === "half") {
    const side = lattice.shift(read.side, from, to);
    if (!side) return null;
    // The half that reaches the same way. A corner can have several names, so they do not tell.
    const way = (of: Side, end: 0 | 1) => subtract(pointOf(lattice, lattice.ends(of)[end]), pointOf(lattice, of));
    return halfName(side, dot(way(read.side, read.end), way(side, 1)) > 0 ? 1 : 0);
  }
  const cell = lattice.shift(read.cell, from, to);
  return cell && onCell(place, cell);
}

const centreOn = (field: Field, cell: Cell): Point => toSheet(field, centreOf(field.lattice, cell));

/** The places that a mark is on: one for most, the stops of a line and the cells of an area. */
export function placesOf({ key, mark }: Placed): Place[] {
  if ("runs" in mark) return mark.runs.flat();
  if ("cells" in mark) return mark.cells;
  return ["at" in mark && mark.at ? mark.at : placeOf(key)];
}

/** A mark with each of its places replaced, or null when one of them has nowhere to go. */
function placedAnew({ key, mark }: Placed, anew: (place: Place) => Place | null): Placed | null {
  const places = new Map<Place, Place>();
  for (const place of new Set(placesOf({ key, mark }))) {
    const next = anew(place);
    if (next === null || !withinLimit(next)) return null;
    places.set(place, next);
  }
  const of = (place: Place) => places.get(place)!;
  if ("runs" in mark) return { key, mark: { ...mark, runs: mark.runs.map((run) => run.map(of)) } };
  if ("cells" in mark) return { key, mark: { ...mark, cells: mark.cells.map(of).sort(compareKeys) } };
  if ("at" in mark && mark.at) return { key, mark: { ...mark, at: of(mark.at) } };
  return { key: keyOf(kindOf(key), of(placeOf(key))), mark };
}

/** The cell that a place is in, or null for one between cells. */
const cellIn = (place: Place): Cell | null => {
  const read = readPlace(place);
  return read && "cell" in read ? read.cell : null;
};

/**
 * What a step does with a place. Within a grid its lattice knows. To another grid of the same kind the names go along,
 * and what lies in one cell alone goes to any cell with as many corners, as a clue to a slot of another clue block. Marks
 * on other grids, and free ones, go as far on the sheet, so that a selection stays together.
 */
function stepOf(fields: Fields, marks: readonly Placed[], from: Cell, to: Cell): (place: Place) => Place | null {
  const [own, target] = [fields.of(from)!, fields.of(to)!];
  const by = subtract(centreOn(target, to), centreOn(own, from));
  const inOne = target !== own && marks.every((one) => placesOf(one).every((place) => cellIn(place) === from))
    && own.lattice.corners(from).length === target.lattice.corners(to).length;
  const renamed = (place: Place) => target.id + place.slice(own.id.length);
  const alike = !own.block && !target.block && own.grid.kind === target.grid.kind;
  /** The step that each other grid takes, which is the one nearest to this one from the first place of it that is met. */
  const others = new Map<Field, [from: Cell, to: Cell] | null>();
  const along = (field: Field, place: Place): Place | null => {
    if (!others.has(field)) others.set(field, sameStep(field, place, by));
    const step = others.get(field);
    return step ? shifted(field.lattice, place, ...step) : null;
  };
  return (place) => {
    const read = readPlace(place);
    if (read?.kind === "free") return freeName(add(read.at, by));
    const field = fields.of(place);
    if (!field) return null;
    // The rim between a grid and its clues belongs to both, under the name that the grid gives it.
    const onRim = field !== own && target === own && own.clues ? shifted(own.lattice, place, from, to) : null;
    if (field !== own) return onRim ?? (target === own ? along(field, place) : null);
    if (target === own) return shifted(own.lattice, place, from, to);
    if (inOne) return onCell(place, to);
    return alike ? shifted(target.lattice, renamed(place), renamed(from), to) : null;
  };
}

/** The step of a grid that goes as far on the sheet, from a cell at one of its places. Null when it has none. */
function sameStep(field: Field, place: Place, by: Point): [Cell, Cell] | null {
  const { lattice } = field;
  const from = cellIn(place) ?? lattice.nearest(pointOf(lattice, place));
  if (!from || !lattice.corners(from).length) return null;
  const at = toField(field, add(centreOn(field, from), by));
  const to = lattice.nearest(at);
  return to && distance(centreOf(lattice, to), at) <= NEAR ? [from, to] : null;
}

/** Marks after a step, or null when one of them cannot take it. */
export function stepped(fields: Fields, marks: readonly Placed[], from: Cell, to: Cell): Placed[] | null {
  if (from === to) return [...marks];
  const anew = stepOf(fields, marks, from, to);
  const moved: Placed[] = [];
  for (const one of marks) {
    const next = placedAnew(one, anew);
    if (!next) return null;
    moved.push(next);
  }
  return moved;
}

/**
 * Marks moved so that a cell goes as near to a point of the sheet as a step takes it that works for all of them. Over
 * another grid they go there when they can, and otherwise they stay on their own.
 */
export function movedTo(fields: Fields, marks: readonly Placed[], from: Cell, at: Point): { to: Cell; marks: Placed[] } {
  const own = fields.of(from)!;
  const there = fields.at(at, own);
  for (const field of new Set([there ?? own, own])) {
    const p = toField(field, at);
    const near = nearby(field, p).map((cell) => ({ cell, away: distance(centreOf(field.lattice, cell), p) })).sort((a, b) => a.away - b.away);
    for (const { cell, away } of near) {
      if (field !== own && away > 1) break;
      const moved = stepped(fields, marks, from, cell);
      if (moved) return { to: cell, marks: moved };
    }
  }
  return { to: from, marks: [...marks] };
}

/** The cells that a step to a point can go to: those around it, or every slot of a clue block, which ends somewhere. */
function nearby({ lattice, block, cells }: Field, p: Point): Cell[] {
  if (block) return [...cells];
  const cell = lattice.nearest(p);
  return cell ? [...new Set(around(lattice, cell).flatMap((one) => around(lattice, one)))] : [];
}

/** Whether a mark can stand off the grid. Paint, borders and areas are made of cells and sides, and a clue without a number is paint. */
const canBeFree = ({ key, mark }: Placed): boolean =>
  kindOf(key) === "line" || kindOf(key) === "symbol" || (kindOf(key) === "text" && (mark as TextMark).text !== "");
const isFree = (place: Place): boolean => readPlace(place)?.kind === "free";

/** Whether nothing of these marks is on a grid, so that they have no steps to take. */
export const allFree = (marks: readonly Placed[]): boolean => marks.every((one) => placesOf(one).every(isFree));

/**
 * Marks moved without snapping, which takes them off the grid, or null when one of them has to stay on it. They keep the
 * size that they have on the sheet. `numbered` gives the number that a mark gets with which it stood on a place before.
 */
export function slid(fields: Fields, marks: readonly Placed[], by: Point, numbered: (key: Key) => number): Placed[] | null {
  if (!marks.every(canBeFree)) return null;
  return marks.map(({ key, mark }) => {
    const off = (place: Place): Place => {
      const read = readPlace(place);
      const field = fields.of(place);
      const at: Point = read?.kind === "free" ? read.at : toSheet(field!, pointOf(field!.lattice, place));
      return freeName(add(at, by));
    };
    const first = placesOf({ key, mark })[0]!;
    const unit = isFree(first) ? 1 : fields.of(first)!.unit;
    if ("runs" in mark) return { key, mark: { ...mark, look: { ...mark.look, width: mark.look.width * unit }, runs: mark.runs.map((run) => run.map(off)) } satisfies LineMark };
    const { look } = mark as TextMark | SymbolMark;
    const freed = { ...mark, look: { ...look, size: look.size * unit }, at: off(first) } as Mark;
    return { key: isFree(first) ? key : `${kindOf(key)}|#${numbered(key)}`, mark: freed };
  });
}

/** The cell that a step of some marks counts from: in the grid of one of them, the one nearest to a point of the sheet. */
export function stepsFrom(fields: Fields, marks: readonly Placed[], at?: Point): Cell | null {
  const place = marks.flatMap(placesOf).find((one) => fields.of(one));
  const field = place === undefined ? undefined : fields.of(place);
  if (!field) return null;
  return (at && field.lattice.nearest(toField(field, at))) ?? cellIn(place!) ?? field.lattice.nearest(pointOf(field.lattice, place!));
}

/** The next slot or the next stack of a clue block that way. The stacks beside it can begin further in or out, so distances do not tell. */
function besideStack({ lattice, block }: Field, from: Cell, way: Point): Cell[] {
  if (!block) return [];
  const [best] = lattice.axes.map((axis) => ({ axis, along: dot(lattice.heading(axis), way) })).sort((a, b) => Math.abs(b.along) - Math.abs(a.along));
  const next = lattice.step(from, best!.axis, best!.along > 0 ? 1 : -1);
  return next ? [next.cell] : [];
}

/**
 * Marks one step that way, or null where none works for all of them. Of two cells that lie equally so, it is the one
 * clockwise of the way, so that the opposite way leads back.
 */
export function nudged(fields: Fields, marks: readonly Placed[], way: Point): Placed[] | null {
  const from = stepsFrom(fields, marks);
  if (from === null) return null;
  const field = fields.of(from)!;
  const centre = centreOf(field.lattice, from);
  const ahead = nearby(field, centre).flatMap((cell) => {
    const to = subtract(centreOf(field.lattice, cell), centre);
    const away = Math.hypot(...to);
    return cell !== from && dot(to, way) > 0.7 * away ? [{ cell, away, beside: dot(to, [-way[1], way[0]]) }] : [];
  });
  ahead.sort((a, b) => (Math.abs(a.away - b.away) > 1e-6 ? a.away - b.away : b.beside - a.beside));
  for (const cell of [...besideStack(field, from, way), ...ahead.map((one) => one.cell)]) {
    const moved = stepped(fields, marks, from, cell);
    if (moved) return moved;
  }
  return null;
}
