import { expect, test, type Locator, type Page, type TestInfo } from "@playwright/test";
import {
  at,
  chooseTool,
  drag,
  notice,
  open,
  openDesigner,
  save,
  showSide,
  stage,
  waitForStableGrid,
  writeText,
  type Grid,
  type SavedDesign,
  type SavedDrawing,
} from "./helpers";

const COLS = 8;
const ROWS = 4;
const INK = "#232b38";

test.use({ viewport: { width: 1440, height: 900 } });

type Vertex = readonly [x: number, y: number];
type Path = readonly [from: Vertex, to: Vertex];
type Line = { x1: number; y1: number; x2: number; y2: number; color: string; width: number };
type Drawing = SavedDrawing & {
  borders: Record<string, { notch?: "positive" | "negative" }>;
  lines: Line[];
};

// ---- The document ----------------------------------------------------------------------------------------------

/** One mark of every kind, and a notch, each clear of the others in the first six columns. */
const LEFT: Drawing = {
  fills: { "0,0": "#fff2a8" },
  borders: {
    "h,0,2": { color: INK, width: 0.08 },
    "v,2,1": { color: INK, width: 0.08, notch: "positive" },
  },
  labels: [{ id: "a", x: 4.5, y: 0.5, text: "A", color: INK, size: 0.4 }],
  regions: [{ cells: ["3,2", "4,2", "3,3"], color: INK }],
  diagonals: { "2,0": { direction: "\\", color: INK, width: 0.05 } },
  lines: [{ x1: 3.5, y1: 1.5, x2: 5.5, y2: 1.5, color: INK, width: 0.2 }],
};

/** What stays when the left side is deleted. Its line and region come second, so their positions in the lists change. */
const RIGHT: Drawing = {
  fills: { "6,0": "#fff2a8" },
  borders: { "h,6,3": { color: INK, width: 0.08 } },
  labels: [{ id: "b", x: 7.5, y: 0.5, text: "B", color: INK, size: 0.4 }],
  regions: [{ cells: ["6,2", "7,2"], color: INK }],
  diagonals: { "7,3": { direction: "/", color: INK, width: 0.05 } },
  lines: [{ x1: 6.5, y1: 1.5, x2: 7.5, y2: 1.5, color: INK, width: 0.2 }],
};

const BOTH: Drawing = {
  fills: { ...LEFT.fills, ...RIGHT.fills },
  borders: { ...LEFT.borders, ...RIGHT.borders },
  labels: [...LEFT.labels, ...RIGHT.labels],
  regions: [...LEFT.regions, ...RIGHT.regions],
  diagonals: { ...LEFT.diagonals, ...RIGHT.diagonals },
  lines: [...LEFT.lines, ...RIGHT.lines],
};

/** Start and End hold the same marks, so one addressed in the wrong drawing is still found, and the file shows it. */
const DESIGN: SavedDesign = {
  format: "logic-grids-design",
  version: 3,
  title: "Selection",
  rules: "",
  grid: { kind: "square", cols: COLS, rows: ROWS, layout: { gap: 0, added: [], removed: ["5,3"] } },
  start: BOTH,
  end: BOTH,
};

/** Around everything on the left, starting on the fill in the corner. */
const LEFT_BOX: Path = [[0.05, 0.05], [5.9, 3.95]];
const LEFT_KINDS = ["1 label", "1 fill", "2 borders", "1 split", "1 line", "1 region"];
const BLANK: Vertex = [2.5, 3.5];
const LABEL_A: Vertex = [4.5, 0.5];

test("repeated clicks reach a fill under a split, and Delete ignores a box still being drawn", async ({ page }, info) => {
  const grid = await setup(page, info);
  await chooseTool(page, "Fill");
  await click(page, grid, [2.5, 0.5]);
  await chooseTool(page, "Select");
  await click(page, grid, [2.5, 0.5]);
  await expectSelected(page, "1 split");
  await click(page, grid, [2.5, 0.5]);
  await expectSelected(page, "1 fill");
  await hold(page, grid, [[0.1, 0.1], [1.1, 0.9]]);
  await page.keyboard.press("Delete");
  await expect(marquee(page)).toBeVisible();
  await page.keyboard.press("Escape");
  await page.mouse.up();
  await expectSelected(page, "1 fill");
  await page.keyboard.press("Delete");
  expect((await saved(page, info, "underneath")).design.start).toEqual(BOTH);
});

