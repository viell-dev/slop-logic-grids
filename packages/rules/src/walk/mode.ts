import type { Layer, Place } from "../form/puzzle.ts";

export type Comparison = "=" | "!=" | "<" | "<=" | ">" | ">=";
/** 1 where a truth is required, -1 where its opposite is, 0 where it is only read. */
export type Way = 1 | -1 | 0;

/**
 * What a yes or no (`T`) and a number (`N`) are, and how to work with them. For the checker they are plain values. For
 * the translation they stand for something that the solver has yet to find.
 *
 * A number can be missing, as on an empty cell. What is worked out from a missing number is missing too, and no
 * comparison with it holds, not even `!=`.
 */
export interface Mode<T, N> {
  truth(value: boolean): T;
  /** What is certain already, or null. */
  known(truth: T): boolean | null;
  and(list: readonly T[]): T;
  or(list: readonly T[]): T;
  not(truth: T): T;
  same(a: T, b: T): T;

  number(value: number | null): N;
  /** 1 for yes, 0 for no. */
  asNumber(truth: T): N;
  isThere(number: N): T;
  /** Adds the numbers of those that are `on`, each times its factor. */
  total(list: readonly { on: T; times: number; is: N }[]): N;
  times(a: N, b: N): N;
  /** Missing when none is `on`. */
  extreme(which: "least" | "most", list: readonly { on: T; is: N }[]): N;
  compare(op: Comparison, a: N, b: N): T;
  /** Whether those that are `on` all have a number, and no two the same. */
  distinct(list: readonly { on: T; is: N }[]): T;

  value(layer: Layer, place: Place): { truth: T } | { number: N };
  /** Whether the nodes that are on hang together through links between two of them. */
  connected(on: readonly T[], links: readonly (readonly [number, number])[], way: Way): T;
}
