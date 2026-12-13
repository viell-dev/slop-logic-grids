import { describe, expect, it } from "vitest";
import { EMPTY_MARKS } from "./marks";
import { blankDigitPuzzle, withCustomGroup, withoutCustomGroup } from "./model";
import { loadDigitDraft, saveDigitDraft } from "./storage";

function memoryStore(): Pick<Storage, "getItem" | "setItem"> {
  const items = new Map<string, string>();
  return { getItem: (key) => items.get(key) ?? null, setItem: (key, value) => void items.set(key, value) };
}

describe("digit drafts", () => {
  it("reload custom groups in file order, and a version 11 draft without them", () => {
    for (const puzzle of [
      blankDigitPuzzle(4),
      withCustomGroup(withCustomGroup(blankDigitPuzzle(4), [14, 9, 5]), [5, 10]),
      withoutCustomGroup(withCustomGroup(blankDigitPuzzle(9, false), [0, 80]), 0),
    ]) {
      const store = memoryStore();
      expect(saveDigitDraft({ puzzle, marks: EMPTY_MARKS, mode: "design" }, store)).toEqual({ ok: true });
      const loaded = loadDigitDraft(store);
      expect(loaded.kind).toBe("loaded");
      if (loaded.kind === "loaded") expect(loaded.draft.puzzle).toEqual(puzzle);
    }
  });
});
