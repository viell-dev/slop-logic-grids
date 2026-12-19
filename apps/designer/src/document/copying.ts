/**
 * Marks on the way to the clipboard and back. They travel as a design of their own with the grids that they are on, so
 * that they are read as carefully as a file, and can come from another window.
 */
import { gridOf, type Place } from "../geometry/names";
import { Fields, ownerOf, type Field } from "../geometry/fields";
import { kindOf, placeOf, type ClueBlock, type Design, type GridEntry, type Key } from "./design";
import type { DesignDocument, Drawing } from "./document";
import { blockLike, placedAnew, placesOf } from "./moving";
import { placedOf, type Placed } from "./placed";
import { readDesign } from "./readFile";
import { writeDesign } from "./writeFile";

/** Some marks of a drawing as text. */
export function copyOf(document: DesignDocument, drawing: Drawing, keys: readonly Key[]): string {
  const marks = placedOf(document, drawing, keys);
  const on = new Set(marks.flatMap(placesOf).flatMap((place) => document.fields.of(place) ?? []).map((field) => ownerOf(field).id));
  // A file has at least one grid, also when all its marks are free.
  if (!on.size) on.add(document.fields.list[0]!.id);
  const grids = new Map([...document.grids].filter(([id, grid]) => on.has(grid.kind === "clues" ? grid.of : id)));
  return writeDesign({
    id: crypto.randomUUID(), title: "Copied marks", rules: "", colours: [...document.colours], grids, start: new Map(marks.map(({ key, mark }) => [key, mark])), end: new Map(),
  });
}

/** The copied marks that a text holds, or null when it holds none. */
export function readCopy(text: string): Design | null {
  try {
    const design = readDesign(text);
    return design.start.size ? design : null;
  } catch {
    return null;
  }
}

/**
 * Copied marks on the grids that a design has. A grid stands for itself where it still is. Otherwise the one `near` the
 * pointer takes its place, or else the first of the same kind that no other has taken. Marks that have none here, such as
 * clues for a side without any, are left out.
 */
export function fitted({ grids, start }: Design, fields: Fields, near: Field | null): { marks: Placed[]; left: number } {
  const isBlock = (grid: GridEntry): grid is ClueBlock => grid.kind === "clues";
  const main = [...grids].filter(([, grid]) => !isBlock(grid));
  const own = new Map<string, Field>();
  for (const same of [true, false]) {
    for (const [id, { kind }] of main) {
      const taken = new Set(own.values());
      const field = (same ? [fields.get(id)] : [near && ownerOf(near), ...fields.list]).find((one) => one && !one.block && one.grid.kind === kind && !taken.has(one));
      if (field && !own.has(id)) own.set(id, field);
    }
  }
  const blocks = [...grids].filter((entry): entry is [string, ClueBlock] => isBlock(entry[1]));
  for (const [id, block] of blocks) {
    const owner = own.get(block.of);
    const field = owner && blockLike(block, blocks.map(([, one]) => one).filter((one) => one.of === block.of), owner);
    if (field) own.set(id, field);
  }
  // The grids as they were, under the names that they have here, as a place can go by another name on another outline.
  const before = new Fields(new Map([...grids].flatMap(([id, grid]) => {
    const field = own.get(id);
    return field ? [[field.id, isBlock(grid) ? { ...grid, of: own.get(grid.of)!.id } : grid] as const] : [];
  })));
  const here = (place: Place): Place | null => {
    const id = gridOf(place);
    const field = id === null ? undefined : own.get(id);
    return id === null ? place : field ? fields.nameNow(field.id + place.slice(id.length), before) : null;
  };
  const marks = [...start].flatMap(([key, mark]) => placedAnew({ key, mark }, here) ?? []);
  return { marks, left: start.size - marks.length };
}

/** Marks as new ones beside the same marks: lines, areas and free marks get numbers of their own. */
export const asCopies = (marks: readonly Placed[], number: (key: Key) => number): Placed[] =>
  marks.map(({ key, mark }) => ({ key: placeOf(key).startsWith("#") ? `${kindOf(key)}|#${number(key)}` : key, mark }));
