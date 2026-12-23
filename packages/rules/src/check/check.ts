import type { Answer, Layer, Place, Puzzle } from "../form/puzzle.ts";
import { Walker } from "../walk/walker.ts";
import { Plain } from "./plain.ts";

/** A rule that an answer breaks, or a layer that is not filled in as it has to be, with the places where. */
export interface Broken {
  readonly rule?: number;
  readonly layer?: string;
  readonly places: readonly Place[];
}

/** Whether a place of a layer holds something that it can hold, and what is printed there. */
function fits(layer: Layer, place: Place, value: number | boolean | null): boolean {
  const printed = layer.known.get(place.index);
  if (printed !== undefined) return value === printed;
  if (!layer.values) return typeof value === "boolean";
  return value === null ? layer.empty : layer.values.includes(value as number);
}

/** What an answer breaks. The answer holds the hidden layers too. */
export function check(puzzle: Puzzle, answer: Answer): Broken[] {
  const broken: Broken[] = [];
  for (const layer of puzzle.layers.values()) {
    const places = layer.places.filter((place) => place !== undefined).filter((place) => !fits(layer, place, answer.get(layer.name)?.[place.index] ?? null));
    if (places.length) broken.push({ layer: layer.name, places });
  }
  const walker = new Walker(puzzle, new Plain(answer));
  for (const rule of puzzle.rules) {
    if (rule.claim) continue;
    const wrong = walker.cases(rule).filter(({ on, holds }) => on && !holds);
    if (wrong.length) broken.push({ rule: rule.index, places: wrong.flatMap(({ place }) => place ?? []) });
  }
  return broken;
}

/** What a player would see of an answer. Two answers with the same view are one answer. */
export function view(puzzle: Puzzle, answer: Answer): string {
  return [...puzzle.layers.values()].filter((layer) => !layer.hidden)
    .map((layer) => layer.places.map((place) => (place ? String(answer.get(layer.name)?.[place.index] ?? "-") : "")).join(" ")).join(" | ");
}

/**
 * Every answer that a player could tell apart, found by trying everything. Only for tiny puzzles, and the yardstick for
 * everything else: it knows the rules, and nothing about solving.
 */
export function everyAnswer(puzzle: Puzzle, most = 2_000_000): Map<string, Answer> {
  const answer = new Map([...puzzle.layers.values()].map((layer) => [layer.name, layer.places.map((): number | boolean | null => null)]));
  const open: { list: (number | boolean | null)[]; index: number; values: readonly (number | boolean | null)[] }[] = [];
  for (const layer of puzzle.layers.values()) {
    const list = answer.get(layer.name)!;
    for (const place of layer.places) {
      if (!place) continue;
      const printed = layer.known.get(place.index);
      if (printed !== undefined) list[place.index] = printed;
      else open.push({ list, index: place.index, values: layer.values ? [...layer.values, ...(layer.empty ? [null] : [])] : [false, true] });
    }
  }
  const count = open.reduce((all, { values }) => all * values.length, 1);
  if (count > most) throw new Error(`Trying everything would take ${count} answers.`);
  const walker = new Walker(puzzle, new Plain(answer));
  const rules = puzzle.rules.filter((rule) => !rule.claim);
  const found = new Map<string, Answer>();
  for (let n = 0; n < count; n += 1) {
    let rest = n;
    for (const { list, index, values } of open) {
      list[index] = values[rest % values.length]!;
      rest = Math.floor(rest / values.length);
    }
    if (rules.every((rule) => walker.cases(rule).every(({ on, holds }) => !on || holds))) {
      const seen = view(puzzle, answer);
      if (!found.has(seen)) found.set(seen, new Map([...answer].map(([name, list]) => [name, [...list]])));
    }
  }
  return found;
}
