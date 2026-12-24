/** The workbench of the Rules view: a rule that nobody has made ready is built from blocks. */
import type { Page } from "@playwright/test";
import { expect, test } from "./designer";
import { add, bare, clickAt, offers, open, outlines, panel, prove, puzzle, row, rulesFor, verdict, withEngine, type File } from "./rulesView";

const bench = (page: Page) => page.getByRole("region", { name: "Build a rule" });
const search = (page: Page) => bench(page).getByRole("combobox", { name: "What goes there" });
const fits = (page: Page) => bench(page).getByRole("listbox", { name: "What fits" }).getByRole("option");
const blocks = (page: Page) => bench(page).getByRole("group", { name: "The rule" });
const says = (page: Page) => bench(page).getByRole("group", { name: "What it says" });
const own = (page: Page) => panel(page).getByRole("button", { name: "Build your own rule" });
const zoom = (page: Page) => page.getByRole("region", { name: "Puzzle" }).evaluate((host) => new DOMMatrix(getComputedStyle(host.querySelector(".world")!).transform).a);
/** Types what is searched for, and takes the first thing that fits. */
async function put(page: Page, words: string, text: string | RegExp) {
  await expect(search(page)).toBeFocused();
  await page.keyboard.type(words);
  await expect(fits(page).first()).toHaveText(text);
  await page.keyboard.press("Enter");
  await expect(search(page)).toHaveValue("");
}

test.skip(!withEngine, "Blocks are what the engine offers.");

test("a rule is built with the keyboard alone, while End tests it", async ({ designer, page }, info) => {
  await open(designer, puzzle());
  const before = await zoom(page);
  await row(page, "Cage").focus();
  await page.keyboard.press("Enter");
  await expect(offers(page, "Cage").getByRole("listitem").first()).toBeVisible();
  await own(page).focus();
  await page.keyboard.press("Enter");
  await expect(blocks(page)).toContainText("for every cage among all cages");
  // The whole puzzle stays in sight above the panel.
  await expect.poll(() => zoom(page)).toBeLessThan(before);

  await put(page, "is", "___ is ___");
  await put(page, "largest", /^the largest over/);
  await page.screenshot({ path: info.outputPath("gaps.png") });
  await put(page, "digit of", "the digit of the cell");
  await put(page, "3", "3");
  await expect(says(page)).toContainText("For every cage, the largest of the digits of the cells in the cage is 3.");
  await expect(says(page)).toContainText("End breaks it in 2 places.");
  await expect(outlines(page, "overlay")).toHaveCount(2);
  await page.screenshot({ path: info.outputPath("built.png") });

  // Nothing is missing any more, so another Enter closes the panel, and the keyboard stays at the rule.
  await page.keyboard.press("Enter");
  await expect(bench(page)).toBeHidden();
  await expect(rulesFor(page, "Cage").last().getByRole("button", { name: "Change this rule" })).toBeFocused();
  await expect.poll(() => zoom(page)).toBe(before);
  const { meaning } = JSON.parse((await designer.save()).text) as File;
  expect(meaning!.rules).toHaveLength(4);
  await page.reload();
  await designer.button("Rules").click();
  await expect(rulesFor(page, "Cage").last()).toContainText("the largest of the digits of the cells in the cage is 3.");
});

test("a puzzle whose rule nobody has made ready gets its verdict", async ({ designer, page }, info) => {
  await open(designer, puzzle(undefined, "fireflies"));
  await panel(page).getByRole("button", { name: "Add a rule" }).click();
  await add(page, offers(page, "everywhere"), "In every row or column, the number of cells with firefly is 1.");
  await panel(page).getByRole("button", { name: "Add a rule" }).click();
  await own(page).click();
  // A cell is yellow exactly where a firefly is beside it.
  await put(page, "all cells", "all cells");
  await put(page, "is", "___ is ___");
  await put(page, "has a shade", "the cell has a shade");
  await put(page, "at least one cell", /^for at least one cell B among cells touching cell A/);
  await page.screenshot({ path: info.outputPath("cells.png") });
  await put(page, "has a firefly", "cell B has a firefly");
  await expect(says(page)).toContainText("End obeys it");
  await page.screenshot({ path: info.outputPath("fireflies.png") });
  await page.keyboard.press("Escape");
  await prove(page).click();
  await expect(verdict(page)).toContainText("Exactly one answer");
  await expect(verdict(page)).toContainText("It is the one in End.");
});

test("a ready-made rule is taken apart and changed with the mouse", async ({ designer, page }, info) => {
  await open(designer, puzzle());
  const cage = rulesFor(page, "Cage");
  await cage.getByRole("button", { name: "Take this rule apart into blocks" }).click();
  await expect(says(page)).toContainText("The digits in a cage add up to its number.");
  // Looking at its blocks changes nothing.
  await blocks(page).getByRole("button", { name: "is", exact: true }).click();
  await expect(fits(page).filter({ hasText: "is at least" })).toBeVisible();
  await page.screenshot({ path: info.outputPath("apart.png") });
  await expect(designer.button("Undo")).toBeDisabled();
  await fits(page).filter({ hasText: "is at least" }).click();
  await expect(says(page)).toContainText("the number written on the cage is at least the sum of the digits");
  await expect(says(page)).toContainText("End obeys it");
  await bench(page).getByRole("button", { name: "Done" }).click();
  await expect(cage.getByRole("button", { name: "Change this rule" })).toBeFocused();
  await prove(page).click();
  await expect(verdict(page)).toContainText("More than one answer");

  // Undo has the ready-made rule again, also while its blocks are there.
  await cage.getByRole("button", { name: "Change this rule" }).click();
  await expect(blocks(page)).toContainText("is at least");
  await page.keyboard.press("Control+z");
  await expect(blocks(page)).not.toContainText("is at least");
  await expect(says(page)).toContainText("The digits in a cage add up to its number.");
  await page.keyboard.press("Control+y");
  await expect(blocks(page)).toContainText("is at least");
  await cage.getByRole("button", { name: "Remove this rule" }).click();
  await expect(bench(page)).toBeHidden();
  await expect(cage).toHaveCount(0);
});

