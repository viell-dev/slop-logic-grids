import { decodePuzzle, type Puzzle } from "../engine";
import { restoreAttempt, storeAttempt, type Attempt } from "./answers";
import { normalizePuzzle } from "./puzzle";

export const DRAFT_KEY = "logic-grids.draft.v1";
export const UNREADABLE_KEY = "logic-grids.draft.v1.unreadable";

export type Mode = "design" | "play";

export interface Draft {
  puzzle: Puzzle;
  attempt: Attempt;
  mode: Mode;
}

export type LoadResult =
  | { kind: "empty" }
  | { kind: "loaded"; draft: Draft }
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
export function loadDraft(): LoadResult {
  const store = storage();
  if (store === null) return { kind: "empty" };
  let raw: string | null;
  try {
    raw = store.getItem(DRAFT_KEY);
  } catch {
    return { kind: "protected", message: "The browser would not allow reading the previous draft." };
  }
  if (raw === null) return { kind: "empty" };
  try {
    const value = JSON.parse(raw) as Record<string, unknown>;
    const puzzle = normalizePuzzle(decodePuzzle(value.puzzle));
    const mode: Mode = value.mode === "play" ? "play" : "design";
    return { kind: "loaded", draft: { puzzle, attempt: restoreAttempt(puzzle, value.attempt), mode } };
  } catch (error) {
    try {
      store.setItem(UNREADABLE_KEY, raw);
    } catch {
      return { kind: "protected", message: "The unreadable draft could not be backed up. It was left in place." };
    }
    const detail = error instanceof Error ? error.message : String(error);
    return { kind: "unreadable", message: detail };
  }
}

export type SaveResult = { ok: true } | { ok: false; message: string };

export function saveDraft(draft: Draft): SaveResult {
  const store = storage();
  if (store === null) return { ok: false, message: "This browser does not allow local storage for this page." };
  try {
    // The envelope is unchanged since the first prototype. The puzzle inside carries its own version,
    // so drafts saved by earlier copies of the app still load.
    store.setItem(
      DRAFT_KEY,
      JSON.stringify({ format: 1, puzzle: draft.puzzle, attempt: storeAttempt(draft.attempt), mode: draft.mode }),
    );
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
