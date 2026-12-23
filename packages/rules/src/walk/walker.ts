import type { Node, PieceNode } from "../form/piece.ts";
import type { Place, Puzzle, Rule } from "../form/puzzle.ts";
import type { Mode, Way } from "./mode.ts";

export type { Way } from "./mode.ts";

/** A place with the truth that it is among those we speak of. */
export interface Member<T> { readonly place: Place; readonly on: T }
export type Value<T, N> =
  | { readonly is: "truth"; readonly truth: T }
  | { readonly is: "number"; readonly number: N }
  | { readonly is: "place"; readonly place: Place }
  | { readonly is: "places"; readonly places: readonly Member<T>[] };
/** What the names in use stand for, by position. */
export type Env<T, N> = readonly Value<T, N>[];

/** One place that a rule speaks about, and whether the rule holds there. `on` tells whether it speaks about it at all. */
export interface Case<T> { readonly place: Place | null; readonly on: T; readonly holds: T }

/** Works out what the trees of a puzzle mean, in one mode. */
export class Walker<T, N> {
  readonly puzzle: Puzzle;
  readonly mode: Mode<T, N>;

  constructor(puzzle: Puzzle, mode: Mode<T, N>) {
    this.puzzle = puzzle;
    this.mode = mode;
  }

  value(node: Node, env: Env<T, N>, way: Way): Value<T, N> {
    switch (node.is) {
      case "piece": return node.piece.mean(this, node, env, way);
      case "number": return { is: "number", number: this.mode.number(node.value) };
      case "truth": return { is: "truth", truth: this.mode.truth(node.value === 1) };
      case "name": return env[node.value]!;
    }
  }

  truth(node: Node, env: Env<T, N>, way: Way = 0): T {
    const value = this.value(node, env, way);
    if (value.is !== "truth") throw new Error(`Expected a yes or no, not ${value.is}.`);
    return value.truth;
  }

  /** A yes counts as 1 and a no as 0. */
  number(node: Node, env: Env<T, N>): N {
    const value = this.value(node, env, 0);
    if (value.is === "truth") return this.mode.asNumber(value.truth);
    if (value.is !== "number") throw new Error(`Expected a number, not ${value.is}.`);
    return value.number;
  }

  place(node: Node, env: Env<T, N>): Place {
    const value = this.value(node, env, 0);
    if (value.is !== "place") throw new Error(`Expected a place, not ${value.is}.`);
    return value.place;
  }

  /** Places that are certainly not meant are left out, so that nothing is asked about them. */
  places(node: Node, env: Env<T, N>): readonly Member<T>[] {
    const value = this.value(node, env, 0);
    if (value.is === "place") return [{ place: value.place, on: this.mode.truth(true) }];
    if (value.is !== "places") throw new Error(`Expected places, not ${value.is}.`);
    return value.places.filter(({ on }) => this.mode.known(on) !== false);
  }

  /** Goes through places under a new name. */
  each<R>(node: Node, name: number, env: Env<T, N>, of: (member: Member<T>, inside: Env<T, N>) => R): R[] {
    return this.places(node, env).map((member) => of(member, bind(env, name, { is: "place", place: member.place })));
  }

  /** The places that a rule speaks about, with what it says of each. */
  cases(rule: Rule): Case<T>[] {
    const way = rule.claim ? 0 : 1;
    const { mode } = this;
    if (!rule.each) return [{ place: null, on: mode.truth(true), holds: this.truth(rule.must, [], way) }];
    return this.each(rule.each, 0, [], ({ place, on }, env) => ({ place, on, holds: this.truth(rule.must, env, way) }));
  }
}

export function bind<T, N>(env: Env<T, N>, name: number, value: Value<T, N>): Env<T, N> {
  const inside = env.slice(0, name);
  inside[name] = value;
  return inside;
}

/** The parts of a node that are trees. The reader has made sure of it. */
export const tree = (node: PieceNode, k: number): Node => node.parts[k] as Node;
export const has = (node: PieceNode, k: number): boolean => node.parts[k] !== undefined;
export const word = (node: PieceNode, k: number): string => node.parts[k] as string;
export const name = (node: PieceNode, k: number): number => node.parts[k] as number;
