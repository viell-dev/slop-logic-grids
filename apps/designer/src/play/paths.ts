/** Trace compares the sides of the grid. Connect compares stretches, unless the author kept whole lines apart. */
import { kindOf, placeOf, type BorderLook, type Key, type LineLook, type LineMark, type Mark } from "../document/design";
import type { DesignDocument } from "../document/document";
import { STANDARD } from "../document/inks";
import { stretchName, stretchesOf } from "../document/lines";
import { looksLike, sameSort } from "../document/rules";
import type { Field } from "../geometry/fields";
import { halfName, readPlace, type Place } from "../geometry/names";
import { linked } from "../strokes/lineStops";
import { printed } from "./brushes";

export type PathLook = BorderLook | LineLook;
interface Places {
  grids: string[];
  given: Map<string, Mark[]>;
}
export type Pen = Places & (
  | { name: "Trace"; choices: BorderLook[]; cuts: boolean }
  | { name: "Connect"; choices: LineLook[] }
);

export const lookKey = (look: PathLook) =>
  JSON.stringify([look.ink, look.width, look.dash, ...("ends" in look ? [...look.ends, !!look.apart] : [])]);

/** Compare a whole side just as if it were drawn in two steps with Shift. */
export function parts(place: Place): Place[] {
  return readPlace(place)?.kind === "side" ? [halfName(place, 0), halfName(place, 1)] : [place];
}

export function onGrid(field: Field, place: Place): boolean {
  const read = readPlace(place);
  return printed(field, read?.kind === "half" ? read.side : place);
}

/** A drag kept apart has no branches. Read the whole walk in either direction, including repeated stops. */
export function route(run: readonly Place[]): string {
  const forward = run.join(" ");
  const back = run.toReversed().join(" ");
  return forward < back ? forward : back;
}

interface Comparison {
  anySide?: boolean;
  anyLine?: boolean;
  separate?: boolean;
  directed?: boolean;
}

export function pathList(marks: ReadonlyMap<Key, Mark>, options: Comparison = {}): Set<string> {
  const list = new Set<string>();
  for (const [key, mark] of marks) {
    if (kindOf(key) === "border") {
      const look = options.anySide === false ? lookKey(mark.look as BorderLook) : "";
      for (const part of parts(placeOf(key))) list.add(`side|${part}|${look}`);
    } else if ("runs" in mark) {
      const { ends, apart } = mark.look;
      const directs = (end: string) => end === "arrow" || end === "bulb";
      const directed = options.directed && directs(ends[0]) !== directs(ends[1]);
      const reverse = directed && directs(ends[1]);
      const look = options.anyLine ? "" : lookKey(reverse ? { ...mark.look, ends: [ends[1], ends[0]] } : mark.look);
      for (const stops of mark.runs) {
        const run = reverse ? stops.toReversed() : stops;
        if (options.separate ?? apart) list.add(`line|${directed ? run.join(" ") : route(run)}|${look}`);
        else for (let i = 1; i < run.length; i++) {
          const a = run[i - 1]!, b = run[i]!;
          list.add(`pair|${directed ? a + " " + b : stretchName(a, b)}|${look}`);
        }
      }
    }
  }
  return list;
}

/** A separate highlight locks its whole route. Its pairs also rule out crosses, but can carry another word. */
function units(key: Key, mark: Mark): string[] {
  if (!("runs" in mark)) return parts(placeOf(key));
  const pairs = [...stretchesOf(mark)];
  if (mark.look.apart) pairs.push("word|" + route(mark.runs[0]!));
  return pairs;
}

function fieldFor(document: DesignDocument, key: Key, mark: Mark) {
  if (!("runs" in mark)) {
    const place = placeOf(key);
    const field = document.fields.of(place);
    return field && onGrid(field, place) ? field : undefined;
  }
  const field = document.fields.of(mark.runs[0]![0]!);
  if (!field || (mark.look.apart && mark.runs.length !== 1)) return;
  for (const run of mark.runs) {
    if (!run.every((cell) => field.cells.has(cell))) return;
    for (let i = 1; i < run.length; i++) {
      if (!linked(field.lattice, run[i - 1]!, run[i]!)) return;
      if (mark.look.apart && run[i - 2] === run[i]) return;
    }
  }
  return field;
}

export function pensFor(document: DesignDocument, additions: Map<Key, Mark>, miss: (reason: string, key: Key) => void) {
  const pens: Pen[] = [];
  const givens = new Map<Key, Mark>();
  for (const kind of ["border", "line"] as const) {
    const valid = new Map<Key, Mark>();
    const on = new Set<string>();
    const choices = new Map<string, PathLook>();
    let cuts = false;
    for (const [key, mark] of additions) {
      if (kindOf(key) !== kind) continue;
      const field = fieldFor(document, key, mark);
      if (!field) {
        miss(kind === "border" ? "Trace needs a side or cut on the grid"
          : "Connect needs a path through touching cells on one grid, with each separate line in one drag", key);
        continue;
      }
      valid.set(key, mark);
      on.add(field.id);
      if (kind === "border" && readPlace(placeOf(key))?.kind !== "side") cuts = true;
      const look = mark.look as PathLook;
      choices.set(lookKey(look), look);
    }
    if (!valid.size) continue;
    const grids = [...document.grids.keys()].filter((id) => on.has(id));
    const given = new Map<string, Mark[]>();
    const used = new Map<string, Mark[]>();
    for (const [key, mark] of document.marks("start")) {
      if (kindOf(key) !== kind || !choices.has(lookKey(mark.look as PathLook))) continue;
      const field = fieldFor(document, key, mark);
      if (!field || !on.has(field.id)) continue;
      givens.set(key, mark);
      for (const unit of units(key, mark)) given.set(unit, [...(given.get(unit) ?? []), mark]);
    }
    for (const [key, mark] of valid) {
      for (const unit of units(key, mark)) {
        const conflicts = (other: Mark) => sameSort(kind, mark, other, unit) && !looksLike(mark, other);
        const locked = given.get(unit)?.some(conflicts);
        if (locked || used.get(unit)?.some(conflicts)) {
          miss(locked ? "A different answer is locked in Start" : "Two answers on the same stretch", key);
          break;
        }
        used.set(unit, [...(used.get(unit) ?? []), mark]);
      }
    }
    const palette = [...STANDARD.map(({ ink }) => ink), ...document.colours, "auto"];
    const ordered = [...choices.keys()].sort().map((key) => choices.get(key)!)
      .sort((a, b) => palette.indexOf(a.ink) - palette.indexOf(b.ink));
    pens.push(kind === "border" ? { name: "Trace", choices: ordered, grids, given, cuts }
      : { name: "Connect", choices: ordered as LineLook[], grids, given });
  }
  // Start is common to both lists. A line may pass over a printed stretch in End.
  let expected: Set<string> | undefined;
  let common: Set<string> | undefined;
  function samePaths(marks: ReadonlyMap<Key, Mark>) {
    common ??= pathList(givens);
    expected ??= pathList(additions);
    const drawn = pathList(marks);
    for (const item of expected) if (!drawn.has(item) && !common.has(item)) return false;
    for (const item of drawn) if (!expected.has(item) && !common.has(item)) return false;
    return true;
  }
  return { pens, samePaths };
}
