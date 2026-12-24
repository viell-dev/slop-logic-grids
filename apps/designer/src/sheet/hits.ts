/**
 * Which marks lie at a point of the sheet, and which ones in a box, by arithmetic like everything the tools do. What lies on
 * top at a point comes first, in the order in which the sheet draws.
 */
import { kindOf, keyOf, type AreaMark, type Key, type LineMark, type Mark } from "../document/design";
import type { DesignDocument, Drawing } from "../document/document";
import { compareKeys } from "../document/writeFile";
import { toField, toSheet, type Field, type Fields } from "../geometry/fields";
import { halfName, partName, readPlace, spokeName, spotName, type Cell, type Place, type Point } from "../geometry/names";
import { around, pointOf, sidesOf, slicesOf } from "../geometry/shape";
import { awayFrom, bodiesOf } from "./bodies";
import { heightOf } from "./layers";
import { linePoints, onSheet, placeOfMark } from "./markShapes";
import { sceneOf, type Scene } from "./scene";

/** The marks at a point: those under it, and all that are in its cell, each the top one first. */
export interface Hits {
  cell: Cell | null;
  /** What a click there can take. */
  under: Key[];
  /** What the cell holds besides, with what is under the point. Marks on its sides and corners count only under it. */
  here: Key[];
}

/** The marks on a cell itself and on its spots, parts and spokes. */
function inCell(document: DesignDocument, drawing: Drawing, { lattice }: Field, cell: Cell): Key[] {
  const marks = document.marks(drawing);
  const count = slicesOf(lattice, cell);
  const places: Place[] = [cell];
  const keys: Key[] = [];
  for (let i = 0; i < count; i++) {
    places.push(spotName(cell, i));
    keys.push(keyOf("border", spokeName(cell, i)));
    for (let length = 1; length < count; length++) places.push(partName(cell, i, (i + length - 1) % count));
  }
  keys.push(...places.map((place) => keyOf("fill", place)));
  return [...keys.filter((key) => marks.has(key)), ...standingOn(document, drawing, places)];
}

/** The texts and symbols on some places. */
const standingOn = (document: DesignDocument, drawing: Drawing, places: readonly Place[]): Key[] =>
  places.flatMap((place) => [...document.at(drawing, "text", place), ...document.at(drawing, "symbol", place)]);

/** The marks near a cell that can reach into it: those on the cells around it, and on the sides and corners of them all. */
function nearCell(document: DesignDocument, drawing: Drawing, { lattice }: Field, cell: Cell): Key[] {
  const cells = around(lattice, cell);
  const sides = [...new Set(cells.flatMap((one) => sidesOf(lattice, one)))];
  const borders = sides.flatMap((side) => [side, halfName(side, 0), halfName(side, 1)]).map((place) => keyOf("border", place));
  const corners = new Set(cells.flatMap((one) => lattice.corners(one)));
  const marks = document.marks(drawing);
  return [...borders.filter((key) => marks.has(key)), ...standingOn(document, drawing, [...cells.filter((one) => one !== cell), ...sides, ...corners])];
}

/** The marks that can reach to a point, and those that its cell holds. They are the same for all points of a cell. */
export function nearby(document: DesignDocument, scene: Scene, drawing: Drawing, at: Point): { cell: Cell | null; near: Set<Key>; here: Set<Key> } {
  const marks = document.marks(drawing);
  const [own] = scene.fields.printedAt(at);
  const cell = own ? own.lattice.cellAt(toField(own, at)) : null;
  const near = new Set<Key>();
  const here = new Set<Key>();
  /** The cells that the point is in or next to. An area lies within its cells, so that one without any of them is not near. */
  const cells = new Set<Cell>();
  for (const field of scene.fields.list) {
    const nearest = field.lattice.nearest(toField(field, at));
    if (nearest === null) continue;
    for (const one of around(field.lattice, nearest)) cells.add(one);
    for (const key of inCell(document, drawing, field, nearest)) {
      near.add(key);
      if (nearest === cell) here.add(key);
    }
    for (const key of nearCell(document, drawing, field, nearest)) near.add(key);
  }
  // A text that runs on from its cell can reach any other one.
  for (const [key, mark] of marks) if ("text" in mark && mark.look.runsOn) near.add(key);
  for (const key of document.anywhere(drawing)) {
    const mark = marks.get(key)!;
    if (!("cells" in mark) || mark.cells.some((one) => cells.has(one))) near.add(key);
    if (cell !== null && holds(mark, cell)) here.add(key);
  }
  return { cell, near, here };
}

