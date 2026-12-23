import type { Comparison, Condition, Conditions } from "@logic-grids/solver";

/** A yes or no that the solver finds: the number of a variable, negative for its opposite. */
export type Literal = number;
export const YES: Literal = 1;
export const NO: Literal = -1;

/**
 * A number that the solver finds: `k`, plus whole-number variables and yes-or-no variables, each times its factor. A
 * number without variables is known. `there` tells whether there is a number at all.
 */
export interface Sum {
  readonly k: number;
  readonly ints: readonly (readonly [times: number, int: number])[];
  readonly lits: readonly (readonly [times: number, variable: number])[];
  readonly low: number;
  readonly high: number;
  readonly there: Literal;
}

/** What follows when a helper is true, and when it is false. */
export type Halves = readonly [ifTrue: readonly Condition[], ifFalse: readonly Condition[]];
/** Numbers that all differ whenever `lit` holds, and the conditions that say so value by value. */
export interface Distinct { readonly lit: Literal; readonly ints: readonly number[]; readonly says: readonly Condition[] }

/** Collects the conditions for the solver, and never says the same thing twice. */
export class Model {
  readonly conditions: Conditions = { bools: 1, ints: [], show: [], rules: [["or", [YES]]] };
  readonly helpers = new Map<Literal, Halves>();
  readonly distincts: Distinct[] = [];
  private readonly made = new Map<string, unknown>();

  /** Makes something once, however often it is asked for. */
  once<R>(key: string, make: () => R): R {
    if (!this.made.has(key)) this.made.set(key, make());
    return this.made.get(key) as R;
  }

  bool(): Literal { return (this.conditions.bools += 1); }
  int(low: number, high: number): number { return this.conditions.ints.push([low, high]) - 1; }
  range(int: number): readonly [number, number] { return this.conditions.ints[int]!; }
  add(condition: Condition): Condition { this.conditions.rules.push(condition); return condition; }
  /** One of these has to hold. */
  require(...anyOf: Literal[]): void { if (!anyOf.includes(YES)) this.add(["or", anyOf.filter((lit) => lit !== NO)]); }

  /** "This variable has this value." */
  is(int: number, value: number): Literal {
    const [low, high] = this.range(int);
    if (value < low || value > high) return NO;
    if (low === high) return YES;
    return this.once(`is ${int} ${value}`, () => {
      const lit = this.bool();
      this.add(["is", lit, int, value]);
      return lit;
    });
  }

  and(list: readonly Literal[]): Literal {
    const all = new Set<Literal>();
    for (const lit of list) {
      if (lit === NO || all.has(-lit)) return NO;
      if (lit !== YES) all.add(lit);
    }
    const parts = [...all];
    if (parts.length < 2) return parts[0] ?? YES;
    const key = (of: readonly Literal[]) => `and ${[...of].sort((a, b) => a - b).join()}`;
    return this.once(key(parts), () => {
      // A list that is one longer than an earlier one builds on it, as with the cells that are seen along a line.
      const shorter = parts.length > 2 ? this.made.get(key(parts.slice(0, -1))) as Literal | undefined : undefined;
      const from = shorter === undefined ? parts : [shorter, parts.at(-1)!];
      const lit = this.bool();
      this.helpers.set(lit, [
        from.map((part) => this.add(["or", [-lit, part]])),
        [this.add(["or", [lit, ...from.map((part) => -part)]])],
      ]);
      return lit;
    });
  }
  or(list: readonly Literal[]): Literal { return -this.and(list.map((lit) => -lit)); }

  known(k: number): Sum { return { k, ints: [], lits: [], low: k, high: k, there: YES }; }
  ofInt(int: number, there: Literal = YES): Sum {
    const [low, high] = this.range(int);
    return low === high ? { ...this.known(low), there } : { k: 0, ints: [[1, int]], lits: [], low, high, there };
  }
  fresh(low: number, high: number): Sum { return this.ofInt(this.int(low, high)); }
  ofTruth(lit: Literal): Sum {
    if (lit === YES || lit === NO) return this.known(lit === YES ? 1 : 0);
    return { k: lit > 0 ? 0 : 1, ints: [], lits: [[Math.sign(lit), Math.abs(lit)]], low: 0, high: 1, there: YES };
  }

