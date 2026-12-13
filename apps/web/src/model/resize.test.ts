import { describe, expect, it } from "vitest";
import { decodePuzzle, type ChainClue, type CountClue, type Puzzle } from "../engine";
import { restoreAttempt, storeAttempt, type Attempt } from "./answers";
import { workedExample } from "./example";
import { MAX_FILE_BYTES, parsePuzzleText, puzzleFileText, readPuzzleFile } from "./files";
import { cellName, columnName, edgeName, MAX_SIDE } from "./geometry";
import {
  areasOf,
  blankPuzzle,
  defaultTileRuns,
  isLargeBoard,
  LARGE_BOARD_VERSION,
  normalizePuzzle,
  puzzleKey,
  runsOf,
  SMALL_BOARD_VERSION,
  tileRunsOf,
  withAnswerMode,
  withAreaClue,
  withChainClue,
  withColorClue,
  withCountClue,
  withEdgeClue,
  withHoleToggled,
  withRunLines,
  withRunsEnabled,
  withSize,
  withTileClue,
  withTileLines,
  withTileRuns,
} from "./puzzle";
import { resizeLosses, resizeMarks } from "./resize";

/** A cell's ID from its column and row, both counted from 0. */
const at = (width: number, column: number, row: number): number => row * width + column;

const cut = (puzzle: Puzzle, id: number): Puzzle => {
  const result = withHoleToggled(puzzle, id);
  if (!result.ok) throw new Error(result.message);
  return result.puzzle;
};

const marks = (parts: Partial<Attempt> = {}): Attempt => ({
  colors: new Map(),
  borders: new Set(),
  paint: new Map(),
  tiles: new Map(),
  ...parts,
});

const countRow = (index: number): CountClue => ({ color: "blue", count: 1, target: { kind: "row", index }, display: "start" });
const countColumn = (index: number): CountClue => ({ color: "blue", count: 1, target: { kind: "column", index }, display: "start" });
const countPath = (cells: number[]): CountClue => ({ color: "blue", count: 1, target: { kind: "path", cells }, display: "solid" });
const chain = (cells: number[]): ChainClue => ({
  cells,
  steps: cells.slice(1).map(() => "same" as const),
  join: "all",
  negate: false,
  display: "solid",
});

/** A 25 × 25 board with clues in the far corner and a hole low on the board. */
function largeBoard(): Puzzle {
  let puzzle = withSize(blankPuzzle(), 25, 25);
  puzzle = withColorClue(puzzle, 624, "yellow");
  puzzle = withEdgeClue(puzzle, 623, 624, "border");
  puzzle = withEdgeClue(puzzle, 599, 624, "open");
  puzzle = withAreaClue(puzzle, at(25, 12, 12), 9);
  return cut(puzzle, at(25, 3, 20));
}

describe("column names", () => {
  it("names the columns of the widest board A to Y and its corner cell Y25", () => {
    expect(MAX_SIDE).toBe(25);
    expect([0, 7, 8, 9, 24].map(columnName)).toEqual(["A", "H", "I", "J", "Y"]);
    expect(cellName(25, 0)).toBe("A1");
    expect(cellName(25, 624)).toBe("Y25");
    expect(cellName(12, at(12, 11, 9))).toBe("L10");
    expect(edgeName(25, 624, 623)).toBe("X25–Y25");
    expect(edgeName(25, 599, 624)).toBe("Y24–Y25");
  });
});