interface Hit { key: Key; height: number; away: number }

const fromTop = (a: Hit, b: Hit): number => b.height - a.height || a.away - b.away || compareKeys(b.key, a.key);

/** Those of some marks that lie under a point, each with the part of it that lies highest there, the top one first. */
function hitsAmong(marks: ReadonlyMap<Key, Mark>, near: Iterable<Key>, scene: Scene, drawing: Drawing, at: Point, reach: number): Hit[] {
  return [...near].flatMap((key) => {
    const bodies = bodiesOf(scene, drawing, key, marks.get(key)!);
    const hits = bodies.map((body) => ({ key, height: heightOf(body.layer), away: awayFrom(body, at) })).filter(({ away }) => away <= reach);
    return hits.length ? [hits.reduce((best, hit) => (hit.height > best.height || (hit.height === best.height && hit.away < best.away) ? hit : best))] : [];
  }).sort(fromTop);
}

/** The mark on top at a point of the sheet where several drawings show, with the drawing it belongs to. */
export function topAt(document: DesignDocument, drawings: readonly Drawing[], at: Point, reach: number): { drawing: Drawing; key: Key } | null {
  const found = drawings.flatMap((drawing) => {
    const scene = sceneOf(document, [drawing]);
    const [top] = hitsAmong(document.marks(drawing), nearby(document, scene, drawing, at).near, scene, drawing, at, reach);
    return top ? [{ ...top, drawing }] : [];
  });
  return found.sort(fromTop)[0] ?? null;
}

/**
 * The marks at a point of the sheet. `reach` is how near the pointer has to come to something thin, also on the sheet.
 */
export function marksAt(document: DesignDocument, scene: Scene, drawing: Drawing, at: Point, reach: number): Hits {
  const marks = document.marks(drawing);
  const { cell, near, here } = nearby(document, scene, drawing, at);
  const under = hitsAmong(marks, near, scene, drawing, at, reach).map(({ key }) => key);
  const heights = new Map([...new Set([...under, ...here])].flatMap((key) => {
    const [body] = bodiesOf(scene, drawing, key, marks.get(key)!);
    return body ? [[key, heightOf(body.layer)]] : [];
  }) as [Key, number][]);
  return { cell, under, here: [...heights].sort(([a, i], [b, k]) => k - i || compareKeys(b, a)).map(([key]) => key) };
}

/** Whether a line passes a cell, or an area has it. */
const holds = (mark: Mark, cell: Cell): boolean =>
  ("runs" in mark && mark.runs.some((run) => run.some((stop) => cellIn(stop) === cell))) || ("cells" in mark && mark.cells.includes(cell));
const cellIn = (place: Place): Cell | null => {
  const read = readPlace(place);
  return read && "cell" in read ? read.cell : null;
};

/** The marks in a box on the sheet: those whose middle lies in it, and lines and areas with all their stops and cells in it. */
export function marksIn(fields: Fields, marks: ReadonlyMap<Key, Mark>, a: Point, b: Point): Key[] {
  const [left, right, top, bottom] = [Math.min(a[0], b[0]), Math.max(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[1], b[1])];
  const inside = ([x, y]: Point) => x >= left && x <= right && y >= top && y <= bottom;
  const keys: Key[] = [];
  for (const [key, mark] of marks) {
    const points = middlesOf(fields, key, mark);
    if (points.length && points.every(inside)) keys.push(key);
  }
  return keys.sort(compareKeys);
}

/** The points of the sheet that tell where a mark is. */
function middlesOf(fields: Fields, key: Key, mark: Mark): Point[] {
  if (kindOf(key) === "line") return linePoints(fields, mark as LineMark)?.flat() ?? [];
  const places = kindOf(key) === "area" ? (mark as AreaMark).cells : [placeOfMark(key, mark)];
  return places.flatMap((place): Point[] => {
    const read = readPlace(place);
    if (read?.kind === "free") return [read.at];
    const field = fields.of(place);
    return field && onSheet(field, place) ? [toSheet(field, pointOf(field.lattice, place))] : [];
  });
}
