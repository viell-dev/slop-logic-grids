import { decodePuzzle, type Puzzle } from "../engine";
import { restoreAttempt, storeAttempt, type Attempt } from "./answers";
import { normalizePuzzle, runsOf } from "./puzzle";

export const DRAFT_KEY = "logic-grids.draft.v1";
export type DraftStorage = Pick<Storage, "getItem" | "setItem"> | null;

export type Mode = "design" | "play";

export interface Draft {
  puzzle: Puzzle;
  attempt: Attempt;
  mode: Mode;
  /** Ink in the author's last applied drawing, separate from the puzzle and from Play. */
  drawing?: readonly number[];
}

export type LoadResult<T> =
  | { kind: "empty" }
  | { kind: "loaded"; draft: T }
  | { kind: "protected"; message: string }
  | { kind: "unreadable"; message: string };

function storage(): Storage | null {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

/**
 * Reads the saved draft. An unreadable draft is copied aside before the app starts over, so a later
 * save cannot silently destroy the only copy.
 */
export function readDraft<T>(
  key: string,
  decode: (value: Record<string, unknown>) => T,
  store: DraftStorage = storage(),
): LoadResult<T> {
  if (store === null) return { kind: "empty" };
  let raw: string | null;
  try {
    raw = store.getItem(key);
  } catch {
    return { kind: "protected", message: "The browser would not allow reading the previous draft." };
  }
  if (raw === null) return { kind: "empty" };
  try {
    const value = JSON.parse(raw) as Record<string, unknown>;
    return { kind: "loaded", draft: decode(value) };
  } catch (error) {
    try {
      store.setItem(`${key}.unreadable`, raw);
    } catch {
      return { kind: "protected", message: "The unreadable draft could not be backed up. It was left in place." };
    }
    const detail = error instanceof Error ? error.message : String(error);
    return { kind: "unreadable", message: detail };
  }
}

export type SaveResult = { ok: true } | { ok: false; message: string };

export function writeDraft(key: string, value: unknown, store: DraftStorage = storage()): SaveResult {
  if (store === null) return { ok: false, message: "This browser does not allow local storage for this page." };
  try {
    store.setItem(key, JSON.stringify(value));
    return { ok: true };
  } catch (error) {
    const quota = error instanceof DOMException && error.name === "QuotaExceededError";
    return {
      ok: false,
      message: quota
        ? "The browser's storage for this site is full."
        : `The browser refused to store the draft${error instanceof Error && error.message ? ` (${error.message})` : ""}.`,
    };
  }
}

export function loadDraft(): LoadResult<Draft> {
  return readDraft(DRAFT_KEY, (value) => {
    const puzzle = normalizePuzzle(decodePuzzle(value.puzzle));
    const mode: Mode = value.mode === "play" ? "play" : "design";
    const draft: Draft = { puzzle, attempt: restoreAttempt(puzzle, value.attempt), mode };
    const cells = puzzle.width * puzzle.height;
    const ink = value.drawing;
    if (runsOf(puzzle) && Array.isArray(ink) && ink.length <= cells &&
        ink.every((id, i) => Number.isInteger(id) && id >= 0 && id < cells && (!i || id > ink[i - 1]))) {
      draft.drawing = ink;
    }
    return draft;
  });
}

export function saveDraft(draft: Draft): SaveResult {
  return writeDraft(DRAFT_KEY, {
    format: 1,
    puzzle: draft.puzzle,
    attempt: storeAttempt(draft.attempt),
    mode: draft.mode,
    drawing: draft.drawing,
  });
}
