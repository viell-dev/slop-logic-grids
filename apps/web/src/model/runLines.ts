import { runsOf, type Color, type Puzzle, type RunLine, type Runs } from "../engine";
import type { Attempt } from "./answers";
import { activeCellIds, columnName, holeSet } from "./geometry";
import { answerModeOf, asksColors, colorClueMap } from "./puzzle";

// Run play and line feedback. While a puzzle has run clues, the two stored colors take the roles of
// ink and background. Each row and column is judged on its own, from the marks along it alone: the
// feedback is local and never claims that the puzzle as a whole is solved.

/** What a stroke puts on the cells it covers: ink, background, or nothing. */
export type RunTool = "ink" | "background" | "erase";
export type RunAxis = "row" | "column";

/** One gesture, tap, or key on run cells: the cells it covered and the tool it applies to them. */
export interface RunStroke {
  readonly cells: readonly number[];
  readonly tool: RunTool;
}

/**
 * How one line stands: `unclued` lines are unrestricted; `impossible` lines cannot match their clue
 * whatever the blanks become; `satisfied` lines match it once every blank is read as background;
 * `open` lines can still go either way.
 */
export type LineState = "open" | "impossible" | "satisfied" | "unclued";

/** A cell of a line as the feedback reads it. A hole breaks runs and never holds ink. */
export type LineMark = "ink" | "background" | "blank" | "hole";

/** The background color for runs with this ink. */
export function backgroundOf(runs: Pick<Runs, "ink">): Color {
  return runs.ink === "blue" ? "yellow" : "blue";
}

/** The stored color a tool writes, or `null` for the eraser. */
export function toolColor(runs: Pick<Runs, "ink">, tool: RunTool): Color | null {
  if (tool === "erase") return null;
  return tool === "ink" ? runs.ink : backgroundOf(runs);
}

/** The tool that writes a stored color, so B and Y keep naming the underlying colors. */
export function toolForColor(runs: Pick<Runs, "ink">, color: Color): RunTool {
  return color === runs.ink ? "ink" : "background";
}

/** The clue of one row or column, `null` when the line has none or does not exist. */
export function runClue(runs: Runs, axis: RunAxis, index: number): RunLine {
  return (axis === "row" ? runs.rows : runs.columns)[index] ?? null;
}

/** Every cell of a row or column in reading order, holes included. */
export function runLineCells(puzzle: Pick<Puzzle, "width" | "height">, axis: RunAxis, index: number): number[] {
  const { width, height } = puzzle;
  return axis === "row"
    ? Array.from({ length: width }, (_, column) => index * width + column)
    : Array.from({ length: height }, (_, row) => row * width + index);
}

/** The lengths of the stretches of ink along a line, reading blanks as background. */
export function readRuns(marks: readonly LineMark[]): number[] {
  const runs: number[] = [];
  let length = 0;
  for (const mark of marks) {
    if (mark === "ink") {
      length += 1;
      continue;
    }
    if (length > 0) runs.push(length);
    length = 0;
  }
  if (length > 0) runs.push(length);
  return runs;
}

function sameRuns(first: readonly number[], second: readonly number[]): boolean {
  return first.length === second.length && first.every((length, index) => length === second[index]);
}

/**
 * How many ways the blanks along a line can be filled so that its runs equal the clue. Ink and
 * background marks stay as they are; holes count as background that can never hold ink. Each
 * position either takes background or starts the next run, which must fit before a hole or a
 * background mark and be followed by a cell that is not ink.
 */
export function countLinePatterns(marks: readonly LineMark[], clue: readonly number[]): number {
  const size = marks.length;
  // ways[i][j]: fillings of cells i.. that place runs j.., with cell i free to start a run.
  const ways = Array.from({ length: size + 2 }, () => new Array<number>(clue.length + 1).fill(0));
  for (let j = 0; j <= clue.length; j += 1) {
    ways[size]![j] = j === clue.length ? 1 : 0;
    ways[size + 1]![j] = ways[size]![j]!;
  }
  // Prefix counts of cells that cannot hold ink, so a run's span is checked in constant time.
  const blocked = [0];
  for (const mark of marks) blocked.push(blocked.at(-1)! + (mark === "background" || mark === "hole" ? 1 : 0));
  for (let i = size - 1; i >= 0; i -= 1) {
    for (let j = clue.length; j >= 0; j -= 1) {
      let total = marks[i] === "ink" ? 0 : ways[i + 1]![j]!;
      const length = clue[j];
      if (length !== undefined) {
        const end = i + length;
        const fits = end <= size && blocked[end]! - blocked[i]! === 0 && marks[end] !== "ink";
        if (fits) total += ways[end + 1]![j + 1]!;
      }
      ways[i]![j] = total;
    }
  }
  return ways[0]![0]!;
}

/** Judges one line from its marks alone. */
export function lineState(marks: readonly LineMark[], clue: RunLine): LineState {
  if (clue === null) return "unclued";
  if (sameRuns(readRuns(marks), clue)) return "satisfied";
  return countLinePatterns(marks, clue) === 0 ? "impossible" : "open";
}

/** Every active cell's color: the fixed colors, then the given marks or answer colors. */
export function runColors(puzzle: Puzzle, marks?: ReadonlyMap<number, Color>): Map<number, Color> {
  const colors = new Map<number, Color>();
  const holes = holeSet(puzzle);
  for (const [id, color] of marks ?? []) if (!holes.has(id)) colors.set(id, color);
  for (const [id, color] of colorClueMap(puzzle)) colors.set(id, color);
  return colors;
}

