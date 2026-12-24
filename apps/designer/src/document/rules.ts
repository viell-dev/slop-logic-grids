/** What a drawing tool does where a drag starts, and which marks take the place of which. */
import { readPlace, type Place } from "../geometry/names";
import type { AreaMark, LineMark, Mark, MarkKind, SymbolMark } from "./design";
import { same } from "./same";

/** Whether two marks of one sort look alike: the same look, turned the same way, and with as many stops under their ends. */
export function looksLike(a: Mark, b: Mark): boolean {
  const way = (mark: Mark) => [("turn" in mark && mark.turn) || 0, ("from" in mark && mark.from) || 0, ("over" in mark && mark.over) || 1];
  return same(a.look, b.look) && same(way(a), way(b));
}

/**
 * Where a drag starts decides all of it. On nothing of the same sort it draws, on the same look it erases and on
 * another look it replaces, which is drawing again.
 */
export const startsErasing = (there: Mark | undefined, next: Mark): boolean => there !== undefined && looksLike(there, next);

/**
 * Whether two marks of one kind on one place are the same sort, so that the new one takes the place of the other. A
 * cell has one fill and a side one border, and a place one text. A symbol in a cell replaces any symbol, and on a side
 * or a corner only one of the same shape, so a dot and a greater-than sign stand side by side there. Lines are the
 * same sort with the same ends and dash, unless one keeps apart: then only exactly the same line is. Areas are with the
 * same kind of outline. Ink, size, width and direction never make another sort, nor does how much a ring covers. A free
 * mark replaces nothing.
 */
export function sameSort(kind: MarkKind, a: Mark, b: Mark, place: Place): boolean {
  const where = readPlace(place)?.kind;
  if (where === "free") return false;
  switch (kind) {
    case "symbol":
      return (where !== "side" && where !== "corner") || same((a as SymbolMark).look.shape, (b as SymbolMark).look.shape);
    case "line": {
      const [one, two] = [a as LineMark, b as LineMark];
      if (one.look.apart || two.look.apart) return Boolean(one.look.apart && two.look.apart) && sameLine(one, two);
      return one.look.dash === two.look.dash && same(one.look.ends.toSorted(), two.look.ends.toSorted());
    }
    case "area": return (a as AreaMark).look.outline === (b as AreaMark).look.outline;
    default: return true;
  }
}

/** Whether two lines run through the same stops in the same runs, the one way or the other. */
export const sameLine = (a: LineMark, b: LineMark): boolean =>
  same(a.runs, b.runs) || (a.runs.length === 1 && b.runs.length === 1 && same(a.runs[0], b.runs[0]!.toReversed()));
