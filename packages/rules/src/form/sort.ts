import type { Spot } from "../grids/grid.ts";

export type PlaceKind = Spot | "direction" | "line" | "item" | "puzzle";

/** What a part of a rule stands for. Places know of which kind they are, so a side is never taken for a cell. */
export type Sort =
  | { readonly is: "number" }
  | { readonly is: "truth" }
  | PlaceSort;
export interface PlaceSort {
  readonly is: "place" | "places";
  readonly kind: PlaceKind;
  /** Of which set an item is. */
  readonly of?: string;
}

export const NUMBER: Sort = { is: "number" };
export const TRUTH: Sort = { is: "truth" };

export const sameKind = (a: PlaceSort, b: PlaceSort): boolean => a.kind === b.kind && a.of === b.of;

const plural = (kind: PlaceKind) => (kind === "puzzle" ? "the puzzle" : `${kind}s`);

/** `a number`, `cells`, `an item of 'cage'`. */
export function describe(sort: Sort): string {
  if (sort.is === "number") return "a number";
  if (sort.is === "truth") return "a yes or no";
  if (sort.of !== undefined) return sort.is === "place" ? `a ${sort.of}` : `every ${sort.of}`;
  if (sort.kind === "puzzle") return "the puzzle";
  return sort.is === "place" ? `a ${sort.kind}` : plural(sort.kind);
}
