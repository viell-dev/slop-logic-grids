/**
 * The grids of a design as if each lay at the origin of the sheet with cells of one unit. What is drawn on a grid is drawn
 * so, in an element that lies where the grid does, and goes along when the grid is moved or gets cells of another size.
 */
import type { Grid, GridEntry } from "../document/design";
import type { DesignDocument } from "../document/document";
import { Fields, type Field } from "../geometry/fields";
import { UNIT } from "./units";

export interface Home { grids: ReadonlyMap<string, GridEntry>; fields: Fields }

/** The grids at home. One that has only been moved, sized or named since an `earlier` time is the same as it was then. */
export function homeOf(document: DesignDocument, earlier?: Home): Home {
  const grids = new Map([...document.grids].map(([id, entry]): [string, GridEntry] => {
    const before = earlier?.grids.get(id);
    if (entry.kind === "clues") return [id, entry];
    return [id, before && before.kind !== "clues" && looksAlike(before, entry) ? before : { ...entry, name: "", at: [0, 0], unit: 1 }];
  }));
  return { grids, fields: new Fields(grids, earlier ? [earlier.fields, document.fields] : [document.fields]) };
}

const looksAlike = (a: Grid, b: Grid): boolean => a.kind === b.kind && a.cells === b.cells && a.gaps === b.gaps && a.look === b.look;

/** Where what is drawn at home belongs on the sheet, as a transform of CSS. */
export const wayFromHome = ({ at: [x, y], unit }: Field): string => (x || y || unit !== 1 ? `translate(${x * UNIT}px, ${y * UNIT}px) scale(${unit})` : "");
