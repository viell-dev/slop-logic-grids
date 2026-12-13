import { describe, expect, it } from "vitest";
import { decodePuzzle, type Puzzle, type TileLine, type TileRun, type TileRuns } from "../engine";
import { attemptToAnswer, emptyAttempt, type Attempt } from "./answers";
import { blankPuzzle, defaultTileRuns, withHoleToggled, withTileClue, withTileRuns } from "./puzzle";
import {
  allTileRunsSatisfied,
  applyTileStroke,
  readTileRuns,
  tileClueText,
  tileLineFeasible,
  tileLineState,
  tileReport,
  tileValues,
  tileWarnings,
  type TileMark,
} from "./tileLines";

/** A line written one character per cell: a tile letter, `.` background, `?` undecided, `#` hole. */
const line = (text: string): TileMark[] =>
  [...text].map((cell): TileMark =>
    cell === "#" ? { kind: "hole" } : cell === "?" ? { kind: "blank" } : { kind: "value", value: cell },
  );

/** A clue written as the player reads it: `1W 2A`, or the empty string for no tiles. */
const clue = (text: string): TileRun[] =>
  text === "" ? [] : text.split(" ").map((run): TileRun => [Number(run.slice(0, -1)), run.slice(-1)]);

const clues = (...texts: (string | null)[]): TileLine[] => texts.map((text) => (text === null ? null : clue(text)));

/** A tile puzzle with the default W, A, B palette and the given clues. */
function tilePuzzle(width: number, height: number, rows: TileLine[], columns: TileLine[], mode: "colors" | "both" = "colors"): Puzzle {
  return withTileRuns(blankPuzzle(width, height, mode), { ...defaultTileRuns(width, height), rows, columns });
}

const cut = (puzzle: Puzzle, id: number): Puzzle => {
  const result = withHoleToggled(puzzle, id);
  if (!result.ok) throw new Error(result.message);
  return result.puzzle;
};

const marked = (tiles: [number, string][], borders: string[] = []): Attempt => ({
  ...emptyAttempt(),
  tiles: new Map(tiles),
  borders: new Set(borders),
});

const VALUES = ["W", "A", "B", "."];

/** Every line of a length over the four values, as text. */
function everyLine(length: number, values: readonly string[] = VALUES): string[] {
  let lines = [""];
  for (let cell = 0; cell < length; cell += 1) lines = lines.flatMap((text) => values.map((value) => text + value));
  return lines;
}

/**
 * The runs of a complete line, read without the code under test: split on background and holes,
 * then split each stretch wherever the letter changes.
 */
function runsByRegex(text: string): string {
  return (text.match(/([A-Z])\1*/g) ?? []).map((run) => `${run.length}${run[0]}`).join(" ");
}

/** Whether some way of filling the `?` cells gives exactly the clue, trying every value. */
function feasibleByEnumeration(text: string, wanted: string, values: readonly string[]): boolean {
  const blank = text.indexOf("?");
  if (blank < 0) return runsByRegex(text) === wanted;
  return values.some((value) => feasibleByEnumeration(text.slice(0, blank) + value + text.slice(blank + 1), wanted, values));
}

/** Counts the complete boards whose rows and columns all read exactly their clues. */
function countBoards(width: number, rows: readonly string[], columns: readonly string[]): { rowsAlone: number; boards: string[][] } {
  const choices = rows.map((wanted) => everyLine(width).filter((text) => runsByRegex(text) === wanted));
  const rowsAlone = choices.reduce((product, options) => product * options.length, 1);
  const boards: string[][] = [];
  const place = (board: string[]): void => {
    if (board.length === rows.length) {
      const fits = columns.every(
        (wanted, column) => runsByRegex(board.map((row) => row[column]).join("")) === wanted,
      );
      if (fits) boards.push(board);
      return;
    }
    for (const row of choices[board.length]!) place([...board, row]);
  };
  place([]);
  return { rowsAlone, boards };
}