test("a familiar rule in disguise is told to the author, and stays as it is", async ({ designer, page }, info) => {
  await open(designer, puzzle());
  const cage = rulesFor(page, "Cage");
  await cage.getByRole("button", { name: "Take this rule apart into blocks" }).click();
  await blocks(page).getByRole("button", { name: "is", exact: true }).click();
  await fits(page).filter({ hasText: "is at least" }).click();
  await expect(says(page)).toContainText("End obeys it");
  await blocks(page).getByRole("button", { name: "is at least", exact: true }).click();
  await fits(page).filter({ hasText: /^is$/ }).click();
  const told = "In this puzzle, this is the same as: The digits in a cage add up to its number.";
  await expect(says(page)).toContainText(told);
  await page.screenshot({ path: info.outputPath("familiar.png") });
  await bench(page).getByRole("button", { name: "Done" }).click();
  await expect(cage).toContainText("the number written on the cage equals the sum of the digits");
  await expect(cage).toContainText(told);
  await page.screenshot({ path: info.outputPath("told.png") });
  const { meaning } = JSON.parse((await designer.save()).text) as File;
  expect(JSON.stringify(meaning!.rules)).not.toContain("add up");
});

test("a click on the sheet puts a mark into the rule", async ({ designer, page }, info) => {
  await open(designer, puzzle(bare));
  await panel(page).getByRole("button", { name: "Add a rule" }).click();
  await own(page).click();
  await expect(search(page)).toBeFocused();
  // A click on a dot, which lies between two cells of the third row.
  await clickAt(page, [1.5, 4]);
  await expect(blocks(page)).toContainText("for every black dot among");
  await expect(outlines(page, "selection")).toHaveCount(1);
  await page.screenshot({ path: info.outputPath("dots.png") });
  await page.keyboard.press("Escape");
  await expect(rulesFor(page, "Black dot")).toHaveCount(1);
  // The words of a rule can be taken over into the text for the player.
  await expect(designer.button("Undo")).toBeEnabled();
});

test("an unfinished rule is kept, and Prove says what is missing", async ({ designer, page }, info) => {
  await open(designer, puzzle());
  await row(page, "Cage").click();
  await own(page).click();
  await put(page, "is", "___ is ___");
  await put(page, "sum", /^the sum over/);
  await bench(page).getByRole("button", { name: "Done" }).click();
  const rule = rulesFor(page, "Cage").last();
  await expect(rule).toContainText("Something is missing here");
  await expect(prove(page)).toBeDisabled();
  await expect(panel(page)).toContainText("A rule isn't finished yet. Something is missing here:");
  await page.screenshot({ path: info.outputPath("unfinished.png") });
  const saved = (await designer.save()).text;
  await open(designer, saved);
  await rulesFor(page, "Cage").last().getByRole("button", { name: "Change this rule" }).click();
  // It goes on at the gap.
  await put(page, "digit of", "the digit of the cell");
  await put(page, "number", "the number written on the cage");
  await expect(says(page)).toContainText("End obeys it");
  await expect(prove(page)).toBeEnabled();
});

test("a rule that nothing was put into isn't kept, and parts are taken out one by one", async ({ designer, page }) => {
  await open(designer, puzzle());
  await row(page, "Cage").click();
  await own(page).click();
  await expect(search(page)).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(bench(page)).toBeHidden();
  await expect(rulesFor(page, "Cage")).toHaveCount(1);
  await expect(designer.button("Undo")).toBeDisabled();

  await rulesFor(page, "Cage").getByRole("button", { name: "Take this rule apart into blocks" }).click();
  const number = blocks(page).locator(".block:not(.truth)", { hasText: /^the number written on/ });
  await number.getByRole("button", { name: "the cage", exact: true }).click();
  await page.keyboard.press("Delete");
  await expect(number).toContainText("a place");
  await expect(says(page)).toContainText("Say on which one.");
  // What is empty goes with what is around it, until nothing is left.
  await page.keyboard.press("Backspace");
  await expect(number).toHaveCount(0);
  await expect(says(page)).toContainText("Something is missing here");
  await page.keyboard.press("Backspace");
  await expect(blocks(page).getByRole("button", { name: "what has to hold" })).toBeVisible();
  await blocks(page).getByText("for every").click();
  await page.keyboard.press("Delete");
  await page.keyboard.press("Escape");
  await expect(rulesFor(page, "Cage")).toHaveCount(0);
  await expect(panel(page)).toContainText("No rule speaks about: cage.");
});

test("the sentence of a rule goes into the text for the player", async ({ designer, page }) => {
  await open(designer, puzzle(bare));
  await panel(page).getByRole("button", { name: "Add a rule" }).click();
  await add(page, offers(page, "everywhere"), "No digit repeats in a row or column.");
  await rulesFor(page, "everywhere").getByRole("button", { name: "Put this sentence into the text for the player" }).click();
  await expect(page.getByRole("complementary", { name: "Rules for the player" })).toContainText("No digit repeats in a row or column.");
});
