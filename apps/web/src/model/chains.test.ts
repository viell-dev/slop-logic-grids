import { describe, expect, it } from "vitest";
import { decodePuzzle, type ChainClue, type Puzzle, type Relation } from "../engine";
import { workedExample } from "./example";
import { parsePuzzleText, puzzleFileText } from "./files";
import {
  MAX_CHAINS,
  blankPuzzle,
  chainProblem,
  chainText,
  chainsOf,
  clonePuzzle,
  countsOf,
  describeRules,
  modeChangeLosses,
  normalizePuzzle,
  puzzleKey,
  withAnswerMode,
  withAreaClue,
  withChainClue,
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

const chain = (
  cells: number[],
  steps: Relation[],
  join: ChainClue["join"] = "all",
  negate = false,
  display: ChainClue["display"] = "solid",
): ChainClue => ({ cells, steps, join, negate, display });

/** Appends each condition in order. */
const withChains = (puzzle: Puzzle, ...clues: ChainClue[]): Puzzle =>
  clues.reduce((current, clue) => withChainClue(current, chainsOf(current).length, clue), puzzle);

const colors = (width: number, height: number): Puzzle => withAnswerMode(blankPuzzle(width, height), "colors");

const cut = (puzzle: Puzzle, id: number): Puzzle => {
  const result = withHoleToggled(puzzle, id);
  if (!result.ok) throw new Error(result.message);
  return result.puzzle;
};

const FIRST = chain([0, 1, 4, 5], ["different", "different", "same"], "all", true);
const SECOND = chain([3, 4, 1, 2], ["same", "different", "different"], "any");

/** The issue's second acceptance example on three by two. */
const crossing = (): Puzzle =>
  withChains(
    [
      { color: "blue" as const, count: 1, target: { kind: "row" as const, index: 0 }, display: "start" as const },
      { color: "blue" as const, count: 2, target: { kind: "row" as const, index: 1 }, display: "start" as const },
    ].reduce((puzzle, clue, index) => withCountClue(puzzle, index, clue), withColorClue(withTitle(colors(3, 2), "Crossing conditions"), 0, "blue")),
    FIRST,
    SECOND,
  );

/** An older puzzle as a version 2 file, which nothing so far has upgraded. */
function exampleV2(): Puzzle {
  const { title, width, height, holes, colors: given, edges, rules } = workedExample();
  const { alternate, regionSize } = rules;
  return { version: 2, title, width, height, answerMode: "both", holes, colors: given, edges, relations: [], rules: { alternate, regionSize } };
}

describe("path condition versions and files", () => {
  it("upgrades an older puzzle to version 9 only for a condition, and undo keeps the original", () => {
    const shaped = withShapeClue(withAnswerMode(exampleV2(), "both"), 0, { cells: [[0, 0]], transformations: "rotations" });
    const counted = withCountClue(exampleV2(), 0, { color: "blue", count: 1, target: { kind: "row", index: 0 }, display: "start" });
    const runs = withRunsEnabled(exampleV2(), true);
    for (const older of [workedExample(), exampleV2(), runs, withAreaClue(exampleV2(), 0, 3), withDifferenceClue(exampleV2(), 0, 1, 0), shaped, counted]) {
      const before = puzzleKey(older);
      expect(withSize(older, 4, 3).version).toBe(older.version);
      expect(withColorClue(older, 2, "yellow").version).toBe(older.version);
      expect(chainsOf(older)).toEqual([]);
      const chained = withChainClue(older, 0, chain([0, 1], ["same"]));
      expect(chained).toMatchObject({ version: 9, chains: [chain([0, 1], ["same"])] });
      expect(countsOf(chained)).toEqual(countsOf(older));
      // Removing the last condition keeps version 9; only undo goes back.
      expect(withChainClue(chained, 0, null)).toMatchObject({ version: 9, chains: [] });
      expect(puzzleKey(older)).toBe(before);
    }
  });

  it("writes conditions after the counts in the author's order and reads them back unchanged", () => {
    const puzzle = crossing();
    const text = puzzleFileText(puzzle);
    expect(text.indexOf('"chains"')).toBeGreaterThan(text.indexOf('"counts"'));
    expect(text.indexOf('"chains"')).toBeLessThan(text.indexOf('"rules"'));
    expect(text).toContain(
      '{ "cells": [0, 1, 4, 5], "steps": ["different", "different", "same"], "join": "all", "negate": true, "display": "solid" }',
    );
    expect(parsePuzzleText(text)).toEqual(puzzle);
    expect(decodePuzzle(JSON.parse(text))).toEqual(puzzle);
  });

  it("keeps the list order and each path's direction through normalizing, cloning and import", () => {
    const reversed = withChains(colors(3, 2), chain([5, 4, 1, 0], ["same", "different", "different"], "all", true), SECOND);
    expect(chainsOf(normalizePuzzle(reversed))).toEqual(chainsOf(reversed));
    expect(parsePuzzleText(JSON.stringify(reversed))).toHaveProperty("chains", chainsOf(reversed));
    // A different order is a different file, even though it means the same.
    const reordered = withChains(colors(3, 2), SECOND, chain([5, 4, 1, 0], ["same", "different", "different"], "all", true));
    expect(puzzleKey(reordered)).not.toBe(puzzleKey(reversed));
  });

  it("clones conditions so that later changes cannot reach the copy", () => {
    const puzzle = crossing();
    const copy = clonePuzzle(puzzle);
    expect(copy).toEqual(puzzle);
    expect(chainsOf(copy)[0]).not.toBe(chainsOf(puzzle)[0]);
    expect(chainsOf(copy)[0]!.cells).not.toBe(chainsOf(puzzle)[0]!.cells);
    expect(chainsOf(copy)[0]!.steps).not.toBe(chainsOf(puzzle)[0]!.steps);
    const drawn = [0, 1];
    const steps: Relation[] = ["same"];
    const stored = withChainClue(colors(2, 1), 0, chain(drawn, steps));
    drawn.push(5);
    steps.push("different");
    expect(chainsOf(stored)[0]).toEqual(chain([0, 1], ["same"]));
  });
});

describe("editing path conditions", () => {
  it("appends, replaces and removes by zero-based position without changing the others", () => {
    const first = withChainClue(colors(3, 2), 0, FIRST);
    const second = withChainClue(first, 1, SECOND);
    expect(chainsOf(second)).toEqual([FIRST, SECOND]);
    const third = withChainClue(second, 2, chain([0, 3], ["different"]));
    // Reversing a path replaces it with both lists reversed.
    const flipped = chain([5, 4, 1, 0], ["same", "different", "different"], "all", true);
    expect(chainsOf(withChainClue(third, 0, flipped))).toEqual([flipped, SECOND, chain([0, 3], ["different"])]);
    expect(chainsOf(withChainClue(third, 0, null))).toEqual([SECOND, chain([0, 3], ["different"])]);
    expect(chainsOf(withChainClue(third, 2, null))).toEqual([FIRST, SECOND]);
    // The input is never changed.
    expect(chainsOf(third)).toHaveLength(3);
  });

  it("keeps repeated, contradicting, crossing and overlapping conditions as separate entries", () => {
    const always = chain([0, 1, 2], ["different", "different"]);
    const never = chain([0, 1, 2], ["different", "different"], "all", true);
    const puzzle = withChains(colors(3, 2), always, always, never, chain([2, 1, 0], ["different", "different"]), chain([1, 4], ["same"]));
    expect(chainsOf(puzzle)).toHaveLength(5);
  });

  it("refuses positions outside the list", () => {
    const puzzle = withChains(colors(3, 2), FIRST);
    for (const index of [-1, 2, 0.5, Number.NaN]) {
      expect(() => withChainClue(puzzle, index, SECOND)).toThrow(RangeError);
    }
    expect(() => withChainClue(puzzle, 1, null)).toThrow("There is no path condition at position 1; the puzzle has 1.");
  });

  it("refuses paths the board cannot hold or steps that do not fit, and explains why", () => {
    const puzzle = cut(colors(3, 2), 1);
    const problems: Array<[ChainClue, string]> = [
      [chain([0], []), "A path needs at least 2 cells."],
      [chain([0, 1], ["same"]), "B1 is a hole, so a path cannot visit it."],
      [chain([0, 4], ["same"]), "A1 and B2 do not share a side."],
      [chain([2, 5, 2], ["same", "same"]), "The path visits C1 twice."],
      [chain([0, 6], ["same"]), "Cell 6 is not on the board."],
      [chain([0, 3, 4], ["same"]), "A path of 3 cells needs 2 comparisons, one per step, not 1."],
      [chain([0, 3], ["same", "same"]), "A path of 2 cells needs 1 comparison, one per step, not 2."],
      [chain([0, 3], ["equal" as Relation]), 'Each step must compare its two cells as "same" or "different".'],
    ];
    for (const [clue, message] of problems) {
      expect(chainProblem(puzzle, clue)).toBe(message);
      expect(() => withChainClue(puzzle, 0, clue)).toThrow(message);
    }
    expect(chainProblem(puzzle, chain([0, 3, 4, 5, 2], ["same", "same", "same", "same"]))).toBeNull();
  });

  it("stores only the format's choices for join, negation and display", () => {
    const loose = { cells: [0, 1], steps: ["same"], join: "some", negate: 1, display: "start" } as unknown as ChainClue;
    expect(chainsOf(withChainClue(colors(2, 1), 0, loose))).toEqual([chain([0, 1], ["same"])]);
    const kept = chain([0, 1], ["different"], "any", true, "dashed");
    expect(chainsOf(withChainClue(colors(2, 1), 0, kept))).toEqual([kept]);
  });

  it("adds nothing to a borders-only puzzle or a full list", () => {
    const borders = withAnswerMode(blankPuzzle(2, 1), "borders");
    expect(withChainClue(borders, 0, chain([0, 1], ["same"]))).toBe(borders);
    const full = withChains(colors(2, 1), ...Array.from({ length: MAX_CHAINS }, () => chain([0, 1], ["same"])));
    expect(chainsOf(full)).toHaveLength(64);
    expect(withChainClue(full, MAX_CHAINS, chain([0, 1], ["different"]))).toBe(full);
    // Replacing within a full list still works.
    expect(chainsOf(withChainClue(full, 3, chain([1, 0], ["different"])))[3]).toEqual(chain([1, 0], ["different"]));
  });

  it("keeps conditions beside the cell, side and count clues they cross", () => {
    const puzzle = withRelationClue(crossing(), 1, 4, "same");
    expect(chainsOf(puzzle)).toEqual([FIRST, SECOND]);
    expect(chainsOf(withRelationClue(puzzle, 1, 4, null))).toEqual([FIRST, SECOND]);
    expect(chainsOf(withColorClue(puzzle, 0, null))).toEqual([FIRST, SECOND]);
    expect(chainsOf(withCountClue(puzzle, 0, null))).toEqual([FIRST, SECOND]);
  });
});

describe("path conditions on a changing board", () => {
  it("drops a whole condition when one of its cells is cut, and only undo restores it", () => {
    const puzzle = crossing();
    const without = cut(puzzle, 0);
    expect(chainsOf(without)).toEqual([SECOND]);
    expect(chainsOf(puzzle).length - chainsOf(without).length).toBe(1);
    // Restoring the cell does not bring the condition back; the earlier puzzle keeps it for undo.
    expect(chainsOf(cut(without, 0))).toEqual([SECOND]);
    expect(chainsOf(puzzle)).toEqual([FIRST, SECOND]);
    // Both paths share B1 and B2, so cutting either loses both.
    expect(chainsOf(cut(puzzle, 4))).toEqual([]);
  });

  it("moves conditions with their cells and drops those that leave the board", () => {
    const puzzle = crossing();
    const wider = withSize(puzzle, 4, 3);
    expect(chainsOf(wider)).toEqual([
      chain([0, 1, 5, 6], ["different", "different", "same"], "all", true),
      chain([4, 5, 1, 2], ["same", "different", "different"], "any"),
    ]);
    expect(chainsOf(withSize(wider, 3, 2))).toEqual(chainsOf(puzzle));
    // Losing column C loses both paths, which end there; losing row 2 loses both too.
    expect(chainsOf(withSize(puzzle, 2, 2))).toEqual([]);
    expect(chainsOf(withSize(puzzle, 3, 1))).toEqual([]);
    const left = withChains(colors(3, 2), chain([0, 3], ["same"]), FIRST);
    expect(chainsOf(withSize(left, 2, 2))).toEqual([chain([0, 2], ["same"])]);
    expect(chainsOf(left).length - chainsOf(withSize(left, 2, 2)).length).toBe(1);
  });

  it("removes conditions with the colors when switching to borders, and lists them beforehand", () => {
    const puzzle = crossing();
    expect(modeChangeLosses(puzzle, "borders")).toEqual(["1 fixed color clue", "2 color count clues", "2 path conditions"]);
    expect(modeChangeLosses(withChains(colors(2, 1), chain([0, 1], ["same"])), "borders")).toEqual(["1 path condition"]);
    expect(modeChangeLosses(puzzle, "both")).toEqual([]);
    const borders = withAnswerMode(puzzle, "borders");
    expect(borders).toMatchObject({ version: puzzle.version, chains: [] });
    expect(chainsOf(withAnswerMode(withAnswerMode(puzzle, "both"), "colors"))).toEqual(chainsOf(puzzle));
    // The puzzle before the switch keeps its conditions for undo.
    expect(chainsOf(puzzle)).toHaveLength(2);
  });
});

describe("explaining path conditions", () => {
  it("reads each condition in ordinary language, without double negatives", () => {
    const puzzle = colors(3, 2);
    const row = (join: ChainClue["join"], negate: boolean, steps: Relation[] = ["different", "different"]) =>
      chainText(puzzle, chain([0, 1, 2], steps, join, negate));
    expect(row("all", false)).toBe("On the path from A1 to C1, every step changes color");
    expect(row("all", true)).toBe("On the path from A1 to C1, at least one step keeps its color");
    expect(row("any", false)).toBe("On the path from A1 to C1, at least one step changes color");
    expect(row("any", true)).toBe("On the path from A1 to C1, every step keeps its color");
    expect(row("all", false, ["same", "same"])).toBe("On the path from A1 to C1, every step keeps its color");
    expect(chainText(puzzle, FIRST)).toBe(
      "On the path from A1 to C2 (different, different, same), at least one step breaks its comparison",
    );
    expect(chainText(puzzle, SECOND)).toBe("On the path from A2 to C1 (same, different, different), at least one step matches its comparison");
    expect(chainText(puzzle, chain([4, 1], ["same"], "all", true))).toBe("On the path from B2 to B1, the step changes color");
    expect(chainText(puzzle, chain([4, 1], ["same"], "any"))).toBe("On the path from B2 to B1, the step keeps its color");
  });

  it("explains the rule only when the puzzle uses it, in ink and background terms with runs", () => {
    const rule = (puzzle: Puzzle): string[] => describeRules(puzzle).filter((line) => /path condition/i.test(line));
    expect(rule(colors(3, 2))).toEqual([]);
    expect(rule(crossing())).toEqual([
      "A path condition follows a line drawn through cells and compares each step: = asks for the same color and ≠ for a change. Its key says whether every step or at least one must match, and some keys require that statement to fail instead. Only colors matter: a side, relation or other clue the line crosses changes nothing.",
    ]);
    const withRuns = withChains(withRunsEnabled(colors(3, 2), true), chain([0, 1], ["same"]));
    expect(rule(withRuns)[0]).toContain("= asks for both ink or both background");
  });
});