describe("reading the runs of a line", () => {
  it("splits runs at background, holes, undecided cells and a change of tile", () => {
    expect(readTileRuns(line("WW.W"))).toEqual(clue("2W 1W"));
    expect(readTileRuns(line("AB"))).toEqual(clue("1A 1B"));
    expect(readTileRuns(line("A#A"))).toEqual(clue("1A 1A"));
    expect(readTileRuns(line("A?A"))).toEqual(clue("1A 1A"));
    expect(readTileRuns(line("AAB.BW"))).toEqual(clue("2A 1B 1B 1W"));
    expect(readTileRuns(line("..#?"))).toEqual([]);
    expect(readTileRuns([])).toEqual([]);
  });

  it("agrees with an independent reading of every complete line of five cells", () => {
    for (const text of everyLine(5)) {
      expect(tileClueText(readTileRuns(line(text)))).toBe(runsByRegex(text) || "0, no tiles");
    }
  });

  it("words clues for labels", () => {
    expect(tileClueText(null)).toBe("no clue");
    expect(tileClueText([])).toBe("0, no tiles");
    expect(tileClueText(clue("1W 2A"))).toBe("1W 2A");
  });
});

describe("judging one line from partial marks", () => {
  it("never reads an undecided cell as background when deciding what is still possible", () => {
    expect(tileLineState(line("???"), clue("1A 1B"))).toBe("open");
    expect(tileLineState(line("A??"), clue("1A 1B"))).toBe("open");
    expect(tileLineState(line("A?B"), clue("1A 1B"))).toBe("satisfied");
    expect(tileLineState(line("AB?"), clue("1A 1B"))).toBe("satisfied");
    expect(tileLineState(line("B??"), clue("1A 1B"))).toBe("impossible");
    expect(tileLineState(line("??A"), clue("1A 1B"))).toBe("impossible");
  });

  it("needs a gap between runs of the same tile and none between different tiles", () => {
    expect(tileLineState(line("??"), clue("1W 1W"))).toBe("impossible");
    expect(tileLineState(line("???"), clue("1W 1W"))).toBe("open");
    expect(tileLineState(line("W?W"), clue("1W 1W"))).toBe("satisfied");
    expect(tileLineState(line("WW?"), clue("1W 1W"))).toBe("impossible");
    expect(tileLineState(line("WW?"), clue("2W"))).toBe("satisfied");
    expect(tileLineState(line("??"), clue("1A 1B"))).toBe("open");
    expect(tileLineState(line("AB"), clue("1A 1B"))).toBe("satisfied");
    // The middle cell can only be background: either tile there would lengthen a run.
    expect(tileLineState(line("W?W"), clue("2W"))).toBe("impossible");
    expect(tileLineState(line("A?A"), clue("1A 1B 1A"))).toBe("open");
    expect(tileLineState(line("A?A"), clue("3A"))).toBe("open");
    expect(tileLineState(line("A.A"), clue("3A"))).toBe("impossible");
  });

  it("treats tiles as different values whatever they look like", () => {
    expect(tileLineState(line("B"), clue("1A"))).toBe("impossible");
    expect(tileLineState(line("A"), clue("1B"))).toBe("impossible");
    expect(tileLineState(line("A"), clue("1A"))).toBe("satisfied");
    expect(tileLineState(line("AB"), clue("2A"))).toBe("impossible");
    expect(tileLineState(line("?B"), clue("2A"))).toBe("impossible");
  });

  it("tells a line without a clue from a line marked empty", () => {
    expect(tileLineState(line("WAB"), null)).toBe("unclued");
    expect(tileLineState(line("???"), null)).toBe("unclued");
    expect(tileLineState(line("???"), [])).toBe("satisfied");
    expect(tileLineState(line(".#."), [])).toBe("satisfied");
    expect(tileLineState(line("?W?"), [])).toBe("impossible");
  });

  it("lets a hole break a run and never hold a tile", () => {
    expect(tileLineState(line("?#?"), clue("1A 1A"))).toBe("open");
    expect(tileLineState(line("A#A"), clue("1A 1A"))).toBe("satisfied");
    expect(tileLineState(line("?#?"), clue("2A"))).toBe("impossible");
    expect(tileLineState(line("?#?"), clue("3A"))).toBe("impossible");
    expect(tileLineState(line("#"), clue("1A"))).toBe("impossible");
  });

  it("agrees with trying every value on every short line", () => {
    // A small generator with a fixed seed, so a failure names a reproducible case.
    let seed = 20261213;
    const random = (limit: number): number => {
      seed = (seed * 1103515245 + 12345) % 2147483648;
      return Math.floor((seed / 2147483648) * limit);
    };
    const cells = ["?", "?", "?", "W", "A", "B", ".", "#"];
    let open = 0;
    let stuck = 0;
    for (let round = 0; round < 4000; round += 1) {
      const length = 1 + random(6);
      const text = Array.from({ length }, () => cells[random(cells.length)]!).join("");
      const wanted = Array.from({ length: random(4) }, () => `${1 + random(3)}${"WAB"[random(3)]}`).join(" ");
      const expected = feasibleByEnumeration(text, wanted, VALUES);
      expect(tileLineFeasible(line(text), clue(wanted)), `${text} against ${wanted || "no tiles"}`).toBe(expected);
      if (expected) open += 1;
      else stuck += 1;
    }
    // Both outcomes are well represented, so the comparison is not vacuous.
    expect(open).toBeGreaterThan(300);
    expect(stuck).toBeGreaterThan(300);
  });

  it("judges a maximal line under the largest palette without trying palette values", () => {
    const letters = "ABCDEFGHIJKLMNOPQRSTUVWXYZ";
    const eight = [...letters.slice(0, 8)].map((tile): TileRun => [1, tile]);
    const started = performance.now();
    for (let round = 0; round < 2000; round += 1) {
      expect(tileLineFeasible(line("????????"), eight)).toBe(true);
      expect(tileLineFeasible(line("???????Z"), eight)).toBe(false);
      expect(tileLineFeasible(line("????????"), clue("1Z 1Z 1Z 1Z"))).toBe(true);
      expect(tileLineFeasible(line("????????"), clue("1Z 1Z 1Z 1Z 1Z"))).toBe(false);
    }
    // Trying 27 values on eight cells is 2.8e11 lines for a single call; 8,000 calls take milliseconds.
    expect(performance.now() - started).toBeLessThan(5000);
  });
});

