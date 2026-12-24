/** Trace compares the sides of the grid. Connect compares stretches, unless the author kept whole lines apart. */
import { kindOf, placeOf, type BorderLook, type Key, type LineLook, type LineMark, type Mark } from "../document/design";
import type { DesignDocument } from "../document/document";
import { choiceKey as lookKey } from "../document/choices";
import { STANDARD } from "../document/inks";
import { stretchName, stretchesOf } from "../document/lines";
import { looksLike, sameSort } from "../document/rules";
import type { Field } from "../geometry/fields";
import { halfName, readPlace, type Place } from "../geometry/names";
import { linked } from "../strokes/lineStops";
import { printed, type Added } from "./brushes";
import { gridsFor } from "./where";
import type { StartRules } from "./locks";

export type PathLook = BorderLook | LineLook;
interface Places {
  grids: string[];
  given: Map<string, Mark[]>;
}
export type Pen = Places & (
  | { name: "Trace"; choices: BorderLook[]; cuts: boolean; sidesOnly?: true }
  | { name: "Connect"; choices: LineLook[]; directed?: true; skip?: Set<Place> }
);

export { lookKey };

const directs = (end: string) => end === "arrow" || end === "bulb";
export const hasDirection = ({ ends }: LineLook) => directs(ends[0]) !== directs(ends[1]);

export function directionHelp(pen: Pen, choice: number): string {
  if (pen.name !== "Connect" || !pen.directed) return "";
  const look = pen.choices[choice - 1];
  if (!look || !hasDirection(look)) return "";
  const [first, last] = look.ends;
  return "Direction counts. Drag " + (directs(first) ? "from the " + first : "towards the " + last) + " end.";
}

/** Separate lines must be drawn as well as compared that way. Auto keeps the author's setting on each look. */
export function grouped(look: LineLook, perLine?: boolean): LineLook {
  if (perLine === undefined || perLine === !!look.apart) return look;
  const { apart, ...plain } = look;
  return perLine ? { ...plain, apart: true } : plain;
}

function lineIdentity(look: LineLook, options: Comparison) {
  const { ends } = look;
  const directed = !!options.directed && hasDirection(look);
  const reverse = directed && directs(ends[1]);
  const style = reverse ? { ...look, ends: [ends[1], ends[0]] as LineLook["ends"] } : look;
  const key = (directed ? "directed|" : "") + (options.anyLine ? "" : lookKey(grouped(style, options.separate)));
  return { key, directed, reverse };
}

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
  anySide?: boolean | undefined;
  anyLine?: boolean | undefined;
  separate?: boolean | undefined;
  directed?: boolean | undefined;
}

interface Walk { run: Place[]; look: string; directed: boolean }
type ExtraPath = { part: Place; width: number } | { run: Place[]; width: number };

/** A shorter highlight can still be one word. It may not borrow the rest from a second word. */
function stretchOf({ run, look, directed }: Walk, words: Walk[]): boolean {
  const fits = (word: Place[], step: number) => word.some((first, start) => {
    if (first !== run[0]) return false;
    const loop = word[0] === word.at(-1);
    const size = word.length - 1;
    return run.every((cell, i) => {
      const index = start + step * i;
      return cell === word[loop ? (index + size) % size : index];
    });
  });
  return words.some((word) => word.look === look && run.length < word.run.length &&
    (fits(word.run, 1) || (!directed && fits(word.run, -1))));
}

function eachPath(
  marks: ReadonlyMap<Key, Mark>, options: Comparison, visit: (item: string, path: ExtraPath, word?: Walk) => void,
) {
  for (const [key, mark] of marks) {
    if (kindOf(key) === "border") {
      const border = mark.look as BorderLook;
      const look = options.anySide === false ? lookKey(border) : "";
      for (const part of parts(placeOf(key))) {
        visit(`side|${part}|${look}`, { part, width: border.width });
      }
    } else if ("runs" in mark) {
      const { key: look, directed, reverse } = lineIdentity(mark.look, options);
      for (const stops of mark.runs) {
        const run = reverse ? stops.toReversed() : stops;
        if (options.separate ?? mark.look.apart) {
          const item = `line|${directed ? run.join(" ") : route(run)}|${look}`;
          visit(item, { run, width: mark.look.width }, { run, look, directed });
        } else for (let i = 1; i < run.length; i++) {
          const a = run[i - 1]!, b = run[i]!;
          const item = `pair|${directed ? a + " " + b : stretchName(a, b)}|${look}`;
          visit(item, { run: [a, b], width: mark.look.width });
        }
      }
    }
  }
}

