import { keyOf, kindOf, placeOf, type BorderMark, type FillMark, type Ink, type Key, type Mark, type SymbolMark } from "../document/design";
import type { DesignDocument, Drawing } from "../document/document";
import { fillsOn, type Edit } from "../document/fills";
import { SHEET } from "../document/inks";
import { shapeKind } from "../document/symbols";
import type { Field, Fields } from "../geometry/fields";
import { halfName, readPlace, type Cell, type Place, type Point, type Side } from "../geometry/names";
import { distance, dot, pointOf, sidesOf, slicesFrom, slicesOf, subtract } from "../geometry/shape";
import { inkOn, seen } from "./contrast";
import { paperOf, printedLine, type Stretch } from "./gridShapes";
import { inkAt } from "./paintShapes";
import { layRow, type RowMark } from "./textShapes";

/** The marks of a drawing, as the sheet reads them. */
export type Marks = Pick<ReadonlyMap<Key, Mark>, "get" | "has">;

/** What is on the sheet, for marks that depend on others: the grids, and the drawings that show from the bottom up. */
export interface Scene {
  readonly fields: Fields;
  readonly shown: readonly Drawing[];
  readonly drawings: readonly Marks[];
  /** The symbols and then the texts on a place, each in their order, which stand side by side on a side or a corner. */
  row(drawing: Drawing, place: Place): Key[];
}

export const sceneOf = (document: DesignDocument, shown: readonly Drawing[] = ["start"]): Scene => ({
  get fields() { return document.fields; },
  shown,
  drawings: shown.map((drawing) => document.marks(drawing)),
  row: (drawing, place) => [...document.at(drawing, "symbol", place), ...document.at(drawing, "text", place)],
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

/** The symbols and texts of a row, as marks. */
export function rowMarks(scene: Scene, drawing: Drawing, place: Place): { keys: Key[]; marks: RowMark[] } {
  const own = marksOf(scene, drawing);
  const keys = scene.row(drawing, place).filter((key) => own?.has(key));
  return { keys, marks: keys.map((key) => own!.get(key) as RowMark) };
}

/** Whether the printed line of a side has made room for a border, on each of its halves. */
const coveredHalves = (scene: Scene, side: Side): Stretch[] => {
  const has = (place: Place) => scene.drawings.some((marks) => marks.has(`border|${place}`));
  if (has(side)) return [[0, 1]];
  return [...(has(halfName(side, 0)) ? [[0, 0.5] as const] : []), ...(has(halfName(side, 1)) ? [[0.5, 1] as const] : [])];
};

/** Where a printed line leaves its side open: under a border, which takes its place, and where a symbol interrupts it. */
export const openings = (scene: Scene) => (side: Side): Stretch[] => [...coveredHalves(scene, side), ...gapsOn(scene, side)];

/** How a symbol bends the line beneath it into its shape: from one end of its gap through its tip to the other, in cells. */
export interface Joined { ink: string; width: number; ends: [Point, Point]; tip: Point }

/** A symbol on a side: the stretch of the side it takes, in parts of its length, and how it joins the line beneath. */
export interface OnSide { key: Key; along: number; reach: number; joined: Joined | null }

/** The symbols of a row on a side, laid out with the texts of the row. */
export function onSide(scene: Scene, field: Field, side: Side, { keys, marks }: { keys: readonly Key[]; marks: readonly RowMark[] }): OnSide[] {
  if (!keys.some((key) => kindOf(key) === "symbol")) return [];
  const { lattice } = field;
  const [a, b] = lattice.ends(side).map((corner) => pointOf(lattice, corner)) as [Point, Point];
  const length = distance(a, b);
  const unit: Point = [(b[0] - a[0]) / length, (b[1] - a[1]) / length];
  const { marks: laid, shrink } = layRow(field, side, marks);
  return keys.flatMap((key, i) => {
    if (kindOf(key) !== "symbol") return [];
    const mark = marks[i] as SymbolMark;
    // A symbol that interrupts the line takes its room in the row, and the gap is that much wider than the symbol.
    const { at, extent } = laid[i]!;
    const along = dot(subtract(at, a), unit) / length;
    const half = (mark.look.size * shrink) / 2;
    const bend = mark.look.line === "join" ? joinable(scene, field, side, mark, unit, along) : null;
    const joined = bend && {
      ink: bend.ink,
      width: bend.width,
      ends: [[at[0] - unit[0] * half, at[1] - unit[1] * half], [at[0] + unit[0] * half, at[1] + unit[1] * half]] as [Point, Point],
      tip: [at[0] + bend.across[0] * half * 0.9, at[1] + bend.across[1] * half * 0.9] as Point,
    };
    const reach = (joined || mark.look.line === "keep" ? half : extent / 2) / length;
    return [{ key, along, reach, joined }];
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

/** The stretches of a side that the symbols standing on it interrupt, in every drawing that shows. */
export function gapsOn(scene: Scene, side: Side): Stretch[] {
  const field = scene.fields.of(side);
  if (!field || readPlace(side)?.kind !== "side") return [];
  return scene.shown.flatMap((drawing) => {
    const row = rowMarks(scene, drawing, side);
    return onSide(scene, field, side, row)
      .filter(({ key }) => (marksOf(scene, drawing)!.get(key) as SymbolMark).look.line !== "keep")
      .map(({ along, reach }): Stretch => [along - reach, along + reach]);
  });
}

/** The colours that one slice of a cell shows, with everything mixed in that lies under it. */
function coloursOf(scene: Scene, field: Field, cell: Cell): Ink[] {
  const count = slicesOf(field.lattice, cell);
  const paper = paperOf(field, cell) ?? SHEET;
  const fills: (FillMark | undefined)[][] = scene.drawings.map((marks) => fillsOn((key) => marks.get(key), cell, count));
  return Array.from({ length: count }, (_, slice) =>
    seen([...fills.toReversed().flatMap((own) => (own[slice] ? [inkAt(own[slice], slice, count)] : [])), paper]));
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
  const beside = places.flatMap(([field, place]) => touched(field, place).flatMap(({ cell, slices }) => {
    const colours = coloursOf(scene, field, cell);
    return slices.map((slice) => colours[slice]!);
  }));
  return inkOn(...(beside.length ? beside : [SHEET]));
}
