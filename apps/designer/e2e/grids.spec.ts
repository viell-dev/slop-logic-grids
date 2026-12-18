import type { Locator } from "@playwright/test";
import { expect, test, type Designer } from "./designer";

/** Adds a grid with the window of the Grid panel. */
async function add(designer: Designer, kind: "Squares" | "Triangles", size: Record<string, number>): Promise<void> {
  await designer.button("Add grid").click();
  const dialog = designer.page.getByRole("dialog", { name: "Add grid" });
  await dialog.getByText(kind).click();
  for (const [label, value] of Object.entries(size)) await dialog.getByLabel(label, { exact: true }).fill(String(value));
  await dialog.getByRole("button", { name: "Add" }).click();
  await expect(dialog).toBeHidden();
}

const tag = (designer: Designer, name: string): Locator => designer.sheet.locator("[data-layer=overlay] text", { hasText: name });
async function dragTag(designer: Designer, name: string, [right, down]: [number, number]): Promise<void> {
  const { x, y, width, height } = (await tag(designer, name).boundingBox())!;
  const { zoom } = await designer.view();
  const [from, to] = [[x + width / 2, y + height / 2], [x + width / 2 + right * 56 * zoom, y + height / 2 + down * 56 * zoom]] as const;
  await designer.page.mouse.move(...(from as [number, number]));
  await designer.page.mouse.down();
  await designer.page.mouse.move(...(to as [number, number]), { steps: 4 });
  await designer.page.mouse.up();
}
const grids = async (designer: Designer) => JSON.parse((await designer.save()).text).grids as Record<string, { name: string; at: [number, number]; unit: number; cells: number[][] }>;

test.beforeEach(async ({ designer }) => {
  await designer.create("Squares", { Columns: 4, Rows: 4 });
  await designer.tool("Grid").click();
});

test("another grid goes beside the first, with cells of its own kind and size, and a file keeps both", async ({ designer, page }) => {
  await add(designer, "Triangles", { "Cells along a side": 2, "Size of a cell": 1.5 });
  await expect(designer.message()).toHaveText("Grid 2 added");
  await expect(tag(designer, "Main grid")).toBeInViewport();
  await expect(tag(designer, "Grid 2")).toBeInViewport();
  // The panel and the grips are those of the new grid.
  await expect(designer.button("Grid 2")).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByText("4 rows × 4 \\ strips × 4 / strips, 24 cells")).toBeVisible();
  await page.getByLabel("Name", { exact: true }).fill("Triangles below");
  await page.keyboard.press("Enter");
  await expect(tag(designer, "Triangles")).toBeVisible();

  const { text } = await designer.save();
  const saved = JSON.parse(text).grids;
  expect(Object.keys(saved)).toEqual(["g1", "g2"]);
  expect(saved.g2).toMatchObject({ kind: "triangle", name: "Triangles below", unit: 1.5 });
  await designer.load(text);
  await expect(designer.button("Triangles below")).toBeVisible();
});

test("a drag on its name moves a grid in half cells, and with Alt anywhere, and one undo takes it back", async ({ designer, page }) => {
  await add(designer, "Squares", { Columns: 3, Rows: 3, "Size of a cell": 1 });
  expect((await grids(designer)).g2!.at).toEqual([7, 0]);
  await dragTag(designer, "Grid 2", [-1.1, 2.4]);
  expect((await grids(designer)).g2!.at).toEqual([6, 2.5]);
  await expect(page.getByLabel("Right of Main grid")).toHaveValue("6");
  await expect(page.getByLabel("Below Main grid")).toHaveValue("2.5");
  await page.keyboard.down("Alt");
  await dragTag(designer, "Grid 2", [0.2, 0]);
  await page.keyboard.up("Alt");
  const [x, y] = (await grids(designer)).g2!.at;
  expect(x).toBeCloseTo(6.2, 1);
  expect(x).not.toBe(6);
  expect(y).toBe(2.5);
  await designer.button("Undo").click();
  await designer.button("Undo").click();
  expect((await grids(designer)).g2!.at).toEqual([7, 0]);
  // The panel places it as well, so that no pointer is needed.
  await page.getByLabel("Below Main grid").fill("-1.5");
  await page.keyboard.press("Tab");
  expect((await grids(designer)).g2!.at).toEqual([7, -1.5]);
});

test("a click on another grid chooses it and cuts nothing, and the next click cuts", async ({ designer }) => {
  await add(designer, "Squares", { Columns: 3, Rows: 3 });
  await designer.drag([[1.5, 1.5]]);
  await expect(designer.button("Main grid")).toHaveAttribute("aria-pressed", "true");
  await expect(designer.page.getByText("4 rows × 4 columns, 16 cells")).toBeVisible();
  await designer.drag([[1.5, 1.5]]);
  await expect(designer.page.getByText("4 rows × 4 columns, 15 cells")).toBeVisible();
  await designer.button("Grid 2").click();
  await expect(designer.page.getByText("3 rows × 3 columns, 9 cells")).toBeVisible();
});

test("a line joins two grids with cells of different sizes, follows the one that moves, and goes with it", async ({ designer, page }) => {
  await add(designer, "Squares", { Columns: 2, Rows: 2, "Size of a cell": 2 });
  await designer.tool("Line").click();
  await page.keyboard.down("Alt");
  await designer.drag([[3.5, 0.5], [5, 2], [8, 1]]);
  await page.keyboard.up("Alt");
  await designer.expectMarks(["line|#1"]);
  const line = designer.sheet.locator('[data-key="line|#1"]');
  const box = async () => (await line.boundingBox())!;
  const { zoom } = await designer.view();
  expect((await box()).width).toBeGreaterThan(4.4 * 56 * zoom);

  await designer.tool("Grid").click();
  await dragTag(designer, "Grid 2", [2, 1]);
  const moved = await box();
  expect(moved.width / (56 * (await designer.view()).zoom)).toBeGreaterThan(6.4);
  expect(moved.height / (56 * (await designer.view()).zoom)).toBeGreaterThan(1.4);

  await designer.button("Remove Grid 2").click();
  await expect(designer.message()).toHaveText("Grid 2 taken away, with 1 mark. Undo brings it back");
  await designer.expectMarks([]);
  await designer.button("Undo").click();
  await designer.expectMarks(["line|#1"]);
});
