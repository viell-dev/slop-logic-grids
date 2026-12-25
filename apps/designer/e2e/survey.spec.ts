/** What all answers have together, on the sheet of the Rules view. */
import type { Page } from "@playwright/test";
import { expect, test } from "./designer";
import { open, panel, prove, puzzle, rulesFor, show, verdict, withEngine, type File } from "./rulesView";

test.skip(!withEngine, "The website without the engine proves nothing.");

const FOLDER = "../../../docs/trials/rules-view/puzzles";
const sheet = (page: Page) => page.getByRole("region", { name: "Puzzle" });
/** What the sheet shows of the answers that aren't all the same: `several`, `some`, `never` or `open`. */
const shown = (page: Page, what: string) => sheet(page).locator(`[data-survey="${what}"]`);
/** What is the same in every answer. It lies on the sheet as End does. */
const same = (page: Page) => sheet(page).locator('[data-layer^="end"] [data-key]');
const all = (page: Page) => panel(page).getByRole("group", { name: "On the sheet" }).getByRole("button", { name: "All answers" });
const survey = (page: Page) => panel(page).locator(".survey");
const without = (rule: number) => (file: File) => { file.meaning!.rules.splice(rule, 1); };
/** So many numbers, none twice in a row or column. The engine takes seconds to go through all that can stand somewhere. */
const wide = (size: number) => puzzle((file) => {
  Object.assign(file, { start: {}, end: {}, play: { answers: { Write: { choices: "123456789" } } } });
  Object.assign(file.grids.g1!, { cells: Array.from({ length: size }, (_, y) => [y, 0, size - 1]) });
  Object.assign(file.meaning!, { marks: {}, rules: file.meaning!.rules.slice(0, 1), numbers: { from: 1, to: size } });
});

test("all answers together show what is still open, and change nothing", async ({ designer, page }, info) => {
  await open(designer, puzzle(without(-1)));
  const { text: before } = await designer.save();
  await prove(page).click();
  await expect(verdict(page)).toContainText("More than one answer");
  await all(page).click();
  await expect(survey(page)).toContainText("1 of 25 cells is the same in every answer.");
  await expect(survey(page)).toContainText("Two of these in different cells needn't go together.");
  await expect(same(page)).toHaveText(["3"]);
  await expect(shown(page, "several")).toHaveCount(24);
  await expect(shown(page, "open")).toHaveCount(0);
  // A cage of two cells adds up to 3.
  await expect(shown(page, "several").filter({ hasText: /^12$/ })).toHaveCount(4);
  await page.screenshot({ path: info.outputPath("all.png") });
  await page.getByRole("button", { name: "Hide the answer" }).click();
  await expect(shown(page, "several")).toHaveCount(0);
  await expect(same(page)).toHaveCount(0);
  await all(page).click();
  await expect(shown(page, "several")).toHaveCount(24);
  expect((await designer.save()).text).toBe(before);

  // It is for the author alone, and only in Rules.
  for (const drawing of ["Start", "End", "Play"]) {
    await designer.button(drawing).click();
    await expect(shown(page, "several").first()).toBeHidden();
    await expect(page.locator("[data-survey]:visible")).toHaveCount(0);
  }
  await show(designer);
  await all(page).click();
  await expect(shown(page, "several")).toHaveCount(24);
  await rulesFor(page, "Cage").getByRole("button", { name: "Remove this rule" }).click();
  await expect(shown(page, "several")).toHaveCount(0);
  await expect(survey(page)).toHaveCount(0);
});

test("a line is strong, pale or crossed out", async ({ designer, page }, info) => {
  await open(designer, puzzle(without(-1), "birch-hill", FOLDER));
  await prove(page).click();
  await expect(verdict(page)).toContainText("More than one answer");
  await all(page).click();
  await expect(survey(page)).toContainText("12 of 24 sides are the same in every answer.");
  await expect(survey(page)).toContainText("Strong: in every answer. Pale: in some answers.");
  await expect(survey(page)).toContainText("×: nothing there.");
  for (const what of ["some", "never"]) await expect(shown(page, what)).toHaveCount(1);
  await expect(same(page)).not.toHaveCount(0);
  await page.screenshot({ path: info.outputPath("line.png") });
});

test("digits and shades can be looked at one after the other", async ({ designer, page }, info) => {
  await open(designer, puzzle(without(-1), "stonefruit", FOLDER));
  await prove(page).click();
  await expect(verdict(page)).toContainText("More than one answer");
  await all(page).click();
  const layers = panel(page).getByRole("group", { name: "What to look at in all answers" });
  await expect(layers.getByRole("button")).toHaveText(["Digits", "Shades"]);
  await expect(survey(page)).toContainText("Every answer has the same here.");
  await expect(same(page)).toHaveCount(10);
  await layers.getByRole("button", { name: "Shades" }).click();
  await expect(survey(page)).toContainText("12 of 16 cells are the same in every answer.");
  await expect(shown(page, "some")).toHaveCount(1);
  // Shades that look the same share one shape.
  await expect(same(page)).toHaveCount(0);
  await expect(sheet(page).locator('[data-layer^="end"] path')).not.toHaveCount(0);
  await page.screenshot({ path: info.outputPath("shades.png") });
});

test("a search that isn't finished says so, stops at once and goes on", async ({ designer, page }, info) => {
  // That is a lot to go through, so that a slow browser can stop it before it is over.
  test.slow();
  await open(designer, wide(18));
  await prove(page).click();
  await expect(verdict(page)).toContainText("More than one answer");
  await all(page).click();
  await expect(survey(page)).toContainText("Going through the answers …");
  // Most cells are done only shortly before the end, so nothing waits for them here.
  await expect(survey(page)).toContainText(/ of 324 cells (is|are) done\./);
  await expect(shown(page, "open").first()).toContainText("?");
  await panel(page).getByRole("button", { name: "Stop" }).click();
  await expect(survey(page)).toContainText("Stopped.", { timeout: 1000 });
  await expect(survey(page)).toContainText("?: nobody knows yet what else can be there.");
  await expect(survey(page)).not.toContainText("the same in every answer");
  const left = await shown(page, "open").count();
  expect(left).toBeGreaterThan(0);
  await page.screenshot({ path: info.outputPath("stopped.png") });
  // It goes on while the author looks at the drawing, and nothing that was known gets lost.
  await panel(page).getByRole("button", { name: "Go on" }).click();
  await designer.button("Start").click();
  await show(designer);
  await all(page).click();
  await expect.poll(() => shown(page, "open").count()).toBeLessThanOrEqual(left);
  await expect(survey(page)).toContainText("None of 324 cells is the same in every answer.", { timeout: 60_000 });
  await expect(shown(page, "open")).toHaveCount(0);
  await expect(shown(page, "several").first()).toHaveText("1–18");
});
