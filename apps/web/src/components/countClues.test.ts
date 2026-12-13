import { describe, expect, it } from "vitest";
import type { CountClue, Puzzle } from "../engine";
import {
  badgeSpots,
  countSentence,
  countShort,
  countSide,
  countSymbol,
  countsThrough,
  countTally,
  displayText,
  laneOffset,
  marginLabels,
  pathLanes,
  pathStarts,
  pathSummary,
  tallyText,
} from "./countClues";

const board = { width: 3, height: 3, holes: [4] } as unknown as Puzzle;
const row = (index: number, display: "start" | "end" = "start", count = 1): CountClue => ({
  color: "blue",
  count,
  target: { kind: "row", index },
  display,
});
const column = (index: number, display: "start" | "end" = "start"): CountClue => ({
  color: "blue",
  count: 1,
  target: { kind: "column", index },
  display,
});
const path = (cells: number[], color: "blue" | "yellow" = "blue", count = 2): CountClue => ({
  color,
  count,
  target: { kind: "path", cells },
  display: "solid",
});

describe("count wording", () => {
  it("names the symbol by color, or by ink and background on a board with run clues", () => {
    expect(countSymbol("blue", null)).toBe("blue");
    expect(countSymbol("yellow", null)).toBe("yellow");
    expect(countSymbol("yellow", "yellow")).toBe("ink");
    expect(countSymbol("blue", "yellow")).toBe("background");
  });

  it("says what each kind of clue asks", () => {
    expect(countSentence(board, row(0), null)).toBe("Exactly 1 blue cell in row 1.");
    expect(countSentence(board, { ...column(1), count: 0 }, null)).toBe("Exactly 0 blue cells in column B.");
    expect(countSentence(board, path([0, 1, 2, 5], "yellow", 3), "blue")).toBe(
      "Exactly 3 background (yellow) cells in the path A1 → B1 → C1 → C2.",
    );
  });

  it("shortens long paths to their ends and length", () => {
    expect(pathSummary(3, [0, 1])).toBe("the path A1 → B1");
    expect(pathSummary(3, [2, 5, 8, 7, 6, 3])).toBe("the path C1 → … → A2 (6 cells)");
    expect(countShort(board, path([2, 5, 8, 7, 6, 3], "yellow", 3), null)).toBe("3 yellow in the path C1 → … → A2 (6 cells)");
  });

  it("describes where a label sits or how a path is drawn", () => {
    expect(displayText({ kind: "row", index: 0 }, "start")).toBe("label on the left");
    expect(displayText({ kind: "row", index: 0 }, "end")).toBe("label on the right");
    expect(displayText({ kind: "column", index: 0 }, "start")).toBe("label above");
    expect(displayText({ kind: "column", index: 0 }, "end")).toBe("label below");
    expect(displayText({ kind: "path", cells: [0, 1] }, "dashed")).toBe("dashed line");
  });
});

describe("tallies and inspection", () => {
  it("counts matching, other and blank cells over the active cells only", () => {
    const colors = new Map([
      [3, "blue"],
      [5, "yellow"],
    ] as const);
    const tally = countTally(board, row(1), (cell) => colors.get(cell as 3 | 5));
    // Row 2 is A2, B2 (a hole) and C2.
    expect(tally).toEqual({ matched: 1, other: 1, blank: 0, total: 2 });
    expect(tallyText(tally, row(1), null)).toBe("So far 1 blue, 1 yellow, 0 blank.");
    expect(tallyText({ matched: 2, other: 0, blank: 1, total: 3 }, row(1), null)).toContain("already more than 1");
    expect(tallyText({ matched: 0, other: 2, blank: 1, total: 3 }, row(1, "start", 2), null)).toContain("too few cells left");
  });

  it("finds every clue whose target holds a cell, lines skipping holes", () => {
    const counts = [row(0), column(1), path([0, 1, 2, 5]), path([2, 5, 8])];
    expect(countsThrough(board, counts, 2)).toEqual([0, 2, 3]);
    expect(countsThrough(board, counts, 4)).toEqual([]);
    expect(countsThrough(board, counts, 7)).toEqual([1]);
  });
});

describe("margin labels", () => {
  it("can show the last of 64 overlapping counts without moving the board", () => {
    const clues = Array.from({ length: 64 }, () => column(1));
    const initial = marginLabels(clues);
    const selected = marginLabels(clues, 63);
    expect(initial.labels.map((label) => label.index)).toEqual([0, 1, 2]);
    expect(selected.labels.map((label) => label.index)).toEqual([0, 1, 63]);
    expect(selected.band).toEqual(initial.band);
  });

  it("puts rows left or right and columns above or below, outward in clue order", () => {
    expect(countSide({ kind: "row", index: 0 }, "start")).toBe("left");
    expect(countSide({ kind: "column", index: 0 }, "end")).toBe("bottom");
    expect(countSide({ kind: "path", cells: [0, 1] }, "solid")).toBeNull();
    const { labels, band } = marginLabels([row(0), path([0, 1]), row(0), column(1, "end"), row(2, "end")]);
    expect(labels).toEqual([
      { index: 0, side: "left", line: 0, slot: 0 },
      { index: 2, side: "left", line: 0, slot: 1 },
      { index: 3, side: "bottom", line: 1, slot: 0 },
      { index: 4, side: "right", line: 2, slot: 0 },
    ]);
    expect(band.left).toBeGreaterThan(band.right);
    expect(band.top).toBe(0);
    expect(band.bottom).toBeGreaterThan(0);
  });
});

describe("path layout", () => {
  it("gives paths that share a stretch different lanes, in either direction", () => {
    // Both acceptance paths use C1–C2; a third path only crosses them.
    expect(pathLanes([[0, 1, 2, 5], [2, 5, 8, 7, 6, 3], [1, 4, 7]])).toEqual([0, 1, 0]);
    expect(pathLanes([[0, 1], [1, 0], [0, 1, 2], null])).toEqual([0, 1, 2, 0]);
    expect(new Set([0, 1, 2, 3, 4].map(laneOffset)).size).toBe(5);
  });

  it("reserves space for shapes and brings a selected path to the front of a crowded start", () => {
    const starts = pathStarts([path([0, 1]), row(0), path([0, 3]), path([2, 1]), path([0, 3, 6])]);
    expect([...starts]).toEqual([[0, [0, 2, 4]], [2, [3]]]);
    const indices = starts.get(0)!;
    const pair = badgeSpots(indices, false, null);
    expect(pair.map((spot) => spot.index)).toEqual([0, 2]);
    expect(pair[0]!.x + pair[0]!.width / 2).toBeLessThan(pair[1]!.x - pair[1]!.width / 2);
    expect(badgeSpots(indices, false, 4).map((spot) => spot.index)).toEqual([0, 4]);
    expect(badgeSpots(indices, true, 4).map((spot) => spot.index)).toEqual([4]);
    expect(badgeSpots(indices, true, 3).map((spot) => spot.index)).toEqual([0]);
  });
});
