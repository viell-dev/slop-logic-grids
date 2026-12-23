import type { Named, Part, Slot } from "../form/piece";
import { isNode } from "../form/piece";
import type { PlaceSort, Sort } from "../form/sort";
import type { Puzzle } from "../form/puzzle";

/** A new name for "the one we look at" in the places that the part `from` gives. */
export const newName = (from: number): Slot => ({ is: "new", from });
export const place: Slot = { is: "place" };
export const places: Slot = { is: "places" };
export const number: Slot = { is: "number" };
export const truth: Slot = { is: "truth" };
/** A number, or a yes or no. */
export const value: Slot = { is: "value" };
/** The places that a new name goes through. They cannot use that name themselves. */
export const among: Slot = { is: "places", outside: true };
export const named = (...of: Named[]): Slot => ({ is: "name", of });
export const word = (what: string, words: readonly string[] | ((puzzle: Puzzle) => readonly string[])): Slot =>
  ({ is: "word", what, words: typeof words === "function" ? words : () => words });
export const optional = (slot: Slot): Slot => ({ ...slot, optional: true });
export const many = (slot: Slot): Slot => ({ ...slot, many: true });

/** The sort of a part that the reader has already found to be a place or places. */
export function placeSort(part: Part): PlaceSort {
  if (part === undefined || !isNode(part) || part.sort.is === "number" || part.sort.is === "truth") throw new Error("Expected places.");
  return part.sort;
}
export const sortOf = (part: Part): Sort | undefined => (part !== undefined && isNode(part) ? part.sort : undefined);

/** Whether that is a number written on such an item. */
export function isField(of: Part, at: Part, puzzle: Puzzle): boolean {
  const sort = sortOf(at);
  return sort !== undefined && "kind" in sort && sort.of !== undefined && (puzzle.sets.get(sort.of)?.fields.has(of as string) ?? false);
}
export const fieldOwners = (field: string, puzzle: Puzzle): string =>
  [...puzzle.sets.values()].filter((set) => set.fields.has(field)).map((set) => `every ${set.name}`).join(" and ");
