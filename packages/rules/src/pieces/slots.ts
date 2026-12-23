import type { Named, Part, Slot } from "../form/piece.ts";
import { isNode } from "../form/piece.ts";
import { describe, type PlaceSort, type Sort } from "../form/sort.ts";
import type { Puzzle } from "../form/puzzle.ts";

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

/** Whether that is a number written on such an item. While a set has no items, they could have any number. */
export function isField(of: Part, at: Part, puzzle: Puzzle): boolean {
  const sort = sortOf(at);
  const set = sort && "kind" in sort && sort.of !== undefined ? puzzle.sets.get(sort.of) : undefined;
  if (!set) return false;
  return set.items.length ? set.fields.has(of as string) : !puzzle.layers.has(of as string) && !puzzle.marks.has(of as string);
}
/** Says why a number of an item cannot be read there. */
export function notHere(field: string, at: Part, puzzle: Puzzle): string {
  const owners = [...puzzle.sets.values()].filter((set) => set.fields.has(field)).map((set) => `every ${set.name}`);
  const here = at === undefined ? "the puzzle" : describe(placeSort(at));
  return owners.length ? `'${field}' is written on ${owners.join(" and ")}, not on ${here}.` : `Nothing called '${field}' is written on ${here}.`;
}
