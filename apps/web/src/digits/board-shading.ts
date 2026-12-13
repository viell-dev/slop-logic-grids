// How the digit board shows shading run clues (version 13): which cells are shaded, how each row
// and column clue stands against them, and how the margins read aloud. Nothing here solves or
// checks an answer; the engine does that. A line's state only judges the shading already known
// along that line, so it never claims more than the marks show.
import type { DigitShading, RunLine } from "../engine";
import { lineName, shadeCount, shadeLineCells, type ShadeAxis } from "./shading";

/** One cell's shading as shown: decided either way, or not yet known. */
export type CellShade = "shaded" | "clear" | "undecided";

/** How a clue stands against the shading known along its line. */
export type RunState = "unclued" | "open" | "impossible" | "satisfied";

export type ShadeBoardMode = "design" | "play" | "view";

/**
 * Every cell's shading in row-major order. With a set of shaded digits, a cell with a digit is
 * shaded exactly when that digit is in the set, and an empty cell is undecided. Independent shading
 * comes from the player's marks: true is shaded, false is clear, and an absent cell is undecided.
 */
export function cellShades(
  shading: DigitShading,
  size: number,
  values: ReadonlyMap<number, number>,
  marks: ReadonlyMap<number, boolean> | undefined,
): CellShade[] {
  const digits = shading.digits === null ? null : new Set(shading.digits);
  return Array.from({ length: size * size }, (_, id): CellShade => {
    if (digits !== null) {
      const value = values.get(id);
      return value === undefined ? "undecided" : digits.has(value) ? "shaded" : "clear";
    }
    const mark = marks?.get(id);
    return mark === undefined ? "undecided" : mark ? "shaded" : "clear";
  });
}

/**
 * Whether the undecided cells of a line can be decided so that its runs equal the clue, keeping
 * every decided cell. `fit[i][j]` says whether cells i.. can hold runs j.. when cell i may start a
 * run: either cell i stays clear, or run j starts there, covers no clear cell, and is followed by a
 * cell that is not shaded.
 */
export function clueFits(marks: readonly CellShade[], clue: readonly number[]): boolean {
  const size = marks.length;
  const fit = Array.from({ length: size + 2 }, () => new Array<boolean>(clue.length + 1).fill(false));
  fit[size]![clue.length] = true;
  fit[size + 1]![clue.length] = true;
  const clear = [0];
  for (const mark of marks) clear.push(clear.at(-1)! + (mark === "clear" ? 1 : 0));
  for (let i = size - 1; i >= 0; i -= 1) {
    for (let j = clue.length; j >= 0; j -= 1) {
      let possible = marks[i] !== "shaded" && fit[i + 1]![j]!;
      const length = clue[j];
      if (!possible && length !== undefined) {
        const end = i + length;
        possible = end <= size && clear[end]! - clear[i]! === 0 && marks[end] !== "shaded" && fit[end + 1]![j + 1]!;
      }
      fit[i]![j] = possible;
    }
  }
  return fit[0]![0]!;
}

/**
 * A clue is satisfied once every cell of its line is decided and the runs match, impossible when
 * no way of deciding the rest can match, and open otherwise. Undecided cells never count as clear,
 * so an empty row clued 0 stays open until its cells are known.
 */
export function runState(marks: readonly CellShade[], clue: RunLine): RunState {
  if (clue === null) return "unclued";
  if (!clueFits(marks, clue)) return "impossible";
  return marks.every((mark) => mark !== "undecided") ? "satisfied" : "open";
}

/** One row or column clue as the margin shows it. */
export interface RunView {
  readonly axis: ShadeAxis;
  readonly index: number;
  /** `Row 1` or `Column A`. */
  readonly name: string;
  readonly clue: RunLine;
  /** What the margin prints: the runs, `0` for a line with no shading, or nothing without a clue. */
  readonly numbers: readonly string[];
  readonly state: RunState;
  /** The line passes through the selected cell. */
  readonly active: boolean;
  readonly label: string;
}

function clueWords(clue: RunLine): string {
  if (clue === null) return "no clue";
  return clue.length === 0 ? "0, no shaded cells" : clue.join(" ");
}

function stateWords(state: RunState, mode: ShadeBoardMode): string {
  switch (state) {
    case "unclued":
      return "";
    case "open":
      return mode === "play" ? "still open" : "open";
    case "impossible":
      return mode === "play" ? "impossible so far" : "impossible";
    case "satisfied":
      return "satisfied";
  }
}

/** A clue and its state in one phrase, e.g. `Row 3 clue 1 1, open` or `Column B has no clue`. */
export function runLabel(name: string, clue: RunLine, state: RunState, mode: ShadeBoardMode): string {
  const text = clue === null ? `${name} has no clue` : `${name} clue ${clueWords(clue)}, ${stateWords(state, mode)}`;
  return mode === "design" ? `Edit: ${text}` : text;
}

/** Every row clue, top to bottom, and every column clue, left to right. */
export function runViews(
  shading: DigitShading,
  size: number,
  shades: readonly CellShade[],
  selected: number,
  mode: ShadeBoardMode,
): { rows: RunView[]; columns: RunView[] } {
  const hasSelection = mode !== "view" && Number.isInteger(selected) && selected >= 0 && selected < size * size;
  const view = (axis: ShadeAxis, index: number): RunView => {
    const clue = (axis === "row" ? shading.rows : shading.columns)[index] ?? null;
    const marks = shadeLineCells(size, axis, index).map((id) => shades[id] ?? "undecided");
    const count = shading.digits?.length;
    const mismatched = clue !== null && count !== undefined && shadeCount(clue) !== count;
    const state = mismatched ? "impossible" : runState(marks, clue);
    const name = lineName(axis, index);
    const numbers = clue === null ? [] : clue.length === 0 ? ["0"] : clue.map(String);
    const active = hasSelection && (axis === "row" ? Math.floor(selected / size) === index : selected % size === index);
    return { axis, index, name, clue, numbers, state, active, label: runLabel(name, clue, state, mode) };
  };
  return {
    rows: Array.from({ length: size }, (_, index) => view("row", index)),
    columns: Array.from({ length: size }, (_, index) => view("column", index)),
  };
}

/** How many numbers the widest clue prints, at least one, so both margins can share one depth. */
export function marginDepth(shading: DigitShading): number {
  let depth = 1;
  for (const clue of [...shading.rows, ...shading.columns]) if (clue !== null) depth = Math.max(depth, clue.length);
  return depth;
}

/** Each clue number takes half a cell, plus a quarter cell of spacing beside the board. */
export function clueMarginSpan(shading: DigitShading | null): number {
  return shading === null ? 0 : marginDepth(shading) * 0.5 + 0.25;
}

/** The margin item to focus after a navigation key, or null to leave the key alone. */
export function marginKey(key: string, axis: ShadeAxis, index: number, size: number): number | null {
  const back = axis === "row" ? "ArrowUp" : "ArrowLeft";
  const forward = axis === "row" ? "ArrowDown" : "ArrowRight";
  if (key === back) return Math.max(0, index - 1);
  if (key === forward) return Math.min(size - 1, index + 1);
  if (key === "Home") return 0;
  if (key === "End") return size - 1;
  return null;
}

/** The words a cell's accessible name gains for its shading; nothing while it is undecided. */
export function shadeWords(shade: CellShade | null): string | null {
  return shade === "shaded" ? "shaded" : shade === "clear" ? "clear" : null;
}
