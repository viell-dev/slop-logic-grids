import { readFileSync } from "node:fs";
import { newDesign } from "../src/document/newDesign";
import { writeDesign } from "../src/document/writeFile";
import { spokeName } from "../src/geometry/names";
import type { Point } from "../src/geometry/names";
import { expect, test, type Designer } from "./designer";

async function open(designer: Designer, name: string) {
  await designer.load(readFileSync(new URL(`../examples/${name}.json`, import.meta.url), "utf8"));
  await expect(designer.message()).toContainText("Opened");
  await designer.button("Play").click();
  if (name === "seven-by-seven-loop" || name === "edge-loop") await designer.button("The loop matters").click();
  await designer.button("Fit").click();
}

test("seven by seven, mouse only with no helpers, including a wrong turn taken back in the same drag", async ({ designer, page }, info) => {
  const { button, sheet } = designer;
  await open(designer, "seven-by-seven-loop");
  await expect(button("Trace")).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByRole("switch", { name: "Tell me when it is solved" })).not.toBeChecked();
  await page.screenshot({ path: info.outputPath("loop.png") });
  const world = sheet.locator(".world");
  const before = await world.innerHTML();
  await designer.move([2, 1], [1.5, 1.5], [3, 5], [4, 5.5]);
  await designer.drag([[1.5, 1]]);
  await designer.drag([[1, 1]], "right");
  expect(await world.innerHTML()).toBe(before);
  await designer.drag([[0, 0], [3, 0]], "right");
  await designer.drag([[3, 1.5]], "right");
  const borders = world.locator('[data-layer="end border"] svg > *');
  const crosses = world.locator('path[stroke="#435d80"]');
  await expect(crosses).toHaveCount(1);
  const all = await crosses.getAttribute("d");
  await designer.press([1, 1]);
  await designer.move([3, 1], [3, 2]);
  await expect(borders).not.toHaveCount(0);
  await expect(crosses).not.toHaveAttribute("d", all!);
  await designer.move([3, 1], [6, 1], [6, 3], [5, 3], [5, 4], [6, 4], [6, 6]);
  await page.mouse.up();
  await expect(crosses).toHaveAttribute("d", all!);
  await page.screenshot({ path: info.outputPath("turn.png") });
  await button("Undo").click();
  await expect(borders).toHaveCount(0);
  await expect(crosses).toHaveAttribute("d", all!);
  await button("Redo").click();
  await designer.drag([[6, 6], [1, 6], [1, 4], [3, 4], [3, 3], [1, 3], [1, 1]]);
  await button("Check").click();
  await expect(page.getByText("Solved!", { exact: true })).toBeVisible();
  await page.screenshot({ path: info.outputPath("seven.png") });
  await designer.drag([[1, 1], [2, 1]]);
  await button("Check").click();
  await expect(page.getByText("This does not match the saved answer.")).toBeVisible();
  await button("Show me").click();
  await expect(page.getByRole("heading", { name: "Take back a turn" })).toBeVisible();
  await page.screenshot({ path: info.outputPath("trace-help.png") });
});

test("edge loop from another corner in reverse, with a missing side and a spare one", async ({ designer, page }) => {
  await open(designer, "edge-loop");
  const { button } = designer;
  await designer.drag([[3, 4], [3, 3], [4, 3], [4, 2], [3, 2], [3, 1], [4, 1], [4, 0], [0, 0]]);
  await designer.drag([[0, 0], [0, 3], [1, 3], [1, 4], [2, 4]]);
  const solved = page.getByText("Solved!", { exact: true });
  await button("Check").click();
  await expect(page.getByText("This does not match the saved answer.")).toBeVisible();
  await designer.drag([[2, 4], [3, 4]]);
  await button("Check").click();
  await expect(solved).toBeVisible();
  await designer.drag([[0, 0], [1, 0]], "right");
  await button("Check").click();
  await expect(page.getByText("This does not match the saved answer.")).toBeVisible();
  await button("Undo").click();
  await designer.drag([[0, 4], [0, 5]]);
  await button("Check").click();
  await expect(page.getByText("This does not match the saved answer.")).toBeVisible();
});

const cell = (x: number, y: number): Point => [x + 0.5, y + 0.5];