export function pathList(marks: ReadonlyMap<Key, Mark>, options: Comparison = {}, words?: Walk[]): Set<string> {
  const list = new Set<string>();
  eachPath(marks, options, (item, _, word) => {
    list.add(item);
    if (word) words?.push(word);
  });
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

export function pensFor(document: DesignDocument, additions: Map<Key, Mark>, miss: (reason: string, key: Key) => void, start: StartRules) {
  const pens: Pen[] = [];
  /** What End adds with each tool. Only the author sees that. */
  const drawn = new Map<Pen["name"], Added[]>();
  const suggestedPens = new Set<Pen["name"]>();
  const lineLooks = new Map<string, LineLook>();
  const givens = new Map<Key, Mark>();
  const settings = document.play.answers;
  const options = {
    anySide: settings?.Trace?.anyLook, anyLine: settings?.Connect?.anyLook,
    separate: settings?.Connect?.perLine, directed: settings?.Connect?.directed,
  };
  const prepare = (mark: Mark): Mark => "runs" in mark && options.separate !== undefined
    ? { ...mark, look: grouped(mark.look, options.separate) } : mark;
  const identity = (look: PathLook) => "ends" in look
    ? (look.apart ? "line|" : "pair|") + lineIdentity(look, options).key
    : options.anySide === false ? lookKey(look) : "side";
  let canDirect = false;
  for (const kind of ["border", "line"] as const) {
    const name = kind === "border" ? "Trace" : "Connect";
    const custom = settings?.[name]?.choices;
    const allowed = settings?.[name]?.grids && new Set(settings[name].grids);
    const valid = new Map<Key, Mark>();
    const on = new Set<string>();
    const choices = new Map<string, PathLook>();
    let cuts = false;
    for (const [key, original] of additions) {
      if (kindOf(key) !== kind) continue;
      const mark = prepare(original);
      const field = fieldFor(document, key, options.separate === false ? mark : original);
      if (!field) {
        miss(kind === "border" ? "Trace needs a side or cut on the grid"
          : "Connect needs a path through touching cells on one grid, with each separate line in one drag", key);
        continue;
      }
      on.add(field.id);
      if (kind === "border" && readPlace(placeOf(key))?.kind !== "side") cuts = true;
      const look = mark.look as PathLook;
      choices.set(lookKey(look), look);
      if ("runs" in original) lineLooks.set(lookKey(original.look), original.look);
      if ("ends" in look && hasDirection(look)) canDirect = true;
      if (options.separate && mark !== original && !fieldFor(document, key, mark)) {
        miss("Each separate line needs one continuous drag without branches or backtracking", key);
        continue;
      }
      if (allowed && !allowed.has(field.id)) {
        miss(name + " is off on this grid", key);
        continue;
      }
      valid.set(key, mark);
    }
    if (choices.size) suggestedPens.add(name);
    else if (!custom) continue;
    else for (const [id, grid] of document.grids) if (grid.kind !== "clues") on.add(id);
    if (custom) {
      choices.clear();
      for (const item of custom) if ("dash" in item) {
        const look: PathLook = "ends" in item ? grouped(item, options.separate) : item;
        if ("ends" in item && hasDirection(item)) canDirect = true;
        choices.set(lookKey(look), look);
      }
    }
    const offered = new Set([...choices.values()].map(identity));
    const grids = gridsFor(document, name, on);
    const enabled = allowed ?? on;
    const sidesOnly = kind === "border" && settings?.Trace?.on && !settings.Trace.on.includes("cut");
    const given = new Map<string, Mark[]>();
    const used = new Map<string, Mark[]>();
    for (const [key, original] of document.marks("start")) {
      if (kindOf(key) !== kind) continue;
      const mark = prepare(original);
      const field = fieldFor(document, key, mark);
      if (!field || !enabled.has(field.id) || (sidesOnly && readPlace(placeOf(key))?.kind === "spoke")) continue;
      if (!start.given(name, key, original.look as PathLook, choices.has(lookKey(mark.look as PathLook)))) continue;
      givens.set(key, mark);
      for (const unit of units(key, mark)) given.set(unit, [...(given.get(unit) ?? []), mark]);
    }
    const skip = name === "Connect" ? start.stops(name, grids) : undefined;
    for (const [key, mark] of valid) {
      if (skip?.size && "runs" in mark && mark.runs.some((run) => run.some((cell) => skip.has(cell)))) {
        miss("Connect leaves out a cell on this line", key);
        continue;
      }
      if (sidesOnly && readPlace(placeOf(key))?.kind === "spoke") {
        miss("Trace cannot cut through cells", key);
        continue;
      }
      if (custom && !offered.has(identity(mark.look as PathLook))) {
        miss(kind === "border" ? "Trace does not offer this border" : "Connect does not offer a matching line", key);
        continue;
      }
      for (const unit of units(key, mark)) {
        const conflicts = (other: Mark) => {
          if (!sameSort(kind, mark, other, unit)) return false;
          if (!looksLike(mark, other) && identity(mark.look as PathLook) !== identity(other.look as PathLook)) return true;
          if (!options.directed || !("runs" in mark && "runs" in other) || !hasDirection(mark.look)) return false;
          return directionAt(mark, unit) !== directionAt(other, unit);
        };
        const locked = given.get(unit)?.some(conflicts);
        if (locked || used.get(unit)?.some(conflicts)) {
          miss(locked ? "A different answer is locked in Start" : "Two answers on the same stretch", key);
          break;
        }
        used.set(unit, [...(used.get(unit) ?? []), mark]);
      }
    }
    drawn.set(name, [...valid].map(([key, mark]) => ({ place: placeOf(key), mark })));
    const palette = [...STANDARD.map(({ ink }) => ink), ...document.colours, "auto"];
    const ordered = [...choices.keys()].sort().map((key) => choices.get(key)!)
      .sort((a, b) => palette.indexOf(a.ink) - palette.indexOf(b.ink));
    pens.push(kind === "border" ? { name: "Trace", choices: ordered, grids, given, cuts, ...(sidesOnly && { sidesOnly: true as const }) }
      : { name: "Connect", choices: ordered as LineLook[], grids, given, ...(skip?.size && { skip }),
        ...(options.directed && canDirect && { directed: true as const }) });
  }
  // Start is common to both lists. A line may pass over a printed stretch in End.
  const words: Walk[] = [];
  let lists: { expected: Set<string>; common: Set<string> } | undefined;
  function answer() {
    return lists ??= { expected: pathList(additions, options, words), common: pathList(givens, options, words) };
  }
  function samePaths(marks: ReadonlyMap<Key, Mark>) {
    const { expected, common } = answer();
    const drawn = pathList(marks, options);
    for (const item of expected) if (!drawn.has(item) && !common.has(item)) return false;
    for (const item of drawn) if (!expected.has(item) && !common.has(item)) return false;
    return true;
  }
  function extraPaths(marks: ReadonlyMap<Key, Mark>) {
    const { expected, common } = answer();
    const extra: ExtraPath[] = [];
    eachPath(marks, options, (item, path, word) => {
      if (!expected.has(item) && !common.has(item) && !(word && stretchOf(word, words))) extra.push(path);
    });
    return extra;
  }
  return { pens, suggestedPens, drawn, lineLooks, canDirect, samePaths, extraPaths };
}

function directionAt(mark: LineMark, unit: string): string | undefined {
  for (const run of mark.runs) for (let i = 1; i < run.length; i++) {
    const a = run[i - 1]!, b = run[i]!;
    if (stretchName(a, b) === unit) return directs(mark.look.ends[0]) ? a : b;
  }
}
