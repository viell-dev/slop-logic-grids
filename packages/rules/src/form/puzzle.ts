import type { Grid } from "../grids/grid.ts";
import type { Node } from "./piece.ts";
import type { PlaceKind, PlaceSort } from "./sort.ts";

/** One place. Two uses of a place are the same object, so they can be compared and kept in a map. */
export interface Place {
  readonly kind: PlaceKind;
  readonly of?: string;
  readonly index: number;
  readonly name: string;
  /** What lies in an item or on a line, in order. */
  readonly holds?: Readonly<Partial<Record<PlaceKind, readonly Place[]>>>;
  /** The numbers of an item. */
  readonly fields?: Readonly<Record<string, number>>;
}

export interface Layer {
  readonly name: string;
  readonly on: PlaceSort;
  /** By the index of the place. A place where the layer does not lie is missing. */
  readonly places: readonly (Place | undefined)[];
  /** The numbers in order, or null for yes or no. */
  readonly values: readonly number[] | null;
  readonly empty: boolean;
  readonly hidden: boolean;
  /** What is printed already. */
  readonly known: ReadonlyMap<number, number | boolean>;
}

export interface Mark {
  readonly name: string;
  readonly on: PlaceSort;
  readonly places: readonly Place[];
  /** By the index of the place. A mark without a number has null. */
  readonly at: ReadonlyMap<number, number | null>;
  readonly numbered: boolean;
}

export interface PlaceSet { readonly name: string; readonly items: readonly Place[]; readonly fields: ReadonlySet<string> }

export interface Rule {
  readonly index: number;
  readonly name: string | undefined;
  readonly text: string | undefined;
  readonly claim: boolean;
  /** The places it is said for, whose kind its own name takes. */
  readonly each: Node | undefined;
  readonly must: Node;
}

/** A puzzle whose rules fit together. */
export interface Puzzle {
  readonly grid: Grid;
  readonly places: Readonly<Record<"cell" | "side" | "corner" | "direction" | "line", readonly Place[]>> & { readonly puzzle: Place };
  readonly layers: ReadonlyMap<string, Layer>;
  readonly marks: ReadonlyMap<string, Mark>;
  readonly sets: ReadonlyMap<string, PlaceSet>;
  readonly rules: readonly Rule[];
}

/** What a solution holds, by layer and by the index of the place. */
export type Answer = ReadonlyMap<string, readonly (number | boolean | null)[]>;
