import { keyOf, kindOf, placeOf, type BorderMark, type FillMark, type Ink, type Key, type Mark, type SymbolMark } from "../document/design";
import type { DesignDocument, Drawing } from "../document/document";
import { fillsOn, slicesAt, type Edit } from "../document/fills";
import { SHEET } from "../document/inks";
import { cutsIn, piecesOf } from "../document/pieces";
import { allOn, sharing } from "../document/together";
import { shapeKind } from "../document/symbols";
import type { Field, Fields } from "../geometry/fields";
import { halfName, readPlace, type Cell, type Corner, type Place, type Point, type Side } from "../geometry/names";
import { distance, dot, pointOf, scale, sidesOf, slicesFrom, slicesOf, subtract } from "../geometry/shape";
import { inkOn, seen } from "./contrast";
import { opensAll, paperOf, printedLine, type Stretch } from "./gridShapes";
import { inkAt } from "./paintShapes";
import { isRound, layRow, ROOM, type RowMark } from "./textShapes";

/** The marks of a drawing, as the sheet reads them. */
export type Marks = Pick<ReadonlyMap<Key, Mark>, "get" | "has">;

/** What is on the sheet, for marks that depend on others: the grids, and the drawings that show from the bottom up. */
export interface Scene {
  /** In Play, answers on sides and corners take their place beside the printed symbols there. */
  readonly sharedRows?: boolean;
  readonly fields: Fields;
  readonly shown: readonly Drawing[];
  readonly drawings: readonly Marks[];
  /** The symbols and then the texts on a place, each in their order. */
  row(drawing: Drawing, place: Place): Key[];
}

export const sceneOf = (document: DesignDocument, shown: readonly Drawing[] = ["start"], sharedRows = false): Scene => ({
  sharedRows,
  get fields() { return document.fields; },
  shown,
  drawings: shown.map((drawing) => document.marks(drawing)),
  row: (drawing, place) => allOn(document, drawing, place),
});

/** The marks of one drawing of a scene. */
export const marksOf = (scene: Scene, drawing: Drawing): Marks | undefined => scene.drawings[scene.shown.indexOf(drawing)];

/** Symbols before texts, and each in the order of their numbers. */
const KINDS_IN_ROW: readonly string[] = ["symbol", "text"];
const numberIn = (key: Key): number => (key.includes("~") ? Number(key.slice(key.lastIndexOf("~") + 1)) : 0);
export const rowOrder = (a: Key, b: Key): number =>
  KINDS_IN_ROW.indexOf(kindOf(a)) - KINDS_IN_ROW.indexOf(kindOf(b)) || numberIn(a) - numberIn(b);

/** The scene as it would be after some edits of one of its drawings, which a faint preview shows. */
export function sceneAfter(scene: Scene, drawing: Drawing, edits: readonly Edit[]): Scene {
  const changed = new Map(edits.map(({ key, value }) => [key, value]));
  const own = marksOf(scene, drawing);
  const marks: Marks = {
    get: (key) => (changed.has(key) ? changed.get(key) : own?.get(key)),
    has: (key) => (changed.has(key) ? changed.get(key) !== undefined : own?.has(key) ?? false),
  };
  return {
    fields: scene.fields,
    shown: scene.shown,
    drawings: scene.shown.map((one) => (one === drawing ? marks : marksOf(scene, one)!)),
    row(which, place) {
      const keys = new Set(scene.row(which, place));
      if (which !== drawing) return [...keys];
      for (const [key, value] of changed) {
        if (placeOf(key) !== place || !KINDS_IN_ROW.includes(kindOf(key))) continue;
        if (value === undefined) keys.delete(key);
        else keys.add(key);
      }
      return [...keys].sort(rowOrder);
    },
  };
}

/** Some symbols and texts that stand side by side on a place. */
export interface Row { keys: Key[]; marks: RowMark[] }

/**
 * The symbols and texts on a place in rows around it: those that stand side by side, and each that lies over the others
 * in a row of its own.
 */
export function rowsOn(scene: Scene, drawing: Drawing, place: Place): Row[] {
  const kind = scene.sharedRows && readPlace(place)?.kind;
  const together = kind === "side" || kind === "corner";
  if (together && drawing !== scene.shown[0]) return [];
  const beside: Row = { keys: [], marks: [] };
  const rows = [beside];
  for (const layer of together ? scene.shown : [drawing]) {
    const own = marksOf(scene, layer);
    for (const key of scene.row(layer, place)) {
      const mark = own?.get(key) as RowMark | undefined;
      if (!mark) continue;
      const row = sharing(place, mark) === "beside" ? beside : rows[rows.push({ keys: [], marks: [] }) - 1]!;
      row.keys.push(key);
      row.marks.push(mark);
    }
  }
  return rows.filter(({ keys }) => keys.length);
}

