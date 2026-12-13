import { describe, expect, it } from "vitest";
import { fitCell, MAX_PICTURE_CELL, MIN_COARSE_CELL, trayFloor, traySlots, trayValues } from "./pictureLayout";

describe("picture board sizing", () => {
  const base = { rowSlots: 2, columnSlots: 2, minCell: MIN_COARSE_CELL };

  it("caps a small board at the largest cell", () => {
    expect(fitCell({ ...base, width: 5, height: 5, availableWidth: 1000, availableHeight: 1000 })).toBe(MAX_PICTURE_CELL);
  });

  it("fits a board by its tighter dimension, trays included", () => {
    // 22 slots across 880 pixels allows 40; 17 slots down 476 pixels allows 28.
    expect(fitCell({ ...base, width: 20, height: 15, availableWidth: 880, availableHeight: 476 })).toBe(28);
  });

  it("keeps a large board on a phone at the touch minimum, which then scrolls", () => {
    expect(fitCell({ ...base, width: 25, height: 25, availableWidth: 300, availableHeight: 400 })).toBe(MIN_COARSE_CELL);
  });

  it("falls back to the minimum when there is no room to measure", () => {
    expect(fitCell({ ...base, width: 3, height: 3, availableWidth: Number.NaN, availableHeight: 100 })).toBe(MIN_COARSE_CELL);
  });
});

describe("clue trays", () => {
  it("abbreviates long clues at the start and shows empty lines as zero", () => {
    expect(trayValues([], 2)).toEqual([0]);
    expect(trayValues([11, 12], 2)).toEqual([11, 12]);
    expect(trayValues([1, 2, 3, 4], 3)).toEqual(["…", 3, 4]);
    expect(trayValues([1, 2], 1)).toEqual(["…"]);
  });

  it("holds the longest clue and never shrinks", () => {
    expect(traySlots([[1], [1, 1, 1]], 2)).toBe(3);
    expect(traySlots([[1]], 2, 4)).toBe(4);
    expect(traySlots([[]], 1)).toBe(1);
  });

  it("starts with room for two runs on lines long enough to have them", () => {
    expect(trayFloor(1)).toBe(1);
    expect(trayFloor(2)).toBe(1);
    expect(trayFloor(3)).toBe(2);
  });
});
