/** Marks go together when they are of one kind and look, and stand on one sort of place. */
import { kindOf, type Ground, type Key, type Look, type Mark, type MarkKind, type Sort } from "../document/design";
import type { DesignDocument } from "../document/document";
import { same } from "../document/same";
import { readPlace } from "../geometry/names";
import { placeOfMark } from "../sheet/markShapes";

/** Where marks on each sort of place lie, in words. */
export const GROUND_WORDS: Record<Ground, string> = {
  cell: "in cells", part: "in pieces", side: "on sides", half: "on halves of sides", corner: "on corners", spot: "inside cells", spoke: "in cells, as cuts",
  clue: "in clues", free: "off the grid",
};

export function groundOf(document: DesignDocument, key: Key, mark: Mark): Ground | undefined {
  // A line and an area lie on many places.
  if (kindOf(key) === "line" || kindOf(key) === "area") return undefined;
  const place = placeOfMark(key, mark);
  return document.fields.of(place)?.block ? "clue" : readPlace(place)?.kind;
}

/** Gives every mark of one sort the same object, so that marks can be counted by it. */
export class Sorts {
  constructor(private readonly known: Sort[] = []) {}

  of(kind: MarkKind, look: Look, on: Ground | undefined): Sort {
    let sort = this.known.find((one) => one.kind === kind && one.on === on && same(one.look, look));
    if (!sort) this.known.push((sort = { kind, look, ...(on && { on }) }));
    return sort;
  }
}
