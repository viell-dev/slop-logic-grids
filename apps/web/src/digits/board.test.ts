import { describe, expect, it } from "vitest";
import { boardLabel, boxLines, cellLines, cellViews, keyAction, noteColumns, peers, type DigitBoardShape, type DigitBoardState } from "./board";

const classic: DigitBoardShape = { title: "Classic", width: 9, height: 9, givens: [[1, 6], [2, 4]], rules: { boxes: { width: 3, height: 3 } } };
const small: DigitBoardShape = { title: "Four corners", width: 4, height: 4, givens: [[1, 2], [5, 4]], rules: { boxes: { width: 2, height: 2 } } };
const latin: DigitBoardShape = { ...small, rules: { boxes: null } };

function state(overrides: Partial<DigitBoardState> = {}): DigitBoardState {
  return { entries: new Map(), notes: new Map(), selected: -1, conflicts: new Set(), mode: "play", ...overrides };
}

describe("lines", () => {
  it("draws heavier lines between boxes and thin lines elsewhere", () => {
    expect(boxLines(classic)).toEqual({ columns: [3, 6], rows: [3, 6] });
    expect(cellLines(classic)).toEqual({ columns: [1, 2, 4, 5, 7, 8], rows: [1, 2, 4, 5, 7, 8] });
    expect(boxLines(small)).toEqual({ columns: [2], rows: [2] });
  });

  it("draws only thin lines on a Latin square", () => {
    expect(boxLines(latin)).toEqual({ columns: [], rows: [] });
    expect(cellLines(latin)).toEqual({ columns: [1, 2, 3], rows: [1, 2, 3] });
  });
});

describe("peers", () => {
  it("covers the row, column and box of a 9×9 cell", () => {
    const near = peers(classic, 40);
    expect(near.size).toBe(20);
    expect(near.has(40)).toBe(false);
    for (const id of [36, 44, 4, 76, 30, 50]) expect(near.has(id)).toBe(true);
    expect(near.has(0)).toBe(false);
  });

  it("leaves out boxes on a Latin square", () => {
    expect([...peers(latin, 0)].sort((a, b) => a - b)).toEqual([1, 2, 3, 4, 8, 12]);
    expect([...peers(small, 0)].sort((a, b) => a - b)).toEqual([1, 2, 3, 4, 5, 8, 12]);
  });

  it("is empty without a valid cell", () => {
    expect(peers(classic, -1).size).toBe(0);
    expect(peers(classic, 81).size).toBe(0);
  });
});

describe("keys", () => {
  const press = (key: string, selected = 0, extra: object = {}, puzzle = classic, mode: DigitBoardState["mode"] = "play") =>
    keyAction(puzzle, mode, selected, { key, ...extra });

  it("moves within the grid and stops at the edges", () => {
    expect(press("ArrowRight", 0)).toEqual({ kind: "move", cell: 1 });
    expect(press("ArrowDown", 0)).toEqual({ kind: "move", cell: 9 });
    expect(press("ArrowLeft", 0)).toEqual({ kind: "move", cell: 0 });
    expect(press("ArrowUp", 4)).toEqual({ kind: "move", cell: 4 });
    expect(press("ArrowDown", 80)).toEqual({ kind: "move", cell: 80 });
    expect(press("End", 10)).toEqual({ kind: "move", cell: 17 });
    expect(press("Home", 17)).toEqual({ kind: "move", cell: 9 });
    expect(press("PageDown", 4)).toEqual({ kind: "move", cell: 76 });
    expect(press("PageUp", 76)).toEqual({ kind: "move", cell: 4 });
    expect(press("ArrowRight", -1)).toEqual({ kind: "move", cell: 1 });
  });

  it("accepts digits up to the board size", () => {
    expect(press("9")).toEqual({ kind: "digit", digit: 9 });
    expect(press("4", 0, {}, small)).toEqual({ kind: "digit", digit: 4 });
    expect(press("5", 0, {}, small)).toBeNull();
    expect(press("&", 0, { code: "Digit1" })).toEqual({ kind: "digit", digit: 1 });
    expect(press("End", 0, { code: "Numpad1" })).toEqual({ kind: "move", cell: 8 });
  });

  it("erases with Delete, Backspace and 0", () => {
    for (const key of ["Delete", "Backspace", "0"]) expect(press(key)).toEqual({ kind: "erase" });
    expect(press("à", 0, { code: "Digit0" })).toEqual({ kind: "erase" });
  });

  it("toggles notes only in play", () => {
    expect(press("n")).toEqual({ kind: "notes" });
    expect(press("N")).toEqual({ kind: "notes" });
    expect(press("n", 0, {}, classic, "design")).toBeNull();
  });

  it("leaves modified keys and view mode to the page", () => {
    expect(press("z", 0, { ctrlKey: true })).toBeNull();
    expect(press("1", 0, { metaKey: true })).toBeNull();
    expect(press("1", 0, { altKey: true })).toBeNull();
    expect(press("1", 0, {}, classic, "view")).toBeNull();
    expect(press("Tab")).toBeNull();
  });
});

