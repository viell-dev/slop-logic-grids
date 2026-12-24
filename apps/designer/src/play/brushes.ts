/** The choices and places the solver sees. Neither the order of End nor its occupied places survive here. */
import { keyOf, kindOf, placeOf, type Answers, type FillMark, type Key, type Mark, type Paint, type SymbolMark } from "../document/design";
import { choiceKey, paintChoice, paintKey } from "../document/choices";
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
import { fillMark, type FillSettings } from "../tools/fill";
import type { Lands } from "../tools/places";
import { allowsPlace, gridsFor } from "./where";
import type { StartRules } from "./locks";

export type Choice = FillSettings | SymbolMark;
export interface Added { place: Place; mark: Mark }
export { choiceKey };
export type BrushName = "Shade" | "Place";
export type BrushPlace = Exclude<Lands, "auto" | "free">;
export interface Brush {
  name: BrushName;
  choices: Choice[];
  grids: string[];
  lands: Set<BrushPlace>;
  given: Map<Place, Mark[]>;
  /** Painting a whole cell would also paint its given pieces. */
  partial?: Set<Cell>;
  skip: Set<Cell>;
}

export const KEYS = "0123456789abcdefghijklmnopqrstuvwxyz";
export const where = (place: Place): BrushPlace | undefined => {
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
  return paintChoice({ paint }, facingOf(outlineOf(field.lattice, read.cell), (mark as FillMark).from ?? 0));
}