describe("large board versions", () => {
  it("starts boards up to eight by eight at version 10 and larger ones at version 14", () => {
    expect(SMALL_BOARD_VERSION).toBe(10);
    expect(LARGE_BOARD_VERSION).toBe(14);
    expect(blankPuzzle(8, 8).version).toBe(10);
    expect(blankPuzzle(9, 8).version).toBe(14);
    expect(blankPuzzle(1, 25, "colors")).toMatchObject({ version: 14, width: 1, height: 25, answerMode: "colors" });
    expect(blankPuzzle(40, 0)).toMatchObject({ version: 14, width: 25, height: 1 });
    expect(isLargeBoard(blankPuzzle(8, 8))).toBe(false);
    expect(isLargeBoard(blankPuzzle(25, 2))).toBe(true);
  });

  it("upgrades on the first longer side, keeps version 14 when shrinking, and leaves the original for undo", () => {
    const small = blankPuzzle(8, 8);
    const before = puzzleKey(small);
    const wide = withSize(small, 9, 8);
    expect(wide.version).toBe(14);
    expect(withSize(wide, 3, 2).version).toBe(14);
    expect(isLargeBoard(withSize(wide, 3, 2))).toBe(true);
    expect(withSize(small, 8, 3).version).toBe(10);
    expect(puzzleKey(small)).toBe(before);
    expect(() => decodePuzzle(wide)).not.toThrow();
    // Version 10 cannot hold the new dimensions, which is why the edit upgrades.
    expect(() => decodePuzzle({ ...small, width: 9, holes: [] })).toThrow();
  });

  it("carries an older puzzle's content into version 14 with version 10's fields", () => {
    const older = workedExample();
    const grown = withSize(older, 12, 3);
    expect(grown).toMatchObject({
      version: 14,
      width: 12,
      height: 3,
      answerMode: "both",
      colors: [[0, "blue"]],
      edges: [[0, 12, "open"]],
      relations: [],
      counts: [],
      chains: [],
      tileRuns: null,
      rules: { alternate: true, regionSize: 3, regionShape: null, runs: null },
    });
    expect(() => decodePuzzle(grown)).not.toThrow();
    expect(older.version).toBe(1);
  });

  it("upgrades a small board for run clues with more than eight runs or a run longer than eight cells", () => {
    const runs = withRunsEnabled(withAnswerMode(blankPuzzle(8, 8), "colors"), true);
    const none = Array<null>(8).fill(null);
    expect(runs.version).toBe(10);
    expect(withRunLines(runs, [[8], [1, 1, 1, 1], ...none.slice(2)], none).version).toBe(10);
    const long = withRunLines(runs, [[9], ...none.slice(1)], none);
    expect(long.version).toBe(14);
    expect(runsOf(long)?.rows[0]).toEqual([9]);
    expect(withRunLines(runs, none, [Array(9).fill(1), ...none.slice(1)]).version).toBe(14);
    expect(withRunLines(long, none, none).version).toBe(14);
    expect(() => decodePuzzle(long)).not.toThrow();
  });

  it("upgrades a small tile board for longer tile clues the same way", () => {
    const tiles = withTileRuns(blankPuzzle(4, 4, "colors"), defaultTileRuns(4, 4));
    expect(tiles.version).toBe(10);
    const none = Array<null>(4).fill(null);
    const long = withTileLines(tiles, [[[9, "W"]], ...none.slice(1)], none);
    expect(long.version).toBe(14);
    const many = withTileLines(tiles, none, [Array.from({ length: 9 }, (_, index) => [1, index % 2 ? "A" : "B"] as [number, string]), ...none.slice(1)]);
    expect(many.version).toBe(14);
    expect(tileRunsOf(many)?.columns[0]).toHaveLength(9);
    expect(withTileLines(tiles, none, none).version).toBe(10);
  });

  it("saves and reopens high cell IDs unchanged", () => {
    const board = withTileClue(
      withTileRuns(withAnswerMode(largeBoard(), "both"), defaultTileRuns(25, 25)),
      at(25, 24, 23),
      "W",
    );
    const text = puzzleFileText(board);
    expect(JSON.parse(text)).toMatchObject({
      version: 14,
      width: 25,
      height: 25,
      holes: [at(25, 3, 20)],
      edges: [
        [599, 624, "open"],
        [623, 624, "border"],
      ],
      tileRuns: { fixed: [[599, "W"]] },
    });
    expect(parsePuzzleText(text)).toEqual(normalizePuzzle(board));
  });

  it("can open its own export with a full shape in every cell, and checks file size before parsing", async () => {
    const cells = Array.from({ length: 64 }, (_, i) => [i % 8, Math.floor(i / 8)]);
    const shapes = Array.from({ length: 625 }, (_, i) => [i, { cells, transformations: "rotations" }]);
    const puzzle = decodePuzzle({ ...blankPuzzle(25, 25, "borders"), shapes });
    const file = new File([puzzleFileText(puzzle)], "shapes.json");
    expect(file.size).toBeGreaterThan(256 * 1024);
    const reopened = await readPuzzleFile(file);
    expect(reopened).toEqual(puzzle);
    const tooBig = new File([new Uint8Array(MAX_FILE_BYTES + 1)], "too-large.json");
    await expect(readPuzzleFile(tooBig)).rejects.toThrow("at most 1 MiB");
  });

  it("restores a saved draft's high cell IDs and marks as the draft loader reads them", () => {
    const board = largeBoard();
    const play = marks({ colors: new Map([[623, "blue"]]), borders: new Set(["598-623"]) });
    const saved = JSON.parse(JSON.stringify({ puzzle: board, attempt: storeAttempt(play) })) as Record<string, unknown>;
    const puzzle = normalizePuzzle(decodePuzzle(saved.puzzle));
    expect(puzzle).toEqual(normalizePuzzle(board));
    expect(restoreAttempt(puzzle, saved.attempt)).toEqual(play);
  });
});

