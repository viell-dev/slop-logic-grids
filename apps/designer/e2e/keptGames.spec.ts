import { newDesign } from "../src/document/newDesign";
import { writeDesign } from "../src/document/writeFile";
import { Designer, expect, test } from "./designer";
import { text } from "./marks";

function inOrder() {
  const design = newDesign({ kind: "square", columns: 4, rows: 1 });
  design.title = "In order";
  design.rules = "Write the missing digits.";
  design.end.set("text|g1/f:0,0", text("1"));
  design.end.set("text|g1/f:1,0", text("2"));
  return design;
}

test("a second tab cannot overwrite the game, and can continue when the first moves on", async ({ designer, page }, info) => {
  const file = writeDesign(inOrder());
  await designer.button("Player").click();
  await designer.chooseFile(file);
  await expect(designer.sheet).toBeVisible();
  const other = new Designer(await page.context().newPage());
  await other.open();
  await other.page.goto("./?play");
  const resume = other.page.getByRole("button", { name: /In order/ });
  await other.chooseFile(file);
  await expect(other.page.getByRole("alert")).toContainText("open in another tab");
  await expect(other.sheet).toHaveCount(0);
  await other.page.screenshot({ path: info.outputPath("other-tab.png") });
  await page.keyboard.press("Tab");
  await page.keyboard.press("1");
  await page.keyboard.press("Tab");
  await page.keyboard.press("Shift+Digit3");
  await expect(designer.sheet.locator('[data-note="corner"]')).toHaveText("3");
  // The list can be cancelled. Looking at it must not release the current puzzle.
  await designer.button("Open").click();
  await resume.click();
  await expect(other.page.getByRole("alert")).toContainText("open in another tab");
  await page.keyboard.press("Escape");
  await page.reload();
  await expect(designer.sheet.locator('[data-note="corner"]')).toHaveText("3");
  await designer.button("Open").click();
  const next = inOrder();
  next.title = "Another one";
  await designer.chooseFile(writeDesign(next));
  await expect(page.locator(".title")).toContainText("Another one");
  await resume.click();
  await expect(other.sheet.locator('[data-note="corner"]')).toHaveText("3");
  await other.button("Undo").click();
  await expect(other.sheet).toHaveText("1");
  await other.page.keyboard.press("2");
  await other.page.close();
  await designer.button("Open").click();
  await designer.chooseFile(file);
  await expect(designer.sheet).toHaveText("12");
});

test("when the browser denies a lock, Play warns and leaves the saved answers alone", async ({ designer, page }) => {
  await designer.button("Player").click();
  await designer.chooseFile(writeDesign(inOrder()));
  await expect(designer.sheet).toBeVisible();
  await page.keyboard.press("Tab");
  await page.keyboard.press("1");
  await page.addInitScript(() => {
    if (sessionStorage.getItem("denied")) return;
    sessionStorage.setItem("denied", "yes");
    Object.defineProperty(navigator, "locks", { value: undefined });
  });
  await page.reload();
  await expect(page.getByRole("alert")).toContainText("could not save");
  await expect(designer.sheet).toHaveText("1");
  await designer.button("Undo").click();
  await expect(designer.sheet).toHaveText("");
  await page.reload();
  await expect(designer.sheet).toHaveText("1");
  await expect(page.getByRole("alert")).toHaveCount(0);
});

test("a reload finds the puzzle as soon as it shows", async ({ designer, page }) => {
  await designer.button("Player").click();
  await expect(page.getByText("Puzzles you open to play will appear here.")).toBeVisible();
  // Something else keeps the browser's store busy for a while.
  await page.evaluate(() => new Promise<void>((held, failed) => {
    const asked = indexedDB.open("logic-grids-puzzles");
    asked.onerror = () => failed(asked.error);
    asked.onsuccess = () => {
      const entries = asked.result.transaction("entries", "readwrite").objectStore("entries");
      const until = performance.now() + 1000;
      const hold = () => { if (performance.now() < until) entries.count().onsuccess = hold; };
      hold();
      held();
    };
  }));
  await designer.chooseFile(writeDesign(inOrder()));
  await expect(designer.sheet).toBeVisible();
  await page.reload();
  await expect(designer.sheet).toHaveText("");
});

const trials = ({ page }: Designer) => page.evaluate(() =>
  Object.keys(localStorage).filter((key) => /\/trial(\/view)?$/.test(key)).sort());

test("trying changed clues replaces the trial, and deleting and restoring the design takes its trial too", async ({ designer, page }) => {
  const design = inOrder();
  const { button, sheet } = designer;
  await designer.load(writeDesign(design));
  await expect(designer.message()).toContainText("Opened");
  const here = () => trials(designer);
  for (const clue of ["6", "5", "4"]) {
    await page.keyboard.press("t");
    await designer.drag([[3.5, 0.5]]);
    await page.keyboard.press(clue);
    await page.keyboard.press("Enter");
    await button("Play").click();
    await expect(button("Undo")).toBeDisabled();
    await page.keyboard.press("Tab");
    await page.keyboard.press("1");
    await expect(sheet).toContainText(clue);
    await expect(button("Undo")).toBeEnabled();
    await button("Start").click();
    expect(await here()).toHaveLength(2);
  }
  const keys = await here();
  expect(keys[1]).toBe(keys[0] + "/view");
  await designer.create("Squares", { Columns: 2, Rows: 2 });
  await button("Open").click();
  const list = page.getByRole("dialog");
  const remove = list.getByRole("button", { name: "Delete “In order”" });
  await remove.click();
  const back = list.getByRole("button", { name: "Undo" });
  await expect(back).toBeVisible();
  expect(await here()).toEqual([]);
  await back.click();
  await list.getByRole("button", { name: /^In order/ }).click();
  await expect(designer.message()).toContainText("Opened");
  await button("Play").click();
  await expect(sheet).toContainText("1");
  await expect(button("Undo")).toBeEnabled();
  expect(await here()).toEqual(keys);
  await button("Start").click();
  await designer.create("Squares", { Columns: 2, Rows: 2 });
  await button("Open").click();
  await remove.click();
  await expect(back).toBeVisible();
  await page.reload();
  await expect(sheet).toBeVisible();
  expect(await here()).toEqual([]);
});

test("first launch clears obsolete trials and keeps the current trial, its view and Player's game", async ({ designer, page }) => {
  const design = inOrder();
  const file = writeDesign(design);
  await designer.button("Player").click();
  await designer.chooseFile(file);
  await expect(designer.sheet).toBeVisible();
  await page.keyboard.press("Tab");
  await page.keyboard.press("2");
  await designer.button("Designer").click();
  await designer.load(file);
  await expect(designer.message()).toContainText("Opened");
  await designer.button("Play").click();
  await page.keyboard.press("Tab");
  await page.keyboard.press("1");
  await designer.button("Zoom out").click();
  const view = await designer.view();
  const current = await trials(designer);
  expect(current).toHaveLength(2);
  await page.evaluate((id) => {
    localStorage.removeItem("logic-grids/trials-cleaned/1");
    for (const old of [id, "deleted"]) {
      const key = "logic-grids/play/1/" + old + "/-1.42/trial";
      localStorage.setItem(key, "old");
      localStorage.setItem(key + "/view", "old");
    }
  }, design.id);
  await page.reload();
  await expect(designer.button("Check")).toBeVisible();
  await expect.poll(() => trials(designer)).toEqual(current);
  await expect(designer.sheet).toHaveText("1");
  await expect.poll(() => designer.view()).toEqual(view);
  await designer.button("Player").click();
  await expect(designer.sheet).toHaveText("2");
});