  /** Adds sums, each times its factor. It is there when all of them are. */
  add_(list: readonly (readonly [times: number, sum: Sum])[]): Sum {
    let k = 0;
    const ints = new Map<number, number>();
    const lits = new Map<number, number>();
    for (const [times, sum] of list) {
      k += times * sum.k;
      for (const [own, int] of sum.ints) ints.set(int, (ints.get(int) ?? 0) + times * own);
      for (const [own, lit] of sum.lits) lits.set(lit, (lits.get(lit) ?? 0) + times * own);
    }
    let [low, high] = [k, k];
    const intTerms: [number, number][] = [];
    const litTerms: [number, number][] = [];
    for (const [int, times] of ints) {
      if (times === 0) continue;
      const [a, b] = this.range(int);
      low += Math.min(times * a, times * b);
      high += Math.max(times * a, times * b);
      intTerms.push([times, int]);
    }
    for (const [lit, times] of lits) {
      if (times === 0) continue;
      low += Math.min(0, times);
      high += Math.max(0, times);
      litTerms.push([times, lit]);
    }
    return { k, ints: intTerms, lits: litTerms, low, high, there: this.and(list.map(([, sum]) => sum.there)) };
  }

  /** Compares a sum with a number, whenever `when` holds. */
  say(sum: Sum, op: Comparison, to: number, when: Literal = YES): void {
    if (when === NO) return;
    const lits = sum.lits.map(([times, lit]): [number, Literal] => [times, lit]);
    const ints = sum.ints.map(([times, int]): [number, number] => [times, int]);
    this.add(["sum", lits, ints, op, to - sum.k, when === YES ? 0 : when]);
  }

  /** "It is at most `to`", of a sum that is there. */
  atMost(sum: Sum, to: number): Literal {
    if (sum.high <= to) return YES;
    if (sum.low > to) return NO;
    if (!sum.ints.length && sum.lits.length === 1) {
      const [times, lit] = sum.lits[0]!;
      return times > 0 ? -lit : lit;
    }
    return this.once(`at most ${to - sum.k} ${keyOf(sum)}`, () => {
      const lit = this.bool();
      const { rules } = this.conditions;
      this.say(sum, "<=", to, lit);
      this.say(sum, ">=", to + 1, -lit);
      this.helpers.set(lit, [[rules.at(-2)!], [rules.at(-1)!]]);
      return lit;
    });
  }
  /** "It is `to`", of a sum that is there. */
  equals(sum: Sum, to: number): Literal {
    if (to < sum.low || to > sum.high) return NO;
    const [only] = sum.ints;
    if (only && sum.ints.length === 1 && !sum.lits.length) {
      const value = (to - sum.k) / only[0];
      return Number.isInteger(value) ? this.is(only[1], value) : NO;
    }
    return this.and([this.atMost(sum, to), this.atMost(this.add_([[-1, sum]]), -to)]);
  }

  /** `sum` when `lit` holds, otherwise 0. */
  only(lit: Literal, sum: Sum): Sum {
    if (lit === YES) return sum;
    if (lit === NO) return this.known(0);
    if (!sum.ints.length && !sum.lits.length) return this.add_([[sum.k, this.ofTruth(lit)]]);
    if (!sum.ints.length && sum.k === 0 && sum.lits.length === 1) return this.add_([[sum.lits[0]![0], this.ofTruth(this.and([lit, sum.lits[0]![1]]))]]);
    return this.once(`only ${lit} ${sum.k} ${keyOf(sum)}`, () => {
      const out = this.fresh(Math.min(0, sum.low), Math.max(0, sum.high));
      this.say(this.add_([[1, out], [-1, { ...sum, there: YES }]]), "=", 0, lit);
      this.say(out, "=", 0, -lit);
      return out;
    });
  }
}

const keyOf = (sum: Sum) => `${sum.ints.join(" ")} | ${sum.lits.join(" ")}`;
export const isKnown = (sum: Sum): boolean => !sum.ints.length && !sum.lits.length;