/** The marks on the corner that a spot of a cell leans toward, which a text on the spot keeps clear of. */
export function crowdAt(scene: Scene, drawing: Drawing, field: Field, place: Place): RowMark[][] {
  const read = readPlace(place);
  if (read?.kind !== "spot" || read.spoke % 2) return [];
  const corner = field.lattice.corners(read.cell)[read.spoke >> 1];
  return corner === undefined ? [] : rowsOn(scene, drawing, corner).map(({ marks }) => marks);
}

/** Whether the printed line of a side has made room for a border, on each of its halves. */
const coveredHalves = (scene: Scene, side: Side): Stretch[] => {
  const has = (place: Place) => scene.drawings.some((marks) => marks.has(`border|${place}`));
  if (has(side)) return [[0, 1]];
  return [...(has(halfName(side, 0)) ? [[0, 0.5] as const] : []), ...(has(halfName(side, 1)) ? [[0.5, 1] as const] : [])];
};

/** Where a printed line leaves its side open: under a border, which takes its place, and where a symbol or a text interrupts it. */
export const openings = (scene: Scene) => (side: Side): Stretch[] => {
  const covered = coveredHalves(scene, side);
  return opensAll(covered) ? covered : [...covered, ...gapsOn(scene, side)];
};

/** How a symbol bends the line beneath it into its shape: from one end of its gap through its tip to the other, in cells. */
export interface Joined { ink: string; width: number; ends: [Point, Point]; tip: Point }

/**
 * A symbol or a text on a side: the stretch of the side it takes, in parts of its length, and how a symbol joins the line
 * beneath. A text never joins it, and takes 0.05 of a cell more on either side than its letters or its backing.
 */
export interface OnSide { key: Key; along: number; reach: number; joined: Joined | null }

/** The symbols and texts of a row on a side, laid out together, in the order of the row. */
export function onSide(scene: Scene, field: Field, side: Side, { keys, marks }: { keys: readonly Key[]; marks: readonly RowMark[] }): OnSide[] {
  if (!keys.length) return [];
  const { lattice } = field;
  const [a, b] = lattice.ends(side).map((corner) => pointOf(lattice, corner)) as [Point, Point];
  const length = distance(a, b);
  const unit: Point = [(b[0] - a[0]) / length, (b[1] - a[1]) / length];
  const { marks: laid, shrink } = layRow(field, side, marks);
  return keys.map((key, i) => {
    const mark = marks[i]!;
    // A symbol that interrupts the line takes its room in the row, and the gap is that much wider than the symbol.
    const { at, extent } = laid[i]!;
    const along = dot(subtract(at, a), unit) / length;
    if ("text" in mark) return { key, along, reach: (extent / 2 + ROOM * shrink) / length, joined: null };
    const half = (mark.look.size * shrink) / 2;
    const bend = mark.look.line === "join" ? joinable(scene, field, side, mark, unit, along) : null;
    const joined = bend && {
      ink: bend.ink,
      width: bend.width,
      ends: [[at[0] - unit[0] * half, at[1] - unit[1] * half], [at[0] + unit[0] * half, at[1] + unit[1] * half]] as [Point, Point],
      tip: [at[0] + bend.across[0] * half * 0.9, at[1] + bend.across[1] * half * 0.9] as Point,
    };
    const reach = (joined || mark.look.line === "keep" ? half : extent / 2) / length;
    return { key, along, reach, joined };
  });
}

/**
 * The line beneath a symbol that it can bend into, and the way across the side that the bend points: a border, or else
 * the printed line. Only a shape drawn as one stroke can, and only when it points across the side.
 */
function joinable(scene: Scene, field: Field, side: Side, mark: SymbolMark, unit: Point, along: number): { ink: string; width: number; across: Point } | null {
  if (!shapeKind(mark.look.shape)?.joins) return null;
  const turn = ((mark.turn ?? 0) * Math.PI) / 180;
  const pointing: Point = [Math.sin(turn), -Math.cos(turn)];
  const lengthwise = dot(pointing, unit);
  if (Math.abs(lengthwise) > 0.5) return null;
  const across = subtract(pointing, [unit[0] * lengthwise, unit[1] * lengthwise]);
  const size = Math.hypot(...across);
  const line = lineUnder(scene, field, side, along);
  return line && { ...line, across: [across[0] / size, across[1] / size] };
}