async function setup(page: Page, info: TestInfo): Promise<Grid> {
  await openDesigner(page);
  await open(page, await writeText(info.outputPath("design.json"), JSON.stringify(DESIGN)));
  await expect(notice(page)).toContainText("Opened");
  const grid = await waitForStableGrid(page, COLS, ROWS);
  await chooseTool(page, "Select");
  return grid;
}

const saved = (page: Page, info: TestInfo, name: string) => save(page, info.outputPath(`${name}.json`));

// ---- Controls --------------------------------------------------------------------------------------------------

const inspector = (page: Page): Locator => page.getByRole("complementary", { name: "Inspector" });
const control = (page: Page, name: string): Locator => inspector(page).getByRole("button", { name, exact: true });
const undoButton = (page: Page): Locator => page.getByRole("button", { name: "Undo", exact: true });
const undo = (page: Page) => undoButton(page).click();
const redo = (page: Page) => page.getByRole("button", { name: "Redo", exact: true }).click();
const marquee = (page: Page): Locator => page.getByTestId("marquee");

/** Checks the inspector's account of the selection, given as the count of each kind in the order it lists them. */
async function expectSelected(page: Page, ...kinds: string[]): Promise<void> {
  // A label on its own gets the label editor instead of a count.
  const label = kinds.length === 1 && kinds[0] === "1 label";
  const counted = kinds.length > 0 && !label;
  await expect(control(page, "Delete label")).toHaveCount(label ? 1 : 0);
  await expect(control(page, "Delete selection")).toHaveCount(counted ? 1 : 0);
  if (!counted) return;
  const total = kinds.reduce((sum, kind) => sum + Number.parseInt(kind, 10), 0);
  await expect(inspector(page).locator(".selection-count")).toHaveText(kinds.length === 1 ? kinds : [`${total} marks`]);
  await expect(inspector(page).getByRole("group", { name: "Deselect by kind" }).getByRole("button")).toHaveText(
    kinds.length === 1 ? [] : kinds.map((kind) => `${kind}×`),
  );
}

// ---- Pointer ---------------------------------------------------------------------------------------------------

async function click(page: Page, grid: Grid, [x, y]: Vertex): Promise<void> {
  const point = at(grid, x, y);
  await page.mouse.click(point.x, point.y);
}

const sweep = (page: Page, grid: Grid, [from, to]: Path) => drag(page, [at(grid, ...from), at(grid, ...to)]);

/** Presses and drags without letting go. */
async function hold(page: Page, grid: Grid, [from, to]: Path): Promise<void> {
  const [start, end] = [at(grid, ...from), at(grid, ...to)];
  await page.mouse.move(start.x, start.y);
  await page.mouse.down();
  await page.mouse.move(end.x, end.y, { steps: 8 });
}

async function withShift(page: Page, gesture: () => Promise<void>): Promise<void> {
  await page.keyboard.down("Shift");
  await gesture();
  await page.keyboard.up("Shift");
}

// ---- Picking marks ---------------------------------------------------------------------------------------------

/** For each mark: a point on it, a box over much of it that must not pick it, and a small one that must. */
const PICKS: { mark: string; kind: string; on: Vertex; misses: Path; takes: Path }[] = [
  // Everything right of the middle of the cell.
  { mark: "fill", kind: "1 fill", on: [0.2, 0.2], misses: [[0.55, 0.1], [0.95, 0.9]], takes: [[0.4, 0.4], [0.6, 0.6]] },
  // One end and nearly half the edge, but not its midpoint.
  { mark: "border", kind: "1 border", on: [0.3, 2], misses: [[0.55, 1.8], [1.1, 2.2]], takes: [[0.4, 1.9], [0.6, 2.1]] },
  // The chevron's tip, but not the midpoint of the edge it crosses.
  { mark: "notch", kind: "1 border", on: [2.16, 1.5], misses: [[2.05, 1.3], [2.6, 1.7]], takes: [[1.9, 1.4], [2.1, 1.6]] },
  { mark: "split", kind: "1 split", on: [2.3, 0.3], misses: [[2.05, 0.05], [2.45, 0.45]], takes: [[2.4, 0.4], [2.6, 0.6]] },
  { mark: "label", kind: "1 label", on: LABEL_A, misses: [[4.05, 0.1], [4.44, 0.9]], takes: [[4.3, 0.2], [4.7, 0.8]] },
  // All but one end of the line.
  { mark: "line", kind: "1 line", on: [4.2, 1.5], misses: [[3.3, 1.3], [5.3, 1.7]], takes: [[3.4, 1.4], [5.6, 1.6]] },
  // Two of the region's three cells.
  { mark: "region", kind: "1 region", on: [3.5, 2.08], misses: [[3.2, 2.2], [4.8, 2.8]], takes: [[3.2, 2.2], [4.8, 3.8]] },
];

