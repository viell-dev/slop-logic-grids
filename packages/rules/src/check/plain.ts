import type { Answer, Layer, Place } from "../form/puzzle.ts";
import type { Comparison, Mode } from "../walk/mode.ts";

const COMPARE: Readonly<Record<Comparison, (a: number, b: number) => boolean>> = {
  "=": (a, b) => a === b, "!=": (a, b) => a !== b, "<": (a, b) => a < b, "<=": (a, b) => a <= b, ">": (a, b) => a > b, ">=": (a, b) => a >= b,
};

/** The checker: a yes or no is just that, a number is a number, and a missing one is null. */
export class Plain implements Mode<boolean, number | null> {
  /** `answer` holds the hidden layers too. */
  private readonly answer: Answer;

  constructor(answer: Answer) { this.answer = answer; }

  truth(value: boolean): boolean { return value; }
  known(truth: boolean): boolean { return truth; }
  and(list: readonly boolean[]): boolean { return !list.includes(false); }
  or(list: readonly boolean[]): boolean { return list.includes(true); }
  not(truth: boolean): boolean { return !truth; }
  same(a: boolean, b: boolean): boolean { return a === b; }

  number(value: number | null): number | null { return value; }
  asNumber(truth: boolean): number { return truth ? 1 : 0; }
  isThere(number: number | null): boolean { return number !== null; }
  total(list: readonly { on: boolean; times: number; is: number | null }[]): number | null {
    let sum = 0;
    for (const { on, times, is } of list) {
      if (!on) continue;
      if (is === null) return null;
      sum += times * is;
    }
    return sum;
  }
  times(a: number | null, b: number | null): number | null { return a === null || b === null ? null : a * b; }
  extreme(which: "least" | "most", list: readonly { on: boolean; is: number | null }[]): number | null {
    const numbers = list.filter(({ on }) => on).map(({ is }) => is);
    if (!numbers.length || numbers.includes(null)) return null;
    return (numbers as number[]).reduce((a, b) => (which === "least" ? Math.min(a, b) : Math.max(a, b)));
  }
  compare(op: Comparison, a: number | null, b: number | null): boolean { return a !== null && b !== null && COMPARE[op](a, b); }
  distinct(list: readonly { on: boolean; is: number | null }[]): boolean {
    const numbers = list.filter(({ on }) => on).map(({ is }) => is);
    return !numbers.includes(null) && new Set(numbers).size === numbers.length;
  }

  value(layer: Layer, place: Place): { truth: boolean } | { number: number | null } {
    const value = this.answer.get(layer.name)?.[place.index] ?? null;
    return layer.values ? { number: value as number | null } : { truth: value === true };
  }

  connected(on: readonly boolean[], links: readonly (readonly [number, number])[]): boolean {
    const next = on.map((): number[] => []);
    for (const [a, b] of links) if (on[a] && on[b]) { next[a]!.push(b); next[b]!.push(a); }
    const seen = new Set([on.indexOf(true)]);
    for (const one of seen) if (one >= 0) for (const other of next[one]!) seen.add(other);
    return on.every((is, i) => !is || seen.has(i));
  }
}
