import type { Answer, Layer, Place, Puzzle } from "../form/puzzle.ts";
import type { Comparison, Mode, Way } from "../walk/mode.ts";
import { NO, YES, isKnown, type Literal, type Model, type Sum } from "./model.ts";

/** A rule that the solver cannot be asked about, and why. */
export class CannotSay extends Error {
  rule: number | undefined;
}

/** Where the solver keeps what stands on a place. */
export type Held = { readonly truth: Literal } | { readonly int: number; readonly there: Literal } | { readonly printed: number | boolean };

/** Counting value by value pays off only for few values. */
const FEW_VALUES = 40;

/** The translation: a yes or no is a variable of the solver, and a number a sum of variables. */
export class Open implements Mode<Literal, Sum> {
  private readonly held = new Map<string, readonly (Held | undefined)[]>();

  readonly model: Model;

  private readonly layers: Puzzle["layers"];

  constructor(puzzle: Puzzle, model: Model) {
    this.model = model;
    this.layers = puzzle.layers;
    for (const layer of puzzle.layers.values()) this.held.set(layer.name, layer.places.map((place) => place && this.hold(layer, place)));
  }

  private hold(layer: Layer, place: Place): Held {
    const { model } = this;
    const { show } = model.conditions;
    const printed = layer.known.get(place.index);
    if (printed !== undefined) return { printed };
    const { values } = layer;
    if (!values) {
      const truth = model.bool();
      if (!layer.hidden) show.push(truth);
      return { truth };
    }
    const [low, high] = [values[0]!, values.at(-1)!];
    const int = model.int(low, high);
    const there = layer.empty ? model.bool() : YES;
    // An empty place has one spelling for the solver, so that it is not mistaken for several.
    if (there !== YES) model.require(there, model.is(int, low));
    if (there !== YES && !layer.hidden) show.push(there);
    for (let value = low; value <= high; value += 1) {
      const is = model.is(int, value);
      if (!values.includes(value)) model.require(-is);
      else if (!layer.hidden && is !== YES) show.push(is);
    }
    return { int, there };
  }
  holds(layer: Layer, place: Place): Held { return this.held.get(layer.name)![place.index]!; }

  /** What holds when the solution is this answer. Hidden layers are left open. */
  says(answer: Answer): Literal[] {
    return [...this.held].flatMap(([name, list]) => {
      const layer = this.layers.get(name)!;
      return layer.hidden ? [] : list.flatMap((held, index): Literal[] => {
        const value = answer.get(name)?.[index] ?? null;
        if (!held) return [];
        if ("printed" in held) return [this.truth(held.printed === value)];
        if ("truth" in held) return typeof value === "boolean" ? [value ? held.truth : -held.truth] : [NO];
        return typeof value === "number" ? [held.there, this.model.is(held.int, value)] : [value === null ? -held.there : NO];
      });
    });
  }

  value(layer: Layer, place: Place): { truth: Literal } | { number: Sum } {
    const held = this.held.get(layer.name)![place.index];
    if (!held) return layer.values ? { number: this.number(null) } : { truth: NO };
    if ("truth" in held) return held;
    if ("int" in held) return { number: this.model.ofInt(held.int, held.there) };
    return typeof held.printed === "boolean" ? { truth: this.truth(held.printed) } : { number: this.number(held.printed) };
  }

  truth(value: boolean): Literal { return value ? YES : NO; }
  known(truth: Literal): boolean | null { return truth === YES ? true : truth === NO ? false : null; }
  and(list: readonly Literal[]): Literal { return this.model.and(list); }
  or(list: readonly Literal[]): Literal { return this.model.or(list); }
  not(truth: Literal): Literal { return -truth; }
  same(a: Literal, b: Literal): Literal {
    return this.or([this.and([a, b]), this.and([-a, -b])]);
  }

  number(value: number | null): Sum { return value === null ? { ...this.model.known(0), there: NO } : this.model.known(value); }
  asNumber(truth: Literal): Sum { return this.model.ofTruth(truth); }
  isThere(number: Sum): Literal { return number.there; }

  total(list: readonly { on: Literal; times: number; is: Sum }[]): Sum {
    const { model } = this;
    const sum = model.add_(list.map(({ on, times, is }) => [times, { ...model.only(on, is), there: YES }]));
    return { ...sum, there: this.allThere(list) };
  }
  /** Whether every number that counts is there. */
  private allThere(list: readonly { on: Literal; is: Sum }[]): Literal {
    return this.and(list.map(({ on, is }) => this.or([-on, is.there])));
  }