/** When the chosen direction falls between two spokes, recognise the tile the tool would actually draw here. */
export function tileChoice(field: Field, place: Place, wanted: Choice, choices: Iterable<Choice>): Choice | undefined {
  if (!("paint" in wanted) || !isSplit(wanted.paint)) return;
  const read = readPlace(place);
  if (!read || !("cell" in read)) return;
  const outline = outlineOf(field.lattice, read.cell);
  const mark = fillMark(wanted, outline);
  for (const item of choices) if ("paint" in item && looksLike(fillMark(item, outline), mark)) return item;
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
function eachDrawing(
  fields: Fields, marks: ReadonlyMap<Key, Mark>, settings: Answers | undefined, visit: (item: string, key: Key) => void,
) {
  for (const [key, mark] of marks) {
    const place = placeOf(key);
    if ("paint" in mark.look) {
      const field = fields.of(place);
      if (!field) continue;
      const { cell, slices, count } = slicesAt(field.lattice, place);
      for (const slice of slices) {
        const part = paintAt(mark as FillMark, slice, count);
        visit(`fill|${cell}|${slice}|${settings?.Shade?.anyLook ? "" : paintKey(part)}`, key);
      }
    } else if ("shape" in mark.look) {
      const choice = settings?.Place?.ignoreDirection ? { look: mark.look } : mark as SymbolMark;
      visit(`symbol|${place}|${choiceKey(choice)}`, key);
    }
  }
}

export function drawingList(fields: Fields, marks: ReadonlyMap<Key, Mark>, given: ReadonlySet<string>, settings?: Answers): Set<string> {
  const list = new Set(given);
  eachDrawing(fields, marks, settings, (item) => list.add(item));
  return list;
}

export function brushesFor(
  document: DesignDocument, additions: Map<Key, Mark>, miss: (reason: string, key: Key) => void,
  start: StartRules,
) {
  const brushes: Brush[] = [];
  /** What End adds with each tool. Only the author sees that. */
  const placed = new Map<BrushName, Added[]>();
  const suggestedBrushes = new Set<BrushName>();
  const settings = document.play.answers;
  const givens = new Map<Key, Mark>();
  const divides = cutsIn([document.marks("start")]);
  for (const kind of ["fill", "symbol"] as const) {
    const name = kind === "fill" ? "Shade" : "Place";
    const custom = settings?.[name]?.choices;
    const choices = new Map<string, Choice>();
    const on = new Set<string>();
    const lands = new Set<BrushPlace>();
    const occupied = new Set<Cell>();
    const answers = new Map<Place, Mark[]>();
    const given = new Map<Place, Mark[]>();
    const valid: (Added & { key: Key })[] = [];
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
    if (choices.size) suggestedBrushes.add(name);
    else if (!custom) continue;
    else {
      for (const [id, grid] of document.grids) if (grid.kind !== "clues") on.add(id);
      lands.add("cell");
    }
    if (custom) {
      choices.clear();
      for (const item of custom) if (!("dash" in item)) choices.set(choiceKey(item), item);
    }
    const grids = gridsFor(document, name, on);
    const enabled = new Set(grids);
    const places = settings?.[name]?.on;
    if (places) {
      lands.clear();
      for (const place of places) if (place !== "cut") lands.add(place);
    }
    for (const [key, original] of document.marks("start")) {
      const backing = kind === "fill" && "text" in original && fillsPlace(key, original);
      if (!backing && kindOf(key) !== kind) continue;
      const mark = backing ? paintOf(original) : original;
      const place = placeOf(key);
      const field = document.fields.of(place);
      if (!field || !enabled.has(field.id)) continue;
      const whole = field.cells.has(place);
      if (whole ? !lands.has("cell") : !lands.has(where(place)!) || !printed(field, place)) continue;
      const choice = asChoice(field, place, mark as FillMark | SymbolMark);
      const offered = choices.has(choiceKey(choice)) || !!tileChoice(field, place, choice, choices.values());
      if (!start.given(name, key, (mark as FillMark | SymbolMark).look, offered)) continue;
      given.set(place, [...(given.get(place) ?? []), mark]);
      if (whole) occupied.add(place);
      else {
        const read = readPlace(place)!;
        if ("cell" in read) occupied.add(read.cell);
      }
      givens.set(backing ? keyOf("fill", place) : key, mark);
    }
    const partial = new Set<Cell>();
    if (kind === "fill" && lands.has("cell") && lands.has("piece")) for (const place of given.keys()) {
      const read = readPlace(place);
      if (read?.kind === "part") partial.add(read.cell);
    }
    const comparable = (mark: Mark): string => {
      if ("paint" in mark.look && settings?.Shade?.anyLook) return "filled";
      if ("shape" in mark.look && settings?.Place?.ignoreDirection) return choiceKey({ look: mark.look });
      return "";
    };
    const equivalent = new Set([...choices.values()].map((item) => comparable("paint" in item ? { look: item } : item)));
    const sameAnswer = (mark: Mark, other: Mark) => looksLike(mark, other)
      || (!!comparable(mark) && comparable(other) === comparable(mark));
    const offered = (place: Place, mark: Mark) => {
      const value = comparable(mark);
      if (value) return equivalent.has(value);
      const field = document.fields.of(place)!;
      const wanted = asChoice(field, place, mark as FillMark | SymbolMark);
      return choices.has(choiceKey(wanted)) || !!tileChoice(field, place, wanted, choices.values());
    };
    // The same square can take either a tile or a piece. Compare only the slices they have in common.
    const conflicts = (place: Place, mark: Mark) => {
      if (kind !== "fill" || !lands.has("piece") || !lands.has("cell") || settings?.Shade?.anyLook) return false;
      const read = readPlace(place);
      if (read?.kind === "part" ? !given.has(read.cell) : !partial.has(place)) return false;
      const { cell, slices, count } = slicesAt(document.fields.of(place)!.lattice, place);
      const under = fillsOn((key) => givens.get(key), cell, count);
      return slices.some((i) => under[i] && paintKey(paintAt(under[i], i, count)) !== paintKey(paintAt(mark as FillMark, i, count)));
    };
    const takesCells = lands.has("cell") || lands.has("piece") || lands.has("spot");
    const skip = takesCells ? start.stops(name, grids, valid.length && lands.has("cell") ? occupied : undefined) : new Set<Cell>();
    for (const { key, place, mark } of valid) {
      const locked = given.get(place)?.find((other) => sameSort(kind, other, mark, place));
      const read = skip.size ? readPlace(place) : null;
      if (settings?.[name]?.grids && !enabled.has(document.fields.of(place)!.id)) {
        miss(name + " is off on this grid", key);
      } else if (places && !lands.has(where(place)!)) {
        miss(name + " is off for this kind of place", key);
      } else if (read && "cell" in read && skip.has(read.cell)) {
        miss(name + " leaves this cell out", key);
      } else if ((locked && !sameAnswer(locked, mark)) || conflicts(place, mark)) {
        miss("A different answer is locked in Start", key);
      } else if (custom && !offered(place, mark)) {
        miss(name === "Shade" ? "Shade does not offer this paint or tile" : "Place does not offer this symbol in this direction", key);
      } else if (kind === "fill") continue; // Fill marks never overlap, even in a file.
      else if (answers.get(place)?.some((other) => sameSort(kind, other, mark, place) && !sameAnswer(other, mark))) {
        miss("Two answers of the same sort on one place", key);
      } else answers.set(place, [...(answers.get(place) ?? []), mark]);
    }
    placed.set(name, valid);
    brushes.push({ name, choices: ordered(document, [...choices.values()]), grids, lands: new Set([...lands].sort()),
      given, skip, ...(partial.size && { partial }) });
  }
  // The designer updates the proposal after every step. Only a game needs the much longer lists of painted slices.
  const fields = document.fields;
  let lists: { given: Set<string>; expected: Set<string> } | undefined;
  function answer() {
    if (!lists) {
      const given = drawingList(fields, givens, new Set(), settings);
      lists = { given, expected: drawingList(fields, additions, given, settings) };
    }
    return lists;
  }
  const sameDrawing = (marks: ReadonlyMap<Key, Mark>): boolean => {
    const { given, expected } = answer();
    const drawn = drawingList(fields, marks, given, settings);
    if (drawn.size !== expected.size) return false;
    for (const item of drawn) if (!expected.has(item)) return false;
    return true;
  };
  function extraDrawings(marks: ReadonlyMap<Key, Mark>) {
    const extra = new Set<Key>();
    const { expected } = answer();
    eachDrawing(fields, marks, settings, (item, key) => {
      if (!expected.has(item)) extra.add(key);
    });
    return extra;
  }
  return { brushes, suggestedBrushes, placed, sameDrawing, extraDrawings };
}

export function locked(brush: Brush, place: Place, choice?: Choice): boolean {
  if (brush.name === "Shade") {
    const read = readPlace(place);
    return brush.given.has(place) || (read?.kind === "part" ? brush.given.has(read.cell) : !!brush.partial?.has(place));
  }
  const there = brush.given.get(place);
  return !!there && (!choice || "paint" in choice || there.some((mark) => sameSort("symbol", mark, choice, place)));
}

export function accepts(brush: Brush, field: Field, place: Place): boolean {
  if (!allowsPlace(brush.grids, field, place) || !printed(field, place)) return false;
  const read = readPlace(place)!;
  if ("cell" in read && brush.skip.has(read.cell)) return false;
  return brush.lands.has(where(place)!);
}
