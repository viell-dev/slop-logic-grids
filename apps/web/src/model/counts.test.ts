import { describe, expect, it } from "vitest";
import { decodePuzzle, type CountClue, type Puzzle } from "../engine";
import { workedExample } from "./example";
import { parsePuzzleText, puzzleFileText } from "./files";
import {
  MAX_COUNT,
  MAX_COUNTS,
  blankPuzzle,
  clonePuzzle,
  countCells,
  countTargetName,
  countTargetProblem,
  countText,
  countWarnings,
  countsOf,
  describeRules,
  modeChangeLosses,
  normalizePuzzle,
  puzzleKey,
  withAnswerMode,
  withAreaClue,
  withColorClue,
  withCountClue,
  withDifferenceClue,
  withHoleToggled,
  withRelationClue,
  withRunsEnabled,
  withShapeClue,
  withSize,
  withTitle,
} from "./puzzle";

const row = (index: number, count = 1, color: CountClue["color"] = "blue", display: CountClue["display"] = "start"): CountClue => ({
  color,
  count,
  target: { kind: "row", index },
  display,
});
const column = (index: number, count = 1, color: CountClue["color"] = "blue", display: CountClue["display"] = "start"): CountClue => ({
  color,
  count,
  target: { kind: "column", index },
  display,
});
const path = (cells: number[], count = 1, color: CountClue["color"] = "blue", display: CountClue["display"] = "solid"): CountClue => ({
  color,
  count,
  target: { kind: "path", cells },
  display,
});

/** Appends each clue in order. */
const withCounts = (puzzle: Puzzle, ...clues: CountClue[]): Puzzle =>
  clues.reduce((current, clue) => withCountClue(current, countsOf(current).length, clue), puzzle);

const colors = (width: number, height: number): Puzzle => withAnswerMode(blankPuzzle(width, height), "colors");

const cut = (puzzle: Puzzle, id: number): Puzzle => {
  const result = withHoleToggled(puzzle, id);
  if (!result.ok) throw new Error(result.message);
  return result.puzzle;
};

/** The first acceptance example: A1 blue, one blue in row 1 and on A2-B2-B1-C1-C2, B1-B2 different. */
const oneCrossing = (): Puzzle =>
  withCounts(withRelationClue(withColorClue(withTitle(colors(3, 2), "One crossing"), 0, "blue"), 1, 4, "different"), row(0), path([3, 4, 1, 2, 5]));

/** The second acceptance example on three by three without B2. */
const aroundTheBend = (): Puzzle =>
  withCounts(
    withRelationClue(cut(withTitle(colors(3, 3), "Around the bend"), 4), 0, 1, "same"),
    column(1),
    row(0),
    path([0, 1, 2, 5], 2),
    path([2, 5, 8, 7, 6, 3], 3, "yellow", "dashed"),
  );

/** An older puzzle as a version 2 file, which nothing so far has upgraded. */
function exampleV2(): Puzzle {
  const { title, width, height, holes, colors: given, edges, rules } = workedExample();
  const { alternate, regionSize } = rules;
  return { version: 2, title, width, height, answerMode: "both", holes, colors: given, edges, relations: [], rules: { alternate, regionSize } };
}