/** The line on a side that a symbol can bend into: the border on top, or the printed line. None under a blank border. */
function lineUnder(scene: Scene, field: Field, side: Side, along: number): { ink: string; width: number } | null {
  for (const marks of scene.drawings.toReversed()) {
    const place = [side, halfName(side, along < 0.5 ? 0 : 1)].find((one) => marks.has(keyOf("border", one)));
    if (place === undefined) continue;
    const { look } = marks.get(keyOf("border", place)) as BorderMark;
    return look.dash === "blank" ? null : { ink: inkUnder(scene, field, place, look.ink), width: look.width };
  }
  return printedLine(field, side);
}

/** Whether a mark of a row interrupts the lines beneath it: every text does, and every symbol that does not keep them. */
export const interrupts = (mark: RowMark): boolean => "text" in mark || mark.look.line !== "keep";

/**
 * The stretches of a side that the symbols and texts standing on it interrupt, in every drawing that shows, and those
 * that the rows on its two ends interrupt.
 */
export function gapsOn(scene: Scene, side: Side): Stretch[] {
  const field = scene.fields.of(side);
  if (!field || readPlace(side)?.kind !== "side") return [];
  const ends = field.lattice.ends(side);
  return scene.shown.flatMap((drawing) => {
    return [
      ...rowsOn(scene, drawing, side).flatMap((row) => onSide(scene, field, side, row)
        .filter((_, i) => interrupts(row.marks[i]!))
        .map(({ along, reach }): Stretch => [along - reach, along + reach])),
      ...ends.flatMap((corner, end) => rowsOn(scene, drawing, corner).flatMap(({ marks }) => fromCorner(field, side, corner, end, marks))),
    ];
  });
}

/**
 * The stretch of a side that the row on one of its ends interrupts: from that end as far as the row reaches along the
 * side, and 0.05 of a cell beyond. A symbol, and a text in a disc or a ring, reach as far as a circle around them, any
 * other text as far as the box around its letters.
 */
function fromCorner(field: Field, side: Side, corner: Corner, end: number, marks: readonly RowMark[]): Stretch[] {
  if (!marks.some(interrupts)) return [];
  const { lattice } = field;
  const [from, to] = [pointOf(lattice, corner), pointOf(lattice, lattice.ends(side)[1 - end]!)];
  const length = distance(from, to);
  const toward = scale(subtract(to, from), 1 / length);
  const { marks: laid, shrink, way } = layRow(field, corner, marks);
  const reach = Math.max(0, ...laid.map(({ at, extent, across }, i) => {
    const mark = marks[i]!;
    if (!interrupts(mark)) return 0;
    return (isRound(mark) ? leavesCircle(from, toward, at, across / 2) : leavesBox(from, toward, at, way, [extent / 2, across / 2])) ?? 0;
  }));
  if (reach === 0) return [];
  const part = Math.min(1, (reach + ROOM * shrink) / length);
  return [end === 0 ? [0, part] : [1 - part, 1]];
}

/** How far a ray from a point goes before it leaves a circle for good, or null when it never meets the circle. */
function leavesCircle(from: Point, toward: Point, middle: Point, radius: number): number | null {
  const off = subtract(from, middle);
  const near = dot(off, toward);
  const square = near * near - dot(off, off) + radius * radius;
  if (square < 0) return null;
  const out = -near + Math.sqrt(square);
  return out > 0 ? out : null;
}

/**
 * How far a ray from a point goes before it leaves a box for good, or null when it never meets the box. The box lies
 * along the way of its row and reaches half its size from its middle each way.
 */
function leavesBox(from: Point, toward: Point, middle: Point, way: Point, [along, across]: readonly [number, number]): number | null {
  const off = subtract(from, middle);
  const normal: Point = [-way[1], way[0]];
  let [low, high] = [-Infinity, Infinity];
  for (const [axis, half] of [[way, along], [normal, across]] as const) {
    const [start, step] = [dot(off, axis), dot(toward, axis)];
    if (Math.abs(step) < 1e-12) {
      if (Math.abs(start) > half) return null;
      continue;
    }
    const [a, b] = [(-half - start) / step, (half - start) / step];
    [low, high] = [Math.max(low, Math.min(a, b)), Math.min(high, Math.max(a, b))];
  }
  return high > 0 && high >= low ? high : null;
}

