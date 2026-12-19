/**
 * Marks that can share a place: texts and symbols. A new one takes the place of those of the same sort there, Ctrl puts
 * it after the highest number there instead, and erasing takes the same sort away. The right button takes the last one.
 * A free mark has a number of its own and replaces nothing.
 */
import { readPlace, type Place } from "../geometry/names";
import { keyOf, type Key, type Mark, type MarkKind, type SymbolMark, type TextMark } from "./design";
import type { DesignDocument, Drawing } from "./document";
import type { Edit } from "./fills";
import { looksLike, sameSort } from "./rules";

/** Whether a mark takes the place of those of its sort, is put beside them, or takes them away. */
export type Putting = "draw" | "add" | "erase";

/** A mark that can share its place with others of its kind. */
export type SharedMark = TextMark | SymbolMark;

/** What marks do on a place when nothing else is said: on a side or a corner they stand side by side, elsewhere over each other. */
const usually = (place: Place): "beside" | "over" => (["side", "corner"].includes(readPlace(place)?.kind ?? "") ? "beside" : "over");

/** Whether a mark stands beside the others on its place, or lies over them. */
export const sharing = (place: Place, { share }: SharedMark): "beside" | "over" => share ?? usually(place);

/** The texts and symbols on a place. A free mark has its place to itself. */
export const allOn = (document: DesignDocument, drawing: Drawing, place: Place): Key[] => [...document.at(drawing, "symbol", place), ...document.at(drawing, "text", place)];

/** A mark that shares a place as it is told. Only what is not usual there is written down. */
export function sharedAs<Shared extends Mark>(place: Place, { share: _, ...mark }: Shared, how: "beside" | "over"): Shared {
  return { ...mark, ...(how === usually(place) ? {} : { share: how }) } as Shared;
}

/** A text or a symbol as it joins those that a place has already: beside them or over them, as they are. Without any it stays as it is. */
export function joining<Shared extends Mark>(document: DesignDocument, drawing: Drawing, place: Place, mark: Shared, key?: Key): Shared {
  const other = allOn(document, drawing, place).find((one) => one !== key);
  return other === undefined ? mark : sharedAs(place, mark, sharing(place, document.get(drawing, other) as SharedMark));
}

/** The key that another mark of a kind on a place gets: the plain one while it is free, or one after the highest number. */
export function keyBeside(document: DesignDocument, drawing: Drawing, place: Place, kind: MarkKind = "text"): Key {
  const keys = document.at(drawing, kind, place);
  if (!keys.length) return keyOf(kind, place);
  const highest = Math.max(...keys.map((key) => (key.includes("~") ? Number(key.slice(key.lastIndexOf("~") + 1)) : 0)));
  return `${keyOf(kind, place)}~${highest + 1}`;
}

/** The marks of a kind on a place that are the same sort as another. */
export function sameSortAt(document: DesignDocument, drawing: Drawing, kind: MarkKind, place: Place, mark: Mark): Key[] {
  return document.at(drawing, kind, place).filter((key) => sameSort(kind, document.get(drawing, key)!, mark, place));
}

/**
 * What putting a mark on a place changes. A free place takes a new mark under the number that `numbered` gives, which
 * a faint preview can leave at 0.
 */
export function putOn(
  document: DesignDocument,
  drawing: Drawing,
  kind: MarkKind,
  place: Place,
  mark: Mark,
  putting: Putting,
  numbered: () => number = () => document.nextNumber(),
): Edit[] {
  const read = readPlace(place);
  if (read?.kind === "free") return putting === "erase" ? [] : [{ key: `${kind}|#${numbered()}`, value: { ...mark, at: place } }];
  if (putting === "add") return [{ key: keyBeside(document, drawing, place, kind), value: joining(document, drawing, place, mark) }];
  const [first, ...others] = sameSortAt(document, drawing, kind, place, mark);
  if (putting === "erase") return [first, ...others].flatMap((key) => (key === undefined ? [] : [{ key, value: undefined }]));
  return [
    ...others.map((key) => ({ key, value: undefined })),
    { key: first ?? keyBeside(document, drawing, place, kind), value: joining(document, drawing, place, mark) },
  ];
}

/** Takes the last mark of a kind away from a place, as the right button does: one mark at each place. */
export function eraseLast(document: DesignDocument, drawing: Drawing, kind: MarkKind, place: Place): Edit[] {
  const last = document.at(drawing, kind, place).at(-1);
  return last === undefined ? [] : [{ key: last, value: undefined }];
}

/**
 * What a press on a place does with a mark, which decides a whole drag: Ctrl puts it beside the others, the same sort in
 * the same look takes it away, and anything else draws it, in place of the same sort.
 */
export function puttingOn(document: DesignDocument, drawing: Drawing, kind: MarkKind, place: Place, mark: Mark, ctrl: boolean): Putting {
  if (ctrl) return "add";
  const there = sameSortAt(document, drawing, kind, place, mark);
  return there.some((key) => looksLike(document.get(drawing, key)!, mark)) ? "erase" : "draw";
}