describe("withSize on large boards", () => {
  it("keeps cells by row and column across widths, including the far corner and holes", () => {
    const board = largeBoard();
    const before = puzzleKey(board);
    const narrow = withSize(board, 24, 25);
    expect(narrow.colors).toEqual([]);
    expect(narrow.edges).toEqual([]);
    expect(narrow.holes).toEqual([at(24, 3, 20)]);
    expect(areasOf(narrow)).toEqual([[at(24, 12, 12), 9]]);
    // Growing back restores the coordinates, not the cropped clues; undo restores those.
    const regrown = withSize(narrow, 25, 25);
    expect(regrown.holes).toEqual([at(25, 3, 20)]);
    expect(areasOf(regrown)).toEqual([[at(25, 12, 12), 9]]);
    expect(puzzleKey(board)).toBe(before);
    const short = withSize(board, 25, 20);
    expect(short.holes).toEqual([]);
    expect(short.colors).toEqual([]);
  });
});

describe("resizeLosses", () => {
  it("lists nothing when the board only grows or keeps its size", () => {
    const board = largeBoard();
    const play = marks({ colors: new Map([[623, "blue"]]), borders: new Set(["598-623"]) });
    expect(resizeLosses(board, play, 25, 25)).toEqual([]);
    expect(resizeLosses(withSize(board, 10, 10), play, 25, 25)).toEqual([]);
    expect(resizeLosses(blankPuzzle(), marks(), 8, 8)).toEqual([]);
  });

  it("names cropped clues, cutouts and marks on a large board", () => {
    const board = largeBoard();
    const play = marks({
      colors: new Map([[623, "blue"], [at(25, 2, 2), "yellow"]]),
      borders: new Set(["598-623", "0-1"]),
    });
    // Column X stays, so the marks there do too.
    expect(resizeLosses(board, play, 24, 25)).toEqual(["1 fixed color clue", "2 fixed side clues (border or open)"]);
    expect(resizeLosses(board, play, 25, 20)).toEqual([
      "1 cutout",
      "1 fixed color clue",
      "2 fixed side clues (border or open)",
      "1 cell color marked in Play",
      "1 border drawn in Play",
    ]);
    expect(resizeLosses(board, play, 12, 12)).toEqual([
      "1 cutout",
      "1 fixed color clue",
      "2 fixed side clues (border or open)",
      "1 area size clue",
      "1 cell color marked in Play",
      "1 border drawn in Play",
    ]);
  });

  it("counts row and column clues past the new edge, count clues and path conditions", () => {
    let puzzle = withRunsEnabled(withAnswerMode(blankPuzzle(4, 3), "colors"), true);
    puzzle = withRunLines(puzzle, [[1], [2], null], [[1], null, [], [3]]);
    puzzle = withCountClue(puzzle, 0, countRow(2));
    puzzle = withCountClue(puzzle, 1, countColumn(3));
    puzzle = withCountClue(puzzle, 2, countPath([0, 1]));
    puzzle = withCountClue(puzzle, 3, countPath([2, 3]));
    puzzle = withChainClue(puzzle, 0, chain([0, 4]));
    puzzle = withChainClue(puzzle, 1, chain([3, 7]));
    const play = marks({ colors: new Map([[0, "blue"], [3, "yellow"]]) });
    expect(resizeLosses(puzzle, play, 3, 2)).toEqual([
      "3 color count clues",
      "1 path condition",
      "1 row or column run clue",
      "1 cell color marked in Play",
    ]);
    // An empty clue is still a clue the author wrote.
    expect(resizeLosses(puzzle, marks(), 2, 3)).toEqual(["2 color count clues", "1 path condition", "2 row or column run clues"]);
  });

  it("counts tile clues, fixed tiles and placed tiles", () => {
    const puzzle = withTileRuns(blankPuzzle(4, 2, "colors"), {
      ...defaultTileRuns(4, 2),
      fixed: [[3, "W"], [0, "A"]],
      rows: [[[1, "W"]], null],
      columns: [null, null, null, [[1, "A"]]],
    });
    const play = marks({ tiles: new Map([[1, "B"], [7, "."]]) });
    expect(resizeLosses(puzzle, play, 3, 2)).toEqual(["1 row or column tile clue", "1 fixed tile", "1 tile placed in Play"]);
    expect(tileRunsOf(withSize(puzzle, 3, 2))?.fixed).toEqual([[0, "A"]]);
  });

  it("counts cutouts restored when only holes would remain, and paint in a borders-only puzzle", () => {
    const holed = cut(cut(cut(blankPuzzle(2, 2), 0), 1), 2);
    expect(resizeLosses(holed, marks(), 1, 1)).toEqual(["3 cutouts"]);
    expect(withSize(holed, 1, 1).holes).toEqual([]);
    const borders = withAnswerMode(blankPuzzle(3, 3), "borders");
    const play = marks({ paint: new Map([[2, "teal"], [4, "coral"]]), borders: new Set(["1-2", "4-5", "3-4"]) });
    expect(resizeLosses(borders, play, 2, 3)).toEqual(["2 borders drawn in Play", "1 cell painted in Play"]);
  });

  it("ignores marks that were already invalid or malformed", () => {
    const board = withColorClue(blankPuzzle(3, 2, "colors"), 2, "blue");
    const play = marks({
      colors: new Map([[2, "yellow"], [99, "blue"], [-1, "blue"]]),
      borders: new Set(["0-1", "x-y", "5-999"]),
    });
    expect(resizeLosses(board, play, 2, 2)).toEqual(["1 fixed color clue"]);
  });
});

