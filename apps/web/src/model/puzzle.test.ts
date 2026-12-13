import { describe, expect, it } from "vitest";
import { decodePuzzle, type Puzzle, type RegionShape } from "../engine";
import { parsePuzzleText, puzzleFileText } from "./files";
import {
  blankPuzzle,
  describeRules,
  modeChangeLosses,
  normalizePuzzle,
  puzzleKey,
  regionShapeOf,
  relationClue,
  relationConflicts,
  runsOf,
  withAnswerMode,
  withColorClue,
  withEdgeClue,
  withHoleToggled,
  withRegionShape,
  withRelationClue,
  withRules,
  withRunInk,
  withRunLines,
  withRunsEnabled,
  withSize,
  withTitle,
} from "./puzzle";
import { workedExample } from "./example";

/** An L of three cells: one on top, two below. */
const L_SHAPE: RegionShape = {
  cells: [
    [0, 0],
    [0, 1],
    [1, 1],
  ],
  transformations: "rotations",
};

/** The worked example's content as a version 2 file that uses nothing version 1 lacks. */
function exampleV2(): Puzzle {
  const { title, width, height, holes, colors, edges, rules } = workedExample();
  const { alternate, regionSize } = rules;
  return { version: 2, title, width, height, answerMode: "both", holes, colors, edges, relations: [], rules: { alternate, regionSize } };
}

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
    expect(withRelationClue(withRelation, 0, 1, null)).toEqual(exampleV2());
  });

  it("moves any older puzzle straight to version 3 for a region shape and never back", () => {
    for (const older of [workedExample(), exampleV2()]) {
      const shaped = withRegionShape(older, L_SHAPE);
      expect(shaped).toEqual({ ...exampleV2(), version: 3, rules: { ...older.rules, regionShape: L_SHAPE } });
      // Without the shape the puzzle stays at version 3; only undoing the upgrade restores the older one.
      const removed = withRegionShape(shaped, null);
      expect(removed).toEqual({ ...exampleV2(), version: 3, rules: { ...older.rules, regionShape: null } });
      expect(withTitle(removed, "Renamed").version).toBe(3);
    }
  });

  it("keeps a version 2 puzzle at version 2 through every edit but a region shape", () => {
    const edits: ((puzzle: Puzzle) => Puzzle)[] = [
      (puzzle) => withColorClue(puzzle, 1, "yellow"),
      (puzzle) => withEdgeClue(puzzle, 1, 2, "border"),
      (puzzle) => withRelationClue(puzzle, 1, 2, "different"),
      (puzzle) => withRules(puzzle, { alternate: false, regionSize: 2 }),
      (puzzle) => withAnswerMode(puzzle, "borders"),
      (puzzle) => withSize(puzzle, 4, 3),
      (puzzle) => withTitle(puzzle, "Still version 2"),
    ];
    let puzzle = exampleV2();
    for (const change of edits) {
      puzzle = change(puzzle);
      expect(puzzle.version).toBe(2);
    }
    const cut = withHoleToggled(puzzle, 5);
    expect(cut.ok && cut.puzzle.version).toBe(2);
    expect(withRegionShape(puzzle, L_SHAPE).version).toBe(3);
  });

  it("uses version 4 for new puzzles across mode changes", () => {
    expect(blankPuzzle()).toMatchObject({
      version: 4,
      rules: { alternate: false, regionSize: null, regionShape: null, runs: null },
    });
    const colors = withAnswerMode(blankPuzzle(), "colors");
    expect(colors).toMatchObject({ version: 4, answerMode: "colors", relations: [] });
    expect(withAnswerMode(colors, "both")).toEqual(blankPuzzle());
  });

  it("moves any older puzzle to version 4 for run clues, and only undo goes back", () => {
    const shaped = withRegionShape(exampleV2(), L_SHAPE);
    for (const older of [workedExample(), exampleV2(), shaped]) {
      const before = puzzleKey(older);
      const edited = [
        (puzzle: Puzzle) => withColorClue(puzzle, 1, "yellow"),
        (puzzle: Puzzle) => withSize(puzzle, 4, 3),
        (puzzle: Puzzle) => withRules(puzzle, { alternate: false }),
        (puzzle: Puzzle) => withAnswerMode(puzzle, "colors"),
        (puzzle: Puzzle) => withRunInk(puzzle, "yellow"),
      ].map((change) => change(older));
      for (const puzzle of edited) expect(puzzle.version).toBeLessThan(4);
      const runs = withRunsEnabled(older, true);
      expect(runs).toMatchObject({ version: 4, rules: { runs: { ink: "blue", rows: [null, null], columns: [null, null, null] } } });
      expect(regionShapeOf(runs)).toEqual(regionShapeOf(older));
      expect(withRunsEnabled(runs, false)).toMatchObject({ version: 4, rules: { runs: null } });
      // The original object is untouched, so undo restores the older version.
      expect(puzzleKey(older)).toBe(before);
    }
  });

  it("preserves version 2 on import and export even without relation clues", () => {
    const original = exampleV2();
    const imported = parsePuzzleText(JSON.stringify(original));
    expect(imported).toEqual(original);
    expect(JSON.parse(puzzleFileText(imported))).toEqual(original);
  });

  it("writes a region shape to a version 3 file and reads it back", () => {
    const shaped = withRegionShape(withAnswerMode(exampleV2(), "borders"), L_SHAPE);
    const text = puzzleFileText(shaped);
    expect(JSON.parse(text)).toMatchObject({ version: 3, rules: { alternate: false, regionSize: 3, regionShape: L_SHAPE } });
    expect(JSON.parse(text).rules).not.toHaveProperty("runs");
    expect(parsePuzzleText(text)).toEqual(shaped);
  });

  it("lists template cells row by row on import without moving the template", () => {
    const file: Puzzle = {
      version: 3,
      title: "Moved L",
      width: 3,
      height: 2,
      answerMode: "borders",
      holes: [],
      colors: [],
      edges: [],
      relations: [],
      rules: {
        alternate: false,
        regionSize: null,
        regionShape: {
          cells: [
            [7, 3],
            [6, 3],
            [6, 2],
          ],
          transformations: "rotations",
        },
      },
    };
    const imported = parsePuzzleText(JSON.stringify(file));
    expect(regionShapeOf(imported)?.cells).toEqual([
      [6, 2],
      [6, 3],
      [7, 3],
    ]);
    // The same cells in another order are the same puzzle.
    expect(puzzleKey(imported)).toBe(puzzleKey(file));
  });

  it("writes files that decode to the same puzzle", () => {
    const shaped = withRegionShape(withAnswerMode(workedExample(), "borders"), L_SHAPE);
    for (const puzzle of [workedExample(), rowOfThree(), withAnswerMode(workedExample(), "borders"), shaped]) {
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

  it("lists the region shape among what colors-only removes, and keeps it for the other modes", () => {
    const shaped = withRegionShape(workedExample(), L_SHAPE);
    expect(modeChangeLosses(shaped, "colors")).toEqual([
      "1 fixed side clue (border or open)",
      "the region size rule (3 cells)",
      "the region shape rule (3 cells)",
    ]);
    expect(withAnswerMode(shaped, "colors")).toMatchObject({ version: 3, rules: { regionSize: null, regionShape: null } });
    expect(modeChangeLosses(shaped, "borders")).not.toContain("the region shape rule (3 cells)");
    expect(regionShapeOf(withAnswerMode(shaped, "borders"))).toEqual(L_SHAPE);
    expect(regionShapeOf(withAnswerMode(withAnswerMode(shaped, "borders"), "both"))).toEqual(L_SHAPE);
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

  it("lists region paint whenever a borders-only puzzle switches away, even to both", () => {
    const borders = withAnswerMode(workedExample(), "borders");
    expect(modeChangeLosses(borders, "both", { colors: 0, borders: 2, paint: 3 })).toEqual(["3 cells painted in Play"]);
    expect(modeChangeLosses(borders, "both", { colors: 0, borders: 2, paint: 0 })).toEqual([]);
    expect(modeChangeLosses(borders, "colors", { colors: 0, borders: 1, paint: 1 })).toEqual([
      "1 fixed side clue (border or open)",
      "the region size rule (3 cells)",
      "1 border drawn in Play",
      "1 cell painted in Play",
    ]);
    // Paint never exists outside borders-only play, so other modes ignore a count.
    expect(modeChangeLosses(workedExample(), "borders", { colors: 0, borders: 0, paint: 4 })).toEqual([
      "1 fixed color clue",
      "the alternating colors rule",
    ]);
  });

  it("describes painting as an alternative to drawing borders only in borders-only puzzles", () => {
    const [borders] = describeRules(withAnswerMode(blankPuzzle(), "borders"));
    expect(borders).toMatch(/^Divide the board into regions.*paint the cells/);
    for (const mode of ["colors", "both"] as const) {
      expect(describeRules(withAnswerMode(blankPuzzle(), mode)).join(" ")).not.toMatch(/paint/i);
    }
  });

  it("never sets a rule the answer mode cannot use", () => {
    const colors = withAnswerMode(blankPuzzle(), "colors");
    expect(withRules(colors, { alternate: true, regionSize: 2, regionShape: L_SHAPE }).rules).toEqual({
      alternate: true,
      regionSize: null,
      regionShape: null,
      runs: null,
    });
    const borders = withAnswerMode(blankPuzzle(), "borders");
    const runs = { ink: "blue" as const, rows: [[1], null], columns: [null, [], null] };
    expect(withRules(borders, { alternate: true, regionSize: 2, runs }).rules).toEqual({
      alternate: false,
      regionSize: 2,
      regionShape: null,
      runs: null,
    });
    expect(withRunsEnabled(borders, true)).toEqual(borders);
    // A shape the mode cannot use is not an edit that needs version 3.
    const oldColors = withAnswerMode(exampleV2(), "colors");
    expect(withRegionShape(oldColors, L_SHAPE)).toEqual(oldColors);
  });

  it("keeps the region shape and size independent of each other", () => {
    const shaped = withRegionShape(withAnswerMode(blankPuzzle(3, 2), "borders"), L_SHAPE);
    expect(withRules(shaped, { regionSize: 2 }).rules).toEqual({
      alternate: false,
      regionSize: 2,
      regionShape: L_SHAPE,
      runs: null,
    });
    expect(withRules(withRules(shaped, { regionSize: 2 }), { regionSize: null }).rules.regionShape).toEqual(L_SHAPE);
    expect(withRegionShape(withRules(shaped, { regionSize: 2 }), null).rules).toEqual({
      alternate: false,
      regionSize: 2,
      regionShape: null,
      runs: null,
    });
  });

  it("describes the region shape rule for players", () => {
    const shaped = withRegionShape(withAnswerMode(blankPuzzle(3, 2), "borders"), L_SHAPE);
    expect(describeRules(shaped)).toContain(
      "Every region has the shape shown below. It may be turned by quarter turns but never flipped over.",
    );
    expect(describeRules(withRegionShape(shaped, null)).join(" ")).not.toMatch(/shape/);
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

describe("row and column runs", () => {
  /** The original five-by-five example from issue 21. */
  const littleKey = (): Puzzle =>
    withRunLines(
      withRunsEnabled(withAnswerMode(blankPuzzle(5, 5), "colors"), true),
      [[2], [1, 1], [2], [1], [2]],
      [[], [1, 1], [1, 3], [1, 1], [1]],
    );

  it("keeps an empty clue distinct from no clue through a saved file", () => {
    const puzzle = withRunLines(withRunsEnabled(withAnswerMode(blankPuzzle(3, 2), "colors"), true), [[], null], [null, [2], []]);
    const text = puzzleFileText(puzzle);
    expect(JSON.parse(text)).toMatchObject({
      version: 4,
      rules: { runs: { ink: "blue", rows: [[], null], columns: [null, [2], []] } },
    });
    expect(parsePuzzleText(text)).toEqual(puzzle);
    expect(puzzleKey(withRunLines(puzzle, [null, null], [null, [2], []]))).not.toBe(puzzleKey(puzzle));
  });

  it("keeps each clue on its row and column when the board is resized or cut", () => {
    const wider = withSize(littleKey(), 6, 4);
    expect(runsOf(wider)).toEqual({
      ink: "blue",
      rows: [[2], [1, 1], [2], [1]],
      columns: [[], [1, 1], [1, 3], [1, 1], [1], null],
    });
    expect(runsOf(withSize(wider, 5, 5))?.rows).toEqual([[2], [1, 1], [2], [1], null]);
    const cut = withHoleToggled(littleKey(), 12);
    expect(cut.ok && runsOf(cut.puzzle)).toEqual(runsOf(littleKey()));
  });

  it("keeps clues between colors and both, and lists them before borders-only removes them", () => {
    const puzzle = littleKey();
    expect(runsOf(withAnswerMode(withAnswerMode(puzzle, "both"), "colors"))).toEqual(runsOf(puzzle));
    expect(modeChangeLosses(puzzle, "both")).toEqual([]);
    expect(modeChangeLosses(puzzle, "borders")).toEqual(["the row and column runs rule and its 10 clues"]);
    expect(modeChangeLosses(withRunsEnabled(withAnswerMode(blankPuzzle(), "colors"), true), "borders")).toEqual([
      "the row and column runs rule",
    ]);
    expect(withAnswerMode(puzzle, "borders")).toMatchObject({ version: 4, rules: { runs: null } });
  });

  it("swaps which stored color is ink without changing stored colors", () => {
    const puzzle = withColorClue(littleKey(), 1, "blue");
    const swapped = withRunInk(puzzle, "yellow");
    expect(runsOf(swapped)).toEqual({ ...runsOf(puzzle), ink: "yellow" });
    expect(swapped.colors).toEqual([[1, "blue"]]);
    expect(withRunInk(swapped, "yellow")).toBe(swapped);
  });

  it("describes runs in ink and background terms, naming lines with no ink or no clue", () => {
    expect(describeRules(littleKey())[0]).toContain("Blank cells count as background");
    expect(describeRules(withAnswerMode(littleKey(), "both"))[0]).toContain("Mark every cell");
    const rules = describeRules(withRunLines(littleKey(), [[2], null, [2], [1], [2]], [[], [1, 1], [1, 3], [1, 1], [1]]));
    expect(rules[0]).toBe("Mark every cell as ink or background.");
    expect(rules.join(" ")).toMatch(/left to right, then top to bottom/);
    expect(rules).toContain("A line marked 0 has no ink.");
    expect(rules).toContain("A line without numbers can hold any ink.");
    expect(describeRules(withRules(littleKey(), { alternate: true })).join(" ")).toMatch(/one is ink and the other background/);
  });
});