/** The colours that some slices of a cell show, each with everything mixed in that lies under it. */
function coloursOf(scene: Scene, field: Field, cell: Cell, slices: readonly number[]): Ink[] {
  const count = slicesOf(field.lattice, cell);
  const paper = paperOf(field, cell) ?? SHEET;
  const pieces = piecesOf(field.lattice, cutsIn(scene.drawings), cell);
  const places = pieces[0] === cell ? pieces : [cell, ...pieces];
  // From the bottom up: the fills of each drawing, and over them the backings of its texts that fill the cell or a piece.
  const paints: (FillMark | undefined)[][] = [];
  scene.drawings.forEach((marks, i) => {
    paints.push(fillsOn((key) => marks.get(key), cell, count));
    for (const place of places) {
      for (const key of scene.row(scene.shown[i]!, place)) {
        const mark = marks.get(key) as RowMark | undefined;
        if (!mark || !("text" in mark) || mark.look.backing !== "place") continue;
        const tile: FillMark = { look: { paint: mark.look.backingPaint ?? "#ffffff" }, ...(mark.from ? { from: mark.from } : {}) };
        const covered = new Set(slicesAt(field.lattice, place).slices);
        paints.push(Array.from({ length: count }, (_, slice) => (covered.has(slice) ? tile : undefined)));
      }
    }
  });
  // Nearly always a slice shows what the one before it does, which is not worked out again.
  let before: Ink[] = [];
  let colour: Ink | undefined;
  return slices.map((slice) => {
    const inks = [paper];
    for (const own of paints) if (own[slice]) inks.unshift(inkAt(own[slice], slice, count));
    if (colour === undefined || inks.length !== before.length || inks.some((ink, i) => ink !== before[i])) colour = seen(inks);
    before = inks;
    return colour;
  });
}

/** The cells that a place lies on, each with the slices that it touches. */
function touched(field: Field, place: Place): { cell: Cell; slices: number[] }[] {
  const { lattice } = field;
  const read = readPlace(place);
  const around = (cell: Cell, spoke: number) => {
    const count = slicesOf(lattice, cell);
    return [{ cell, slices: [spoke, (spoke + count - 1) % count] }];
  };
  switch (read?.kind) {
    case "spoke": case "spot": return around(read.cell, read.spoke);
    case "cell": return [{ cell: read.cell, slices: slicesFrom(0, slicesOf(lattice, read.cell) - 1, slicesOf(lattice, read.cell)) }];
    case "part": return [{ cell: read.cell, slices: slicesFrom(read.first, read.last, slicesOf(lattice, read.cell)) }];
    case "corner": return lattice.cells(place).filter((cell) => lattice.corners(cell).length)
      .flatMap((cell) => around(cell, 2 * lattice.corners(cell).indexOf(place)));
    case "side": return lattice.beside(place).map((cell) => {
      const side = sidesOf(lattice, cell).indexOf(place);
      return { cell, slices: [2 * side, 2 * side + 1] };
    });
    case "half": return lattice.beside(read.side).map((cell) => {
      // Side k runs clockwise from corner k, along slice 2k and then slice 2k + 1.
      const side = sidesOf(lattice, cell).indexOf(read.side);
      const first = lattice.corners(cell)[side] === lattice.ends(read.side)[read.end];
      return { cell, slices: [first ? 2 * side : 2 * side + 1] };
    });
    default: return [];
  }
}

/** The cells that take part in what a mark on a place looks like. */
export const cellsUnder = (field: Field, place: Place): Cell[] => touched(field, place).map(({ cell }) => cell);

/** The ink for a mark on a place. Auto shows on whatever lies under it, on both sides of a line. */
export const inkUnder = (scene: Scene, field: Field, place: Place, ink: Ink): Ink => inkUnderAll(scene, [[field, place]], ink);

/** The ink for a mark on several places, as a line through them. Auto shows on all that lies under them. */
export function inkUnderAll(scene: Scene, places: readonly (readonly [Field, Place])[], ink: Ink): Ink {
  if (ink !== "auto") return ink;
  const beside = places.flatMap(([field, place]) => touched(field, place).flatMap(({ cell, slices }) => coloursOf(scene, field, cell, slices)));
  return inkOn(...(beside.length ? beside : [SHEET]));
}
