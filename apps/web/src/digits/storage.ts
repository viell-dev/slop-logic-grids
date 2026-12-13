import { decodeDigitPuzzle, type DigitPuzzle } from "../engine";
import { readDraft, writeDraft, type DraftStorage, type LoadResult, type Mode, type SaveResult } from "../model/storage";
import { restoreMarks, storeMarks, type DigitMarks } from "./marks";

/** Digit drafts are kept apart from the color and region draft, so each family keeps its own work. */
export const DIGIT_DRAFT_KEY = "logic-grids.digits.v1";
export const DIGIT_UNREADABLE_KEY = `${DIGIT_DRAFT_KEY}.unreadable`;

export interface DigitDraft {
  puzzle: DigitPuzzle;
  marks: DigitMarks;
  mode: Mode;
}

export function loadDigitDraft(store?: DraftStorage): LoadResult<DigitDraft> {
  return readDraft(DIGIT_DRAFT_KEY, (value) => {
    if (value.format !== 1) throw new Error("The draft was saved in an unknown format.");
    const puzzle = decodeDigitPuzzle(value.puzzle);
    const mode: Mode = value.mode === "design" ? "design" : "play";
    return { puzzle, marks: restoreMarks(puzzle, value.marks), mode };
  }, store);
}

export function saveDigitDraft(draft: DigitDraft, store?: DraftStorage): SaveResult {
  return writeDraft(
    DIGIT_DRAFT_KEY,
    { format: 1, puzzle: draft.puzzle, marks: storeMarks(draft.marks), mode: draft.mode },
    store,
  );
}