describe("count clue versions and files", () => {
  it("starts new boards at version 8 with no counts, in every answer mode", () => {
    for (const mode of ["colors", "borders", "both"] as const) {
      expect(withAnswerMode(blankPuzzle(), mode)).toMatchObject({ version: 8, counts: [] });
    }
  });

  it("upgrades an older puzzle to version 8 only for a count, and undo keeps the original", () => {
    const shaped = withShapeClue(withAnswerMode(exampleV2(), "both"), 0, { cells: [[0, 0]], transformations: "rotations" });
    const runs = withRunsEnabled(exampleV2(), true);
    for (const older of [workedExample(), exampleV2(), runs, withAreaClue(exampleV2(), 0, 3), withDifferenceClue(exampleV2(), 0, 1, 0), shaped]) {
      const before = puzzleKey(older);
      expect(withSize(older, 4, 3).version).toBe(older.version);
      expect(withColorClue(older, 2, "yellow").version).toBe(older.version);
      expect(countsOf(older)).toEqual([]);
      const counted = withCountClue(older, 0, row(1, 2));
      expect(counted).toMatchObject({ version: 8, counts: [row(1, 2)] });
      // Removing the last count keeps version 8; only undo goes back.
      expect(withCountClue(counted, 0, null)).toMatchObject({ version: 8, counts: [] });
      expect(puzzleKey(older)).toBe(before);
    }
  });

  it("writes counts after the shapes in the author's order and reads them back unchanged", () => {
    const puzzle = aroundTheBend();
    const text = puzzleFileText(puzzle);
    expect(text.indexOf('"counts"')).toBeGreaterThan(text.indexOf('"shapes"'));
    expect(text.indexOf('"counts"')).toBeLessThan(text.indexOf('"rules"'));
    expect(text).toContain('{ "color": "yellow", "count": 3, "target": { "kind": "path", "cells": [2, 5, 8, 7, 6, 3] }, "display": "dashed" }');
    expect(parsePuzzleText(text)).toEqual(puzzle);
    expect(decodePuzzle(JSON.parse(text))).toEqual(puzzle);
  });

  it("keeps the list order and each path's direction through normalizing, cloning and import", () => {
    const reversed = withCounts(colors(3, 2), path([5, 2, 1, 4, 3]), row(0, 1, "blue", "end"), path([3, 4, 1, 2, 5]));
    expect(countsOf(normalizePuzzle(reversed))).toEqual(countsOf(reversed));
    expect(countsOf(parsePuzzleText(JSON.stringify(reversed)))).toEqual(countsOf(reversed));
    // A different order is a different file, even though it means the same.
    const reordered = withCounts(colors(3, 2), path([3, 4, 1, 2, 5]), row(0, 1, "blue", "end"), path([5, 2, 1, 4, 3]));
    expect(puzzleKey(reordered)).not.toBe(puzzleKey(reversed));
  });

  it("clones count clues so that later changes cannot reach the copy", () => {
    const puzzle = oneCrossing();
    const copy = clonePuzzle(puzzle);
    expect(copy).toEqual(puzzle);
    const [, original] = countsOf(puzzle);
    const [, cloned] = countsOf(copy);
    expect(cloned).not.toBe(original);
    expect(cloned!.target).not.toBe(original!.target);
    const drawn = [0, 1];
    const counted = withCountClue(colors(2, 1), 0, path(drawn));
    drawn.push(5);
    expect(countsOf(counted)[0]!.target).toEqual({ kind: "path", cells: [0, 1] });
  });
});

