import { readFileSync } from "node:fs";
import { newDesign } from "../src/document/newDesign";
import { readDesign } from "../src/document/readFile";
import { writeDesign } from "../src/document/writeFile";
import type { Point } from "../src/geometry/names";
import { expect, test, type Designer } from "./designer";
import { cage, fill } from "./marks";

const example = (name: string) => readFileSync(new URL(`../examples/${name}.json`, import.meta.url), "utf8");

async function load(designer: Designer, file: string) {
  await designer.load(file);
  await expect(designer.message()).toContainText("Opened");
}

// One snake for each rectangle. The last two can instead be closed off with three lines.
const areas: Point[][] = [
  [[0.5, 0.5], [2.5, 0.5], [2.5, 1.5], [0.5, 1.5]],
  [[0.5, 2.5], [2.5, 2.5], [2.5, 3.5], [0.5, 3.5], [0.5, 4.5], [2.5, 4.5], [2.5, 5.5], [0.5, 5.5]],
  [[3.5, 0.5], [3.5, 3.5], [4.5, 3.5], [4.5, 0.5]],
  [[3.5, 4.5], [4.5, 4.5], [4.5, 5.5], [3.5, 5.5]],
  [[5.5, 0.5], [5.5, 2.5]],
  [[5.5, 3.5], [5.5, 5.5]],
];

test("all six rectangles by borders, painting, then a mix with two rectangles left empty", async ({ designer, page }, info) => {
  const { button, sheet } = designer;
  await load(designer, example("rectangle-division"));
  await button("End").click();
  const panel = page.getByRole("region", { name: "Answer tools" });
  await expect(panel).toContainText("6 areas");
  await expect(panel).toContainText("6 of 6 marks");
  await button("Play").click();
  await button("Fit").click();
  const solved = page.getByText("Solved!", { exact: true });
  const different = page.getByText("This does not match the saved answer.");
  await designer.move([2.5, 1.5]);
  await expect(sheet).toHaveClass(/painting/);
  await designer.move([2.5, 1.95]);
  await expect(sheet).toHaveClass(/tracing/);
  await button("Border").click();
  await designer.move([2.5, 1.5]);
  await expect(sheet).toHaveClass(/tracing/);
  await designer.drag([[3, 0], [3, 6]]);
  await designer.drag([[5, 0], [5, 6]]);
  await designer.drag([[0, 2], [3, 2]]);
  await designer.drag([[3, 4], [5, 4]]);
  await designer.drag([[5, 3], [6, 3]]);
  await button("Check").click();
  await expect(solved).toBeVisible();
  await page.screenshot({ path: info.outputPath("borders.png") });
  await designer.drag([[1, 0], [1, 1]]);
  await button("Check").click();
  await expect(different).toBeVisible();
  await button("Start again").click();
  await button("Paint").click();
  await designer.move([2.5, 1.95]);
  await expect(sheet).toHaveClass(/painting/);
  await button("Green").click();
  for (const area of areas) await designer.drag(area);
  await button("Check").click();
  await expect(solved).toBeVisible();
  await page.screenshot({ path: info.outputPath("paint.png") });
  await button("Start again").click();
  await button("Paint").click();
  await button("Auto").click();
  for (const area of areas.slice(0, 4)) await designer.drag(area);
  await designer.drag([[5, 0], [5, 6]]);
  await button("Check").click();
  await expect(different).toBeVisible();
  await page.getByRole("switch", { name: "Tell me when it is solved" }).check();
  await designer.drag([[5, 3], [6, 3]]);
  await expect(solved).toBeVisible();
  await page.screenshot({ path: info.outputPath("mixed.png") });
  const borders = sheet.locator('[data-layer="selection"] path[stroke="#22559a"]');
  const full = await borders.evaluateAll((paths) => paths.map((path) => path.getAttribute("d")));
  expect(full.length).toBeGreaterThan(0);
  await button("Show the picture alone").click();
  expect(await borders.evaluateAll((paths) => paths.map((path) => path.getAttribute("d")))).toEqual(full);
  await button("Undo").click();
  await expect(solved).toBeHidden();
  await expect(sheet.locator('[data-layer="printed"] svg').first()).toBeVisible();
  await button("Redo").click();
  await expect(solved).toBeVisible();
  await button("Show me").click();
  await expect(page.getByRole("heading", { name: "Start inside to paint" })).toBeVisible();
  await page.screenshot({ path: info.outputPath("help.png") });
});

test("choose colours or borders once, change the choice in End and reopen the saved file", async ({ designer, page }, info) => {
  const design = newDesign({ kind: "square", columns: 3, rows: 1 });
  for (let x = 0; x < 3; x++) design.end.set(`fill|g1/f:${x},0`, fill(x < 2 ? "#2f6fbf" : "#c8452f"));
  const { button } = designer;
  await load(designer, writeDesign(design));
  await page.keyboard.press("Alt+p");
  const dialog = page.getByRole("dialog");
  await expect(dialog).toBeVisible();
  await page.screenshot({ path: info.outputPath("choice.png") });
  await dialog.getByRole("button", { name: "The colours matter" }).click();
  await expect(button("Shade")).toBeVisible();
  await button("End").click();
  await button("It divides the grid").click();
  await expect(page.getByRole("region", { name: "Answer tools" })).toContainText("2 areas");
  const saved = await designer.save();
  expect(readDesign(saved.text).play).toEqual({ fills: "divide" });
  await load(designer, saved.text);
  await button("Play").click();
  await expect(button("Divide")).toBeVisible();
  await designer.drag([[2, 0], [2, 1]]);
  await button("Check").click();
  await expect(page.getByText("Solved!", { exact: true })).toBeVisible();
});

test("the author can see open cells and make one area of the rest in one undoable step", async ({ designer, page }, info) => {
  const design = newDesign({ kind: "square", columns: 3, rows: 2 });
  design.end.set("area|#1", cage("0,0", "1,0", "2,0"));
  await load(designer, writeDesign(design));
  const { button } = designer;
  await button("Play").click();
  await expect(page.getByRole("dialog", { name: "Where does the area end?" })).toBeVisible();
  await page.screenshot({ path: info.outputPath("open.png") });
  await button("Make one area of the rest").click();
  await expect(page.getByRole("region", { name: "Answer tools" })).toContainText("2 areas");
  await button("Undo").click();
  await button("Play").click();
  await button("Edit End").click();
  await expect(page.getByRole("region", { name: "Answer tools" })).toContainText("open edge");
  await button("Redo").click();
  await button("Play").click();
  await designer.drag([[0, 1], [3, 1]]);
  await button("Check").click();
  await expect(page.getByText("Solved!", { exact: true })).toBeVisible();
});
