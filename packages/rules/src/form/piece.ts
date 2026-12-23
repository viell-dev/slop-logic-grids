import type { Env, Value, Walker, Way } from "../walk/walker.ts";
import type { Puzzle } from "./puzzle.ts";
import type { Sort } from "./sort.ts";

/** One part that a piece takes. */
export type Slot = (
  /** A new name for "the one we look at". `from` is the part with the places it goes through. */
  | { readonly is: "new"; readonly from: number }
  /** A tree. It knows the new names of its piece, unless it is `outside` of them. */
  | { readonly is: "place" | "places" | "number" | "truth" | "value"; readonly outside?: true }
  /** A fixed word. */
  | { readonly is: "word"; readonly words: (puzzle: Puzzle) => readonly string[]; readonly what: string }
  /** The name of something in the puzzle. */
  | { readonly is: "name"; readonly of: readonly Named[] }
) & { readonly optional?: true; readonly many?: true };

/** A `field` is a number written on the items of a set, such as the total of a cage. */
export type Named = "layer" | "mark" | "set" | "field" | "rule";

/**
 * A piece that rules are built from: what it takes, what it gives, its words and its meaning. The checker and the
 * translation to conditions both use this one meaning. They differ in what a yes or no and a number are for them.
 */
export interface Piece {
  readonly name: string;
  readonly takes: readonly Slot[];
  /** What it gives, or a complaint about its parts in plain words. */
  gives(parts: readonly Part[], puzzle: Puzzle): Sort | string;
  /** `{0}` stands for the first part. `{2: where }` puts words before a part that can be left out. */
  readonly say: string;
  mean<T, N>(walker: Walker<T, N>, node: PieceNode, env: Env<T, N>, way: Way): Value<T, N>;
}

export type Node = PieceNode | {
  readonly is: "number" | "truth" | "name";
  readonly sort: Sort;
  /** The number, or 1 for yes. For a name, its position among the names in use. */
  readonly value: number;
  /** Whether it depends on the answer. */
  readonly open: false;
};

export interface PieceNode {
  readonly is: "piece";
  readonly piece: Piece;
  readonly parts: readonly Part[];
  readonly sort: Sort;
  readonly open: boolean;
}

/** A tree, a word or a name of something in the puzzle, a new name by its position, or nothing if it was left out. */
export type Part = Node | string | number | undefined;

export const isNode = (part: Part): part is Node => typeof part === "object";