describe("editing count clues", () => {
  it("appends, replaces and removes by zero-based position without changing the others", () => {
    const first = withCountClue(colors(3, 2), 0, row(0));
    const second = withCountClue(first, 1, path([0, 3, 4]));
    expect(countsOf(second)).toEqual([row(0), path([0, 3, 4])]);
    const third = withCountClue(second, 2, column(2, 2, "yellow", "end"));
    expect(countsOf(withCountClue(third, 1, path([4, 3, 0], 2, "blue", "dashed")))).toEqual([
      row(0),
      path([4, 3, 0], 2, "blue", "dashed"),
      column(2, 2, "yellow", "end"),
    ]);
    expect(countsOf(withCountClue(third, 0, null))).toEqual([path([0, 3, 4]), column(2, 2, "yellow", "end")]);
    expect(countsOf(withCountClue(third, 2, null))).toEqual([row(0), path([0, 3, 4])]);
    // The input is never changed.
    expect(countsOf(third)).toHaveLength(3);
  });

  it("keeps repeated and contradicting clues as separate entries", () => {
    const puzzle = withCounts(colors(3, 1), row(0), row(0), row(0, 2));
    expect(countsOf(puzzle)).toEqual([row(0), row(0), row(0, 2)]);
    expect(countsOf(withCountClue(puzzle, 1, null))).toEqual([row(0), row(0, 2)]);
  });

  it("refuses positions outside the list", () => {
    const puzzle = withCounts(colors(3, 1), row(0));
    expect(() => withCountClue(puzzle, 2, row(0))).toThrow(RangeError);
    expect(() => withCountClue(puzzle, -1, row(0))).toThrow(RangeError);
    expect(() => withCountClue(puzzle, 0.5, row(0))).toThrow(RangeError);
    expect(() => withCountClue(puzzle, 1, null)).toThrow(RangeError);
    expect(() => withCountClue(colors(3, 1), 0, null)).toThrow(RangeError);
  });

  it("refuses targets the board cannot hold and explains why", () => {
    const board = cut(colors(3, 2), 4);
    expect(countTargetProblem(board, { kind: "row", index: 2 })).toBe("The board has no row 2.");
    expect(countTargetProblem(board, { kind: "column", index: -1 })).toBe("The board has no column -1.");
    expect(countTargetProblem(board, { kind: "path", cells: [0] })).toBe("A path needs at least 2 cells.");
    expect(countTargetProblem(board, { kind: "path", cells: [0, 1, 0] })).toBe("The path visits A1 twice.");
    expect(countTargetProblem(board, { kind: "path", cells: [1, 4] })).toBe("B2 is a hole, so a path cannot visit it.");
    expect(countTargetProblem(board, { kind: "path", cells: [0, 2] })).toBe("A1 and C1 do not share a side.");
    expect(countTargetProblem(board, { kind: "path", cells: [2, 3] })).toBe("C1 and A2 do not share a side.");
    expect(countTargetProblem(board, { kind: "path", cells: [5, 6] })).toBe("Cell 6 is not on the board.");
    expect(countTargetProblem(board, { kind: "path", cells: [0, 3] })).toBeNull();
    expect(countTargetProblem(board, { kind: "row", index: 1 })).toBeNull();
    const snake = Array.from({ length: 64 }, (_, step) => {
      const r = Math.floor(step / 8);
      return r * 8 + (r % 2 === 0 ? step % 8 : 7 - (step % 8));
    });
    expect(countTargetProblem(colors(8, 8), { kind: "path", cells: snake })).toBeNull();
    expect(countTargetProblem(colors(8, 8), { kind: "path", cells: [...snake, 0] })).toBe("A path can have at most 64 cells.");
    expect(() => withCountClue(board, 0, path([1, 4]))).toThrow("B2 is a hole");
    expect(() => withCountClue(board, 0, row(2))).toThrow(RangeError);
  });

  it("keeps the number within 0 to 64 and the display suited to the target", () => {
    const puzzle = colors(2, 1);
    expect(countsOf(withCountClue(puzzle, 0, row(0, 99)))[0]!.count).toBe(MAX_COUNT);
    expect(countsOf(withCountClue(puzzle, 0, row(0, -3)))[0]!.count).toBe(0);
    expect(countsOf(withCountClue(puzzle, 0, row(0, 2.4)))[0]!.count).toBe(2);
    expect(countsOf(withCountClue(puzzle, 0, row(0, 1, "blue", "dashed")))[0]!.display).toBe("start");
    expect(countsOf(withCountClue(puzzle, 0, column(1, 1, "blue", "end")))[0]!.display).toBe("end");
    expect(countsOf(withCountClue(puzzle, 0, path([0, 1], 1, "blue", "end")))[0]!.display).toBe("solid");
    expect(countsOf(withCountClue(puzzle, 0, path([0, 1], 1, "blue", "dashed")))[0]!.display).toBe("dashed");
  });

  it("adds nothing to a borders-only puzzle or a full list", () => {
    const borders = withAnswerMode(blankPuzzle(3, 2), "borders");
    expect(withCountClue(borders, 0, row(0))).toBe(borders);
    const full = withCounts(colors(2, 1), ...Array.from({ length: MAX_COUNTS }, () => row(0)));
    expect(countsOf(full)).toHaveLength(64);
    expect(withCountClue(full, MAX_COUNTS, row(0))).toBe(full);
    // A full list can still be revised and shortened.
    expect(countsOf(withCountClue(full, 63, row(0, 2)))[63]).toEqual(row(0, 2));
    expect(countsOf(withCountClue(full, 0, null))).toHaveLength(63);
  });

  it("keeps counts beside the cell clues they cross", () => {
    const puzzle = withCounts(withRelationClue(withColorClue(colors(3, 2), 1, "blue"), 1, 4, "same"), path([0, 1, 4]));
    expect(puzzle.colors).toEqual([[1, "blue"]]);
    expect(countsOf(withColorClue(puzzle, 1, null))).toEqual([path([0, 1, 4])]);
    expect(countsOf(withRelationClue(puzzle, 1, 4, null))).toEqual([path([0, 1, 4])]);
  });
});

