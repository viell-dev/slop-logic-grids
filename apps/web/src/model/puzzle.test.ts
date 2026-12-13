import { describe, expect, it } from "vitest";
import { decodePuzzle, type Puzzle } from "../engine";
import { parsePuzzleText, puzzleFileText } from "./files";
import {
  blankPuzzle,
  modeChangeLosses,
  normalizePuzzle,
  relationClue,
  relationConflicts,
  withAnswerMode,
  withColorClue,
  withEdgeClue,
  withHoleToggled,
  withRelationClue,
  withRules,
  withSize,
} from "./puzzle";
import { workedExample } from "./example";

const rowOfThree = (): Puzzle =>
  withRelationClue(
    withRelationClue(withColorClue(withAnswerMode(blankPuzzle(3, 1), "colors"), 0, "blue"), 1, 0, "same"),
    1,
    2,
    "different",
  );

describe("puzzle versions", () => {
  it("keeps version 1 files until the first edit that needs version 2", () => {
    expect(workedExample().version).toBe(1);
    expect(withColorClue(workedExample(), 1, "yellow").version).toBe(1);
    const withRelation = withRelationClue(workedExample(), 0, 1, "same");
    expect(withRelation).toMatchObject({ version: 2, answerMode: "both", relations: [[0, 1, "same"]] });
    expect(withRelationClue(withRelation, 0, 1, null)).toEqual({
      ...workedExample(), version: 2, answerMode: "both", relations: [],
    });
  });

  it("uses version 2 for new puzzles across mode changes", () => {
    expect(blankPuzzle().version).toBe(2);
    const colors = withAnswerMode(blankPuzzle(), "colors");
    expect(colors).toMatchObject({ version: 2, answerMode: "colors", relations: [] });
    expect(withAnswerMode(colors, "both")).toEqual(blankPuzzle());
  });

  it("preserves version 2 on import and export even without relation clues", () => {
    const original = { ...workedExample(), version: 2, answerMode: "both", relations: [] };
    const imported = parsePuzzleText(JSON.stringify(original));
    expect(imported).toEqual(original);
    expect(JSON.parse(puzzleFileText(imported))).toEqual(original);
  });

  it("writes files that decode to the same puzzle", () => {
    for (const puzzle of [workedExample(), rowOfThree(), withAnswerMode(workedExample(), "borders")]) {
      const text = puzzleFileText(puzzle);
      expect(normalizePuzzle(decodePuzzle(JSON.parse(text)))).toEqual(normalizePuzzle(puzzle));
    }
  });

  it("stores relations lower cell first, one per side", () => {
    const puzzle = rowOfThree();
    expect(puzzle).toMatchObject({
      relations: [
        [0, 1, "same"],
        [1, 2, "different"],
      ],
    });
    expect(relationClue(withRelationClue(puzzle, 1, 0, "different"), 0, 1)).toBe("different");
  });
});

describe("answer modes", () => {
  it("removes what colors-only cannot use and lists it beforehand", () => {
    const example = workedExample();
    expect(modeChangeLosses(example, "colors", { colors: 2, borders: 1 })).toEqual([
      "1 fixed side clue (border or open)",
      "the region size rule (3 cells)",
      "1 border drawn in Play",
    ]);
    const colors = withAnswerMode(example, "colors");
    expect(colors).toMatchObject({ edges: [], rules: { alternate: true, regionSize: null }, colors: [[0, "blue"]] });
    expect(modeChangeLosses(colors, "both")).toEqual([]);
  });

  it("removes what borders-only cannot use and lists it beforehand", () => {
    const puzzle = withRelationClue(workedExample(), 1, 2, "different");
    expect(modeChangeLosses(puzzle, "borders", { colors: 1, borders: 0 })).toEqual([
      "1 fixed color clue",
      "1 same or different color clue",
      "the alternating colors rule",
      "1 cell color marked in Play",
    ]);
    expect(withAnswerMode(puzzle, "borders")).toMatchObject({
      colors: [],
      relations: [],
      edges: [[0, 3, "open"]],
      rules: { alternate: false, regionSize: 3 },
    });
  });

  it("never sets a rule the answer mode cannot use", () => {
    const colors = withAnswerMode(blankPuzzle(), "colors");
    expect(withRules(colors, { alternate: true, regionSize: 2 }).rules).toEqual({ alternate: true, regionSize: null });
    const borders = withAnswerMode(blankPuzzle(), "borders");
    expect(withRules(borders, { alternate: true, regionSize: 2 }).rules).toEqual({ alternate: false, regionSize: 2 });
  });

  it("counts relations that alternation or the given colors contradict", () => {
    expect(relationConflicts(rowOfThree())).toEqual({ alternation: 0, givens: 0 });
    expect(relationConflicts(withRules(rowOfThree(), { alternate: true, regionSize: null }))).toEqual({
      alternation: 1,
      givens: 0,
    });
    expect(relationConflicts(withColorClue(rowOfThree(), 1, "yellow"))).toEqual({ alternation: 0, givens: 1 });
  });
});

describe("board edits keep relation clues on their cells", () => {
  // 3 × 2: A1–B1 same, B1–B2 different with a fixed border.
  const board = (): Puzzle =>
    withEdgeClue(withRelationClue(withRelationClue(blankPuzzle(3, 2), 0, 1, "same"), 1, 4, "different"), 1, 4, "border");

  it("follows the cells when columns are added and drops sides that leave the board", () => {
    const wider = withSize(board(), 4, 2);
    expect(wider).toMatchObject({
      relations: [
        [0, 1, "same"],
        [1, 5, "different"],
      ],
      edges: [[1, 5, "border"]],
    });
    // With every relation gone, the puzzle is an empty board of the same version.
    expect(withSize(board(), 1, 2)).toEqual(blankPuzzle(1, 2));
    expect(withSize(board(), 3, 1)).toMatchObject({ relations: [[0, 1, "same"]], edges: [] });
  });

  it("drops relations with a cut cell and does not restore them with the cell", () => {
    const cut = withHoleToggled(board(), 4);
    expect(cut.ok && cut.puzzle).toMatchObject({ holes: [4], relations: [[0, 1, "same"]], edges: [] });
    const restored = cut.ok ? withHoleToggled(cut.puzzle, 4) : cut;
    expect(restored.ok && restored.puzzle).toMatchObject({ holes: [], relations: [[0, 1, "same"]] });
  });
});
