import { describe, expect, it } from "vitest";
import { decodePuzzle, type Puzzle, type RegionShape, type TileRuns } from "../engine";
import { parsePuzzleText, puzzleFileText } from "./files";
import {
  areaClue,
  colorClue,
  areasOf,
  areaWarnings,
  blankPuzzle,
  blanksAreBackground,
  copyTileRuns,
  defaultTileRuns,
  describeRules,
  differenceClue,
  differencesOf,
  differenceText,
  differenceWarnings,
  edgeClue,
  modeChangeLosses,
  normalizePuzzle,
  puzzleKey,
  regionShapeOf,
  relationClue,
  relationConflicts,
  runsOf,
  shapeClue,
  shapesOf,
  tileClue,
  tileModeLosses,
  tileRunsOf,
  tileRunsProblems,
  tilesInUse,
  withAnswerMode,
  withChainClue,
  withCountClue,
  withAreaClue,
  withColorClue,
  withDifferenceClue,
  withEdgeClue,
  withHoleToggled,
  withRegionShape,
  withRelationClue,
  withRules,
  withRunInk,
  withRunLines,
  withRunsEnabled,
  withShapeClue,
  withSideCleared,
  withSize,
  withTileClue,
  withTileLines,
  withTileRuns,
  withTitle,
  SMALL_BOARD_VERSION,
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

  it("uses the current format with empty clue lists for new puzzles in every mode", () => {
    const empty = {
      version: SMALL_BOARD_VERSION,
      relations: [],
      areas: [],
      differences: [],
      shapes: [],
      counts: [],
      chains: [],
      rules: { alternate: false, regionSize: null, regionShape: null, runs: null },
    };
    for (const mode of ["colors", "borders", "both"] as const) {
      const puzzle = withAnswerMode(blankPuzzle(), mode);
      expect(puzzle).toMatchObject({ ...empty, answerMode: mode });
      expect(withAnswerMode(puzzle, "both")).toEqual(blankPuzzle());
    }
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
    if (imported.version !== 3) throw new Error("Expected a version 3 shape puzzle");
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
      version: SMALL_BOARD_VERSION,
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
    expect(withAnswerMode(puzzle, "borders")).toMatchObject({ version: puzzle.version, rules: { runs: null } });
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

describe("area clues", () => {
  /** The acceptance board: three by three with B2 cut out. */
  const ring = (): Puzzle => {
    const cut = withHoleToggled(withAnswerMode(blankPuzzle(3, 3), "borders"), 4);
    if (!cut.ok) throw new Error(cut.message);
    return cut.puzzle;
  };

  it("adds, changes and removes one cell's size without touching its color clue", () => {
    const colored = withColorClue(blankPuzzle(2, 2), 3, "yellow");
    const marked = withAreaClue(withAreaClue(colored, 3, 2), 0, 1);
    expect(areasOf(marked)).toEqual([
      [0, 1],
      [3, 2],
    ]);
    expect(areaClue(withAreaClue(marked, 3, 4), 3)).toBe(4);
    const removed = withAreaClue(marked, 3, null);
    expect(areasOf(removed)).toEqual([[0, 1]]);
    expect(removed.colors).toEqual([[3, "yellow"]]);
    // Erasing the color leaves the size in place.
    expect(areasOf(withColorClue(marked, 3, null))).toEqual(areasOf(marked));
  });

  it("keeps sizes within 1 to 64 even when the board cannot hold them", () => {
    expect(areaClue(withAreaClue(blankPuzzle(2, 1), 0, 64), 0)).toBe(64);
    expect(areaClue(withAreaClue(blankPuzzle(2, 1), 0, 99), 0)).toBe(64);
    expect(areaClue(withAreaClue(blankPuzzle(2, 1), 0, 0), 0)).toBe(1);
    expect(areaWarnings(withAreaClue(blankPuzzle(2, 1), 0, 3))).toEqual([
      "1 area size is larger than the board's 2 active cells, so the puzzle has no answer.",
    ]);
    const fixed = withRules(withAreaClue(blankPuzzle(2, 2), 0, 3), { regionSize: 2 });
    expect(areaWarnings(fixed)).toEqual([
        "A1 calls for 3 cells. The fixed region size is 2, so the puzzle has no answer.",
    ]);
      const shaped = withRegionShape(blankPuzzle(3, 2), L_SHAPE);
      expect(areaWarnings(withAreaClue(shaped, 0, 3))).toEqual([]);
      expect(areaWarnings(withAreaClue(shaped, 0, 4))).toEqual([
        "A1 calls for 4 cells. The required shape has 3 cells, so the puzzle has no answer.",
      ]);
  });

  it("upgrades an older puzzle to version 5 only for an area clue, and undo keeps the original", () => {
    const shaped = withRegionShape(exampleV2(), L_SHAPE);
    const runs = withRunsEnabled(exampleV2(), true);
    for (const older of [workedExample(), exampleV2(), shaped, runs]) {
      const before = puzzleKey(older);
      expect(withSize(older, 4, 3).version).toBe(older.version);
      expect(withColorClue(older, 2, "yellow").version).toBe(older.version);
      expect(areasOf(older)).toEqual([]);
      const marked = withAreaClue(older, 1, 2);
      expect(marked).toMatchObject({ version: 5, areas: [[1, 2]] });
      // Removing the last size keeps version 5; only undo goes back.
      expect(withAreaClue(marked, 1, null)).toMatchObject({ version: 5, areas: [] });
      expect(puzzleKey(older)).toBe(before);
    }
  });

  it("writes and reads area clues in order through a saved file", () => {
    const puzzle = withAreaClue(withAreaClue(ring(), 8, 3), 0, 3);
    const text = puzzleFileText(puzzle);
    expect(JSON.parse(text)).toMatchObject({
      version: SMALL_BOARD_VERSION,
      areas: [
        [0, 3],
        [8, 3],
      ],
    });
    expect(parsePuzzleText(text)).toEqual(puzzle);
    expect(decodePuzzle(JSON.parse(text))).toEqual(puzzle);
  });

  it("removes a cut cell's size, which only undo brings back", () => {
    const marked = withAreaClue(blankPuzzle(3, 3), 4, 2);
    const cut = withHoleToggled(marked, 4);
    expect(cut.ok && areasOf(cut.puzzle)).toEqual([]);
    const restored = cut.ok ? withHoleToggled(cut.puzzle, 4) : null;
    expect(restored?.ok && areasOf(restored.puzzle)).toEqual([]);
    expect(areasOf(marked)).toEqual([[4, 2]]);
  });

  it("keeps each size on its cell when the board is resized and drops those that leave", () => {
    const marked = withAreaClue(withAreaClue(blankPuzzle(3, 2), 2, 2), 4, 3);
    expect(areasOf(withSize(marked, 4, 2))).toEqual([
      [2, 2],
      [5, 3],
    ]);
    expect(areasOf(withSize(marked, 2, 2))).toEqual([[3, 3]]);
    expect(areasOf(withSize(marked, 3, 1))).toEqual([[2, 2]]);
  });

  it("lists sizes before colors-only removes them, and keeps them for borders-only", () => {
    const marked = withAreaClue(withAreaClue(blankPuzzle(3, 1), 0, 1), 2, 2);
    expect(modeChangeLosses(marked, "colors")).toEqual(["2 area size clues"]);
    expect(modeChangeLosses(marked, "borders")).toEqual([]);
    expect(withAnswerMode(marked, "colors")).toMatchObject({ version: marked.version, areas: [] });
    expect(areasOf(withAnswerMode(marked, "borders"))).toEqual(areasOf(marked));
  });

  it("explains the rule only when the puzzle uses it", () => {
    const rule = "A number in a cell counts the cells of the region containing it, including that cell.";
    expect(describeRules(blankPuzzle())).not.toContain(rule);
    expect(describeRules(withAreaClue(blankPuzzle(), 0, 2))).toContain(rule);
  });
});

describe("size difference clues", () => {
  const borders = (width: number, height: number): Puzzle => withAnswerMode(blankPuzzle(width, height), "borders");

  it("adds, changes and removes one side's difference without touching its other clues", () => {
    const fixed = withRelationClue(withEdgeClue(blankPuzzle(3, 2), 0, 1, "border"), 0, 1, "same");
    // Either cell may come first; the file stores the lower ID first.
    const marked = withDifferenceClue(withDifferenceClue(fixed, 1, 0, 0), 4, 1, 2);
    expect(differencesOf(marked)).toEqual([
      [0, 1, 0],
      [1, 4, 2],
    ]);
    expect(differenceClue(marked, 1, 0)).toBe(0);
    expect(differenceClue(marked, 0, 3)).toBeNull();
    expect(edgeClue(marked, 0, 1)).toBe("border");
    expect(relationClue(marked, 0, 1)).toBe("same");
    expect(differenceClue(withDifferenceClue(marked, 0, 1, 3), 0, 1)).toBe(3);

    const removed = withDifferenceClue(marked, 0, 1, null);
    expect(differencesOf(removed)).toEqual([[1, 4, 2]]);
    expect(edgeClue(removed, 0, 1)).toBe("border");
    expect(relationClue(removed, 0, 1)).toBe("same");
    // The other clues come off without the difference, and clearing the side takes all three.
    expect(differenceClue(withEdgeClue(withRelationClue(marked, 0, 1, null), 0, 1, null), 0, 1)).toBe(0);
    const cleared = withSideCleared(marked, 0, 1);
    expect([edgeClue(cleared, 0, 1), relationClue(cleared, 0, 1), differenceClue(cleared, 0, 1)]).toEqual([null, null, null]);
    expect(differencesOf(cleared)).toEqual([[1, 4, 2]]);
  });

  it("keeps a difference within the format's range, whatever the board holds", () => {
    expect(differenceClue(withDifferenceClue(borders(2, 1), 0, 1, 63), 0, 1)).toBe(63);
    expect(differenceClue(withDifferenceClue(borders(2, 1), 0, 1, 99), 0, 1)).toBe(63);
    expect(differenceClue(withDifferenceClue(borders(2, 1), 0, 1, -2), 0, 1)).toBe(0);
  });

  it("upgrades an older puzzle to version 6 only for a difference, and undo keeps the original", () => {
    const areas = withAreaClue(withAnswerMode(exampleV2(), "borders"), 0, 3);
    expect(areas.version).toBe(5);
    for (const older of [workedExample(), exampleV2(), withRunsEnabled(exampleV2(), true), areas]) {
      const before = puzzleKey(older);
      expect(withSize(older, 4, 3).version).toBe(older.version);
      expect(withEdgeClue(older, 0, 1, "border").version).toBe(older.version);
      expect(differencesOf(older)).toEqual([]);
      const marked = withDifferenceClue(older, 1, 2, 1);
      expect(marked).toMatchObject({ version: 6, differences: [[1, 2, 1]] });
      expect(areasOf(marked)).toEqual(areasOf(older));
      // Removing the last difference keeps version 6; only undo goes back.
      expect(withDifferenceClue(marked, 1, 2, null)).toMatchObject({ version: 6, differences: [] });
      expect(puzzleKey(older)).toBe(before);
    }
  });

  it("writes differences after the areas and reads them back unchanged", () => {
    const puzzle = withDifferenceClue(withDifferenceClue(withAreaClue(borders(3, 3), 4, 2), 5, 8, 2), 0, 1, 0);
    const text = puzzleFileText(puzzle);
    expect(text.indexOf('"differences"')).toBeGreaterThan(text.indexOf('"areas"'));
    expect(JSON.parse(text)).toMatchObject({
      version: SMALL_BOARD_VERSION,
      areas: [[4, 2]],
      differences: [
        [0, 1, 0],
        [5, 8, 2],
      ],
    });
    expect(parsePuzzleText(text)).toEqual(puzzle);
    expect(decodePuzzle(JSON.parse(text))).toEqual(puzzle);
  });

  it("removes the differences around a cut cell, which only undo brings back", () => {
    const marked = withDifferenceClue(withDifferenceClue(withDifferenceClue(borders(3, 3), 1, 4, 1), 3, 4, 0), 0, 1, 2);
    const cut = withHoleToggled(marked, 4);
    expect(cut.ok && differencesOf(cut.puzzle)).toEqual([[0, 1, 2]]);
    const restored = cut.ok ? withHoleToggled(cut.puzzle, 4) : null;
    expect(restored?.ok && differencesOf(restored.puzzle)).toEqual([[0, 1, 2]]);
  });

  it("keeps each difference on its side when the board is resized and drops those that leave", () => {
    // B1–C1, A2–B2 and C1–C2 on three by two.
    const marked = withDifferenceClue(withDifferenceClue(withDifferenceClue(borders(3, 2), 1, 2, 1), 3, 4, 2), 2, 5, 0);
    expect(differencesOf(withSize(marked, 4, 2))).toEqual([
      [1, 2, 1],
      [2, 6, 0],
      [4, 5, 2],
    ]);
    expect(differencesOf(withSize(marked, 2, 2))).toEqual([[2, 3, 2]]);
    expect(differencesOf(withSize(marked, 3, 1))).toEqual([[1, 2, 1]]);
  });

  it("lists differences before colors-only removes them, and keeps them in both", () => {
    const marked = withDifferenceClue(withDifferenceClue(blankPuzzle(3, 1), 0, 1, 0), 1, 2, 1);
    expect(modeChangeLosses(marked, "colors")).toEqual(["2 area difference clues"]);
    expect(modeChangeLosses(marked, "borders")).toEqual([]);
    expect(withAnswerMode(marked, "colors")).toMatchObject({ version: marked.version, differences: [] });
    expect(differencesOf(withAnswerMode(marked, "borders"))).toEqual(differencesOf(marked));
  });

  it("warns about differences no answer can satisfy, and never about zero", () => {
    const pair = borders(2, 1);
    expect(differenceWarnings(withDifferenceClue(withEdgeClue(pair, 0, 1, "open"), 0, 1, 0))).toEqual([]);
    expect(differenceWarnings(withDifferenceClue(withEdgeClue(pair, 0, 1, "border"), 0, 1, 0))).toEqual([]);
    expect(differenceWarnings(withDifferenceClue(withEdgeClue(borders(3, 1), 0, 1, "open"), 0, 1, 1))).toEqual([
      "Side A1–B1 is fixed open, so its cells share a region and cannot differ by 1. The puzzle has no answer.",
    ]);
    expect(differenceWarnings(withDifferenceClue(pair, 0, 1, 1))).toEqual([
      "Side A1–B1 calls for a difference of 1. With 2 active cells, the difference can be at most 0. The puzzle has no answer.",
    ]);
    expect(differenceWarnings(withDifferenceClue(borders(3, 1), 0, 1, 1))).toEqual([]);
    const sized = withRules(withDifferenceClue(borders(2, 2), 0, 1, 1), { regionSize: 2 });
    expect(differenceWarnings(sized)).toEqual([
      "Side A1–B1 calls for a difference of 1, but every region has 2 cells, so the puzzle has no answer.",
    ]);
    expect(differenceWarnings(withDifferenceClue(sized, 0, 1, 0))).toEqual([]);
  });

  it("explains the rule, and what zero allows, only when the puzzle uses them", () => {
    const rule = "A number on a side gives the difference in size between the regions containing the two cells beside it.";
    const zero =
      "A 0 allows one region containing both cells, or two regions of the same size. A fixed border on that side rules out the single region.";
    expect(describeRules(blankPuzzle())).not.toContain(rule);
    expect(describeRules(withDifferenceClue(blankPuzzle(), 0, 1, 2))).toContain(rule);
    expect(describeRules(withDifferenceClue(blankPuzzle(), 0, 1, 2))).not.toContain(zero);
    expect(describeRules(withDifferenceClue(blankPuzzle(), 0, 1, 0))).toContain(zero);
    expect(differenceText(0)).toBe("area difference 0 (one region, or two of equal size)");
    expect(differenceText(1)).toBe("area difference 1 (two regions, one with 1 more cell)");
  });
});

describe("shape clues", () => {
  const borders = (width: number, height: number): Puzzle => withAnswerMode(blankPuzzle(width, height), "borders");
  const T_SHAPE: RegionShape = {
    cells: [
      [0, 0],
      [1, 0],
      [2, 0],
      [1, 1],
    ],
    transformations: "rotations",
  };

  it("adds, changes and removes one cell's shape without touching its color or area clue", () => {
    const base = withAreaClue(withColorClue(blankPuzzle(3, 2), 1, "blue"), 1, 4);
    // Cells are stored as drawn, in reading order, whatever turn the author drew.
    const drawn: RegionShape = { cells: [[1, 1], [0, 0], [2, 0], [1, 0]], transformations: "rotations" };
    const marked = withShapeClue(withShapeClue(base, 1, drawn), 0, L_SHAPE);
    expect(shapesOf(marked)).toEqual([
      [0, L_SHAPE],
      [1, T_SHAPE],
    ]);
    expect(shapeClue(marked, 1)).toEqual(T_SHAPE);
    expect(shapeClue(marked, 2)).toBeNull();
    expect(colorClue(marked, 1)).toBe("blue");
    expect(areaClue(marked, 1)).toBe(4);
    expect(shapeClue(withShapeClue(marked, 1, L_SHAPE), 1)).toEqual(L_SHAPE);
    const removed = withShapeClue(marked, 1, null);
    expect(shapesOf(removed)).toEqual([[0, L_SHAPE]]);
    expect(colorClue(removed, 1)).toBe("blue");
    expect(areaClue(removed, 1)).toBe(4);
    // A detached copy: editing the stored shape later cannot reach the puzzle.
    drawn.cells.push([5, 5]);
    expect(shapeClue(marked, 1)).toEqual(T_SHAPE);
  });

  it("upgrades an older puzzle to version 7 only for a shape clue, and undo keeps the original", () => {
    const areas = withAreaClue(withAnswerMode(exampleV2(), "borders"), 0, 3);
    const differences = withDifferenceClue(areas, 0, 1, 0);
    for (const older of [workedExample(), exampleV2(), withRegionShape(exampleV2(), L_SHAPE), areas, differences]) {
      const before = puzzleKey(older);
      expect(withSize(older, 4, 3).version).toBe(older.version);
      expect(shapesOf(older)).toEqual([]);
      const marked = withShapeClue(older, 2, L_SHAPE);
      expect(marked).toMatchObject({ version: 7, shapes: [[2, L_SHAPE]] });
      expect(areasOf(marked)).toEqual(areasOf(older));
      expect(differencesOf(marked)).toEqual(differencesOf(older));
      expect(regionShapeOf(marked)).toEqual(regionShapeOf(older));
      // Removing the last shape keeps version 7; only undo goes back.
      expect(withShapeClue(marked, 2, null)).toMatchObject({ version: 7, shapes: [] });
      expect(puzzleKey(older)).toBe(before);
    }
  });

  it("writes shapes after the differences and reads them back unchanged", () => {
    const puzzle = withShapeClue(
      withShapeClue(withDifferenceClue(withAreaClue(borders(3, 2), 1, 4), 0, 3, 1), 1, T_SHAPE),
      0,
      L_SHAPE,
    );
    const text = puzzleFileText(puzzle);
    expect(text.indexOf('"shapes"')).toBeGreaterThan(text.indexOf('"differences"'));
    expect(text.indexOf('"shapes"')).toBeLessThan(text.indexOf('"rules"'));
    expect(JSON.parse(text)).toMatchObject({
      version: SMALL_BOARD_VERSION,
      areas: [[1, 4]],
      differences: [[0, 3, 1]],
      shapes: [
        [0, L_SHAPE],
        [1, T_SHAPE],
      ],
    });
    expect(parsePuzzleText(text)).toEqual(puzzle);
    expect(decodePuzzle(JSON.parse(text))).toEqual(puzzle);
  });

  it("reads shapes in any order and keeps them sorted by cell", () => {
    const file = { ...borders(3, 2), shapes: [[4, T_SHAPE], [0, L_SHAPE]] };
    expect(parsePuzzleText(JSON.stringify(file))).toHaveProperty("shapes", [
      [0, L_SHAPE],
      [4, T_SHAPE],
    ]);
  });

  it("removes a cut cell's shape, which only undo brings back", () => {
    const marked = withShapeClue(withShapeClue(borders(3, 2), 4, T_SHAPE), 0, L_SHAPE);
    const cut = withHoleToggled(marked, 4);
    expect(cut.ok && shapesOf(cut.puzzle)).toEqual([[0, L_SHAPE]]);
    const restored = cut.ok ? withHoleToggled(cut.puzzle, 4) : null;
    expect(restored?.ok && shapesOf(restored.puzzle)).toEqual([[0, L_SHAPE]]);
  });

  it("keeps each shape on its cell when the board is resized and drops those that leave", () => {
    const marked = withShapeClue(withShapeClue(borders(3, 2), 2, T_SHAPE), 4, L_SHAPE);
    // Each clue keeps its row and column: on a wider board C1 stays 2 and B2 moves from 4 to 5.
    expect(shapesOf(withSize(marked, 4, 2))).toEqual([
      [2, T_SHAPE],
      [5, L_SHAPE],
    ]);
    expect(shapesOf(withSize(marked, 2, 2))).toEqual([[3, L_SHAPE]]);
    expect(shapesOf(withSize(marked, 3, 1))).toEqual([[2, T_SHAPE]]);
  });

  it("lists shapes before colors-only removes them, and keeps them for both", () => {
    const marked = withShapeClue(withShapeClue(blankPuzzle(3, 2), 0, L_SHAPE), 1, T_SHAPE);
    expect(modeChangeLosses(marked, "colors")).toContain("2 cell shape clues");
    expect(modeChangeLosses(withShapeClue(marked, 1, null), "colors")).toContain("1 cell shape clue");
    expect(modeChangeLosses(marked, "borders")).toEqual([]);
    expect(withAnswerMode(marked, "colors")).toMatchObject({ version: marked.version, shapes: [] });
    expect(shapesOf(withAnswerMode(marked, "borders"))).toEqual(shapesOf(marked));
  });

  it("explains the rule only when the puzzle uses it", () => {
    const rule = (puzzle: Puzzle): boolean => describeRules(puzzle).some((line) => line.includes("lettered shape"));
    expect(rule(blankPuzzle())).toBe(false);
    expect(rule(withShapeClue(blankPuzzle(), 0, L_SHAPE))).toBe(true);
  });
});

describe("tile palettes", () => {
  /** The complete `tileRuns` value the tile issue gives for its first example. */
  const twinSails = (): TileRuns => ({
    background: "#161820",
    inks: [
      { id: 1, color: "#ffffff" },
      { id: 2, color: "#187ea8" },
      { id: 3, color: "#ffb54d" },
    ],
    tiles: [
      { id: "W", kind: "solid", ink: 1 },
      { id: "A", kind: "rising", top: 2, bottom: 3 },
      { id: "B", kind: "falling", top: 2, bottom: 3 },
    ],
    fixed: [],
    rows: [
      [
        [1, "W"],
        [1, "W"],
      ],
      [
        [1, "A"],
        [1, "B"],
      ],
    ],
    columns: [
      [
        [1, "W"],
        [1, "A"],
      ],
      [[1, "B"]],
      [[1, "W"]],
    ],
  });

  /** A version 9 puzzle using every two-color feature beside border clues and rules. */
  const twoColor = (): Puzzle => {
    let puzzle: Puzzle = {
      version: 4,
      title: "Two colors",
      width: 3,
      height: 2,
      answerMode: "both",
      holes: [],
      colors: [[0, "blue"]],
      edges: [[0, 1, "border"]],
      relations: [[1, 2, "same"]],
      rules: { alternate: true, regionSize: 3, regionShape: null, runs: { ink: "blue", rows: [[1], null], columns: [null, null, null] } },
    };
    puzzle = withAreaClue(puzzle, 4, 3);
    puzzle = withCountClue(puzzle, 0, { color: "blue", count: 1, target: { kind: "row", index: 0 }, display: "start" });
    return withChainClue(puzzle, 0, { cells: [3, 4], steps: ["different"], join: "all", negate: false, display: "solid" });
  };

  it("starts from the issue's palette with one empty line per row and column", () => {
    expect(defaultTileRuns(3, 2)).toEqual({ ...twinSails(), rows: [null, null], columns: [null, null, null] });
    expect(defaultTileRuns(1, 8).rows).toHaveLength(8);
  });

  it("gives new blank puzzles version 10 without tiles and leaves older files alone", () => {
    expect(blankPuzzle()).toMatchObject({ version: 10, tileRuns: null });
    expect(tileRunsOf(blankPuzzle())).toBeNull();
    expect(Object.keys(blankPuzzle()).slice(-3)).toEqual(["chains", "tileRuns", "rules"]);
    const nine = twoColor();
    expect(nine.version).toBe(9);
    expect("tileRuns" in nine).toBe(false);
    expect(normalizePuzzle(nine)).toEqual(nine);
    expect(withTitle(withSize(nine, 4, 3), "Still nine").version).toBe(9);
    // Asking to remove tiles that are not there is no edit at all.
    expect(withTileRuns(nine, null)).toBe(nine);
    expect(withTileClue(nine, 1, "W")).toBe(nine);
    expect(withTileLines(nine, [], [])).toBe(nine);
    for (const older of [workedExample(), exampleV2()]) {
      expect(normalizePuzzle(older).version).toBe(older.version);
      expect(tileRunsOf(older)).toBeNull();
    }
  });

  it("upgrades to version 10 and replaces the two-color layer, keeping borders", () => {
    const tiled = withTileRuns(twoColor(), twinSails());
    expect(tiled).toEqual({
      version: 10,
      title: "Two colors",
      width: 3,
      height: 2,
      answerMode: "both",
      holes: [],
      colors: [],
      edges: [[0, 1, "border"]],
      relations: [],
      areas: [[4, 3]],
      differences: [],
      shapes: [],
      counts: [],
      chains: [],
      tileRuns: twinSails(),
      rules: { alternate: false, regionSize: 3, regionShape: null, runs: null },
    });
    expect(Object.keys(tiled).slice(-3)).toEqual(["chains", "tileRuns", "rules"]);
    expect(() => decodePuzzle(tiled)).not.toThrow();
    expect(parsePuzzleText(puzzleFileText(tiled))).toEqual(tiled);
    // Removing the palette keeps the version and does not bring the two-color clues back.
    const removed = withTileRuns(tiled, null);
    expect(removed).toEqual({ ...tiled, tileRuns: null });
    expect(() => decodePuzzle(removed)).not.toThrow();
  });

  it("keeps the two-color layer inactive while tiles are on", () => {
    const tiled = withTileRuns(twoColor(), twinSails());
    const edits: ((puzzle: Puzzle) => Puzzle)[] = [
      (puzzle) => withColorClue(puzzle, 1, "yellow"),
      (puzzle) => withRelationClue(puzzle, 1, 2, "different"),
      (puzzle) => withRules(puzzle, { alternate: true }),
      (puzzle) => withRunsEnabled(puzzle, true),
      (puzzle) => withCountClue(puzzle, 0, { color: "blue", count: 1, target: { kind: "row", index: 0 }, display: "start" }),
      (puzzle) => withChainClue(puzzle, 0, { cells: [3, 4], steps: ["same"], join: "all", negate: false, display: "solid" }),
    ];
    for (const change of edits) expect(change(tiled)).toEqual(tiled);
    // Border clues and rules stay independent.
    const bordered = withRules(withEdgeClue(tiled, 1, 2, "open"), { regionSize: 2 });
    expect(bordered).toMatchObject({ edges: [[0, 1, "border"], [1, 2, "open"]], tileRuns: twinSails() });
    expect(bordered.rules.regionSize).toBe(2);
    expect(() => decodePuzzle(bordered)).not.toThrow();
  });

  it("copies a replacement without reordering or respelling it", () => {
    const value: TileRuns = {
      background: "#ABCDEF",
      inks: [
        { id: 7, color: "#FfFfFf" },
        { id: 2, color: "#ffffff" },
      ],
      tiles: [
        { id: "Z", kind: "falling", top: 2, bottom: 7 },
        { id: "C", kind: "solid", ink: 7 },
        { id: "M", kind: "rising", top: 7, bottom: 2 },
      ],
      fixed: [
        [4, "."],
        [1, "Z"],
      ],
      rows: [[[2, "Z"], [1, "C"]], []],
      columns: [null, [[1, "M"]], null],
    };
    const before = JSON.stringify(value);
    const puzzle = withTileRuns(blankPuzzle(3, 2, "colors"), value);
    const stored = tileRunsOf(puzzle)!;
    expect(stored).toEqual(value);
    expect(tileRunsOf(normalizePuzzle(puzzle))).toEqual(value);
    expect(JSON.stringify(value)).toBe(before);
    expect(stored.inks).not.toBe(value.inks);
    expect(stored.rows[0]).not.toBe(value.rows[0]);
    expect(copyTileRuns(stored)).toEqual(stored);
    expect(parsePuzzleText(puzzleFileText(puzzle))).toEqual(puzzle);
    // Reordering the palette or repainting an ink changes no value, clue or fixed cell.
    const repainted = withTileRuns(puzzle, {
      ...stored,
      inks: [stored.inks[1]!, { id: 7, color: "#000000" }],
      tiles: [...stored.tiles].reverse(),
    });
    expect(tileRunsOf(repainted)).toMatchObject({ fixed: stored.fixed, rows: stored.rows, columns: stored.columns });
    expect(puzzleKey(repainted)).not.toBe(puzzleKey(puzzle));
    expect(puzzleKey(normalizePuzzle(puzzle))).toBe(puzzleKey(puzzle));
  });

  it("fits a replacement to the board and refuses one on a borders-only puzzle", () => {
    const borders = blankPuzzle(3, 2, "borders");
    expect(withTileRuns(borders, twinSails())).toBe(borders);
    expect(tileModeLosses(borders, true, { colors: 3, borders: 1 })).toEqual([]);
    const cut = withHoleToggled(blankPuzzle(2, 2, "colors"), 3);
    if (!cut.ok) throw new Error(cut.message);
    const fixed: TileRuns["fixed"] = [[0, "W"], [3, "A"], [9, "B"], [0, "."], [-1, "W"]];
    const puzzle = withTileRuns(cut.puzzle, { ...twinSails(), fixed });
    expect(tileRunsOf(puzzle)).toMatchObject({
      fixed: [[0, "."]],
      rows: twinSails().rows,
      columns: [twinSails().columns[0], twinSails().columns[1]],
    });
    expect(() => decodePuzzle(puzzle)).not.toThrow();
  });

  it("fixes cells to palette values only", () => {
    const puzzle = withTileRuns(blankPuzzle(3, 2, "colors"), twinSails());
    const fixed = withTileClue(withTileClue(withTileClue(puzzle, 4, "B"), 0, "."), 2, "W");
    expect(tileRunsOf(fixed)!.fixed).toEqual([[4, "B"], [0, "."], [2, "W"]]);
    expect(tileClue(fixed, 4)).toBe("B");
    expect(tileClue(fixed, 1)).toBeNull();
    expect(tileRunsOf(withTileClue(fixed, 4, "A"))!.fixed).toEqual([[4, "A"], [0, "."], [2, "W"]]);
    expect(tileRunsOf(withTileClue(fixed, 0, null))!.fixed).toEqual([[4, "B"], [2, "W"]]);
    for (const value of ["Q", "w", "blue", "", "AB"]) expect(withTileClue(fixed, 1, value)).toBe(fixed);
    for (const id of [-1, 6, 1.5]) expect(withTileClue(fixed, id, "W")).toBe(fixed);
    expect(withTileClue(fixed, 4, "B")).toBe(fixed);
    expect(withTileClue(fixed, 1, null)).toBe(fixed);
    expect(() => decodePuzzle(fixed)).not.toThrow();
  });

  it("drops a cut cell's fixed tile and keeps the clues of its lines", () => {
    const puzzle = withTileClue(withTileClue(withTileRuns(blankPuzzle(3, 2, "colors"), twinSails()), 4, "B"), 0, "W");
    const cut = withHoleToggled(puzzle, 4);
    if (!cut.ok) throw new Error(cut.message);
    expect(cut.puzzle.holes).toEqual([4]);
    expect(tileRunsOf(cut.puzzle)).toEqual({ ...twinSails(), fixed: [[0, "W"]] });
    expect(withTileClue(cut.puzzle, 4, "B")).toBe(cut.puzzle);
    const restored = withHoleToggled(cut.puzzle, 4);
    expect(restored.ok && tileRunsOf(restored.puzzle)).toEqual({ ...twinSails(), fixed: [[0, "W"]] });
    expect(() => decodePuzzle(cut.puzzle)).not.toThrow();
  });

  it("keeps each clue with its line and each fixed tile with its cell on a resize", () => {
    const puzzle = withTileClue(withTileClue(withTileRuns(blankPuzzle(3, 2, "colors"), twinSails()), 5, "B"), 3, "A");
    const grown = withSize(puzzle, 4, 3);
    expect(tileRunsOf(grown)).toEqual({
      ...twinSails(),
      fixed: [[6, "B"], [4, "A"]],
      rows: [...twinSails().rows, null],
      columns: [...twinSails().columns, null],
    });
    const shrunk = withSize(puzzle, 2, 1);
    expect(tileRunsOf(shrunk)).toEqual({
      ...twinSails(),
      rows: [twinSails().rows[0]],
      columns: twinSails().columns.slice(0, 2),
    });
    for (const resized of [grown, shrunk]) expect(() => decodePuzzle(resized)).not.toThrow();
  });

  it("removes the palette in borders-only mode and keeps it between colors and both", () => {
    const puzzle = withTileClue(withTileRuns(blankPuzzle(3, 2, "both"), twinSails()), 0, "W");
    expect(tileRunsOf(withAnswerMode(puzzle, "colors"))).toEqual(tileRunsOf(puzzle));
    const borders = withAnswerMode(puzzle, "borders");
    expect(borders).toMatchObject({ version: 10, tileRuns: null, answerMode: "borders" });
    expect(() => decodePuzzle(borders)).not.toThrow();
    expect(modeChangeLosses(puzzle, "colors", { colors: 0, borders: 2, tiles: 3 })).toEqual(["2 borders drawn in Play"]);
    expect(modeChangeLosses(puzzle, "borders", { colors: 0, borders: 2, tiles: 3 })).toEqual([
      "the tile palette (3 tiles, 3 inks) and its 5 row and column clues",
      "1 fixed tile",
      "3 tiles placed in Play",
    ]);
  });

  it("lists what turning tiles on or off removes", () => {
    const two = twoColor();
    expect(tileModeLosses(two, true, { colors: 2, borders: 4, tiles: 9 })).toEqual([
      "1 fixed color clue",
      "1 same or different color clue",
      "the alternating colors rule",
      "the row and column runs rule and its 1 clue",
      "1 color count clue",
      "1 path condition",
      "2 cell colors marked in Play",
    ]);
    expect(tileModeLosses(two, false, { colors: 2, borders: 4 })).toEqual([]);
    expect(tileModeLosses(blankPuzzle(), true)).toEqual([]);
    const tiled = withTileRuns(blankPuzzle(3, 2), { ...twinSails(), rows: [null, null], columns: [null, null, null] });
    expect(tileModeLosses(tiled, true, { colors: 0, borders: 0, tiles: 2 })).toEqual([]);
    expect(tileModeLosses(tiled, false)).toEqual(["the tile palette (3 tiles, 3 inks)"]);
    expect(tileModeLosses(withTileLines(tiled, [[], null], [null, null, null]), false, { colors: 0, borders: 5, tiles: 1 })).toEqual([
      "the tile palette (3 tiles, 3 inks) and its 1 row and column clue",
      "1 tile placed in Play",
    ]);
  });

  it("explains a palette the file format would reject and which tiles are in use", () => {
    expect(tileRunsProblems(twinSails())).toEqual([]);
    expect(tilesInUse(twinSails())).toEqual(new Set(["W", "A", "B"]));
    expect(tilesInUse({ ...defaultTileRuns(2, 1), fixed: [[0, "."], [1, "B"]] })).toEqual(new Set(["B"]));
    const broken: TileRuns = {
      background: "#12345",
      inks: [
        { id: 1, color: "white" },
        { id: 1, color: "#ffffff" },
        { id: 9, color: "#000000" },
      ],
      tiles: [
        { id: "W", kind: "solid", ink: 4 },
        { id: "W", kind: "rising", top: 1, bottom: 1 },
        { id: "ab", kind: "solid", ink: 1 },
      ],
      fixed: [[0, "Q"]],
      rows: [[[1, "Q"], [1, "."]], [[26, "W"]]],
      columns: [null],
    };
    const problems = tileRunsProblems(broken);
    expect(problems).toEqual([
      "The background color must be # and six hex digits.",
      "Ink IDs must be whole numbers from 1 to 8: 9.",
      "Each ink needs its own ID. Repeated: 1.",
      "Ink 1: the color must be # and six hex digits.",
      "Tile IDs must be one letter from A to Z: ab.",
      "Each tile needs its own ID. Repeated: W.",
      "Tile W uses ink 4, which the palette does not have.",
      "Tile W is split, so its two halves need different inks.",
      "1 fixed cell names a tile the palette does not have: Q.",
      "Row 1 names Q, ., which the palette does not have. The background cannot form a run.",
      "Row 2 needs every run length to be a whole number from 1 to 25.",
    ]);
    // The model keeps such a value as given so the author can repair it; the decoder still rejects it.
    const kept = withTileRuns(blankPuzzle(1, 2, "colors"), broken);
    expect(tileRunsOf(kept)).toEqual(broken);
    expect(() => decodePuzzle(kept)).toThrow();
  });

  it("reads blanks as background only when every line has a clue", () => {
    const partial = withTileRuns(blankPuzzle(3, 2, "colors"), { ...twinSails(), rows: [null, []] });
    expect(blanksAreBackground(partial)).toBe(false);
    const full = withTileRuns(partial, twinSails());
    expect(blanksAreBackground(full)).toBe(true);
    expect(blanksAreBackground(withAnswerMode(full, "both"))).toBe(true);
    expect(blanksAreBackground(withAnswerMode(full, "borders"))).toBe(false);
    expect(blanksAreBackground(withTileRuns(full, null))).toBe(false);
  });

  it("describes the tile rules in place of the two-color ones", () => {
    const full = withTileRuns(blankPuzzle(3, 2, "colors"), twinSails());
    expect(describeRules(full)).toEqual([
      "Place the tiles. Blank cells count as background when checking your answer.",
      "Each clue beside a row or column lists its stretches of tiles in order, left to right, then top to bottom: a length and the tile that fills it. Two stretches of the same tile have at least one background cell or a hole between them. Stretches of different tiles may touch.",
      "A tile split along a diagonal is one value that fills its whole cell. The two diagonal directions are different tiles, even in the same colors.",
    ]);
    const solid: TileRuns = { ...twinSails(), tiles: [{ id: "W", kind: "solid", ink: 1 }], rows: [[], null], columns: [null, null, null] };
    expect(describeRules(withTileRuns(blankPuzzle(3, 2, "both"), solid))).toEqual([
      "Give every cell a tile or mark it as background, and draw borders to divide the board into regions.",
      "Each clue beside a row or column lists its stretches of tiles in order, left to right, then top to bottom: a length and the tile that fills it. Two stretches of the same tile have at least one background cell or a hole between them. Stretches of different tiles may touch.",
      "A line marked 0 has no tiles.",
      "A line without a clue can hold any tiles.",
      "Every border separates two different regions.",
    ]);
    expect(describeRules(withAnswerMode(full, "both"))[0]).toBe(
      "Place the tiles, and draw borders to divide the board into regions. Blank cells count as background when checking your answer.",
    );
  });
});