/** One row or column with its clue and how it stands. */
export interface LineReport {
  readonly axis: RunAxis;
  readonly index: number;
  /** The line's name as players read it: `Row 1` or `Column A`. */
  readonly name: string;
  readonly clue: RunLine;
  readonly state: LineState;
  /** Active cells along the line that hold neither ink nor background. */
  readonly blanks: number;
}

export interface RunReport {
  readonly runs: Runs;
  readonly rows: readonly LineReport[];
  readonly columns: readonly LineReport[];
}

function lineMarks(
  puzzle: Puzzle,
  runs: Runs,
  colors: ReadonlyMap<number, Color>,
  holes: ReadonlySet<number>,
  axis: RunAxis,
  index: number,
): LineMark[] {
  return runLineCells(puzzle, axis, index).map((id): LineMark => {
    if (holes.has(id)) return "hole";
    const color = colors.get(id);
    if (color === undefined) return "blank";
    return color === runs.ink ? "ink" : "background";
  });
}

/**
 * Judges every row and column of a puzzle with run clues from a complete map of cell colors, such
 * as {@link runColors} builds. Returns `null` when the puzzle has no run clues or no colors to judge.
 */
export function runReport(puzzle: Puzzle, colors: ReadonlyMap<number, Color>): RunReport | null {
  const runs = runsOf(puzzle);
  if (runs === null || !asksColors(answerModeOf(puzzle))) return null;
  const holes = holeSet(puzzle);
  const report = (axis: RunAxis, index: number): LineReport => {
    const marks = lineMarks(puzzle, runs, colors, holes, axis, index);
    const clue = runClue(runs, axis, index);
    return {
      axis,
      index,
      name: axis === "row" ? `Row ${index + 1}` : `Column ${columnName(index)}`,
      clue,
      state: lineState(marks, clue),
      blanks: marks.filter((mark) => mark === "blank").length,
    };
  };
  return {
    runs,
    rows: Array.from({ length: puzzle.height }, (_, index) => report("row", index)),
    columns: Array.from({ length: puzzle.width }, (_, index) => report("column", index)),
  };
}

/** How a clue reads aloud and in labels: `2 1`, `0, no ink`, or `no clue`. */
export function clueText(clue: RunLine): string {
  if (clue === null) return "no clue";
  return clue.length === 0 ? "0, no ink" : clue.join(" ");
}

/** How a line's state reads, worded for authors, players, or a finished answer. */
export function stateText(line: Pick<LineReport, "state" | "blanks">, mode: "design" | "play" | "view"): string {
  switch (line.state) {
    case "unclued":
      return "no clue";
    case "impossible":
      return mode === "play" ? "impossible so far" : "impossible";
    case "satisfied":
      return mode === "play" && line.blanks > 0 ? "satisfied if the blanks are background" : "satisfied";
    case "open":
      return mode === "play" ? "still open" : "open";
  }
}

/** A line's clue and state in one phrase, e.g. `Row 1 clue 2 1, still open` or `Column B has no clue`. */
export function describeLine(line: LineReport, mode: "design" | "play" | "view"): string {
  if (line.clue === null) return `${line.name} has no clue`;
  return `${line.name} clue ${clueText(line.clue)}, ${stateText(line, mode)}`;
}

/**
 * Narrows a stroke to the cells it changes, or `null` when it changes nothing. Holes, fixed colors,
 * and cells that already hold the tool's value are left out.
 */
export function effectiveRunStroke(puzzle: Puzzle, attempt: Attempt, stroke: RunStroke): RunStroke | null {
  const runs = runsOf(puzzle);
  if (runs === null || !asksColors(answerModeOf(puzzle))) return null;
  const value = toolColor(runs, stroke.tool);
  const active = new Set(activeCellIds(puzzle));
  const givens = colorClueMap(puzzle);
  const cells = [...new Set(stroke.cells)].filter(
    (id) => active.has(id) && !givens.has(id) && (attempt.colors.get(id) ?? null) !== value,
  );
  return cells.length === 0 ? null : { cells, tool: stroke.tool };
}

/**
 * Applies one stroke as one edit: ink and background write the matching stored color, and the
 * eraser removes it. Holes and fixed colors are skipped. Returns the same attempt when nothing
 * changes, including on a puzzle without run clues, so the caller can leave it out of undo history.
 */
export function applyRunStroke(puzzle: Puzzle, attempt: Attempt, stroke: RunStroke): Attempt {
  const effective = effectiveRunStroke(puzzle, attempt, stroke);
  const runs = runsOf(puzzle);
  if (effective === null || runs === null) return attempt;
  const value = toolColor(runs, stroke.tool);
  const colors = new Map(attempt.colors);
  for (const id of effective.cells) {
    if (value === null) colors.delete(id);
    else colors.set(id, value);
  }
  return { colors, borders: attempt.borders, paint: attempt.paint };
}

/**
 * Whether every row and column has a clue and the marks satisfy each one with the blanks read as
 * background. Only then does reading the blanks as background give one concrete answer to check; a
 * line without a clue leaves its blanks undecided. This says nothing about other rules.
 */
export function allRunsSatisfied(puzzle: Puzzle, attempt: Attempt): boolean {
  const report = runReport(puzzle, runColors(puzzle, attempt.colors));
  if (report === null) return false;
  const { runs, rows, columns } = report;
  if (runs.rows.length !== puzzle.height || runs.columns.length !== puzzle.width) return false;
  return [...rows, ...columns].every((line) => line.clue !== null && line.state === "satisfied");
}
