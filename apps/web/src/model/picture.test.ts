import { describe, expect, it } from "vitest";
import type { Color, PuzzleV4, RunLine } from "../engine";
import {
  changeSummary,
  clearInk,
  clueChanges,
  inkList,
  paintCells,
  pictureBoard,
  pictureClues,
  pictureClueText,
  startingInk,
  toggleCell,
  unstorableLines,
} from "./picture";

interface Spec {
  width: number;
  height: number;
  rows?: RunLine[];
  columns?: RunLine[];
  ink?: Color;
  holes?: number[];
  colors?: [number, Color][];
}

function runPuzzle(spec: Spec): PuzzleV4 {
  return {
    version: 4,
    title: "Picture",
    width: spec.width,
    height: spec.height,
    answerMode: "colors",
    holes: spec.holes ?? [],
    colors: spec.colors ?? [],
    edges: [],
    relations: [],
    rules: {
      alternate: false,
      regionSize: null,
      regionShape: null,
      runs: {
        ink: spec.ink ?? "blue",
        rows: spec.rows ?? Array.from({ length: spec.height }, () => null),
        columns: spec.columns ?? Array.from({ length: spec.width }, () => null),
      },
    },
  };
}

/** The cells of an outline around a whole board. */
function frame(width: number, height: number): number[] {
  const cells: number[] = [];
  for (let row = 0; row < height; row += 1) {
    for (let column = 0; column < width; column += 1) {
      if (row === 0 || row === height - 1 || column === 0 || column === width - 1) cells.push(row * width + column);
    }
  }
  return cells;
}

describe("picture clues", () => {
  it("reads a frame as full outer lines and 1 1 inside, with two-digit runs", () => {
    const board = pictureBoard(runPuzzle({ width: 20, height: 15 }));
    const clues = pictureClues(board, new Set(frame(20, 15)));
    expect(clues.rows[0]).toEqual([20]);
    expect(clues.rows[14]).toEqual([20]);
    expect(clues.rows.slice(1, 14).every((runs) => runs.join() === "1,1")).toBe(true);
    expect(clues.columns[0]).toEqual([15]);
    expect(clues.columns[19]).toEqual([15]);
    expect(clues.columns.slice(1, 19).every((runs) => runs.join() === "1,1")).toBe(true);
  });

  it("gives an empty line a zero clue rather than no clue", () => {
    const board = pictureBoard(runPuzzle({ width: 3, height: 2 }));
    const clues = pictureClues(board, new Set([0, 1]));
    expect(clues.rows).toEqual([[2], []]);
    expect(clues.columns).toEqual([[1], [1], []]);
    expect(pictureClueText(clues.rows[1]!)).toBe("0");
    expect(pictureClueText([12, 3])).toBe("12 3");
  });

  it("keeps rows left to right and columns top to bottom on a board wider than it is tall", () => {
    // Row 0: ink at columns 0, 2, 3. Column 3: ink in rows 0 and 1.
    const board = pictureBoard(runPuzzle({ width: 4, height: 2 }));
    const clues = pictureClues(board, new Set([0, 2, 3, 7]));
    expect(clues.rows).toEqual([[1, 2], [1]]);
    expect(clues.columns).toEqual([[1], [], [1], [2]]);
  });

  it("lets a hole break a run and never hold ink", () => {
    const puzzle = runPuzzle({ width: 5, height: 1, holes: [2] });
    const board = pictureBoard(puzzle);
    const ink = paintCells(board, new Set(), [0, 1, 2, 3, 4], "ink");
    expect(inkList(ink)).toEqual([0, 1, 3, 4]);
    expect(pictureClues(board, ink).rows).toEqual([[2, 2]]);
  });
});

describe("fixed cells", () => {
  const puzzle = runPuzzle({
    width: 3,
    height: 3,
    ink: "yellow",
    colors: [
      [0, "yellow"],
      [4, "blue"],
    ],
    holes: [8],
  });
  const board = pictureBoard(puzzle);

  it("treats the run ink color as fixed ink and the other as fixed background", () => {
    expect(board.kinds).toEqual(["fixed-ink", "free", "free", "free", "fixed-background", "free", "free", "free", "hole"]);
  });

  it("starts with fixed ink and the earlier drawing on cells that can still hold it", () => {
    expect(inkList(startingInk(board, null))).toEqual([0]);
    expect(inkList(startingInk(board, [1, 4, 8, 40, -1]))).toEqual([0, 1]);
  });

  it("never paints, erases, toggles or clears a fixed cell", () => {
    const start = startingInk(board, null);
    expect(paintCells(board, start, [0, 4, 8], "erase")).toBe(start);
    expect(paintCells(board, start, [4, 8], "ink")).toBe(start);
    expect(toggleCell(board, start, 0)).toBe(start);
    const drawn = paintCells(board, start, [1, 2, 3], "ink");
    expect(inkList(clearInk(board, drawn))).toEqual([0]);
  });

  it("returns the same drawing when a stroke changes nothing", () => {
    const ink = paintCells(board, new Set([0]), [1], "ink");
    expect(paintCells(board, ink, [1], "ink")).toBe(ink);
    expect(inkList(toggleCell(board, ink, 1))).toEqual([0]);
  });
});

describe("clue changes", () => {
  it("lists every line a drawing adds a clue to when the puzzle has none", () => {
    const puzzle = runPuzzle({ width: 2, height: 2 });
    const clues = pictureClues(pictureBoard(puzzle), new Set([0]));
    const changes = clueChanges(puzzle, clues);
    expect(changes).toHaveLength(4);
    expect(changes.every((change) => change.before === null)).toBe(true);
    expect(changeSummary(changes)).toBe("Saving adds clues to 4 lines that have none.");
  });

  it("names the existing clues a drawing would replace and leaves matching ones out", () => {
    const puzzle = runPuzzle({ width: 2, height: 2, rows: [[1], [2]], columns: [[1], null] });
    const clues = pictureClues(pictureBoard(puzzle), new Set([0]));
    const changes = clueChanges(puzzle, clues);
    expect(changes.map((change) => [change.line.axis, change.line.index, change.before, change.after])).toEqual([
      ["row", 1, [2], []],
      ["column", 1, null, []],
    ]);
    expect(changeSummary(changes)).toBe(
      "Saving replaces the existing clue of row 2 and adds clues to 1 line that has none.",
    );
  });

  it("shortens a long list of replaced clues", () => {
    const puzzle = runPuzzle({ width: 4, height: 1, rows: [[1]], columns: [[1], [1], [1], [1]] });
    const changes = clueChanges(puzzle, pictureClues(pictureBoard(puzzle), new Set()));
    expect(changeSummary(changes)).toBe(
      "Saving replaces the existing clues of row 1, column A, column B and 2 more.",
    );
  });

  it("says when saving would change nothing", () => {
    const puzzle = runPuzzle({ width: 1, height: 1, rows: [[1]], columns: [[1]] });
    const changes = clueChanges(puzzle, pictureClues(pictureBoard(puzzle), new Set([0])));
    expect(changes).toEqual([]);
    expect(changeSummary(changes)).toMatch(/already match/u);
  });
});

describe("unstorable lines", () => {
  it("accepts every clue a board within the file limits can produce", () => {
    const board = pictureBoard(runPuzzle({ width: 8, height: 8 }));
    const checkerboard = new Set(Array.from({ length: 64 }, (_, id) => id).filter((id) => (id + Math.floor(id / 8)) % 2 === 0));
    expect(unstorableLines(pictureClues(board, checkerboard))).toEqual([]);
  });
});
