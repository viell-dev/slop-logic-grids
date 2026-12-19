/** The Eraser: a click on the top mark, a drag over many, and the kinds that it takes. */
import { expect, test } from "./designer";
import { cage, dot, fill, panel, saved, STACK, start, text, thermometer } from "./marks";

test("a click erases the top mark, the next click the one below, and each is one step", async ({ designer, page }) => {
  await start(designer, STACK, "e");
  await page.mouse.move(...(await designer.at([1.5, 1.5])));
  await expect(designer.where()).toContainText("Text “5”");
  // The mark that a click would take has a faint outline, and nothing goes before the button is let go.
  await expect(designer.sheet.locator("[data-layer=overlay] *").first()).toBeAttached();
  await page.mouse.down();
  await designer.expectMarks(Object.keys(STACK));
  await page.mouse.up();
  await expect(designer.message()).toHaveText("Text “5” erased");
  await designer.expectMarks(["area|#1", "fill|g1/f:1,1", "line|#2"]);
  await expect(designer.where()).toContainText("Line");
  await page.mouse.click(...(await designer.at([1.5, 1.5])));
  await designer.expectMarks(["area|#1", "fill|g1/f:1,1"]);
  await page.mouse.click(...(await designer.at([4.5, 4.5])));
  await expect(designer.message()).toHaveText("There is nothing to erase there");
  await page.keyboard.press("Control+z");
  await designer.expectMarks(["area|#1", "fill|g1/f:1,1", "line|#2"]);
  await page.keyboard.press("Control+z");
  await designer.expectMarks(Object.keys(STACK));
});

test("a drag erases what it passes over and nothing else, backing up brings it back, and Esc all of it", async ({ designer, page }) => {
  const row = { "fill|g1/f:1,1": fill("#2f9c95"), "fill|g1/f:2,1": fill("#2f9c95"), "text|g1/f:2,1": text("4"), "symbol|g1/e:2,1,W": dot };
  const others = { "fill|g1/f:1,2": fill("#22335c"), "text|g1/f:2,2": text("6"), "area|#1": cage("1,1", "1,2"), "line|#2": thermometer("3,0", "3,1", "3,2", "3,3") };
  await start(designer, { ...row, ...others }, "e");
  await designer.press([0.5, 1.6]);
  await designer.move([2.5, 1.6]);
  await designer.expectMarks(Object.keys(others));
  await designer.move([1.5, 1.6]);
  await designer.expectMarks([...Object.keys(others), "fill|g1/f:2,1", "text|g1/f:2,1", "symbol|g1/e:2,1,W"]);
  await page.keyboard.press("Escape");
  await designer.expectMarks([...Object.keys(row), ...Object.keys(others)]);
  await page.mouse.up();
  // The right button does the same, and the whole drag is one step.
  await designer.drag([[0.5, 1.6], [3.5, 1.6]], "right");
  const left = await saved(designer);
  expect([...left.keys()].sort()).toEqual(["area|#1", "fill|g1/f:1,2", "line|#2", "line|#3", "text|g1/f:2,2"]);
  expect([left.get("area|#1"), left.get("line|#2"), left.get("line|#3")]).toMatchObject([{ cells: ["g1/f:1,2"] }, { runs: [["g1/f:3,0", "g1/f:3,1"]] }, { runs: [["g1/f:3,2", "g1/f:3,3"]] }]);
  await page.keyboard.press("Control+z");
  await designer.expectMarks([...Object.keys(row), ...Object.keys(others)]);
});

test("kinds that are switched off stay, for clicks, drags and the keyboard", async ({ designer, page }) => {
  await start(designer, STACK, "e");
  const kind = (name: string) => panel(page).getByRole("checkbox", { name, exact: true });
  await expect(kind("Texts")).toBeChecked();
  await panel(page).getByRole("button", { name: "None" }).click();
  await page.mouse.move(...(await designer.at([1.5, 1.5])));
  await expect(designer.where()).toContainText("every kind is switched off");
  await kind("Fills").check();
  await designer.drag([[0.5, 1.5], [3.5, 1.5]]);
  await designer.expectMarks(["area|#1", "line|#2", "text|g1/f:1,1"]);
  await kind("Areas").check();
  await page.mouse.click(...(await designer.at([1.5, 1.5])));
  await designer.expectMarks(["line|#2", "text|g1/f:1,1"]);
  // Other tools leave the kinds as they were, and Enter erases where the keyboard's cursor is.
  await page.keyboard.press("v");
  await page.keyboard.press("e");
  await expect(kind("Texts")).not.toBeChecked();
  await panel(page).getByRole("button", { name: "All" }).click();
  await designer.sheet.focus();
  // The first arrow shows the cursor, on the first cell.
  for (const way of ["Right", "Right", "Down"]) await page.keyboard.press(`Arrow${way}`);
  await expect(designer.where()).toContainText("row 2 · column 2 · Text “5”");
  await page.keyboard.press("Enter");
  await designer.expectMarks(["line|#2"]);
  await page.keyboard.press("Enter");
  await designer.expectMarks([]);
});
