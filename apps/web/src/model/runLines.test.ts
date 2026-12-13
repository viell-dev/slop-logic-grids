import { describe, expect, it } from "vitest";
import type { Color, Puzzle, PuzzleV4, RunLine } from "../engine";
import { emptyAttempt, type Attempt } from "./answers";
import {
  allRunsSatisfied,
  applyRunStroke,
  countLinePatterns,
  describeLine,
  effectiveRunStroke,
  lineState,
  readRuns,
  runColors,
  runReport,
  toolForColor,
  type LineMark,
  type LineReport,
  type LineState,
} from "./runLines";

interface Spec {
  width: number;
  height: number;
  rows: RunLine[];
  columns: RunLine[];
  ink?: Color;
  holes?: number[];
  colors?: [number, Color][];
  relations?: PuzzleV4["relations"];
  answerMode?: PuzzleV4["answerMode"];
  alternate?: boolean;
}

function runPuzzle(spec: Spec): PuzzleV4 {
  return {
    version: 4,
    title: "Runs",
    width: spec.width,
    height: spec.height,
    answerMode: spec.answerMode ?? "colors",
    holes: spec.holes ?? [],
    colors: spec.colors ?? [],
    edges: [],
    relations: spec.relations ?? [],
    rules: {
      alternate: spec.alternate ?? false,
      regionSize: null,
      regionShape: null,
      runs: { ink: spec.ink ?? "blue", rows: spec.rows, columns: spec.columns },
    },
  };
}

function marks(colors: Iterable<[number, Color]>): Attempt {
  return { ...emptyAttempt(), colors: new Map(colors) };
}

/** The issue's original five by five picture: an empty column A and column C reading 1 then 3. */
const EXAMPLE = { rows: [[2], [1, 1], [2], [1], [2]], columns: [[], [1, 1], [1, 3], [1, 1], [1]] };

function states(report: { rows: readonly LineReport[]; columns: readonly LineReport[] } | null): {
  rows: LineState[];
  columns: LineState[];
} {
  if (report === null) throw new Error("expected run clues");
  return { rows: report.rows.map((line) => line.state), columns: report.columns.map((line) => line.state) };
}

// ----- An independent reading of a line, written without the module's dynamic programming -----

const MARK_KINDS: readonly LineMark[] = ["ink", "background", "blank", "hole"];

/** Every way to fill the blanks with ink (`#`) or background (`.`); holes read as `|`. */
function completions(line: readonly LineMark[]): string[] {
  let results = [""];
  for (const mark of line) {
    const options = mark === "ink" ? ["#"] : mark === "background" ? ["."] : mark === "hole" ? ["|"] : ["#", "."];
    results = results.flatMap((prefix) => options.map((option) => prefix + option));
  }
  return results;
}

/** The runs of a filled line: lengths of the stretches of `#` between anything else. */
function runsOfText(text: string): number[] {
  return text
    .split(/[.|]/u)
    .filter((part) => part.length > 0)
    .map((part) => part.length);
}

const sameList = (first: readonly number[], second: readonly number[]): boolean =>
  first.length === second.length && first.every((value, index) => value === second[index]);

