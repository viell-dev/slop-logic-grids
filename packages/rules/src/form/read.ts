import { KINDS, SPOTS, makeGrid, type Grid, type Spot, type Stretch } from "../grids/grid.ts";
import type { Problem } from "./file.ts";
import type { Layer, Mark, Place, PlaceSet, Puzzle } from "./puzzle.ts";
import { readRules } from "./readRules.ts";
import type { PlaceSort } from "./sort.ts";

export type Read = { readonly puzzle: Puzzle; readonly problems: readonly [] } | { readonly puzzle: null; readonly problems: readonly Problem[] };

/** Numbers in a file stay well below what the solver can count to. */
const LARGEST = 1_000_000;
/** A grid of more cells is a mistake, and would only keep the computer busy. */
const MOST_CELLS = 10_000;

type Fields = Readonly<Record<string, unknown>>;
const isRecord = (value: unknown): value is Fields => typeof value === "object" && value !== null && !Array.isArray(value);
export const isWhole = (value: unknown): value is number => typeof value === "number" && Number.isInteger(value) && Math.abs(value) <= LARGEST;

/** Something that makes the rest of the file unreadable. */
class Unreadable extends Error {}
const refuse = (text: string): never => { throw new Unreadable(text); };

function recordOf(value: unknown, what: string): [string, unknown][] {
  if (value === undefined) return [];
  return isRecord(value) ? Object.entries(value) : refuse(`${what} has to be a list of names, each with what it stands for.`);
}

/**
 * Reads a puzzle and makes sure that its rules fit together: every piece gets what it takes, and nothing is asked of a
 * place that cannot have it. Gives every problem it finds in the rules, not only the first.
 */
export function readPuzzle(file: unknown): Read {
  try {
    if (!isRecord(file)) return refuse("This is not a puzzle.");
    if (file.version !== 1) return refuse("This puzzle was written for another version of the engine.");
    const grid = readGrid(file.grid);
    const places = readPlaces(grid);
    const marks = new Map(recordOf(file.marks, "'marks'").map(([name, mark]) => [name, readMark(name, mark, grid, places)]));
    const sets = new Map(recordOf(file.sets, "'sets'").map(([name, set]) => [name, readSet(name, set, grid, places)]));
    const known = new Map(recordOf(file.known, "'known'"));
    const layers = new Map(recordOf(file.layers, "'layers'").map(([name, layer]) => [name, readLayer(name, layer, known.get(name), { grid, places, marks, sets })]));
    if (!layers.size) refuse("The puzzle has no layers, so there is nothing to enter.");
    for (const name of known.keys()) if (!layers.has(name)) refuse(`'known' speaks of '${name}', but there is no such layer.`);
    const seen = new Set<string>();
    for (const name of [...layers.keys(), ...marks.keys(), ...sets.keys()]) {
      if (seen.has(name)) refuse(`Two things are called '${name}'. Give one of them another name.`);
      seen.add(name);
    }
    for (const layer of layers.values()) {
      if (layer.on.of !== undefined && sets.get(layer.on.of)?.fields.has(layer.name)) refuse(`'${layer.name}' is a layer, and also a number written on every ${layer.on.of}. Give one of them another name.`);
    }
    const things = { grid, places, layers, marks, sets };
    const { rules, problems } = readRules(file.rules, things);
    return problems.length ? { puzzle: null, problems } : { puzzle: { ...things, rules }, problems: [] };
  } catch (error) {
    if (error instanceof Unreadable) return { puzzle: null, problems: [{ text: error.message }] };
    throw error;
  }
}

const isStretch = (one: unknown): one is Stretch =>
  Array.isArray(one) && one.length === 3 && one.every(isWhole) && (one[1] as number) <= (one[2] as number);

