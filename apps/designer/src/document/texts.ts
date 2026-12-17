/**
 * What typing writes. Every text on a place is the same sort, so a new one takes the place of all of them. Ctrl keeps
 * them and puts the new one after the highest number there. A free text has a number of its own and replaces nothing.
 */
import { readPlace, type Place } from "../geometry/names";
import type { Key, TextMark } from "./design";
import type { DesignDocument, Draft, Drawing } from "./document";
import { eraseLast, putOn } from "./together";

export { keyBeside } from "./together";

/** Where a text goes: a place of a grid, or a point of the sheet for a free one. */
export interface Target {
  place: Place;
  /** The one text to write over, when a text is edited or added beside the others. */
  key?: Key;
}

/** Writes a text, or takes the texts away when there is none. */
export function writeText(document: DesignDocument, draft: Draft, drawing: Drawing, target: Target, mark: TextMark | undefined): void {
  const free = readPlace(target.place)?.kind === "free";
  if (target.key) return draft.set(drawing, target.key, mark && (free ? { ...mark, at: target.place } : mark));
  if (!mark) {
    for (const key of free ? [] : document.at(drawing, "text", target.place)) draft.set(drawing, key, undefined);
    return;
  }
  for (const { key, value } of putOn(document, drawing, "text", target.place, mark, "draw")) draft.set(drawing, key, value);
}

/** Takes the last text away from a place, as the right button does: one mark at each place. */
export function eraseText(document: DesignDocument, draft: Draft, drawing: Drawing, place: Place): void {
  for (const { key, value } of eraseLast(document, drawing, "text", place)) draft.set(drawing, key, value);
}

/** The text a target holds now, which editing starts from. */
export function textOf(document: DesignDocument, drawing: Drawing, target: Target): string {
  const key = target.key ?? document.at(drawing, "text", target.place)[0];
  const mark = key === undefined ? undefined : document.get(drawing, key);
  return mark && "text" in mark ? mark.text : "";
}
