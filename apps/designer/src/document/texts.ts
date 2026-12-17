/**
 * What typing writes. Every text on a place is the same sort, so a new one takes the place of all of them. Ctrl keeps
 * them and puts the new one after the highest number there. A free text has a number of its own and replaces nothing.
 */
import { readPlace, type Place } from "../geometry/names";
import { keyOf, type Key, type MarkKind, type TextMark } from "./design";
import type { DesignDocument, Draft, Drawing } from "./document";

/** Where a text goes: a place of a grid, or a point of the sheet for a free one. */
export interface Target {
  place: Place;
  /** The one text to write over, when a text is edited or added beside the others. */
  key?: Key;
}

/** The key that another mark of a kind on a place gets: the plain one while it is free, or one after the highest number. */
export function keyBeside(document: DesignDocument, drawing: Drawing, place: Place, kind: MarkKind = "text"): Key {
  const keys = document.at(drawing, kind, place);
  if (!keys.length) return keyOf(kind, place);
  const highest = Math.max(...keys.map((key) => (key.includes("~") ? Number(key.slice(key.lastIndexOf("~") + 1)) : 0)));
  return `${keyOf(kind, place)}~${highest + 1}`;
}

/** Writes a text, or takes the texts away when there is none. */
export function writeText(document: DesignDocument, draft: Draft, drawing: Drawing, target: Target, mark: TextMark | undefined): void {
  if (readPlace(target.place)?.kind === "free") {
    if (target.key) draft.set(drawing, target.key, mark && { ...mark, at: target.place });
    else if (mark) draft.set(drawing, `text|#${document.nextNumber()}`, { ...mark, at: target.place });
    return;
  }
  if (target.key) return draft.set(drawing, target.key, mark);
  const [first, ...others] = document.at(drawing, "text", target.place);
  for (const key of others) draft.set(drawing, key, undefined);
  draft.set(drawing, first ?? keyOf("text", target.place), mark);
}

/** Takes the last text away from a place, as the right button does: one mark at each place. */
export function eraseText(document: DesignDocument, draft: Draft, drawing: Drawing, place: Place): void {
  const last = document.at(drawing, "text", place).at(-1);
  if (last) draft.set(drawing, last, undefined);
}

/** The text a target holds now, which editing starts from. */
export function textOf(document: DesignDocument, drawing: Drawing, target: Target): string {
  const key = target.key ?? document.at(drawing, "text", target.place)[0];
  const mark = key === undefined ? undefined : document.get(drawing, key);
  return mark && "text" in mark ? mark.text : "";
}