// Enumerate once per line. Each completion contributes to exactly one clue's count.
function bruteForce(line: readonly LineMark[]) {
  const counts = new Map<string, number>();
  for (const text of completions(line)) {
    const key = runsOfText(text).join(",");
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  const blanksAsBackground = line.map((mark) => (mark === "ink" ? "#" : mark === "hole" ? "|" : ".")).join("");
  const satisfied = runsOfText(blanksAsBackground);
  return (clue: readonly number[]): { count: number; state: LineState } => {
    const count = counts.get(clue.join(",")) ?? 0;
    const state = sameList(satisfied, clue) ? "satisfied" : count === 0 ? "impossible" : "open";
    return { count, state };
  };
}

function allLines(length: number, kinds: readonly LineMark[]): LineMark[][] {
  let lines: LineMark[][] = [[]];
  for (let index = 0; index < length; index += 1) lines = lines.flatMap((line) => kinds.map((kind) => [...line, kind]));
  return lines;
}

/** Every clue a line of this length can produce, plus well-formed clues that never fit it. */
function cluesFor(length: number): number[][] {
  const seen = new Map<string, number[]>();
  for (let bits = 0; bits < 2 ** length; bits += 1) {
    let text = "";
    for (let index = 0; index < length; index += 1) text += bits & (1 << index) ? "#" : ".";
    const clue = runsOfText(text);
    seen.set(clue.join(","), clue);
  }
  const impossible = [[length + 1], Array.from({ length: Math.floor(length / 2) + 2 }, () => 1), [8, 8, 8, 8, 8, 8, 8, 8]];
  for (const clue of impossible) seen.set(clue.join(","), clue);
  return [...seen.values()];
}

describe("line feedback", () => {
  it("matches an independent count of completions for every line of up to six cells", () => {
    let checked = 0;
    for (let length = 0; length <= 6; length += 1) {
      const clues = cluesFor(length);
      for (const line of allLines(length, MARK_KINDS)) {
        const expectedFor = bruteForce(line);
        for (const clue of clues) {
          const expected = expectedFor(clue);
          const count = countLinePatterns(line, clue);
          const state = lineState(line, clue);
          if (count !== expected.count || state !== expected.state) {
            throw new Error(
              `${line.join(" ")} with clue [${clue.join(" ")}]: got ${count} ${state}, expected ${expected.count} ${expected.state}`,
            );
          }
          checked += 1;
        }
      }
    }
    expect(checked).toBeGreaterThan(100_000);
  });

  it("matches the independent count on every eight-cell line without marks or holes but blanks", () => {
    const clues = cluesFor(8);
    for (const line of allLines(8, ["blank", "hole"])) {
      const expectedFor = bruteForce(line);
      for (const clue of clues) {
        const expected = expectedFor(clue);
        expect(countLinePatterns(line, clue)).toBe(expected.count);
        expect(lineState(line, clue)).toBe(expected.state);
      }
    }
  });

  it("matches the independent count on a fixed sample of fully marked eight-cell lines", () => {
    // A small linear congruential generator keeps the sample the same on every run.
    let seed = 20_261_213;
    const next = (): number => {
      seed = (seed * 1_103_515_245 + 12_345) % 2 ** 31;
      return seed;
    };
    const clues = cluesFor(8);
    for (let sample = 0; sample < 2_000; sample += 1) {
      const line = Array.from({ length: 8 }, () => MARK_KINDS[next() % MARK_KINDS.length]!);
      const clue = clues[next() % clues.length]!;
      const expected = bruteForce(line)(clue);
      expect(countLinePatterns(line, clue), `${line.join(" ")} [${clue.join(" ")}]`).toBe(expected.count);
      expect(lineState(line, clue)).toBe(expected.state);
    }
  });

  it("reads runs with holes and background marks as breaks", () => {
    expect(readRuns(["ink", "ink", "hole", "ink", "blank", "ink", "background", "ink"])).toEqual([2, 1, 1, 1]);
    expect(readRuns([])).toEqual([]);
  });

  it("leaves a line without a clue unrestricted", () => {
    expect(lineState(["ink", "ink", "ink"], null)).toBe("unclued");
  });

  it("treats a clue with no runs as satisfied until a cell is inked", () => {
    expect(lineState(["blank", "blank"], [])).toBe("satisfied");
    expect(lineState(["blank", "ink"], [])).toBe("impossible");
    expect(lineState(["hole", "hole"], [])).toBe("satisfied");
    expect(lineState(["hole", "hole"], [1])).toBe("impossible");
  });

  it("lets a hole break a line into stretches that each hold whole runs", () => {
    const line: LineMark[] = ["blank", "blank", "hole", "blank", "blank"];
    expect(lineState(line, [3])).toBe("impossible");
    expect(lineState(line, [2, 2])).toBe("open");
    expect(countLinePatterns(line, [2, 2])).toBe(1);
    expect(lineState(["ink", "ink", "hole", "ink", "ink"], [2, 2])).toBe("satisfied");
    expect(lineState(["ink", "ink", "hole", "ink", "ink"], [5])).toBe("impossible");
  });
});

describe("run reports", () => {
  it("counts the 1,920 row candidates of the acceptance picture", () => {
    const product = EXAMPLE.rows.reduce((total, clue) => total * countLinePatterns(Array(5).fill("blank"), clue), 1);
    expect(product).toBe(1_920);
  });

  /** Counts boards whose rows match their clues and that satisfy every line with only their ink. */
  function countAnswers(columns: number[][]): number {
    const puzzle = runPuzzle({ width: 5, height: 5, rows: EXAMPLE.rows, columns });
    const rowFillings = EXAMPLE.rows.map((clue) =>
      completions(Array(5).fill("blank")).filter((text) => sameList(runsOfText(text), clue)),
    );
    let boards = 0;
    let answers = 0;
    const visit = (row: number, ink: number[]): void => {
      if (row === 5) {
        boards += 1;
        if (allRunsSatisfied(puzzle, marks(ink.map((id): [number, Color] => [id, "blue"])))) answers += 1;
        return;
      }
      for (const text of rowFillings[row]!) {
        const cells = [...text].flatMap((symbol, column) => (symbol === "#" ? [row * 5 + column] : []));
        visit(row + 1, [...ink, ...cells]);
      }
    };
    visit(0, []);
    expect(boards).toBe(1_920);
    return answers;
  }

  it("finds the answers the issue lists for each version of column C", () => {
    const withColumnC = (clue: number[]): number[][] => EXAMPLE.columns.map((line, index) => (index === 2 ? clue : line));
    expect(countAnswers(withColumnC([1, 3]))).toBe(1);
    expect(countAnswers(withColumnC([3, 1]))).toBe(2);
    expect(countAnswers(withColumnC([2, 2]))).toBe(0);
  });

  it("flags column A at once when A1 takes ink, while row 1 can still be completed", () => {
    const puzzle = runPuzzle({ width: 5, height: 5, ...EXAMPLE });
    const before = emptyAttempt();
    const inked = applyRunStroke(puzzle, before, { cells: [0], tool: "ink" });
    const after = states(runReport(puzzle, runColors(puzzle, inked.colors)));
    expect(after.columns[0]).toBe("impossible");
    expect(after.rows[0]).toBe("open");
    // Undoing the mark restores the earlier marks, and with them the earlier feedback.
    const undone = states(runReport(puzzle, runColors(puzzle, before.colors)));
    expect(undone.columns[0]).toBe("satisfied");
    expect(undone.rows[0]).toBe("open");
    expect(undone.columns.slice(1)).toEqual(["open", "open", "open", "open"]);
  });

  it("solves the acceptance picture with just the foreground marks", () => {
    const puzzle = runPuzzle({ width: 5, height: 5, ...EXAMPLE });
    // Column C can only be C1 then C3 to C5, which leaves one way for every other line:
    // C1 D1, B2 E2, C3 D3, C4, and B5 C5.
    const solution = [[2, 3], [1, 4], [2, 3], [2], [1, 2]];
    const ink = solution.flatMap((columns, row) => columns.map((column): [number, Color] => [row * 5 + column, "blue"]));
    expect(states(runReport(puzzle, runColors(puzzle, new Map(ink))))).toEqual({
      rows: Array(5).fill("satisfied"),
      columns: Array(5).fill("satisfied"),
    });
    expect(allRunsSatisfied(puzzle, marks(ink))).toBe(true);
    // Background marks change nothing; a missing run is never filled in.
    expect(allRunsSatisfied(puzzle, marks([...ink, [0, "yellow"], [24, "yellow"]]))).toBe(true);
    expect(allRunsSatisfied(puzzle, marks(ink.slice(1)))).toBe(false);
  });

  it("uses fixed colors as marks and lets them contradict a clue", () => {
    const puzzle = runPuzzle({ width: 3, height: 1, rows: [[]], columns: [null, null, null], colors: [[1, "blue"]] });
    expect(states(runReport(puzzle, runColors(puzzle))).rows).toEqual(["impossible"]);
    const background = runPuzzle({ width: 3, height: 1, rows: [[3]], columns: [null, null, null], colors: [[1, "yellow"]] });
    expect(states(runReport(background, runColors(background))).rows).toEqual(["impossible"]);
  });

  it("judges each line from its own marks, whatever the relations between cells say", () => {
    const puzzle = runPuzzle({
      width: 2,
      height: 1,
      rows: [[1]],
      columns: [[1], [1]],
      relations: [[0, 1, "same"]],
    });
    // Both columns need ink, so the row cannot hold one run of 1, but each line alone can still work.
    expect(states(runReport(puzzle, runColors(puzzle)))).toEqual({ rows: ["open"], columns: ["open", "open"] });
  });

  it("reads either color as ink", () => {
    const puzzle = runPuzzle({ width: 2, height: 1, rows: [[1]], columns: [[1], []], ink: "yellow" });
    const attempt = applyRunStroke(puzzle, emptyAttempt(), { cells: [0], tool: "ink" });
    expect(attempt.colors.get(0)).toBe("yellow");
    expect(states(runReport(puzzle, runColors(puzzle, attempt.colors)))).toEqual({
      rows: ["satisfied"],
      columns: ["satisfied", "satisfied"],
    });
    const blue = applyRunStroke(puzzle, attempt, { cells: [0], tool: "background" });
    expect(blue.colors.get(0)).toBe("blue");
    expect(states(runReport(puzzle, runColors(puzzle, blue.colors))).columns[0]).toBe("impossible");
    expect(toolForColor({ ink: "yellow" }, "yellow")).toBe("ink");
    expect(toolForColor({ ink: "yellow" }, "blue")).toBe("background");
    expect(toolForColor({ ink: "blue" }, "blue")).toBe("ink");
  });

  it("reports lines without a clue and counts their blanks", () => {
    const puzzle = runPuzzle({ width: 2, height: 2, rows: [null, [2]], columns: [[1], null], holes: [1] });
    const report = runReport(puzzle, runColors(puzzle, new Map([[1, "blue"]])))!;
    expect(report.rows.map((line) => [line.state, line.blanks])).toEqual([
      ["unclued", 1],
      ["open", 2],
    ]);
    expect(report.columns.map((line) => line.state)).toEqual(["open", "unclued"]);
    expect(describeLine(report.rows[0]!, "play")).toBe("Row 1 has no clue");
    expect(describeLine(report.rows[1]!, "play")).toBe("Row 2 clue 2, still open");
  });

  it("describes satisfied lines with and without blanks", () => {
    const puzzle = runPuzzle({ width: 2, height: 1, rows: [[1]], columns: [[], [1]] });
    const report = runReport(puzzle, runColors(puzzle, new Map([[1, "blue"]])))!;
    expect(describeLine(report.rows[0]!, "play")).toBe("Row 1 clue 1, satisfied if the blanks are background");
    expect(describeLine(report.columns[0]!, "design")).toBe("Column A clue 0, no ink, satisfied");
    const full = runReport(puzzle, runColors(puzzle, new Map<number, Color>([[0, "yellow"], [1, "blue"]])))!;
    expect(describeLine(full.rows[0]!, "play")).toBe("Row 1 clue 1, satisfied");
  });

  it("has no report without run clues or without colors to judge", () => {
    const plain: Puzzle = { ...runPuzzle({ width: 1, height: 1, rows: [null], columns: [null] }), rules: { alternate: false, regionSize: null, regionShape: null, runs: null } };
    expect(runReport(plain, new Map())).toBeNull();
  });
});

describe("run strokes", () => {
  const puzzle = runPuzzle({
    width: 3,
    height: 2,
    rows: [[1], [2]],
    columns: [null, null, null],
    holes: [2],
    colors: [[3, "yellow"]],
  });

  it("writes ink and background and erases them", () => {
    const inked = applyRunStroke(puzzle, emptyAttempt(), { cells: [0, 1], tool: "ink" });
    expect([...inked.colors]).toEqual([
      [0, "blue"],
      [1, "blue"],
    ]);
    const background = applyRunStroke(puzzle, inked, { cells: [1], tool: "background" });
    expect(background.colors.get(1)).toBe("yellow");
    const erased = applyRunStroke(puzzle, background, { cells: [0, 1, 4], tool: "erase" });
    expect(erased.colors.size).toBe(0);
  });

  it("skips holes and fixed colors and keeps the attempt when nothing changes", () => {
    const start = marks([[0, "blue"]]);
    expect(applyRunStroke(puzzle, start, { cells: [2, 3], tool: "ink" })).toBe(start);
    expect(applyRunStroke(puzzle, start, { cells: [0], tool: "ink" })).toBe(start);
    expect(applyRunStroke(puzzle, start, { cells: [1, 4], tool: "erase" })).toBe(start);
    expect(applyRunStroke(puzzle, start, { cells: [], tool: "background" })).toBe(start);
    const mixed = applyRunStroke(puzzle, start, { cells: [2, 3, 4, 4], tool: "ink" });
    expect([...mixed.colors].sort((x, y) => x[0] - y[0])).toEqual([
      [0, "blue"],
      [4, "blue"],
    ]);
    expect(mixed.borders).toBe(start.borders);
    expect(mixed.paint).toBe(start.paint);
  });

  it("narrows a stroke to the cells it changes", () => {
    const start = marks([[0, "blue"]]);
    expect(effectiveRunStroke(puzzle, start, { cells: [0, 1, 2, 3, 1], tool: "ink" })).toEqual({ cells: [1], tool: "ink" });
    expect(effectiveRunStroke(puzzle, start, { cells: [0], tool: "ink" })).toBeNull();
  });

  it("leaves puzzles without run clues alone", () => {
    const plain: Puzzle = { ...puzzle, rules: { ...puzzle.rules, runs: null } };
    const start = emptyAttempt();
    expect(applyRunStroke(plain, start, { cells: [0], tool: "ink" })).toBe(start);
  });

  it("keeps borders when playing colors and borders together", () => {
    const both = runPuzzle({ width: 2, height: 1, rows: [[1]], columns: [null, null], answerMode: "both" });
    const start: Attempt = { ...emptyAttempt(), borders: new Set(["0-1"]) };
    const after = applyRunStroke(both, start, { cells: [0], tool: "ink" });
    expect(after.borders).toBe(start.borders);
    expect(after.colors.get(0)).toBe("blue");
  });
});

describe("allRunsSatisfied", () => {
  it("accepts ink alone once every line is clued and matches", () => {
    const puzzle = runPuzzle({ width: 2, height: 2, rows: [[1], []], columns: [[1], []] });
    expect(allRunsSatisfied(puzzle, emptyAttempt())).toBe(false);
    expect(allRunsSatisfied(puzzle, marks([[0, "blue"]]))).toBe(true);
    expect(allRunsSatisfied(puzzle, marks([[0, "blue"], [3, "blue"]]))).toBe(false);
  });

  it("needs a clue on every row and column", () => {
    const puzzle = runPuzzle({ width: 2, height: 1, rows: [[1]], columns: [[1], null] });
    expect(allRunsSatisfied(puzzle, marks([[0, "blue"]]))).toBe(false);
  });

  it("counts fixed colors and skips holes", () => {
    const puzzle = runPuzzle({ width: 3, height: 1, rows: [[1, 1]], columns: [[1], [], [1]], holes: [1], colors: [[0, "blue"]] });
    expect(allRunsSatisfied(puzzle, emptyAttempt())).toBe(false);
    expect(allRunsSatisfied(puzzle, marks([[2, "blue"]]))).toBe(true);
    // A mark left on a hole by an older attempt never counts.
    expect(allRunsSatisfied(puzzle, marks([[1, "blue"], [2, "blue"]]))).toBe(true);
  });

  it("is false without run clues", () => {
    const puzzle = runPuzzle({ width: 1, height: 1, rows: [[1]], columns: [[1]] });
    const plain: Puzzle = { ...puzzle, rules: { ...puzzle.rules, runs: null } };
    expect(allRunsSatisfied(plain, marks([[0, "blue"]]))).toBe(false);
  });
});