function readGrid(file: unknown): Grid {
  if (!isRecord(file)) return refuse("The puzzle has no grid.");
  const kind = (Object.hasOwn(KINDS, String(file.kind)) ? KINDS[String(file.kind)] : undefined) ?? refuse(`There is no grid of kind '${String(file.kind)}'. There are: ${Object.keys(KINDS).join(", ")}.`);
  const readStretches = (): readonly Stretch[] => {
    if (Array.isArray(file.cells)) {
      const stretches = file.cells as unknown[];
      return stretches.every(isStretch) ? stretches : refuse("The cells of a grid are written as [line, first, last].");
    }
    const { wide, high } = file;
    if (!isWhole(wide) || !isWhole(high) || wide < 1 || high < 1) return refuse("A grid needs its size as 'wide' and 'high', or its cells.");
    if (wide * high > MOST_CELLS) refuse(`A grid can have up to ${MOST_CELLS} cells.`);
    return kind.board(wide, high);
  };
  const stretches = readStretches();
  if (stretches.reduce((sum, [, first, last]) => sum + last - first + 1, 0) > MOST_CELLS) refuse(`A grid can have up to ${MOST_CELLS} cells.`);
  const cut = file.cut === undefined ? [] : file.cut;
  if (!Array.isArray(cut) || !cut.every((one) => typeof one === "string")) return refuse("The cells that are cut out of a grid are written as a list of names.");
  const grid = makeGrid(kind, stretches, new Set(cut));
  if (!grid.names.cell.length) refuse("The grid has no cells.");
  if (new Set(grid.names.cell).size !== grid.names.cell.length) refuse("The grid lists a cell twice.");
  return grid;
}

function readPlaces(grid: Grid): Puzzle["places"] {
  const spots = (kind: Spot): Place[] => grid.names[kind].map((name, index) => ({ kind, index, name }));
  const cell = spots("cell");
  return {
    cell, side: spots("side"), corner: spots("corner"),
    direction: grid.directions.map(({ name }, index) => ({ kind: "direction", index, name })),
    line: grid.lines.map(({ name, cells }, index) => ({ kind: "line", index, name, holds: { cell: cells.map((i) => cell[i]!) } })),
    puzzle: { kind: "puzzle", index: 0, name: "the puzzle" },
  };
}

const isSpot = (value: unknown): value is Spot => (SPOTS as readonly unknown[]).includes(value);

function find(grid: Grid, places: Puzzle["places"], spot: Spot, name: unknown, what: string): Place {
  const index = typeof name === "string" ? grid.find(spot, name) : undefined;
  return index === undefined ? refuse(`${what} names the ${spot} '${String(name)}', but the grid has no such ${spot}.`) : places[spot][index]!;
}

function readMark(name: string, file: unknown, grid: Grid, places: Puzzle["places"]): Mark {
  if (!isRecord(file) || !isSpot(file.on)) return refuse(`The mark '${name}' has to say whether it lies on a cell, side or corner.`);
  const spot = file.on;
  const entries = Array.isArray(file.at) ? file.at.map((one): [unknown, null] => [one, null]) : recordOf(file.at, `The places of the mark '${name}'`);
  const at = new Map<number, number | null>();
  for (const [one, value] of entries) {
    const { index } = find(grid, places, spot, one, `The mark '${name}'`);
    if (at.has(index)) refuse(`The mark '${name}' lies on the ${spot} '${String(one)}' twice.`);
    if (value !== null && !isWhole(value)) refuse(`The mark '${name}' needs a whole number on '${String(one)}'.`);
    at.set(index, value as number | null);
  }
  return { name, on: { is: "places", kind: spot }, places: [...at.keys()].map((i) => places[spot][i]!), at, numbered: !Array.isArray(file.at) };
}

const HOLDS = { cells: "cell", sides: "side", corners: "corner" } as const;

