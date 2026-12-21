import { readFileSync } from "node:fs";
import { newDesign } from "../src/document/newDesign";
import { writeDesign } from "../src/document/writeFile";
import { expect, test, type Designer } from "./designer";
import { text } from "./marks";

const name = "Show mistakes at once";
const example = (file: string) => readFileSync(new URL(`../examples/${file}.json`, import.meta.url), "utf8");

async function play(designer: Designer, file: string) {
  await designer.chooseFile(file);
  await designer.button("Fit").click();
}

test("a mismatch offers the switch, which remembers the choice, leaves notes alone and never announces a match", async ({ page, designer }, info) => {
  const { button, sheet } = designer;
  const helper = page.getByRole("switch", { name });
  const errors = sheet.locator("[data-mistake]");
  await page.goto("./?play");
  await play(designer, example("binary-strip"));
  await expect(helper).not.toBeChecked();
  await designer.drag([[0.5, 1.5]]);
  await page.keyboard.press("0");
  await button("Check").click();
  await expect(errors).toHaveCount(0);
  await button(name).click();
  await expect(helper).toBeChecked();
  await expect(errors).toHaveAttribute("data-mistake", "Write");
  await expect(page.locator(".result")).toContainText("It may be unfinished.");
  await page.screenshot({ path: info.outputPath("digit.png") });
  await button("Undo").click();
  await expect(errors).toHaveCount(0);
  await page.keyboard.press("Shift+0");
  await expect(errors).toHaveCount(0);
  await page.keyboard.press("1");
  await expect(errors).toHaveCount(0);
  await button("Puzzles").click();
  await page.reload();
  await play(designer, example("one-star-per-region"));
  await expect(helper).toBeChecked();
  await designer.drag([[0.5, 0.5]]);
  await expect(errors).toHaveAttribute("data-mistake", "Place");
  await helper.uncheck();
  await expect(errors).toHaveCount(0);
  await helper.check();
  await expect(errors).toHaveCount(1);
  await designer.drag([[0.5, 0.5]], "right");
  for (const [y, x] of [3, 0, 2, 4, 1].entries()) await designer.drag([[x + 0.5, y + 0.5]]);
  await expect(errors).toHaveCount(0);
  await expect(page.locator(".result")).toHaveCount(0);
  await button("Check").click();
  await expect(page.getByText("Solved!")).toBeVisible();
});

test("in Design, wait for the end of a word or a stroke", async ({ page, designer }, info) => {
  const { button, sheet } = designer;
  const design = newDesign({ kind: "square", columns: 3, rows: 1 });
  design.end.set("text|g1/f:0,0", text("AB"));
  await designer.load(writeDesign(design));
  await expect(designer.message()).toContainText("Opened");
  await button("Play").click();
  await page.getByRole("switch", { name }).check();
  await page.keyboard.type("AA");
  await expect(sheet.locator("[data-mistake]")).toHaveCount(0);
  await page.keyboard.press("ArrowRight");
  await expect(sheet.locator("[data-mistake]")).toHaveAttribute("data-mistake", "Write");
  await page.keyboard.press("ArrowLeft");
  await page.keyboard.type("AB");
  await page.keyboard.press("ArrowRight");
  await expect(sheet.locator("[data-mistake]")).toHaveCount(0);

  await page.goto("./?play");
  await play(designer, example("split-colour-picture"));
  await page.keyboard.press("1");
  await designer.press([2.5, 0.5]);
  await designer.move([8.5, 0.5]);
  await expect(sheet.locator("[data-mistake]")).toHaveCount(0);
  await page.mouse.up();
  await expect(sheet.locator("[data-mistake]")).toHaveAttribute("data-mistake", "Shade");
  await page.screenshot({ path: info.outputPath("overshoot.png") });
  await button("Undo").click();
  await expect(sheet.locator("[data-mistake]")).toHaveCount(0);
});

test("a shorter word is fine, crossing into a second word outlines the highlight", async ({ page, designer }, info) => {
  await page.goto("./?play");
  await play(designer, example("cut-out-word-search"));
  await page.getByRole("switch", { name }).check();
  await designer.drag([[3.5, 1.5], [3.5, 3.5]]);
  await designer.drag([[2.5, 3.5], [2.5, 0.5]]);
  await expect(designer.sheet.locator("[data-mistake]")).toHaveCount(0);
  await designer.drag([[0.5, 3.5], [3.5, 3.5], [3.5, 4.5]]);
  await expect(designer.sheet.locator("[data-mistake]")).toHaveAttribute("data-mistake", "Connect");
  await page.screenshot({ path: info.outputPath("words.png") });
});

test("the painted area gives away no part of the border, and drawing it clears the outline", async ({ page, designer }, info) => {
  await page.goto("./?play");
  await play(designer, example("rectangle-division"));
  const errors = designer.sheet.locator("[data-mistake]");
  await page.getByRole("switch", { name }).check();
  await designer.drag([[0.5, 0.5], [2.5, 0.5], [2.5, 1.5], [0.5, 1.5]]);
  await expect(errors).toHaveCount(0);
  await designer.drag([[0.5, 1.5], [0.5, 2.5], [2.5, 2.5]]);
  await expect(errors).toHaveAttribute("data-mistake", "area");
  await page.screenshot({ path: info.outputPath("merged.png") });
  await designer.drag([[0, 2], [3, 2]]);
  await expect(errors).toHaveCount(0);
  await designer.drag([[1, 0], [1, 2]]);
  await expect(errors).toHaveAttribute("data-mistake", "Divide");
  await page.screenshot({ path: info.outputPath("border.png") });
});

test("a traced detour clears on undo, even with an unfinished loop", async ({ page, designer }, info) => {
  await designer.load(example("seven-by-seven-loop"));
  await expect(designer.message()).toContainText("Opened");
  await designer.button("Play").click();
  await designer.button("The loop matters").click();
  await designer.button("Fit").click();
  await page.getByRole("switch", { name }).check();
  await designer.drag([[1, 1], [3, 1]]);
  await expect(designer.sheet.locator("[data-mistake]")).toHaveCount(0);
  await designer.drag([[3, 1], [3, 2]]);
  await expect(designer.sheet.locator("[data-mistake]")).toHaveAttribute("data-mistake", "Trace");
  await page.screenshot({ path: info.outputPath("turn.png") });
  await designer.button("Undo").click();
  await expect(designer.sheet.locator("[data-mistake]")).toHaveCount(0);
});