test("the author can check coverage and play a cut and a connection on the same grid", async ({ designer, page }) => {
  const design = newDesign({ kind: "square", columns: 4, rows: 3 });
  const look = { ink: "#2f6fbf", dash: "solid", width: 0.1 } as const;
  for (const spoke of [0, 4]) design.end.set("border|" + spokeName("g1/f:1,1", spoke), { look });
  design.end.set("border|g1/e:1,0,N", { look: { ...look, ink: "#c8452f" } });
  design.end.set("line|#1", { look: { ...look, ends: ["none", "none"] }, runs: [["g1/f:2,2", "g1/f:3,1"]] });
  const { button } = designer;
  await designer.load(writeDesign(design));
  await expect(designer.message()).toContainText("Opened");
  await button("End").click();
  const panel = page.getByRole("region", { name: "Answer tools" });
  await expect(panel).toContainText("4 of 4 marks in End covered");
  await expect(panel).toContainText("Trace · 2 choices");
  await expect(panel).toContainText("Connect · 1 choice");
  await button("Play").click();
  await expect(page.getByText(/Hold Shift to cut/)).toBeVisible();
  await page.keyboard.down("Shift");
  await designer.drag([[1, 1], [2, 2]]);
  await page.keyboard.up("Shift");
  // The other look also counts for a side.
  await designer.drag([[1, 0], [2, 0]]);
  await button("Check").click();
  await expect(page.getByText("This does not match the saved answer.")).toBeVisible();
  await page.keyboard.press("Alt+2");
  await designer.drag([cell(3, 1), cell(2, 2)]);
  await button("Check").click();
  await expect(page.getByText("Solved!", { exact: true })).toBeVisible();
});

test("pearl loop in two strokes with the start moved, a crossed pair and a wrong turn", async ({ designer, page }, info) => {
  await open(designer, "pearl-loop");
  const { button } = designer;
  await expect(button("Connect")).toHaveAttribute("aria-pressed", "true");
  await designer.drag([cell(4, 5), cell(4, 1), cell(2, 1), cell(2, 2)]);
  await designer.drag([cell(2, 2), cell(0, 2), cell(0, 5), cell(4, 5)]);
  await designer.drag([cell(0, 0), cell(2, 0)], "right");
  await designer.drag([[4.5, 2]], "right");
  await button("Check").click();
  await expect(page.getByText("This does not match the saved answer.")).toBeVisible();
  await designer.drag([cell(4, 2), cell(4, 1)]);
  await button("Check").click();
  await expect(page.getByText("Solved!", { exact: true })).toBeVisible();
  await page.screenshot({ path: info.outputPath("pearls.png") });
  await designer.drag([cell(0, 2), cell(1, 2)]);
  await designer.drag([cell(0, 2), cell(0, 1), cell(1, 1), cell(1, 2)]);
  await button("Check").click();
  await expect(page.getByText("This does not match the saved answer.")).toBeVisible();
});

test("cut-out word search highlights stay separate, even where they meet", async ({ designer, page }, info) => {
  await open(designer, "cut-out-word-search");
  const { button, sheet } = designer;
  await expect(page.getByText(/Each drag is a separate line/)).toBeVisible();
  await designer.drag([cell(2, 0), cell(2, 3)]);
  await designer.drag([cell(0, 3), cell(3, 3), cell(3, 4)]);
  await designer.drag([cell(3, 1), cell(3, 3)]);
  await button("Check").click();
  await expect(page.getByText("This does not match the saved answer.")).toBeVisible();
  await button("Undo").click();
  await button("Undo").click();
  await designer.drag([cell(3, 3), cell(0, 3)]);
  await designer.drag([cell(3, 1), cell(3, 4)]);
  await expect(sheet.locator('[data-key^="line|"]')).toHaveCount(3);
  await button("Check").click();
  await expect(page.getByText("Solved!", { exact: true })).toBeVisible();
  await page.screenshot({ path: info.outputPath("words.png") });
  await designer.drag([cell(0, 3), cell(3, 3)]);
  await expect(sheet.locator('[data-key^="line|"]')).toHaveCount(2);
  await button("Help").click();
  await expect(page.getByRole("heading", { name: "Draw the whole line again to erase it" })).toBeVisible();
});