test("a click picks any mark, and a marquee picks one only when it holds its defining points", async ({ page }, info) => {
  const grid = await setup(page, info);
  for (const { mark, kind, on, misses, takes } of PICKS) {
    await test.step(mark, async () => {
      await click(page, grid, on);
      await expectSelected(page, kind);
      await sweep(page, grid, misses);
      await expectSelected(page);
      await sweep(page, grid, takes);
      await expectSelected(page, kind);
    });
  }
  await click(page, grid, BLANK);
  await expectSelected(page);
  await expect(undoButton(page)).toBeDisabled();
});

test("Shift+click toggles single marks and Shift+drag only adds, even from a label", async ({ page }, info) => {
  const grid = await setup(page, info);
  await click(page, grid, [0.2, 0.2]);
  await withShift(page, async () => {
    await click(page, grid, [0.3, 2]);
    await click(page, grid, LABEL_A);
    await expectSelected(page, "1 label", "1 fill", "1 border");
    await click(page, grid, [0.3, 2]);
    await expectSelected(page, "1 label", "1 fill");
    await click(page, grid, BLANK);
    await expectSelected(page, "1 label", "1 fill");

    // From the left half of the label to just past the split.
    await sweep(page, grid, [[4.42, 0.45], [2.2, 0.8]]);
    await expectSelected(page, "1 label", "1 fill", "1 split");
    // Both marks in this box are selected already, and stay so.
    await sweep(page, grid, [[2.2, 0.2], [4.7, 0.8]]);
    await expectSelected(page, "1 label", "1 fill", "1 split");
  });

  // Without Shift, a click on one of them leaves it selected alone.
  await click(page, grid, [0.2, 0.2]);
  await expectSelected(page, "1 fill");
  await expect(undoButton(page)).toBeDisabled();
});

test("dragging a label without Shift moves it instead of drawing a marquee", async ({ page }, info) => {
  const grid = await setup(page, info);
  const before = await saved(page, info, "before");
  await sweep(page, grid, [[0.05, 0.05], [0.95, 2.2]]);
  await expectSelected(page, "1 fill", "1 border");

  await hold(page, grid, [LABEL_A, [5.5, 2.5]]);
  await expect(marquee(page)).toHaveCount(0);
  await page.mouse.up();
  await expectSelected(page, "1 label");
  const [a, b] = [LEFT.labels[0]!, RIGHT.labels[0]!];
  expect((await saved(page, info, "moved")).design).toEqual({
    ...before.design,
    start: { ...BOTH, labels: [{ ...a, x: 5.5, y: 2.5 }, b] },
  });

  await undo(page);
  expect((await saved(page, info, "undone")).text).toBe(before.text);
});

test("after cycling through two stacked labels dragging moves the selected one", async ({ page }, info) => {
  const grid = await setup(page, info);
  await sweep(page, grid, [[7.5, 0.5], LABEL_A]);
  // Deselect the label just moved and cycle to the one below it.
  await click(page, grid, BLANK);
  await click(page, grid, LABEL_A);
  await click(page, grid, LABEL_A);
  await expect(page.getByTestId("selection")).toHaveAttribute("data-label-id", "a");
  await sweep(page, grid, [LABEL_A, [4.5, 2.5]]);
  const { labels } = (await saved(page, info, "unstacked")).design.start;
  expect(labels).toEqual([{ ...LEFT.labels[0], y: 2.5 }, { ...RIGHT.labels[0], x: 4.5 }]);
});

