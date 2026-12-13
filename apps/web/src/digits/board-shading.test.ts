import { describe, expect, it } from "vitest";
import type { DigitShading } from "../engine";
import { cellViews, type DigitBoardShape } from "./board";
import {
  cellShades,
  clueFits,
  marginDepth,
  marginKey,
  runState,
  runViews,
  type CellShade,
} from "./board-shading";
import { readShadedRuns, shadeLineCells } from "./shading";

// The issue's Even picture: a 4×4 Sudoku whose cells holding 2 or 4 are shaded.
const EVEN: DigitShading = { rows: [null, null, [1, 1], [2]], columns: [null, null, null, [2]], digits: [2, 4] };
const GIVENS: [number, number][] = [[0, 1], [2, 4], [6, 1]];
const ANSWER = [1, 2, 4, 3, 4, 3, 1, 2, 2, 1, 3, 4, 3, 4, 2, 1];
const answerMap = new Map(ANSWER.map((digit, id) => [id, digit] as const));

/** Reads a line of marks from `#` shaded, `.` clear and `?` undecided. */
const line = (text: string): CellShade[] =>
  [...text].map((char) => (char === "#" ? "shaded" : char === "." ? "clear" : "undecided"));

/** Independent reference: try every binary completion of the line and compare its runs. */
function enumerateFits(marks: readonly CellShade[], clue: readonly number[]): boolean {
  const open = marks.flatMap((mark, index) => (mark === "undecided" ? [index] : []));
  for (let bits = 0; bits < 1 << open.length; bits += 1) {
    const filled = [...marks];
    open.forEach((index, bit) => (filled[index] = bits & (1 << bit) ? "shaded" : "clear"));
    const runs = readShadedRuns(filled.map((mark) => mark === "shaded"));
    if (runs.length === clue.length && runs.every((length, index) => length === clue[index])) return true;
  }
  return false;
}

/** Every clue of 0 to `size` runs from 1 to `size`, including ones too long to fit. */
function allClues(size: number): number[][] {
  const result: number[][] = [[]];
  const grow = (prefix: number[]): void => {
    if (prefix.length === size) return;
    for (let length = 1; length <= size; length += 1) {
      const next = [...prefix, length];
      result.push(next);
      grow(next);
    }
  };
  grow([]);
  return result;
}

describe("line feasibility", () => {
  it("agrees with enumerating every completion on all 4-cell lines and clues", () => {
    const marks: CellShade[] = ["shaded", "clear", "undecided"];
    const clues = allClues(4);
    let checked = 0;
    for (let code = 0; code < 3 ** 4; code += 1) {
      const pattern = Array.from({ length: 4 }, (_, index) => marks[Math.floor(code / 3 ** index) % 3]!);
      for (const clue of clues) {
        expect(clueFits(pattern, clue), `${pattern.join(",")} / ${clue.join(" ")}`).toBe(enumerateFits(pattern, clue));
        checked += 1;
      }
    }
    expect(checked).toBe(81 * clues.length);
  });

  it("agrees with enumeration on sampled 9-cell lines", () => {
    let seed = 7;
    const random = (limit: number): number => {
      seed = (seed * 1103515245 + 12345) % 2 ** 31;
      return seed % limit;
    };
    const marks: CellShade[] = ["shaded", "clear", "undecided", "undecided"];
    for (let round = 0; round < 3000; round += 1) {
      const pattern = Array.from({ length: 9 }, () => marks[random(4)]!);
      const clue = Array.from({ length: random(6) }, () => 1 + random(random(3) === 0 ? 9 : 4));
      expect(clueFits(pattern, clue), `${pattern.join(",")} / ${clue.join(" ")}`).toBe(enumerateFits(pattern, clue));
    }
  });

  it("names the four line states", () => {
    expect(runState(line("????"), null)).toBe("unclued");
    expect(runState(line("????"), [1, 1])).toBe("open");
    expect(runState(line("????"), [])).toBe("open");
    expect(runState(line("????"), [3, 1])).toBe("impossible");
    expect(runState(line("????"), [5])).toBe("impossible");
    expect(runState(line("#.#."), [1, 1])).toBe("satisfied");
    expect(runState(line("#.#?"), [1, 1])).toBe("open");
    expect(runState(line("##.."), [1, 1])).toBe("impossible");
    expect(runState(line("...."), [])).toBe("satisfied");
    expect(runState(line("..#."), [])).toBe("impossible");
  });
});

