import { describe, expect, it } from "vitest";
import type { DigitPuzzle } from "../engine";
import { EMPTY_MARKS, isMarksEmpty, restoreMarks, sanitizeMarks, storeMarks, withEntry, withErased, withNoteToggled } from "./marks";
import { blankDigitPuzzle, withGiven } from "./model";
import { DIGIT_DRAFT_KEY, DIGIT_UNREADABLE_KEY, loadDigitDraft, saveDigitDraft } from "./storage";
import { useHistory } from "../composables/useHistory";

const puzzle: DigitPuzzle = withGiven(blankDigitPuzzle(4), 0, 1);

describe("play marks", () => {
  it("protects givens from entries and notes", () => {
    expect(withEntry(puzzle, EMPTY_MARKS, 0, 2)).toBe(EMPTY_MARKS);
    expect(withNoteToggled(puzzle, EMPTY_MARKS, 0, 2)).toBe(EMPTY_MARKS);
    expect(withErased(puzzle, EMPTY_MARKS, 0)).toBe(EMPTY_MARKS);
  });

  it("rejects digits outside the board size", () => {
    expect(withEntry(puzzle, EMPTY_MARKS, 1, 5)).toBe(EMPTY_MARKS);
    expect(withEntry(puzzle, EMPTY_MARKS, 16, 1)).toBe(EMPTY_MARKS);
  });

  it("keeps several notes sorted, and an entry replaces them", () => {
    let marks = withNoteToggled(puzzle, EMPTY_MARKS, 1, 4);
    marks = withNoteToggled(puzzle, marks, 1, 2);
    expect(marks.notes.get(1)).toEqual([2, 4]);
    const noted = marks;
    marks = withEntry(puzzle, marks, 1, 3);
    expect(marks.entries.get(1)).toBe(3);
    expect(marks.notes.has(1)).toBe(false);
    // The earlier snapshot is untouched, so undo restores the notes.
    expect(noted.notes.get(1)).toEqual([2, 4]);
    expect(withNoteToggled(puzzle, marks, 1, 1)).toBe(marks);
    expect(withEntry(puzzle, marks, 1, 3)).toBe(marks);
  });

  it("erases an entry first, then notes", () => {
    let marks = withNoteToggled(puzzle, EMPTY_MARKS, 2, 3);
    marks = withEntry(puzzle, withErased(puzzle, marks, 2), 3, 4);
    expect(marks.notes.size).toBe(0);
    marks = withErased(puzzle, marks, 3);
    expect(isMarksEmpty(marks)).toBe(true);
    const toggledOff = withNoteToggled(puzzle, withNoteToggled(puzzle, EMPTY_MARKS, 5, 2), 5, 2);
    expect(toggledOff.notes.size).toBe(0);
  });

  it("drops marks covered by a new given and keeps the rest", () => {
    const marks = withNoteToggled(puzzle, withEntry(puzzle, EMPTY_MARKS, 1, 2), 2, 3);
    expect(sanitizeMarks(puzzle, marks)).toBe(marks);
    const changed = sanitizeMarks(withGiven(puzzle, 1, 4), marks);
    expect(changed.entries.size).toBe(0);
    expect(changed.notes.get(2)).toEqual([3]);
  });

  it("stores and restores marks, dropping anything that does not fit", () => {
    const marks = withNoteToggled(puzzle, withEntry(puzzle, EMPTY_MARKS, 3, 2), 7, 4);
    const restored = restoreMarks(puzzle, JSON.parse(JSON.stringify(storeMarks(marks))));
    expect(storeMarks(restored)).toEqual(storeMarks(marks));
    const messy = { entries: [[0, 2], [1, 9], [2, 3], "x"], notes: [[2, [1]], [4, [3, 3, 8, 1]]] };
    expect(storeMarks(restoreMarks(puzzle, messy))).toEqual({ entries: [[2, 3]], notes: [[4, [1, 3]]] });
    expect(restoreMarks(puzzle, null)).toBe(EMPTY_MARKS);
  });
});

describe("snapshot history", () => {
  it("undoes and redoes labelled steps and ignores unchanged values", () => {
    const history = useHistory(1);
    expect(history.commit(1, "Same")).toBe(false);
    history.commit(2, "Two");
    history.commit(3, "Three");
    expect(history.undoLabel.value).toBe("Three");
    expect(history.undo()).toBe("Three");
    expect(history.present.value).toBe(2);
    expect(history.redo()).toBe("Three");
    expect(history.present.value).toBe(3);
    history.replace(3, "Reopen");
    expect(history.undo()).toBe("Reopen");
    history.reset(9);
    expect(history.canUndo.value || history.canRedo.value).toBe(false);
  });

  it("merges quick edits with the same key", () => {
    const history = useHistory("");
    history.commit("a", "Rename", "title");
    history.commit("ab", "Rename", "title");
    history.undo();
    expect(history.present.value).toBe("");
  });
});

class MemoryStorage implements Pick<Storage, "getItem" | "setItem"> {
  readonly items = new Map<string, string>();
  getItem(key: string): string | null {
    return this.items.get(key) ?? null;
  }
  setItem(key: string, value: string): void {
    this.items.set(key, value);
  }
}

describe("digit drafts", () => {
  it("saves under its own key and reads back the puzzle, marks and mode", () => {
    const store = new MemoryStorage();
    const marks = withNoteToggled(puzzle, withEntry(puzzle, EMPTY_MARKS, 1, 2), 2, 3);
    expect(saveDigitDraft({ puzzle, marks, mode: "design" }, store)).toEqual({ ok: true });
    expect([...store.items.keys()]).toEqual([DIGIT_DRAFT_KEY]);
    const loaded = loadDigitDraft(store);
    expect(loaded.kind).toBe("loaded");
    if (loaded.kind !== "loaded") return;
    expect(loaded.draft.puzzle).toEqual(puzzle);
    expect(loaded.draft.mode).toBe("design");
    expect(storeMarks(loaded.draft.marks)).toEqual(storeMarks(marks));
  });

  it("starts empty and backs up an unreadable draft", () => {
    const store = new MemoryStorage();
    expect(loadDigitDraft(store)).toEqual({ kind: "empty" });
    store.setItem(DIGIT_DRAFT_KEY, JSON.stringify({ format: 1, puzzle: { version: 3 } }));
    expect(loadDigitDraft(store)).toMatchObject({ kind: "unreadable" });
    expect(store.items.get(DIGIT_UNREADABLE_KEY)).toContain('"version":3');
  });

  it("reports storage that refuses writes", () => {
    const store = {
      getItem: () => null,
      setItem: () => {
        throw new Error("denied");
      },
    };
    expect(saveDigitDraft({ puzzle, marks: EMPTY_MARKS, mode: "play" }, store)).toEqual({
      ok: false,
      message: "The browser refused to store the draft (denied).",
    });
  });
});
