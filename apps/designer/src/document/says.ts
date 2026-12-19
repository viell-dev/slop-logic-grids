/**
 * What Start says already. End is drawn on top of Start and only adds to it, so a mark of End that says the same adds
 * nothing and is not written. A text says its words, whatever it looks like: a digit that is typed or pasted over the
 * same given is the given. Every other mark says all that it shows.
 */
import { readPlace, type Place } from "../geometry/names";
import { borderAt } from "./cuts";
import { kindOf, placeOf, type AreaMark, type FillMark, type Key, type LineMark, type Mark, type MarkKind, type TextMark } from "./design";
import type { DesignDocument } from "./document";
import { fillAt } from "./fills";
import { looksLike, sameLine } from "./rules";
import { same } from "./same";
import { fillsPlace, paintOf } from "./texts";

/** Whether Start says what a mark of End says. */
export function startSays(document: DesignDocument, key: Key, mark: Mark): boolean {
  const kind = kindOf(key);
  const place = "at" in mark && mark.at ? mark.at : placeOf(key);
  switch (kind) {
    case "fill": return paints(document, place, mark as FillMark);
    case "border": {
      const there = borderAt(document, "start", place);
      return there !== undefined && looksLike(there, mark);
    }
    case "text": {
      const text = mark as TextMark;
      // A clue that paints its slot says that as well, and without a number nothing else.
      const fills = fillsPlace(key, text);
      if (fills && !paints(document, place, paintOf(text))) return false;
      return text.text === "" ? fills : marksOn(document, "text", place).some((one) => (one as TextMark).text === text.text);
    }
    case "symbol": return marksOn(document, "symbol", place).some((one) => looksLike(one, mark));
    case "line": return marksOf(document, "line").some((one) => looksLike(one, mark) && sameLine(one as LineMark, mark as LineMark));
    case "area": return marksOf(document, "area").some((one) => looksLike(one, mark) && sameCells(one as AreaMark, mark as AreaMark));
  }
}

/** Whether Start has a text of its own on a place, or on the whole cell that it is a piece of. A small label on a spot is none. */
export function hasGiven(document: DesignDocument, place: Place): boolean {
  return placesUnder(place).some((one) => marksOn(document, "text", one).some((mark) => (mark as TextMark).text !== ""));
}

/** Whether all of a place has a paint in Start, as a fill or behind a clue that fills it. */
function paints(document: DesignDocument, place: Place, fill: FillMark): boolean {
  const field = document.fields.of(place);
  const there = field && fillAt((key) => document.get("start", key), field.lattice, place);
  if (there && looksLike(there, fill)) return true;
  return placesUnder(place).some((one) => document.at("start", "text", one).some((key) => {
    const text = document.get("start", key) as TextMark;
    return fillsPlace(key, text) && looksLike(paintOf(text), fill);
  }));
}

/** A place, and the whole cell that it is a piece of. */
function placesUnder(place: Place): Place[] {
  const read = readPlace(place);
  return read?.kind === "part" ? [place, read.cell] : [place];
}

/** The marks of Start of one kind that have a number in place of a place: lines, areas and free marks. */
const marksOf = (document: DesignDocument, kind: MarkKind): Mark[] =>
  [...document.anywhere("start")].filter((key) => kindOf(key) === kind).map((key) => document.get("start", key)!);

/** The marks of Start of one kind on a place, or at a point of the sheet. */
const marksOn = (document: DesignDocument, kind: "text" | "symbol", place: Place): Mark[] =>
  place.startsWith("@")
    ? marksOf(document, kind).filter((mark) => "at" in mark && mark.at === place)
    : document.at("start", kind, place).map((key) => document.get("start", key)!);

const sameCells = (a: AreaMark, b: AreaMark): boolean => a.cells.length === b.cells.length && same(a.cells.toSorted(), b.cells.toSorted());
