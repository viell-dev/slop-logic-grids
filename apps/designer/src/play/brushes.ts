/** The choices and places the solver sees. Neither the order of End nor its occupied places survive here. */
import { keyOf, kindOf, placeOf, type FillMark, type Key, type Mark, type Paint, type SymbolMark } from "../document/design";
import type { DesignDocument } from "../document/document";
import { fillsOn, slicesAt } from "../document/fills";
import { inksOfPaint, STANDARD } from "../document/inks";
import { cutsIn, piecesOf } from "../document/pieces";
import { looksLike, sameSort } from "../document/rules";
import { facingOf, isSplit, splitFrom } from "../document/splits";
import { SHAPES, storedTurn } from "../document/symbols";
import { fillsPlace, paintOf } from "../document/texts";
import type { Field, Fields } from "../geometry/fields";
import { readPlace, type Cell, type Place } from "../geometry/names";
import { outlineOf, slicesOf } from "../geometry/shape";
import type { FillSettings } from "../tools/fill";
import type { Lands } from "../tools/places";

export type Choice = FillSettings | SymbolMark;
export type BrushName = "Shade" | "Place";
export interface Brush {
  name: BrushName;
  choices: Choice[];
  grids: string[];
  lands: Set<Lands>;
  given: Map<Place, Mark[]>;
  skip: Set<Cell>;
}

export const KEYS = "0123456789abcdefghijklmnopqrstuvwxyz";
export const where = (place: Place): Lands | undefined => {
  const kind = readPlace(place)?.kind;
  if (kind === "part") return "piece";
  if (kind === "cell" || kind === "side" || kind === "corner" || kind === "spot") return kind;
};

/** A side or corner at the rim is printed too. A hole and the continuation of a grid are not. */
export function printed(field: Field, place: Place): boolean {
  const read = readPlace(place);
  if (!read) return false;
  if ("cell" in read) return field.cells.has(read.cell);
  if (read.kind === "corner") return field.lattice.cells(place).some((cell) => field.cells.has(cell));
  if (read.kind === "side") return field.lattice.beside(place).some((cell) => field.cells.has(cell));
  return false;
}

export function asChoice(field: Field | undefined, place: Place, mark: FillMark | SymbolMark): Choice {
  if ("shape" in mark.look) {
    const turn = storedTurn(mark.look.shape, (mark as SymbolMark).turn ?? 0);
    return { look: mark.look, ...(turn ? { turn } : {}) };
  }
  const { paint } = mark.look;
  if (!isSplit(paint) || !field) return { paint };
  const read = readPlace(place);
  if (!read || !("cell" in read)) return { paint };
  return { paint, facing: facingOf(outlineOf(field.lattice, read.cell), (mark as FillMark).from ?? 0) };
}

function paintKey(paint: Paint): string {
  return typeof paint === "string" ? paint : "split" in paint ? paint.split.join("/") : paint.pattern + paint.ink;
}

function paintAt({ look: { paint }, from = 0 }: FillMark, slice: number, count: number): Paint {
  if (typeof paint !== "object" || !("split" in paint)) return paint;
  return paint.split[(slice - from + count) % count < count / 2 ? 0 : 1];
}

/** An author can erase a cut and leave both halves behind. Offer their whole tile if it can be drawn in one go. */
function wholeTile(field: Field, cell: Cell, marks: ReadonlyMap<Key, Mark>): FillMark | undefined {
  const count = slicesOf(field.lattice, cell);
  const fills = fillsOn((key) => marks.get(key), cell, count);
  const paints = fills.map((mark, i) => mark && paintAt(mark, i, count));
  if (paints.includes(undefined)) return;
  const [one, two, more] = new Map(paints.map((paint) => [paintKey(paint!), paint!])).values();
  if (!one || more) return;
  if (!two) return { look: { paint: one } };
  if (typeof one !== "string" || typeof two !== "string") return;
  const split: [typeof one, typeof two] = one < two ? [one, two] : [two, one];
  const from = paints.findIndex((paint, i) => paint === split[0] && paints[(i + count - 1) % count] === split[1]);
  const outline = outlineOf(field.lattice, cell);
  if (from < 0 || splitFrom(outline, facingOf(outline, from)) !== from) return;
  const tile = { look: { paint: { split } }, from };
  if (paints.every((paint, i) => paint === paintAt(tile, i, count))) return tile;
}

/** Direction matters, also for the same pair of colours cut along the other diagonal. */
export function choiceKey(choice: Choice): string {
  if ("paint" in choice) return paintKey(choice.paint) + " " + (choice.facing ?? 0);
  const { shape, ink, size, open, line } = choice.look;
  return JSON.stringify([shape, ink, size, !!open, line ?? "cut", storedTurn(shape, choice.turn ?? 0)]);
}

function ordered(document: DesignDocument, choices: Choice[]): Choice[] {
  const colours = [...STANDARD.map(({ ink }) => ink), ...document.colours, "auto"];
  const rank = (choice: Choice) => {
    if ("paint" in choice) {
      const [a, b] = inksOfPaint(choice.paint);
      return [b ? 1 : 0, colours.indexOf(a!), b ? colours.indexOf(b) : 0, choice.facing ?? 0];
    }
    const index = SHAPES.findIndex(({ name }) => name === choice.look.shape);
    return [index < 0 ? SHAPES.length : index, choice.turn ?? 0, colours.indexOf(choice.look.ink)];
  };
  return choices.sort((a, b) => {
    const left = rank(a);
    const right = rank(b);
    for (let i = 0; i < left.length; i++) if (left[i] !== right[i]) return left[i]! - right[i]!;
    return choiceKey(a) < choiceKey(b) ? -1 : 1;
  });
}

