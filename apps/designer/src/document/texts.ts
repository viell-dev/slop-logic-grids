/**
 * What typing writes. Every text on a place is the same sort, so a new one takes the place of all of them. Ctrl keeps
 * them and puts the new one after the highest number there. A free text has a number of its own and replaces nothing.
 */
import { readPlace, type Place } from "../geometry/names";
import { placeOf, type FillMark, type Key, type TextMark } from "./design";
import type { DesignDocument, Draft, Drawing } from "./document";
import { eraseLast, joining, putOn } from "./together";

export { keyBeside } from "./together";

/** Whether the backing of a text fills the whole cell or piece that it is on, as a clue in colour does. */
export const fillsPlace = (key: Key, { look }: TextMark): boolean =>
  look.backing === "place" && ["cell", "part"].includes(readPlace(placeOf(key))?.kind ?? "");

/** The paint that such a text gives its place, as a fill of that place would be. */
export const paintOf = ({ look: { backingPaint = "#ffffff" }, from }: TextMark): FillMark => ({ look: { paint: backingPaint }, ...(from ? { from } : {}) });

/**
 * Such a text with its place in another paint, or with none. A clue without a number is nothing more than its paint, so it
 * goes with it.
 */
export function repaint({ from: _, ...mark }: TextMark, fill: FillMark | undefined): TextMark | undefined {
  if (fill) return { ...mark, look: { ...mark.look, backingPaint: fill.look.paint }, ...(fill.from ? { from: fill.from } : {}) };
  const { backing: _backing, backingPaint: _paint, ...look } = mark.look;
  return mark.text ? { ...mark, look } : undefined;
}

/** Where a text goes: a place of a grid, or a point of the sheet for a free one. */
export interface Target {
  place: Place;
  /** The one text to write over, when a text is edited or added beside the others. */
  key?: Key;
}

/** Writes a text, or takes the texts away when there is none. */
export function writeText(document: DesignDocument, draft: Draft, drawing: Drawing, target: Target, mark: TextMark | undefined): void {
  const free = readPlace(target.place)?.kind === "free";
  if (target.key) return draft.set(drawing, target.key, mark && (free ? { ...mark, at: target.place } : joining(document, drawing, target.place, mark, target.key)));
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