describe("the acceptance cases of the tile issue", () => {
  it("1: gives the three by two example one answer, and none with A and B swapped in the columns", () => {
    const rows = ["1W 1W", "1A 1B"];
    const columns = ["1W 1A", "1B", "1W"];
    expect(everyLine(3).filter((text) => runsByRegex(text) === "1A 1B")).toEqual(["AB.", "A.B", ".AB"]);
    expect(countBoards(3, rows, columns).boards).toEqual([["W.W", "AB."]]);
    expect(countBoards(3, rows, ["1W 1B", "1A", "1W"]).boards).toEqual([]);

    const puzzle = tilePuzzle(3, 2, clues(...rows), clues(...columns));
    const solved = marked([[0, "W"], [2, "W"], [3, "A"], [4, "B"]]);
    expect(allTileRunsSatisfied(puzzle, solved)).toBe(true);
    for (const second of ["A.B", ".AB"]) {
      const wrong = marked([[0, "W"], [2, "W"], ...[...second].map((value, column): [number, string] => [3 + column, value])]);
      const report = tileReport(puzzle, wrong.tiles)!;
      expect(report.rows.map((row) => row.state)).toEqual(["satisfied", "satisfied"]);
      expect(report.columns.some((column) => column.state === "impossible")).toBe(true);
      expect(allTileRunsSatisfied(puzzle, wrong)).toBe(false);
    }
  });

  const five = ["1A 1B", "1B 1A", "1W", "1A 1A", "1B 1B"];
  const swap = (list: readonly string[], a: number, b: number): string[] =>
    list.map((item, index) => (index === a ? list[b]! : index === b ? list[a]! : item));

  it("2: admits 18,000 boards by rows alone and one with all ten lines", () => {
    const { rowsAlone, boards } = countBoards(5, five, five);
    expect(rowsAlone).toBe(18000);
    expect(boards).toEqual([["A...B", ".B.A.", "..W..", ".A.A.", "B...B"]]);

    const puzzle = tilePuzzle(5, 5, clues(...five), clues(...five));
    const positive = boards[0]!.flatMap((row, y) =>
      [...row].flatMap((value, x): [number, string][] => (value === "." ? [] : [[y * 5 + x, value]])),
    );
    expect(allTileRunsSatisfied(puzzle, marked(positive))).toBe(true);
    expect(allTileRunsSatisfied(puzzle, marked(positive.slice(1)))).toBe(false);
  });

  it("3: counts the variants that only tile identity tells apart", () => {
    expect(countBoards(5, five, swap(five, 0, 1)).boards).toHaveLength(2);
    expect(countBoards(5, five, swap(five, 0, 3)).boards).toHaveLength(0);
    const allA = five.map((text) => text.replaceAll("B", "A"));
    expect(countBoards(5, allA, allA).boards).toHaveLength(16);
    const allW = five.map((text) => text.replace(/[AB]/g, "W"));
    expect(countBoards(5, allW, allW).boards).toHaveLength(48);
  });

  it("4: tells no clue, an empty clue, a fixed background and a cutout apart on three cells", () => {
    const states = (rows: TileLine[], change: (puzzle: Puzzle) => Puzzle = (puzzle) => puzzle): string[] => {
      const puzzle = change(tilePuzzle(3, 1, rows, clues(null, null, null)));
      const active = [0, 1, 2].filter((id) => !puzzle.holes.includes(id));
      return everyLine(active.length).filter((text) => {
        const values = new Map(active.map((id, index): [number, string] => [id, text[index]!]));
        const row = tileReport(puzzle, values)!.rows[0]!;
        const fixed = tileValues(puzzle, values);
        return row.state !== "impossible" && active.every((id) => fixed.get(id) === values.get(id));
      });
    };
    expect(states(clues(null))).toHaveLength(64);
    expect(states([[]])).toEqual(["..."]);
    expect(states(clues("1A 1B"), (puzzle) => withTileClue(puzzle, 1, "."))).toEqual(["A.B"]);
    expect(states(clues("1A 1A"), (puzzle) => cut(puzzle, 1))).toEqual(["AA"]);
    expect(states(clues("2A"), (puzzle) => cut(puzzle, 1))).toEqual([]);
    expect(tileReport(cut(tilePuzzle(3, 1, clues("2A"), clues(null, null, null)), 1))!.rows[0]!.state).toBe("impossible");
  });
});