describe("cell shading", () => {
  it("follows linked digits, givens included, and leaves empty cells undecided", () => {
    const values = new Map<number, number>(GIVENS);
    values.set(1, 2);
    const shades = cellShades(EVEN, 4, values, new Map([[3, true]]));
    expect(shades.slice(0, 4)).toEqual(["clear", "shaded", "shaded", "undecided"]);
    expect(shades[6]).toBe("clear");
    expect(shades.filter((shade) => shade === "undecided")).toHaveLength(12);
  });

  it("reads independent marks, with absent cells undecided", () => {
    const independent: DigitShading = { ...EVEN, digits: null };
    const shades = cellShades(independent, 4, answerMap, new Map([[0, true], [1, false]]));
    expect(shades.slice(0, 3)).toEqual(["shaded", "clear", "undecided"]);
    expect(cellShades(independent, 4, answerMap, undefined).every((shade) => shade === "undecided")).toBe(true);
  });

  it("adds shading to the cell's name only once it is decided", () => {
    const shape: DigitBoardShape = { title: "Even picture", width: 4, height: 4, givens: GIVENS, rules: { boxes: { width: 2, height: 2 } } };
    const shades = cellShades(EVEN, 4, new Map(GIVENS), undefined);
    const views = cellViews(shape, { entries: new Map(), notes: new Map(), selected: -1, conflicts: new Set(), mode: "play", shades });
    expect(views[0]!.label).toBe("Cell A1: 1, given, clear");
    expect(views[2]!.label).toBe("Cell C1: 4, given, shaded");
    expect(views[1]!.label).toBe("Cell B1: empty");
    expect(views[1]!.shade).toBe("undecided");
    const plain = cellViews(shape, { entries: new Map(), notes: new Map(), selected: -1, conflicts: new Set(), mode: "play" });
    expect(plain[2]!.label).toBe("Cell C1: 4, given");
    expect(plain[2]!.shade).toBeNull();
  });
});

describe("margins", () => {
  it("satisfies every clued line of the example's unique answer", () => {
    const shades = cellShades(EVEN, 4, answerMap, undefined);
    const { rows, columns } = runViews(EVEN, 4, shades, -1, "view");
    expect(rows.map((run) => run.state)).toEqual(["unclued", "unclued", "satisfied", "satisfied"]);
    expect(columns.map((run) => run.state)).toEqual(["unclued", "unclued", "unclued", "satisfied"]);
    expect(rows[2]!.label).toBe("Row 3 clue 1 1, satisfied");
    expect(columns[0]!.label).toBe("Column A has no clue");
  });

  it("shows open lines from the givens alone and marks lines through the selection", () => {
    const shades = cellShades(EVEN, 4, new Map(GIVENS), undefined);
    const { rows, columns } = runViews(EVEN, 4, shades, 15, "design");
    expect(rows[3]).toMatchObject({ numbers: ["2"], state: "open", active: true, label: "Edit: Row 4 clue 2, open" });
    expect(columns[3]).toMatchObject({ state: "open", active: true });
    expect(rows[2]!.active).toBe(false);
    expect(runViews(EVEN, 4, shades, 15, "view").rows[3]!.active).toBe(false);
  });

  it("calls a clue impossible when it cannot fit its line", () => {
    const tooLong: DigitShading = { ...EVEN, columns: [null, null, null, [3, 1]] };
    const shades = cellShades(tooLong, 4, new Map(GIVENS), undefined);
    expect(runViews(tooLong, 4, shades, -1, "play").columns[3]).toMatchObject({ state: "impossible", label: "Column D clue 3 1, impossible so far" });
  });

  it("prints 0 for an explicitly unshaded line and sizes both margins by the longest clue", () => {
    const blank: DigitShading = { rows: [[], null, null, null], columns: [null, null, null, null], digits: null };
    expect(runViews(blank, 4, cellShades(blank, 4, new Map(), undefined), -1, "play").rows[0]).toMatchObject({
      numbers: ["0"],
      label: "Row 1 clue 0, no shaded cells, still open",
    });
    expect(marginDepth(blank)).toBe(1);
    expect(marginDepth(EVEN)).toBe(2);
    expect(marginDepth({ ...EVEN, columns: [[1, 1, 1, 1, 1], null, null, null] })).toBe(5);
  });

  it("walks the margin with arrow keys along its own axis", () => {
    expect(marginKey("ArrowDown", "row", 1, 4)).toBe(2);
    expect(marginKey("ArrowRight", "row", 1, 4)).toBeNull();
    expect(marginKey("ArrowLeft", "column", 0, 4)).toBe(0);
    expect(marginKey("End", "column", 0, 9)).toBe(8);
    expect(marginKey("Home", "row", 5, 9)).toBe(0);
  });

  it("numbers line cells in reading order", () => {
    expect(shadeLineCells(4, "row", 2)).toEqual([8, 9, 10, 11]);
    expect(shadeLineCells(4, "column", 3)).toEqual([3, 7, 11, 15]);
  });
});