  times(a: Sum, b: Sum): Sum {
    const { model } = this;
    const there = this.and([a.there, b.there]);
    if (isKnown(a) || isKnown(b)) return { ...(isKnown(a) ? model.add_([[a.k, b]]) : model.add_([[b.k, a]])), there };
    // One of them is taken value by value, and the other counts that often.
    const [few, other] = a.high - a.low <= b.high - b.low ? [a, b] : [b, a];
    const parts: [number, Sum][] = [];
    for (let value = few.low; value <= few.high; value += 1) if (value !== 0) parts.push([value, model.only(model.equals(few, value), { ...other, there: YES })]);
    return { ...model.add_(parts), there };
  }

  extreme(which: "least" | "most", list: readonly { on: Literal; is: Sum }[]): Sum {
    const { model } = this;
    const items = list.filter(({ on, is }) => on !== NO && is.there !== NO);
    const there = this.and([this.or(list.map(({ on }) => on)), this.allThere(list)]);
    if (there === NO) return this.number(null);
    if (items.length === 1) return { ...items[0]!.is, there };
    if (items.every(({ on, is }) => on === YES && isKnown(is))) return { ...model.known(Math[which === "least" ? "min" : "max"](...items.map(({ is }) => is.k))), there };
    const out = model.fresh(Math.min(...items.map(({ is }) => is.low)), Math.max(...items.map(({ is }) => is.high)));
    const beyond = which === "least" ? "<=" : ">=";
    for (const { on, is } of items) model.require(-on, this.compared(beyond, out, is));
    // It is one of them, unless there is none.
    model.require(-there, ...items.map(({ on, is }) => this.and([on, this.compared("=", out, is)])));
    return { ...out, there };
  }

  compare(op: Comparison, a: Sum, b: Sum): Literal {
    const there = this.and([a.there, b.there]);
    return there === NO ? NO : this.and([there, this.compared(op, a, b)]);
  }
  /** Compares two numbers that are there. */
  private compared(op: Comparison, a: Sum, b: Sum): Literal {
    const { model } = this;
    const apart = model.add_([[1, { ...a, there: YES }], [-1, { ...b, there: YES }]]);
    const back = () => model.add_([[-1, apart]]);
    switch (op) {
      case "=": return model.equals(apart, 0);
      case "!=": return -model.equals(apart, 0);
      case "<=": return model.atMost(apart, 0);
      case "<": return model.atMost(apart, -1);
      case ">=": return model.atMost(back(), 0);
      case ">": return model.atMost(back(), -1);
    }
  }

  distinct(list: readonly { on: Literal; is: Sum }[]): Literal {
    const { model } = this;
    const there = this.allThere(list);
    const items = list.filter(({ on, is }) => on !== NO && is.there !== NO);
    if (items.length < 2 || there === NO) return there;
    const [low, high] = [Math.min(...items.map(({ is }) => is.low)), Math.max(...items.map(({ is }) => is.high))];
    if (high - low >= FEW_VALUES) {
      return this.and([there, ...items.flatMap((a, i) => items.slice(i + 1).map((b) => this.or([-a.on, -b.on, this.compared("!=", a.is, b.is)])))]);
    }
    const once: Literal[] = [];
    for (let value = low; value <= high; value += 1) {
      const shows = items.map(({ on, is }): [number, Sum] => [1, model.ofTruth(this.and([on, is.there, model.equals(is, value)]))]);
      once.push(model.atMost(model.add_(shows), 1));
    }
    const lit = this.and(once);
    // The solver has a rule of its own for numbers that all differ.
    if (items.every(({ on, is }) => on === YES && is.there === YES && !is.lits.length && is.ints.length === 1 && is.ints[0]![0] === 1 && is.k === items[0]!.is.k)) {
      model.distincts.push({ lit, ints: items.map(({ is }) => is.ints[0]![1]), says: once.flatMap((one) => model.helpers.get(one)?.[0] ?? []) });
    }
    return this.and([there, lit]);
  }

  connected(on: readonly Literal[], links: readonly (readonly [number, number])[], way: Way): Literal {
    if (on.every((lit) => lit === NO)) return YES;
    if (way !== 1) throw new CannotSay("Whether things hang together can only be required so far, not denied or counted.");
    const { model } = this;
    const lit = model.bool();
    model.add(["connected", on.map((one) => this.and([lit, one])), links.map(([a, b]) => [a, b])]);
    return lit;
  }
}