describe("the report of a tile puzzle", () => {
  const puzzle = withTileClue(tilePuzzle(3, 2, clues("1W 1W", null), clues("1W 1A", "", "1W")), 3, "A");

  it("is absent without a tile palette", () => {
    expect(tileReport(blankPuzzle(3, 2))).toBeNull();
    expect(tileReport(blankPuzzle(3, 2, "borders"))).toBeNull();
    expect(allTileRunsSatisfied(blankPuzzle(3, 2), emptyAttempt())).toBe(false);
  });

  it("names every line and merges the fixed values into marks it is given", () => {
    const report = tileReport(puzzle)!;
    expect(report.rows.map(({ axis, index, name, state, blanks }) => ({ axis, index, name, state, blanks }))).toEqual([
      { axis: "row", index: 0, name: "Row 1", state: "open", blanks: 3 },
      { axis: "row", index: 1, name: "Row 2", state: "unclued", blanks: 2 },
    ]);
    expect(report.columns.map(({ name, state, blanks }) => [name, state, blanks])).toEqual([
      ["Column A", "open", 1],
      ["Column B", "satisfied", 2],
      ["Column C", "open", 2],
    ]);
    expect(report.columns[0]!.clue).toEqual(clue("1W 1A"));
    // A mark on the fixed cell never overrides it, and unknown values and holes are ignored.
    const noisy = new Map<number, string>([[3, "B"], [0, "Q"], [1, "w"], [99, "W"]]);
    expect(tileReport(puzzle, noisy)).toEqual(report);
    expect(tileValues(puzzle, noisy)).toEqual(new Map([[3, "A"]]));
  });

  it("only reports every line satisfied on a fully clued puzzle", () => {
    const marks = marked([[0, "W"], [2, "W"]]);
    expect([...tileReport(puzzle, marks.tiles)!.rows, ...tileReport(puzzle, marks.tiles)!.columns].map((x) => x.state)).toEqual([
      "satisfied",
      "unclued",
      "satisfied",
      "satisfied",
      "satisfied",
    ]);
    expect(allTileRunsSatisfied(puzzle, marks)).toBe(false);
    const full = withTileRuns(puzzle, { ...puzzle.tileRuns!, rows: clues("1W 1W", "1A") });
    expect(allTileRunsSatisfied(full, emptyAttempt())).toBe(false);
    expect(allTileRunsSatisfied(full, marks)).toBe(true);
    // The implicit background is sent to the checker without ever entering the stored marks.
    expect(attemptToAnswer(full, marks, true)).toEqual({
      complete: true,
      answer: { colors: [], edges: [], tiles: [[0, "W"], [1, "."], [2, "W"], [3, "A"], [4, "."], [5, "."]] },
    });
    expect([...marks.tiles]).toEqual([[0, "W"], [2, "W"]]);
  });

  it("warns about lines that cannot hold their clue and palettes the format rejects", () => {
    expect(tileWarnings(blankPuzzle(2, 2))).toEqual([]);
    expect(tileWarnings(puzzle)).toEqual([]);
    const tight = tilePuzzle(2, 1, clues("1W 1W"), clues(null, "2A"));
    expect(tileWarnings(tight)).toEqual([
      "Row 1 and Column B cannot hold their clues between the ends, holes and fixed cells, so the puzzle has no answer.",
    ]);
    expect(() => decodePuzzle(tight)).not.toThrow();
    const broken: TileRuns = { ...defaultTileRuns(2, 1), tiles: [{ id: "W", kind: "solid", ink: 1 }], rows: clues("1A") };
    expect(tileWarnings(withTileRuns(blankPuzzle(2, 1, "colors"), broken))).toEqual([
      "Row 1 names A, which the palette does not have.",
    ]);
  });
});

