import { describe, expect, it } from "vitest";
import { scalarLength } from "../model/geometry";
import {
  hidePages,
  moveItem,
  NO_PROGRESS,
  remainingText,
  revealNext,
  sameHints,
  showPages,
  turnPage,
  type HintProgress,
} from "./authorHints";

describe("scalarLength", () => {
  it("counts Unicode scalar values, so an emoji or astral letter counts once", () => {
    expect(scalarLength("")).toBe(0);
    expect(scalarLength("abc")).toBe(3);
    expect(scalarLength("😀")).toBe(1);
    expect(scalarLength("a😀\nb")).toBe(4);
    // A family emoji is several scalars joined by zero-width joiners, as the file limit counts it.
    expect(scalarLength("👨‍👩‍👧")).toBe(5);
  });
});

describe("sameHints", () => {
  it("compares text and order, not arrays", () => {
    expect(sameHints(["a", "b"], ["a", "b"])).toBe(true);
    expect(sameHints(["a", "b"], ["b", "a"])).toBe(false);
    expect(sameHints(["a"], ["a", ""])).toBe(false);
    expect(sameHints([], [])).toBe(true);
  });
});

describe("moveItem", () => {
  it("moves one item and leaves the original untouched", () => {
    const list = ["a", "b", "c"];
    expect(moveItem(list, 0, 2)).toEqual(["b", "c", "a"]);
    expect(moveItem(list, 2, 1)).toEqual(["a", "c", "b"]);
    expect(list).toEqual(["a", "b", "c"]);
  });

  it("ignores moves past either end", () => {
    expect(moveItem(["a", "b"], 0, -1)).toEqual(["a", "b"]);
    expect(moveItem(["a", "b"], 1, 2)).toEqual(["a", "b"]);
  });
});

describe("hint progress", () => {
  it("reveals one page at a time and shows the page just revealed", () => {
    let progress: HintProgress = NO_PROGRESS;
    progress = revealNext(progress, 3);
    expect(progress).toEqual({ revealed: 1, page: 0 });
    progress = revealNext(progress, 3);
    expect(progress).toEqual({ revealed: 2, page: 1 });
    progress = revealNext(revealNext(progress, 3), 3);
    expect(progress).toEqual({ revealed: 3, page: 2 });
  });

  it("turns only among revealed pages, never revealing the next", () => {
    const progress = { revealed: 2, page: 1 };
    expect(turnPage(progress, 1)).toBe(progress);
    expect(turnPage(progress, -1)).toEqual({ revealed: 2, page: 0 });
    expect(turnPage({ revealed: 2, page: 0 }, -1)).toEqual({ revealed: 2, page: 0 });
    expect(turnPage({ revealed: 2, page: null }, 1)).toEqual({ revealed: 2, page: null });
  });

  it("hides and shows again from the latest revealed page", () => {
    const hidden = hidePages({ revealed: 3, page: 0 });
    expect(hidden).toEqual({ revealed: 3, page: null });
    expect(showPages(hidden)).toEqual({ revealed: 3, page: 2 });
    expect(showPages(NO_PROGRESS)).toBe(NO_PROGRESS);
  });
});

describe("remainingText", () => {
  it("always says how many pages are still hidden", () => {
    expect(remainingText(1, 0)).toBe("1 hint, not revealed yet");
    expect(remainingText(1, 1)).toBe("The hint is revealed");
    expect(remainingText(4, 0)).toBe("4 hints, none revealed yet");
    expect(remainingText(4, 1)).toBe("3 of 4 hints still hidden");
    expect(remainingText(4, 4)).toBe("All 4 hints revealed");
  });
});