/** Compare paint on each slice, and a set of symbols on each place. The key of a second symbol has no significance. */
export function drawingList(fields: Fields, marks: ReadonlyMap<Key, Mark>, given: ReadonlySet<string>): Set<string> {
  const list = new Set(given);
  for (const [key, mark] of marks) {
    const place = placeOf(key);
    if ("paint" in mark.look) {
      const field = fields.of(place);
      if (!field) continue;
      const { cell, slices, count } = slicesAt(field.lattice, place);
      for (const slice of slices) {
        const part = paintAt(mark as FillMark, slice, count);
        list.add(`fill|${cell}|${slice}|${paintKey(part)}`);
      }
    } else if ("shape" in mark.look) list.add(`symbol|${place}|${choiceKey(mark as SymbolMark)}`);
  }
  return list;
}

export function brushesFor(
  document: DesignDocument, additions: Map<Key, Mark>, miss: (reason: string, key: Key) => void,
  stops: (grids: string[], occupied: Set<Cell>) => Set<Cell>,
) {
  const brushes: Brush[] = [];
  const givens = new Map<Key, Mark>();
  const divides = cutsIn([document.marks("start")]);
  for (const kind of ["fill", "symbol"] as const) {
    const name = kind === "fill" ? "Shade" : "Place";
    const choices = new Map<string, Choice>();
    const on = new Set<string>();
    const lands = new Set<Lands>();
    const occupied = new Set<Cell>();
    const answers = new Map<Place, Mark[]>();
    const given = new Map<Place, Mark[]>();
    const valid: { key: Key; place: Place; mark: Mark }[] = [];
    for (const [key, original] of additions) {
      if (kindOf(key) !== kind) continue;
      let mark = original;
      let place = placeOf(key);
      const field = document.fields.of(place);
      const whole = field?.cells.has(place);
      let land = whole ? "cell" as const : where(place);
      if (!field || !land || (!whole && !printed(field, place))) {
        miss(name + " needs a printed place", key);
        continue;
      }
      const read = !whole && readPlace(place);
      if (read && read.kind === "part" && !piecesOf(field.lattice, divides, read.cell).includes(place)) {
        const tile = kind === "fill" && wholeTile(field, read.cell, additions);
        if (!tile) {
          miss(name + " needs a whole tile or a piece marked by cuts in Start", key);
          continue;
        }
        place = read.cell;
        land = "cell";
        mark = tile;
      }
      const choice = asChoice(field, place, mark as FillMark | SymbolMark);
      choices.set(choiceKey(choice), choice);
      lands.add(land);
      on.add(field.id);
      valid.push({ key, place, mark });
      if (whole) occupied.add(place);
      else if (read && "cell" in read) occupied.add(read.cell);
    }
    if (!choices.size) continue;
    const grids = [...document.grids.keys()].filter((id) => on.has(id));
    for (const [key, original] of document.marks("start")) {
      const backing = kind === "fill" && "text" in original && fillsPlace(key, original);
      if (!backing && kindOf(key) !== kind) continue;
      const mark = backing ? paintOf(original) : original;
      const place = placeOf(key);
      const field = document.fields.of(place);
      if (!field || !on.has(field.id)) continue;
      const whole = field.cells.has(place);
      if (whole ? !lands.has("cell") : !lands.has(where(place)!) || !printed(field, place)) continue;
      const choice = asChoice(field, place, mark as FillMark | SymbolMark);
      if (!choices.has(choiceKey(choice))) continue;
      given.set(place, [...(given.get(place) ?? []), mark]);
      if (whole) occupied.add(place);
      else {
        const read = readPlace(place)!;
        if ("cell" in read) occupied.add(read.cell);
      }
      givens.set(backing ? keyOf("fill", place) : key, mark);
    }
    for (const { key, place, mark } of valid) {
      if (kind === "fill" ? given.has(place) : given.get(place)?.some((other) => sameSort(kind, other, mark, place))) {
        miss("A different answer is locked in Start", key);
      } else if (kind === "fill") continue; // Fill marks never overlap, even in a file.
      else if (answers.get(place)?.some((other) => sameSort(kind, other, mark, place) && !looksLike(other, mark))) {
        miss("Two answers of the same sort on one place", key);
      } else answers.set(place, [...(answers.get(place) ?? []), mark]);
    }
    const skip = lands.has("cell") ? stops(grids, occupied) : new Set<Cell>();
    brushes.push({ name, choices: ordered(document, [...choices.values()]), grids, lands: new Set([...lands].sort()), given, skip });
  }
  // The designer updates the proposal after every step. Only a game needs the much longer lists of painted slices.
  const fields = document.fields;
  let given: Set<string> | undefined;
  let expected: Set<string> | undefined;
  const sameDrawing = (marks: ReadonlyMap<Key, Mark>): boolean => {
    given ??= drawingList(fields, givens, new Set());
    expected ??= drawingList(fields, additions, given);
    const drawn = drawingList(fields, marks, given);
    if (drawn.size !== expected.size) return false;
    for (const item of drawn) if (!expected.has(item)) return false;
    return true;
  };
  return { brushes, sameDrawing };
}

export function locked(brush: Brush, place: Place, choice?: Choice): boolean {
  const there = brush.given.get(place);
  return !!there && (!choice || "paint" in choice || there.some((mark) => sameSort("symbol", mark, choice, place)));
}

export function accepts(brush: Brush, field: Field, place: Place): boolean {
  if (!brush.grids.includes(field.id) || !printed(field, place)) return false;
  const read = readPlace(place)!;
  if ("cell" in read && brush.skip.has(read.cell)) return false;
  return brush.lands.has(where(place)!);
}