function readSet(name: string, file: unknown, grid: Grid, places: Puzzle["places"]): PlaceSet {
  if (!Array.isArray(file)) return refuse(`The set '${name}' has to be a list.`);
  const names = new Set<string>();
  const items = file.map((item: unknown, index): Place => {
    const own = `${name} ${index + 1}`;
    if (!isRecord(item)) return refuse(`'${own}' has to say which places belong to it.`);
    const holds: Partial<Record<Spot, readonly Place[]>> = {};
    const fields: Record<string, number> = {};
    for (const [key, value] of Object.entries(item)) {
      const spot = Object.hasOwn(HOLDS, key) ? HOLDS[key as keyof typeof HOLDS] : undefined;
      if (spot) {
        if (!Array.isArray(value)) return refuse(`The ${key} of '${own}' have to be a list.`);
        holds[spot] = value.map((one) => find(grid, places, spot, one, `'${own}'`));
      } else if (isWhole(value)) {
        fields[key] = value;
        names.add(key);
      } else return refuse(`'${key}' of '${own}' has to be a whole number.`);
    }
    return { kind: "item", of: name, index, name: own, holds, fields };
  });
  return { name, items, fields: names };
}

type Printed = Pick<Puzzle, "grid" | "places" | "marks" | "sets">;

function readLayer(name: string, file: unknown, known: unknown, { grid, places, marks, sets }: Printed): Layer {
  if (!isRecord(file)) return refuse(`The layer '${name}' has to say where it lies.`);
  const lies = (): { on: PlaceSort; places: readonly (Place | undefined)[] } => {
    const { on } = file;
    if (on === "puzzle") return { on: { is: "places", kind: "puzzle" }, places: [places.puzzle] };
    if (isSpot(on)) return { on: { is: "places", kind: on }, places: places[on] };
    if (on === "inner side" || on === "inner corner") {
      const spot = on === "inner side" ? "side" : "corner";
      return { on: { is: "places", kind: spot }, places: places[spot].map((one) => (grid.inner[spot][one.index] ? one : undefined)) };
    }
    const given = isRecord(on) ? String(on.given) : "";
    const mark = marks.get(given);
    if (mark && mark.on.kind !== "puzzle") {
      const spot = mark.on.kind as Spot;
      return { on: mark.on, places: places[spot].map((one) => (mark.at.has(one.index) ? one : undefined)) };
    }
    const set = sets.get(given);
    return set ? { on: { is: "places", kind: "item", of: given }, places: set.items } : refuse(`The layer '${name}' has to lie on every cell, side, corner, inner side or inner corner, on the puzzle, or on given marks or sets.`);
  };
  const lying = lies();
  const values = readValues(name, file);
  if (file.empty !== undefined && typeof file.empty !== "boolean") refuse(`'empty' of the layer '${name}' is yes or no.`);
  if (file.empty === true && !values) refuse(`The layer '${name}' holds yes or no, so a place cannot be empty as well.`);
  if (file.hidden !== undefined && typeof file.hidden !== "boolean") refuse(`'hidden' of the layer '${name}' is yes or no.`);
  const printed = new Map<number, number | boolean>();
  for (const [one, value] of recordOf(known, `'known' for '${name}'`)) {
    const at = lying.places.find((other) => other?.name === one) ?? refuse(`'known' holds '${one}' for '${name}', but '${name}' does not lie there.`);
    if (values ? !(isWhole(value) && values.includes(value)) : typeof value !== "boolean") refuse(`'known' says ${JSON.stringify(value)} for '${name}' on '${one}', which it cannot be.`);
    printed.set(at.index, value as number | boolean);
  }
  return { name, on: lying.on, places: lying.places, values, empty: file.empty === true, hidden: file.hidden === true, known: printed };
}

function readValues(name: string, file: Fields): readonly number[] | null {
  const { from, to, values } = file;
  if (values !== undefined) {
    if (!Array.isArray(values) || !values.length || !values.every(isWhole) || new Set(values).size !== values.length) return refuse(`The values of the layer '${name}' have to be different whole numbers.`);
    return [...values as number[]].sort((a, b) => a - b);
  }
  if (from === undefined && to === undefined) return null;
  if (!isWhole(from) || !isWhole(to) || from > to || to - from >= 1000) return refuse(`The layer '${name}' needs whole numbers 'from' and 'to', at most 1000 of them.`);
  return Array.from({ length: to - from + 1 }, (_, k) => from + k);
}
