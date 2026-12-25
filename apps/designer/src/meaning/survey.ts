/** What all answers of a puzzle have on each place, as far as that is known, sorted so that a sheet can show it. */
import type { Entry, Options, Possible } from "@logic-grids/engine";
import type { Key, Mark } from "../document/design";
import type { DesignDocument } from "../document/document";
import type { Place } from "../geometry/names";
import type { Proposal } from "../play/proposal";
import type { Layer, Value } from "./entered";
import { marksOf } from "./onSheet";

/** By the names that the engine has. */
export type Known = Possible["layers"];

/** What stands on one place in some answers. */
export interface Choice {
  place: Place;
  values: Value[];
  /** Whether it stays empty in some of them. */
  empty: boolean;
  /** Whether there could be more, as nobody knows all of it yet. */
  open: boolean;
}
/** One layer of what the player enters. What is printed is none of it. */
export interface Survey {
  /** What stands there in every answer. */
  same: Map<Place, Value>;
  /** Where nothing stands in any of them. */
  never: Place[];
  /** Where something is that is there or not: there in some answers, and not in others. */
  some: Place[];
  several: Choice[];
}

export function surveyOf({ places, printed, numbers }: Layer, known: ReadonlyMap<Place, Options>): Survey {
  const survey: Survey = { same: new Map(), never: [], some: [], several: [] };
  for (const place of places) {
    if (printed.has(place)) continue;
    // Of a place that the engine hasn't come to there is nothing at all.
    const { can, open = [] } = known.get(place) ?? { can: [], open: [null] };
    const values = can.filter((one): one is Value => one !== null && one !== false);
    const empty = values.length < can.length;
    if (open.length || (numbers && values.length + Number(empty) > 1)) survey.several.push({ place, values: numbers ? values : [], empty, open: open.length > 0 });
    else if (!values.length) survey.never.push(place);
    else if (empty) survey.some.push(place);
    else survey.same.set(place, values[0]!);
  }
  return survey;
}

/** Of the same puzzle, two reports are both true. So a place is finished if it is in one of them. */
export function joined(one: Known, other: Known): Known {
  const names = new Set([...Object.keys(one), ...Object.keys(other)]);
  return Object.fromEntries([...names].map((name) => {
    const [left, right] = [one[name] ?? {}, other[name] ?? {}];
    return [name, { ...left, ...Object.fromEntries(Object.entries(right).map(([place, now]) => [place, together(left[place], now)])) }];
  }));
}
function together(before: Options | undefined, now: Options): Options {
  if (!before) return now;
  if (!before.open || !now.open) return now.open ? before : now;
  const can = [...new Set([...before.can, ...now.can])].sort((a, b) => order(a) - order(b));
  const open = before.open.filter((one) => now.open!.includes(one));
  return { can, ...(open.length && { open }) };
}
const order = (entry: Entry): number => (entry === null ? Infinity : Number(entry));

/** The marks for each of some things that can stand on a place. */
export interface Drawn extends Omit<Choice, "values"> { marks: [Key, Mark][] }

/** From so many numbers on, those that follow each other are drawn as `3–9`. */
const MANY = 10;

export function drawnFrom(document: DesignDocument, proposal: Proposal, layer: Layer, { place, values, empty, open }: Choice): Drawn {
  const markFor = (value: Value) => marksOf(document, proposal, layer, new Map([[place, value]]));
  if (layer.tool !== "Write" || layer.names || values.length < MANY) return { place, marks: values.flatMap(markFor), empty, open };
  const marks = runsOf(values as number[]).flatMap((text) => markFor(values[0]!).map(([key, mark]): [Key, Mark] => [key, { ...mark, text } as Mark]));
  return { place, marks, empty, open };
}
/** Numbers in their order as `1`, `3–9` and `12`. */
export function runsOf(numbers: readonly number[]): string[] {
  const runs: [number, number][] = [];
  for (const number of numbers) {
    const last = runs.at(-1);
    if (last?.[1] === number - 1) last[1] = number;
    else runs.push([number, number]);
  }
  return runs.flatMap(([from, to]) => (from === to ? [`${from}`] : to === from + 1 ? [`${from}`, `${to}`] : [`${from}–${to}`]));
}
