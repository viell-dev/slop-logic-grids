/** Ready-made tools from the toolset column, by click and by number. */
import type { Page } from "@playwright/test";
import { expect, test, type Designer } from "./designer";

const ready = (page: Page, name: string) => page.getByRole("navigation", { name: "Toolset" }).getByRole("button", { name, exact: false });

interface Saved { looks: Record<string, Record<string, unknown>>; start: Record<string, { look: string; text?: string; cells?: string[] }> }
/** Each mark of Start by its key, with its look and its text, as the file has them. */
async function saved(designer: Designer): Promise<Record<string, unknown>> {
  const file = JSON.parse((await designer.save()).text) as Saved;
  return Object.fromEntries(Object.entries(file.start).map(([key, { look, text }]) => [key.replace(/\|(g1\/)?/, " "), { ...file.looks[look], ...(text ? { text } : {}) }]));
}

test("a number takes up a ready-made tool, which draws as its rail tool, and a changed setting leaves it", async ({ designer, page }) => {
  await designer.create("Squares", { Columns: 4, Rows: 3 });
  await page.keyboard.press("5");
  await expect(ready(page, "Cage")).toHaveAttribute("aria-pressed", "true");
  await expect(designer.tool("Area")).toHaveAttribute("aria-pressed", "true");
  await designer.drag([[0.5, 0.5], [1.5, 0.5], [1.5, 1.5]]);
  await page.keyboard.type("12");
  await page.keyboard.press("Enter");
  await page.keyboard.press("1");
  await expect(designer.tool("Text")).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByLabel("One character per place")).toBeChecked();
  await designer.drag([[3.5, 2.5]]);
  await page.keyboard.type("7");
  await page.keyboard.press("Enter");
  // Another size is Text with other settings. The number brings the ready-made tool back as it was.
  await page.getByRole("slider", { name: "Size" }).fill("0.8");
  await expect(ready(page, "Given digit")).toHaveAttribute("aria-pressed", "false");
  await page.keyboard.press("1");
  await expect(page.getByRole("slider", { name: "Size" })).toHaveValue("0.6");
  expect(await saved(designer)).toMatchObject({
    "area #1": { outline: "dashes", ink: "auto" },
    "text f:3,2": { ink: "auto", size: 0.6, text: "7" },
  });
});

test("Alt and a number type clues in several colours without leaving the stack", async ({ designer, page }) => {
  await designer.create("Squares", { Columns: 3, Rows: 1 });
  await designer.tool("Grid").click();
  await page.getByRole("button", { name: "Add clues: Columns, top" }).click();
  await page.getByRole("combobox", { name: "Toolset" }).selectOption("Picture clues");
  await page.keyboard.press("2");
  await designer.drag([[0.5, -0.6]]);
  await page.keyboard.type("3");
  // Space opens a slot for the next clue, which closes while the tool changes and is there again for the next key.
  await page.keyboard.press("Space");
  await page.keyboard.press("Alt+4");
  await expect(ready(page, "Clue 2")).toHaveAttribute("aria-pressed", "true");
  await page.keyboard.type("12");
  await page.keyboard.press("Enter");
  // A change of tool before anything is typed leaves no hole either.
  await page.keyboard.press("Alt+6");
  await page.keyboard.press("Alt+2");
  await page.keyboard.type("1");
  // With the pointer it is the same. Another tool than Text ends the typing.
  await ready(page, "Clue 3").click();
  await page.keyboard.type("2");
  await page.keyboard.press("Alt+1");
  await designer.drag([[2.5, 0.5]]);
  const clue = (text: string, backingPaint: string) => expect.objectContaining({ text, backingPaint });
  expect(await saved(designer)).toEqual({
    "text g1.top/f:0;1": clue("3", "#22335c"),
    "text g1.top/f:0;0": clue("12", "#c8452f"),
    "text g1.top/f:1;1": clue("1", "#22335c"),
    "text g1.top/f:1;0": clue("2", "#2f9c95"),
    "fill f:2,0": { paint: "#22335c" },
  });
});

