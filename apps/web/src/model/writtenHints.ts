import type { PuzzleDocument } from "../engine";

/** Leave the field out of puzzles without advice, including after removing the last page. */
export function hintFields(hints?: readonly string[]): { authorHints?: string[] } {
  return hints?.length ? { authorHints: [...hints] } : {};
}

/** A design edit. The reader's current page never belongs to the document. */
export function withAuthorHints<T extends PuzzleDocument>(puzzle: T, hints: readonly string[]): T {
  const next = { ...puzzle };
  if (hints.length) next.authorHints = [...hints];
  else delete next.authorHints;
  return next;
}