describe("count clues on a changing board", () => {
  it("keeps every line, even one left with only holes, when cells are cut", () => {
    const puzzle = withCounts(colors(3, 2), column(1, 0), row(0, 2));
    const once = cut(puzzle, 1);
    const twice = cut(once, 4);
    expect(countsOf(twice)).toEqual(countsOf(puzzle));
    expect(countCells(twice, { kind: "column", index: 1 })).toEqual([]);
    expect(countCells(twice, { kind: "row", index: 0 })).toEqual([0, 2]);
    expect(decodePuzzle(JSON.parse(puzzleFileText(twice)))).toEqual(twice);
  });

  it("drops a whole path when one of its cells is cut, and only undo restores it", () => {
    const puzzle = oneCrossing();
    const cutPath = cut(puzzle, 2);
    expect(countsOf(cutPath)).toEqual([row(0)]);
    expect(countsOf(puzzle).length - countsOf(cutPath).length).toBe(1);
    // Restoring the cell does not bring the path back; the earlier puzzle still has it for undo.
    expect(countsOf(cut(cutPath, 2))).toEqual([row(0)]);
    expect(countsOf(puzzle)).toEqual([row(0), path([3, 4, 1, 2, 5])]);
    // A cell the path does not visit leaves it alone.
    const bend = aroundTheBend();
    expect(countsOf(cut(bend, 0))).toEqual(countsOf(bend).filter(({ target }) => target.kind !== "path" || !target.cells.includes(0)));
    expect(countsOf(cut(bend, 0))).toHaveLength(3);
  });

  it("moves paths with their cells and drops lines and paths that leave the board", () => {
    const bend = aroundTheBend();
    const wider = withSize(bend, 4, 3);
    expect(countsOf(wider)).toEqual([column(1), row(0), path([0, 1, 2, 6], 2), path([2, 6, 10, 9, 8, 4], 3, "yellow", "dashed")]);
    // Shrinking back puts every cell where it was.
    expect(countsOf(withSize(wider, 3, 3))).toEqual(countsOf(bend));
    // Losing column C loses both paths through C1-C2; losing row 3 loses the long path and the bottom
    // of column B but keeps column B itself.
    expect(countsOf(withSize(bend, 2, 3))).toEqual([column(1), row(0)]);
    expect(countsOf(withSize(bend, 3, 2))).toEqual([column(1), row(0), path([0, 1, 2, 5], 2)]);
    expect(countsOf(withSize(bend, 1, 1))).toEqual([row(0)]);
    const lines = withCounts(colors(3, 3), row(2), column(2, 1, "blue", "end"), row(0));
    expect(countsOf(withSize(lines, 2, 2))).toEqual([row(0)]);
    // The loss is visible by comparing list lengths before and after.
    expect(countsOf(lines).length - countsOf(withSize(lines, 2, 2)).length).toBe(2);
  });

  it("removes counts with the colors when switching to borders, and lists them beforehand", () => {
    const puzzle = aroundTheBend();
    expect(modeChangeLosses(puzzle, "borders")).toEqual(["1 same or different color clue", "4 color count clues"]);
    expect(modeChangeLosses(withCounts(colors(2, 1), row(0)), "borders")).toEqual(["1 color count clue"]);
    expect(modeChangeLosses(puzzle, "both")).toEqual([]);
    const borders = withAnswerMode(puzzle, "borders");
    expect(borders).toMatchObject({ version: 8, counts: [] });
    expect(countsOf(withAnswerMode(withAnswerMode(puzzle, "both"), "colors"))).toEqual(countsOf(puzzle));
    // The puzzle before the switch keeps its counts for undo.
    expect(countsOf(puzzle)).toHaveLength(4);
  });
});