describe("cells", () => {
  it("separates givens, entries and notes", () => {
    const views = cellViews(classic, state({ entries: new Map([[0, 3]]), notes: new Map([[3, [7, 1, 1, 12]], [0, [5]]]) }));
    expect(views).toHaveLength(81);
    expect(views[0]).toMatchObject({ value: 3, given: false, notes: [], label: "Cell A1: 3" });
    expect(views[1]).toMatchObject({ value: 6, given: true, label: "Cell B1: 6, given" });
    expect(views[3]).toMatchObject({ value: null, notes: [1, 7], label: "Cell D1: notes 1 7" });
    expect(views[80]).toMatchObject({ name: "I9", label: "Cell I9: empty" });
  });

  it("highlights the selection, its peers and the same digit", () => {
    const views = cellViews(classic, state({ selected: 1, entries: new Map([[60, 6], [0, 6]]), conflicts: new Set([0, 1]) }));
    expect(views[1]).toMatchObject({ selected: true, same: false, conflict: true, label: "Cell B1: 6, given, conflict" });
    expect(views[0]).toMatchObject({ peer: true, same: true, conflict: true });
    expect(views[60]).toMatchObject({ peer: false, same: true });
    expect(views[10]).toMatchObject({ peer: true, same: false });
    expect(views.filter((view) => view.selected)).toHaveLength(1);
  });

  it("marks box ends for heavier boundaries", () => {
    const views = cellViews(classic, state());
    expect(views[2]!.boxEnd).toEqual({ column: true, row: false });
    expect(views[20]!.boxEnd).toEqual({ column: true, row: true });
    expect(views[8]!.boxEnd).toEqual({ column: false, row: false });
    expect(cellViews(latin, state()).some((view) => view.boxEnd.column || view.boxEnd.row)).toBe(false);
  });

  it("treats givens as plain values while designing and hides notes", () => {
    const views = cellViews(small, state({ mode: "design", notes: new Map([[0, [1]]]) }));
    expect(views[1]!.label).toBe("Cell B1: 2");
    expect(views[0]!.notes).toEqual([]);
  });

  it("shows a read-only answer with differences and no selection", () => {
    const views = cellViews(small, state({ mode: "view", selected: 0, entries: new Map([[0, 1]]), differences: new Set([0]) }));
    expect(views[0]).toMatchObject({ selected: false, peer: false, differs: true, label: "Cell A1: 1, differs" });
    expect(views[1]!.label).toBe("Cell B1: 2, given");
  });
});

describe("labels", () => {
  it("names the board by kind and size", () => {
    expect(boardLabel(classic, "play")).toBe("Sudoku grid, 9 columns by 9 rows");
    const rules = { ...classic.rules, shading: { digits: null } };
    expect(boardLabel({ ...classic, rules }, "design")).toContain("independent shading");
    expect(boardLabel({ ...classic, rules: { ...rules, shading: { digits: [2, 4] } } }, "play"))
      .toContain("run clues linked to digits");
    expect(boardLabel(latin, "view")).toBe("Latin square answer, 4 columns by 4 rows");
  });

  it("lays notes out in a square", () => {
    expect(noteColumns(9)).toBe(3);
    expect(noteColumns(4)).toBe(2);
  });
});

describe("custom groups", () => {
  const crossing: DigitBoardShape = {
    ...classic,
    rules: { boxes: { width: 3, height: 3 }, groups: [[0, 10, 20, 30, 40, 50, 60, 70, 80], [8, 16, 24, 32, 40, 48, 56, 64, 72]] },
  };
  const threeAndTwo: DigitBoardShape = { ...small, givens: [], rules: { boxes: { width: 2, height: 2 }, groups: [[5, 9, 14], [5, 10]] } };

  it("adds fellow group members to the peers", () => {
    const near = peers(crossing, 40);
    // 16 diagonal cells, minus the four already in the center box.
    expect(near.size).toBe(20 + 12);
    for (const id of [0, 80, 8, 72, 10, 70]) expect(near.has(id)).toBe(true);
    expect(peers(crossing, 1).size).toBe(20);
    expect([...peers(threeAndTwo, 5)].sort((a, b) => a - b)).toEqual([0, 1, 4, 6, 7, 9, 10, 13, 14]);
  });

  it("names each cell's groups and the picked-out one", () => {
    const views = cellViews(crossing, state({ highlightGroup: 1 }));
    expect(views[40]).toMatchObject({ groups: [0, 1], shown: true, label: "Cell E5: empty, in groups 1 and 2, shown" });
    expect(views[0]).toMatchObject({ groups: [0], shown: false, label: "Cell A1: empty, in group 1" });
    expect(views[1]).toMatchObject({ groups: [], shown: false, label: "Cell B1: 6, given" });
    expect(views.filter((view) => view.shown)).toHaveLength(9);
    expect(cellViews(crossing, state()).some((view) => view.shown)).toBe(false);
  });

  it("highlights group peers while playing", () => {
    const views = cellViews(threeAndTwo, state({ selected: 5 }));
    expect(views[14]).toMatchObject({ peer: true });
    expect(views[10]).toMatchObject({ peer: true });
    expect(views[15]).toMatchObject({ peer: false });
  });

  it("asks to inspect the selected cell with I only when there are groups", () => {
    expect(keyAction(crossing, "play", 40, { key: "i" })).toEqual({ kind: "inspect", cell: 40 });
    expect(keyAction(crossing, "design", 40, { key: "I" })).toEqual({ kind: "inspect", cell: 40 });
    expect(keyAction(crossing, "view", 40, { key: "i" })).toBeNull();
    expect(keyAction(classic, "play", 40, { key: "i" })).toBeNull();
    expect(keyAction(crossing, "play", 40, { key: "i", ctrlKey: true })).toBeNull();
  });

  it("counts groups in the board name", () => {
    expect(boardLabel(crossing, "play")).toBe("Sudoku grid, 9 columns by 9 rows, 2 custom groups");
    expect(boardLabel({ ...threeAndTwo, rules: { boxes: null, groups: [[0, 5]] } }, "design")).toBe("Latin square grid, 4 columns by 4 rows, 1 custom group");
    expect(boardLabel(classic, "play")).toBe("Sudoku grid, 9 columns by 9 rows");
  });
});