describe("tile strokes", () => {
  const base = withTileClue(cut(tilePuzzle(3, 2, clues(null, null), clues(null, null, null), "both"), 5), 0, "W");

  it("marks, replaces and erases the cells it covers as one edit", () => {
    const drawn = applyTileStroke(base, emptyAttempt(), { cells: [1, 2, 3], value: "A" });
    expect([...drawn.tiles]).toEqual([[1, "A"], [2, "A"], [3, "A"]]);
    const background = applyTileStroke(base, drawn, { cells: [2], value: "." });
    expect(background.tiles.get(2)).toBe(".");
    const erased = applyTileStroke(base, background, { cells: [1, 2, 4], value: null });
    expect([...erased.tiles]).toEqual([[3, "A"]]);
  });

  it("skips fixed cells, holes, cells off the board and values the palette lacks", () => {
    const start = emptyAttempt();
    expect(applyTileStroke(base, start, { cells: [0, 5, -1, 6, 1.5], value: "B" })).toBe(start);
    expect(applyTileStroke(base, start, { cells: [1], value: "Q" })).toBe(start);
    expect(applyTileStroke(base, start, { cells: [1], value: "blue" })).toBe(start);
    expect(applyTileStroke(base, start, { cells: [1], value: null })).toBe(start);
    expect(applyTileStroke(base, start, { cells: [], value: "A" })).toBe(start);
    const once = applyTileStroke(base, start, { cells: [0, 1, 1, 5], value: "B" });
    expect([...once.tiles]).toEqual([[1, "B"]]);
    expect(applyTileStroke(base, once, { cells: [1], value: "B" })).toBe(once);
  });

  it("changes nothing on a puzzle without tiles", () => {
    const start = emptyAttempt();
    expect(applyTileStroke(blankPuzzle(3, 2), start, { cells: [1], value: "A" })).toBe(start);
    expect(applyTileStroke(blankPuzzle(3, 2, "borders"), start, { cells: [1], value: "." })).toBe(start);
  });

  it("leaves the borders of a puzzle that asks for both alone", () => {
    const start = marked([], ["1-2", "1-4"]);
    const drawn = applyTileStroke(base, start, { cells: [1, 2], value: "W" });
    expect(drawn.borders).toBe(start.borders);
    expect(drawn.colors).toBe(start.colors);
    expect(drawn.paint).toBe(start.paint);
    expect([...drawn.tiles]).toEqual([[1, "W"], [2, "W"]]);
  });
});