test("Alt and a number write what was typed and take up the tool while the caret shows", async ({ designer, page }) => {
  await designer.create("Squares", { Columns: 3, Rows: 1 });
  await page.keyboard.press("1");
  await designer.drag([[0.5, 0.5]]);
  await page.keyboard.type("4");
  await page.keyboard.press("Alt+2");
  await expect(ready(page, "Answer digit")).toHaveAttribute("aria-pressed", "true");
  await designer.drag([[1.5, 0.5]]);
  await page.keyboard.type("5");
  await page.keyboard.press("Escape");
  expect(await saved(designer)).toEqual({
    "text f:0,0": expect.objectContaining({ ink: "auto", text: "4" }),
    "text f:1,0": expect.objectContaining({ ink: "#2f6fbf", text: "5" }),
  });
});

test("Letter types a word in one go, and a mark goes by the name of the tool in the toolset that is listed", async ({ designer, page }) => {
  await designer.create("Squares", { Columns: 4, Rows: 2 });
  const toolset = page.getByRole("combobox", { name: "Toolset" });
  await toolset.selectOption("Words");
  await page.keyboard.press("1");
  await designer.drag([[0.5, 0.5]]);
  await page.keyboard.type("GRID");
  await page.keyboard.press("Escape");
  const letter = (text: string) => expect.objectContaining({ text, size: 0.6 });
  expect(await saved(designer)).toEqual({ "text f:0,0": letter("G"), "text f:1,0": letter("R"), "text f:2,0": letter("I"), "text f:3,0": letter("D") });
  await page.keyboard.press("v");
  await designer.drag([[1.5, 0.5]]);
  const here = page.getByRole("complementary", { name: "Settings" });
  for (const [name, tool] of [["Words", "Letter"], ["Number grids", "Given digit"], ["Basics", "Digit"]] as const) {
    await toolset.selectOption(name);
    await expect(here.getByText(tool, { exact: true })).toBeVisible();
  }
});

test("Picture clues has a cell and a clue for each colour that cells are painted with, and keeps them while the design is open", async ({ designer, page }) => {
  await designer.create("Squares", { Columns: 3, Rows: 1 });
  await page.getByRole("combobox", { name: "Toolset" }).selectOption("Picture clues");
  await expect(ready(page, "Cell 1")).toHaveAccessibleName("Cell 1, navy");
  await expect(ready(page, "Cell 4")).toHaveCount(0);
  await page.keyboard.press("3");
  await designer.drag([[0.5, 0.5]]);
  await page.getByRole("button", { name: "Own colour" }).click();
  await page.getByRole("textbox", { name: "Code" }).fill("#e07a1f");
  await designer.drag([[1.5, 0.5]]);
  // Nothing is navy, so the new colour takes its place, and red stays under its number.
  await expect(ready(page, "Cell 1")).toHaveAccessibleName("Cell 1, #e07a1f");
  await expect(ready(page, "Clue 1")).toHaveAccessibleName("Clue 1, #e07a1f");
  await page.keyboard.press("Control+z");
  await expect(ready(page, "Cell 1")).toHaveAccessibleName("Cell 1, #e07a1f");
  await expect(ready(page, "Cell 4")).toHaveCount(0);
  // The clue of a colour is a number on a cell of it.
  await ready(page, "Clue 2").click();
  await designer.drag([[2.5, 0.5]]);
  await page.keyboard.type("3");
  await page.keyboard.press("Escape");
  expect(await saved(designer)).toEqual({
    "fill f:0,0": { paint: "#c8452f" },
    "text f:2,0": expect.objectContaining({ backing: "place", backingPaint: "#c8452f", text: "3" }),
  });
});

test("the button in the top bar folds the toolset away, and its keys still work", async ({ designer, page }) => {
  const button = page.getByRole("banner").getByRole("button", { name: "Toolset", exact: true });
  await expect(button).toHaveAttribute("aria-pressed", "true");
  await button.click();
  await expect(button).toHaveAttribute("aria-pressed", "false");
  await expect(page.getByRole("navigation", { name: "Toolset" })).toHaveCount(0);
  await page.keyboard.press("6");
  await expect(designer.tool("Line")).toHaveAttribute("aria-pressed", "true");
  await button.click();
  await expect(ready(page, "Thermometer")).toHaveAttribute("aria-pressed", "true");
});