describe("explaining count clues", () => {
  it("names targets and clues for keys and messages", () => {
    const bend = aroundTheBend();
    const [byColumn, byRow, top, around] = countsOf(bend);
    expect(countTargetName(bend, byColumn!.target)).toBe("column B");
    expect(countTargetName(bend, byRow!.target)).toBe("row 1");
    expect(countTargetName(bend, top!.target)).toBe("the path from A1 to C2");
    expect(countText(bend, around!)).toBe("3 yellow in the path from C1 to A2");
  });

  it("explains the rule only when the puzzle uses it, naming ink and background with runs", () => {
    const rule = (puzzle: Puzzle): string[] => describeRules(puzzle).filter((line) => /count/i.test(line));
    expect(rule(colors(3, 2))).toEqual([]);
    expect(rule(oneCrossing())).toEqual([
      "A count beside a row or column, or on a line drawn through cells, gives exactly how many of those cells have the color it names. Holes are not counted, and a line crossing a side or another clue adds no rule of its own.",
    ]);
    const withRuns = withCounts(withRunsEnabled(colors(3, 2), true), row(0));
    expect(rule(withRuns)).toContain("Counts name colors: here blue is ink and yellow is background.");
  });

  it("warns about counts their own cells cannot satisfy, and stays quiet for the examples", () => {
    expect(countWarnings(oneCrossing())).toEqual([]);
    expect(countWarnings(aroundTheBend())).toEqual([]);
    expect(countWarnings(withCounts(colors(3, 1), row(0, 4)))).toEqual([
      "4 blue in row 1 cannot fit: the row has 3 active cells. The puzzle has no answer.",
    ]);
    expect(countWarnings(withCounts(cut(colors(3, 2), 1), column(1, 2, "yellow")))).toEqual([
      "2 yellow in column B cannot fit: the column has 1 active cell. The puzzle has no answer.",
    ]);
    expect(countWarnings(withCounts(cut(cut(colors(3, 2), 1), 4), column(1, 0)))).toEqual([]);
    expect(countWarnings(withCounts(colors(3, 1), path([0, 1], 3)))).toEqual([
      "3 blue in the path from A1 to B1 cannot fit: the path has 2 cells. The puzzle has no answer.",
    ]);
    const givens = withColorClue(withColorClue(colors(3, 1), 0, "blue"), 1, "blue");
    expect(countWarnings(withCounts(givens, row(0, 1)))).toEqual([
      "1 blue in row 1 cannot hold: 2 of its cells are fixed blue. The puzzle has no answer.",
    ]);
    expect(countWarnings(withCounts(givens, row(0, 2, "yellow")))).toEqual([
      "2 yellow in row 1 cannot hold: 2 of its 3 cells are fixed blue. The puzzle has no answer.",
    ]);
    expect(countWarnings(withCounts(givens, row(0, 2), row(0, 1, "yellow")))).toEqual([]);
  });

  it("warns when clues on the same cells ask for different totals, but not when they agree", () => {
    const agree = withCounts(colors(3, 1), row(0, 1), path([2, 1, 0], 2, "yellow"), row(0, 1, "blue", "end"));
    expect(countWarnings(agree)).toEqual([]);
    const disagree = withCounts(colors(3, 1), row(0, 1), path([0, 1, 2], 1, "yellow"), path([2, 1, 0], 2, "blue"));
    expect(countWarnings(disagree)).toEqual([
      "1 blue in row 1 and 1 yellow in the path from A1 to C1 count the same cells but disagree. The puzzle has no answer.",
    ]);
    // Overlapping but different cells are left to the solver.
    expect(countWarnings(withCounts(colors(3, 1), row(0, 0), path([0, 1], 2)))).toEqual([]);
  });
});