test("Escape drops a marquee and keeps the old selection, then clears it when no drag is under way", async ({ page }, info) => {
  const grid = await setup(page, info);
  await sweep(page, grid, [[0.05, 0.05], [0.95, 2.2]]);
  await expect(marquee(page)).toHaveCount(0);
  await expectSelected(page, "1 fill", "1 border");

  const drags: { shift: boolean; path: Path }[] = [
    { shift: false, path: [[3.1, 0.1], [5.8, 3.8]] },
    { shift: true, path: [[4.42, 0.45], [2.2, 0.8]] },
  ];
  for (const { shift, path } of drags) {
    if (shift) await page.keyboard.down("Shift");
    await hold(page, grid, path);
    await expect(marquee(page)).toBeVisible();
    const box = (await marquee(page).boundingBox())!;
    const [from, to] = [at(grid, ...path[0]), at(grid, ...path[1])];
    for (const [edge, expected] of [
      [box.x, Math.min(from.x, to.x)],
      [box.y, Math.min(from.y, to.y)],
      [box.x + box.width, Math.max(from.x, to.x)],
      [box.y + box.height, Math.max(from.y, to.y)],
    ] as const) {
      expect(Math.abs(edge - expected)).toBeLessThan(2);
    }

    await page.keyboard.press("Escape");
    await expect(marquee(page)).toHaveCount(0);
    // The button is still down, but the drag is over.
    await page.mouse.move(from.x, to.y, { steps: 4 });
    await expect(marquee(page)).toHaveCount(0);
    await page.mouse.up();
    if (shift) await page.keyboard.up("Shift");
    await expectSelected(page, "1 fill", "1 border");
  }

  await page.keyboard.press("Escape");
  await expectSelected(page);
  await expect(undoButton(page)).toBeDisabled();
});

// ---- Deleting --------------------------------------------------------------------------------------------------

test("Delete, Backspace and the button each remove a mixed selection in one step that undo restores exactly", async ({ page }, info) => {
  const grid = await setup(page, info);
  const before = await saved(page, info, "before");
  const ways = {
    delete: () => page.keyboard.press("Delete"),
    backspace: () => page.keyboard.press("Backspace"),
    button: () => control(page, "Delete selection").click(),
  };
  for (const [name, remove] of Object.entries(ways)) {
    await test.step(name, async () => {
      await sweep(page, grid, LEFT_BOX);
      await expectSelected(page, ...LEFT_KINDS);
      await remove();
      await expectSelected(page);
      const after = await saved(page, info, name);
      // The grid, its hole and the End drawing are part of this comparison.
      expect(after.design).toEqual({ ...before.design, start: RIGHT });

      await undo(page);
      await expect(undoButton(page)).toBeDisabled();
      await expectSelected(page);
      expect((await saved(page, info, `${name}-undone`)).text).toBe(before.text);
      await redo(page);
      expect((await saved(page, info, `${name}-redone`)).text).toBe(after.text);
      await undo(page);
    });
  }
});

test("several labels are deleted together once the fill between them is deselected", async ({ page }, info) => {
  const grid = await setup(page, info);
  const before = await saved(page, info, "before");
  await sweep(page, grid, [[4.2, 0.1], [7.8, 0.9]]);
  await expectSelected(page, "2 labels", "1 fill");
  await control(page, "Deselect 1 fill").click();
  await expectSelected(page, "2 labels");

  await page.keyboard.press("Delete");
  await expectSelected(page);
  expect((await saved(page, info, "deleted")).design).toEqual({ ...before.design, start: { ...BOTH, labels: [] } });
  await undo(page);
  await expect(undoButton(page)).toBeDisabled();
  expect((await saved(page, info, "undone")).text).toBe(before.text);
});

test("a selection never carries over to the other drawing, by switching or by undo", async ({ page }, info) => {
  const grid = await setup(page, info);
  const before = await saved(page, info, "before");
  await sweep(page, grid, LEFT_BOX);
  await expectSelected(page, ...LEFT_KINDS);
  await showSide(page, "End");
  await expectSelected(page);
  await page.keyboard.press("Delete");
  await expect(undoButton(page)).toBeDisabled();

  await sweep(page, grid, LEFT_BOX);
  await page.keyboard.press("Delete");
  expect((await saved(page, info, "deleted")).design).toEqual({ ...before.design, end: RIGHT });

  // Undo returns to End, which has a label with the same id as the one selected in Start.
  await showSide(page, "Start");
  await click(page, grid, LABEL_A);
  await expectSelected(page, "1 label");
  await undo(page);
  await expect(stage(page)).toHaveAccessibleName("End drawing");
  await expectSelected(page);
  await page.keyboard.press("Delete");
  await expect(undoButton(page)).toBeDisabled();
  expect((await saved(page, info, "undone")).text).toBe(before.text);
});
