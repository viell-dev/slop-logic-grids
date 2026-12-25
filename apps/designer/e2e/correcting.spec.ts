/** A rule that isn't right yet: what is wrong with it, a copy of it, and the way back. */
import type { Page } from "@playwright/test";
import { expect, test } from "./designer";
import { open, outlines, panel, puzzle, row, rulesFor, withEngine } from "./rulesView";

const bench = (page: Page) => page.getByRole("region", { name: "Build a rule" });
const search = (page: Page) => bench(page).getByRole("combobox", { name: "What goes there" });
const fits = (page: Page) => bench(page).getByRole("listbox", { name: "What fits" }).getByRole("option");
const says = (page: Page) => bench(page).getByRole("group", { name: "What it says" });
const blocks = (page: Page) => bench(page).getByRole("group", { name: "The rule" });
const wrong = (page: Page, name: string) => rulesFor(page, name).getByRole("group", { name: "What is wrong" }).getByRole("button");

/** Types what is searched for, and takes the first thing that fits. */
async function put(page: Page, words: string, text: string | RegExp) {
  await expect(search(page)).toBeFocused();
  await page.keyboard.type(words);
  await expect(fits(page).first()).toHaveText(text);
  await page.keyboard.press("Enter");
  await expect(search(page)).toHaveValue("");
}

test.skip(!withEngine, "Only the engine knows what a rule means.");

test("a broken rule tells what is wrong, with the numbers", async ({ designer, page }, info) => {
  await open(designer, puzzle((file) => {
    file.end["text|g1/f:0,0"]!.text = "4";
    file.end["text|g1/f:1,0"]!.text = "2";
  }));
  await expect(rulesFor(page, "Cage")).toContainText(["They add up to 9, not 7."]);
  await expect(rulesFor(page, "Black dot")).toContainText(["End obeys it"]);
  await expect(wrong(page, "everywhere")).toHaveText(["There is more than one 4.", "There is more than one 2."]);
  // The cage and two columns.
  await expect(outlines(page, "overlay")).toHaveCount(3);
  await page.screenshot({ path: info.outputPath("reasons.png") });
  // One reason shows its column, and in there both digits.
  await wrong(page, "everywhere").first().hover();
  await expect(outlines(page, "overlay")).toHaveCount(3);
  await page.screenshot({ path: info.outputPath("one-reason.png") });
  await wrong(page, "everywhere").last().focus();
  await expect(outlines(page, "overlay")).toHaveCount(3);

  // On the workbench it is the same.
  await rulesFor(page, "Cage").getByRole("button", { name: "Take this rule apart into blocks" }).click();
  await expect(says(page)).toContainText("They add up to 9, not 7.");
  await blocks(page).getByRole("button", { name: "is", exact: true }).click();
  await fits(page).filter({ hasText: "is at least" }).click();
  await expect(says(page)).toContainText("The sum of the digits of the cells with a digit in the cage is 9 instead of at most 7.");
  await page.screenshot({ path: info.outputPath("bench.png") });
});

test("a rule is copied for other marks, or to change it", async ({ designer, page }, info) => {
  await open(designer, puzzle((file) => {
    file.looks.open = { shape: "dot", ink: "#1a2030", size: 0.24, open: true };
    file.start["symbol|g1/e:1,1,W"] = { look: "open" };
    file.start["symbol|g1/e:3,0,W"] = { look: "open" };
  }));
  const [black, other] = [rulesFor(page, "Black dot"), rulesFor(page, "Open dot")];
  const copyFor = page.getByRole("group", { name: "Copy it for" });
  await expect(other).toHaveCount(0);
  await black.getByRole("button", { name: "Copy this rule" }).click();
  await expect(copyFor.getByRole("button")).toHaveText(["open dot", "the same marks"]);
  await page.screenshot({ path: info.outputPath("copy.png") });
  await page.keyboard.press("Escape");
  await expect(copyFor).toBeHidden();
  await black.getByRole("button", { name: "Copy this rule" }).click();
  await copyFor.getByRole("button", { name: "open dot" }).click();
  await expect(other).toContainText("there is an open dot between two cells, one digit is");
  await expect(other.getByRole("button", { name: "Take this rule apart into blocks" })).toBeFocused();
  await expect(copyFor).toBeHidden();
  await page.screenshot({ path: info.outputPath("copied.png") });
  await designer.button("Undo").click();
  await expect(other).toHaveCount(0);

  // No other marks have a number to add up to, so this one is copied at once.
  await rulesFor(page, "Cage").getByRole("button", { name: "Copy this rule" }).click();
  await expect(rulesFor(page, "Cage")).toHaveCount(2);
  // A rule of the author opens, and only the copy changes.
  await rulesFor(page, "Cage").last().getByRole("button", { name: "Take this rule apart into blocks" }).click();
  await blocks(page).getByRole("button", { name: "is", exact: true }).click();
  await fits(page).filter({ hasText: "is at least" }).click();
  await expect(says(page)).toContainText("is at least the sum");
  await bench(page).getByRole("button", { name: "Done" }).click();
  await rulesFor(page, "Cage").last().getByRole("button", { name: "Copy this rule" }).click();
  await expect(rulesFor(page, "Cage")).toHaveCount(3);
  await blocks(page).getByRole("button", { name: "is at least", exact: true }).click();
  await fits(page).filter({ hasText: "is at most" }).click();
  await expect(says(page)).toContainText("is at most the sum");
  await expect(rulesFor(page, "Cage")).toContainText(["add up to its number", "is at least the sum", "is at most the sum"]);
});

test("undo leads back to the gap that was filled", async ({ designer, page }) => {
  await open(designer, puzzle());
  await row(page, "Cage").click();
  await panel(page).getByRole("button", { name: "Build your own rule" }).click();
  const selected = blocks(page).locator(".block.selected");
  await put(page, "is", "___ is ___");
  await put(page, "largest", /^the largest over/);
  await expect(selected).toHaveText("a number");
  await put(page, "digit of", "the digit of the cell");
  await expect(selected).toHaveText("a number or a condition");
  await put(page, "3", "3");
  await expect(says(page)).toContainText("the largest of the digits of the cells in the cage is 3.");

  await page.keyboard.press("Control+z");
  await expect(says(page)).toContainText("in the cage equals ___.");
  await expect(selected).toHaveText("a number or a condition");
  await page.keyboard.press("Control+z");
  await expect(selected).toHaveText("a number");
  await page.keyboard.press("Control+z");
  await expect(blocks(page)).not.toContainText("the largest");
  await expect(search(page)).toBeFocused();
  await put(page, "smallest", /^the smallest over/);
  await put(page, "digit of", "the digit of the cell");
  await put(page, "1", "1");
  await expect(says(page)).toContainText("the smallest of the digits of the cells in the cage is 1.");
  // Until nothing was put in yet, and there again.
  for (let k = 0; k < 4; k++) await page.keyboard.press("Control+z");
  await expect(designer.button("Undo")).toBeDisabled();
  await expect(search(page)).toBeFocused();
  for (let k = 0; k < 4; k++) await page.keyboard.press("Control+y");
  await expect(says(page)).toContainText("the smallest of the digits of the cells in the cage is 1.");
});