describe("resizeMarks", () => {
  it("moves colors and borders by coordinate on a large board and drops those off the edge", () => {
    const board = largeBoard();
    const play = marks({
      colors: new Map([[623, "blue"], [at(25, 2, 22), "yellow"]]),
      borders: new Set(["598-623", "622-623", `${at(25, 1, 22)}-${at(25, 2, 22)}`]),
    });
    const narrow = resizeMarks(board, play, 10, 25);
    expect(narrow.colors).toEqual(new Map([[at(10, 2, 22), "yellow"]]));
    expect(narrow.borders).toEqual(new Set([`${at(10, 1, 22)}-${at(10, 2, 22)}`]));
    const back = resizeMarks(withSize(board, 10, 25), narrow, 25, 25);
    expect(back.colors).toEqual(new Map([[at(25, 2, 22), "yellow"]]));
  });

  it("moves paint and tiles by coordinate", () => {
    const borders = withAnswerMode(blankPuzzle(3, 3), "borders");
    const painted = resizeMarks(borders, marks({ paint: new Map([[2, "teal"], [4, "coral"]]), borders: new Set(["3-4", "4-5"]) }), 2, 3);
    expect(painted).toEqual(marks({ paint: new Map([[3, "coral"]]), borders: new Set(["2-3"]) }));
    const tiles = withTileRuns(blankPuzzle(2, 2, "colors"), defaultTileRuns(2, 2));
    const placed = resizeMarks(tiles, marks({ tiles: new Map([[1, "A"], [3, "."]]) }), 12, 9);
    expect(placed.tiles).toEqual(new Map([[1, "A"], [13, "."]]));
  });

  it("returns fresh collections and leaves the original marks for undo", () => {
    const board = blankPuzzle(3, 2);
    const colors = new Map([[4, "blue" as const]]);
    const borders = new Set(["1-4"]);
    const play = marks({ colors, borders });
    const same = resizeMarks(board, play, 3, 2);
    expect(same).toEqual(play);
    for (const key of ["colors", "borders", "paint", "tiles"] as const) expect(same[key]).not.toBe(play[key]);
    const wider = resizeMarks(board, play, 5, 2);
    expect(wider.colors).toEqual(new Map([[6, "blue"]]));
    expect(wider.borders).toEqual(new Set(["1-6"]));
    expect(colors).toEqual(new Map([[4, "blue"]]));
    expect(borders).toEqual(new Set(["1-4"]));
  });

  it("drops malformed and off-board marks without throwing", () => {
    const board = blankPuzzle(2, 2, "colors");
    const play = marks({
      colors: new Map([[99, "blue"], [-1, "yellow"], [1.5, "blue"], [3, "blue"]]),
      borders: new Set(["x-y", "1-99", "-"]),
      tiles: new Map([[0, "A"]]),
    });
    expect(resizeMarks(board, play, 9, 9)).toEqual(marks({ colors: new Map([[10, "blue"]]) }));
  });
});
