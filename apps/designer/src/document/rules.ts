/** What a drawing tool does where a drag starts. */
import type { Mark } from "./design";
import { same } from "./same";

/** Whether two marks of one sort look alike: the same look, and turned the same way. */
export function looksLike(a: Mark, b: Mark): boolean {
  const way = (mark: Mark) => [("turn" in mark && mark.turn) || 0, ("from" in mark && mark.from) || 0];
  return same(a.look, b.look) && same(way(a), way(b));
}

/**
 * Where a drag starts decides all of it. On nothing of the same sort it draws, on the same look it erases and on
 * another look it replaces, which is drawing again.
 */
export const startsErasing = (there: Mark | undefined, next: Mark): boolean => there !== undefined && looksLike(there, next);
