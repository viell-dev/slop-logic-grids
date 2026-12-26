/** Designs that the browser keeps: what is there after it was closed, the list of them, and one design in two tabs. */
import type { Page } from "@playwright/test";
import { Designer, expect, test } from "./designer";

const state = (page: Page) => page.locator(".title small");
const settled = (page: Page) => expect(state(page)).toHaveAttribute("aria-busy", "false");
const list = (page: Page) => page.getByRole("dialog", { name: "Open" });
/** The designs in the list by their names, as the last one changed comes first. */
const names = (page: Page) => list(page).getByRole("listitem").locator("b");

/** Another tab of the same browser. */
async function another(designer: Designer): Promise<Designer> {
  const tab = new Designer(await designer.page.context().newPage());
  await tab.open();
  return tab;
}
/** The same design in another tab. */
async function again(designer: Designer, name: string): Promise<Designer> {
  const tab = await another(designer);
  await tab.page.keyboard.press("Control+o");
  await list(tab.page).getByRole("button", { name }).first().click();
  await expect(tab.message()).toHaveText(`Opened “${name}”`);
  return tab;
}
async function title(designer: Designer, words: string): Promise<void> {
  await designer.page.getByLabel("Title").fill(words);
  await designer.page.keyboard.press("Enter");
}

test("what was drawn is there after the browser was closed in the middle of a stroke", async ({ designer, page }) => {
  await expect(state(page)).toHaveText("");
  await title(designer, "Half done");
  await designer.drag([[0.5, 0.5], [2.5, 0.5]]);
  await expect(state(page)).toHaveText("Kept in this browser");
  await settled(page);
  await designer.press([0.5, 4.5]);
  await designer.move([2.5, 4.5]);
  await page.close();
  const tab = await another(designer);
  await expect(tab.message()).toHaveText("“Half done”, as you left it");
  await tab.expectMarks(["fill|g1/f:0,0", "fill|g1/f:1,0", "fill|g1/f:2,0"]);
  await expect(state(tab.page)).toHaveText("Kept in this browser");
  // It goes on as the same design.
  await tab.drag([[0.5, 1.5]]);
  await settled(tab.page);
  await tab.page.keyboard.press("Control+o");
  await expect(names(tab.page)).toHaveText(["Half done"]);
});

test("a step is kept at once, so that closing the browser right after it does not lose it", async ({ designer }) => {
  const marks: string[] = [];
  let tab = designer;
  // Again and again, as what is not handed over in one go is there only sometimes.
  for (const x of [0, 1, 2, 3, 4, 5]) {
    await tab.drag([[x + 0.5, 0.5]]);
    marks.push(`fill|g1/f:${x},0`);
    const { page: closing } = tab;
    // It does not ask either. A question would keep the page open, and the test with it.
    await Promise.all([closing.waitForEvent("close"), closing.close({ runBeforeUnload: true })]);
    tab = await another(designer);
    await tab.expectMarks(marks);
  }
});

test("New leaves the design before it under Open, and one that nothing was drawn in leaves nothing", async ({ designer, page }) => {
  await title(designer, "First");
  await designer.drag([[0.5, 0.5]]);
  await designer.create("Squares", { Columns: 4, Rows: 4 });
  await expect(state(page)).toHaveText("");
  await designer.create("Triangles", { "Cells along a side": 2 });
  // The list has it, however soon it is opened.
  await title(designer, "Second");
  await page.keyboard.press("Control+o");
  await expect(names(page)).toHaveText(["Second", "First"]);
  await expect(list(page).getByRole("listitem").first()).toContainText("just now · open here");
  await expect(list(page).locator("li img")).toHaveCount(2);
  await list(page).getByRole("button", { name: "First", exact: false }).first().click();
  await expect(designer.message()).toHaveText("Opened “First”");
  await designer.expectMarks(["fill|g1/f:0,0"]);
  await expect(list(page)).toBeHidden();
});

test("a design that two tabs have open is never overwritten, as the tab that is behind goes on with a copy", async ({ designer, page }) => {
  await title(designer, "Shared");
  await designer.drag([[0.5, 0.5]]);
  await settled(page);
  // A new tab does not begin with a design that another one has open.
  const tab = await another(designer);
  await tab.expectMarks([]);
  await tab.page.close();
  const other = await again(designer, "Shared");
  await page.bringToFront();
  await page.keyboard.press("Control+o");
  await expect(list(page).getByRole("listitem")).toContainText("open here");
  await page.keyboard.press("Escape");
  await other.drag([[1.5, 0.5]]);
  await settled(other.page);
  await designer.drag([[2.5, 0.5]]);
  await expect(designer.message()).toHaveText("Another tab has changed this design since, so this one goes on as a copy");
  await other.drag([[3.5, 0.5]]);
  await settled(other.page);
  await expect(other.message()).toHaveText("Opened “Shared”");
  // Both are there, each with its own marks, also in a browser that is started again.
  await page.keyboard.press("Control+o");
  await expect(names(page)).toHaveText(["Shared", "Shared"]);
  await expect(list(page).getByRole("listitem").first()).toContainText("just now · open in another tab");
  await expect(list(page).getByRole("listitem").last()).toContainText("just now · a copy · open here");
  await list(page).getByRole("button", { name: /^Shared/ }).first().click();
  await designer.expectMarks(["fill|g1/f:0,0", "fill|g1/f:1,0", "fill|g1/f:3,0"]);
  await page.keyboard.press("Control+o");
  await list(page).getByRole("button", { name: /^Shared/ }).last().click();
  await designer.expectMarks(["fill|g1/f:0,0", "fill|g1/f:2,0"]);
});

test("a tab that closes right after a step leaves a copy where another tab has changed the design", async ({ designer, page }) => {
  await title(designer, "Shared");
  await settled(page);
  const other = await again(designer, "Shared");
  await other.drag([[1.5, 0.5]]);
  await settled(other.page);
  await designer.drag([[2.5, 0.5]]);
  await Promise.all([page.waitForEvent("close"), page.close({ runBeforeUnload: true })]);
  await other.drag([[3.5, 0.5]]);
  await other.page.keyboard.press("Control+o");
  await expect(names(other.page)).toHaveText(["Shared", "Shared"]);
  await expect(list(other.page).getByRole("listitem").first()).toContainText("open here");
  await list(other.page).getByRole("button", { name: /^Shared/ }).filter({ hasText: "a copy" }).click();
  await other.expectMarks(["fill|g1/f:2,0"]);
});

test("a tab that is loaded again goes on with its own design, also with one that is new", async ({ designer, page }) => {
  await title(designer, "Older");
  await designer.drag([[0.5, 0.5]]);
  await settled(page);
  const other = await another(designer);
  await title(other, "Newer");
  await settled(other.page);
  await page.reload();
  await designer.expectMarks(["fill|g1/f:0,0"]);
  await designer.create("Squares", { Columns: 4, Rows: 4 });
  await page.reload();
  await designer.expectMarks([]);
  await expect(page.getByLabel("Title")).toHaveValue("");
});

test("a tab that is loaded again right after the first step of a new design goes on with it", async ({ designer, page }) => {
  await designer.drag([[0.5, 0.5]]);
  await page.reload();
  await designer.expectMarks(["fill|g1/f:0,0"]);
});

test("the last step stays also where the browser drops what a closing page asks of the database", async ({ designer, page }) => {
  await title(designer, "Kept");
  await designer.drag([[0.5, 0.5]]);
  await settled(page);
  await page.evaluate(() => { IDBDatabase.prototype.transaction = () => { throw new DOMException("The page closes.", "InvalidStateError"); }; });
  await designer.drag([[1.5, 0.5]]);
  await page.reload();
  await designer.expectMarks(["fill|g1/f:0,0", "fill|g1/f:1,0"]);
  // It is the same design still, and nothing of it is left over.
  await page.keyboard.press("Control+o");
  await expect(names(page)).toHaveText(["Kept"]);
  expect(await page.evaluate(() => Object.keys(localStorage).filter((key) => key.includes("left")))).toEqual([]);
});

test("a tab that was loaded again while it was empty can hand over its first step", async ({ designer, page }) => {
  await page.reload();
  let asked = false;
  page.on("dialog", (dialog) => { asked = true; void dialog.accept(); });
  await designer.drag([[0.5, 0.5]]);
  await page.reload();
  await designer.expectMarks(["fill|g1/f:0,0"]);
  expect(asked).toBe(false);
});

test("a design can be deleted from the list, and brought back as long as the list shows", async ({ designer, page }) => {
  await title(designer, "Gone");
  await settled(page);
  await designer.create("Squares", { Columns: 4, Rows: 4 });
  await page.keyboard.press("Control+o");
  // A double click deletes once, and what it deleted comes back whole, with its picture.
  await list(page).getByRole("button", { name: "Delete “Gone”" }).evaluate((button: HTMLElement) => { button.click(); button.click(); });
  await expect(list(page).getByRole("listitem")).toContainText("“Gone” is deleted");
  await list(page).getByRole("button", { name: "Undo" }).click();
  await expect(names(page)).toHaveText(["Gone"]);
  await expect(list(page).getByRole("button", { name: /^Gone/ })).toBeEnabled();
  await expect(list(page).locator("li img")).toHaveCount(1);
  await expect(list(page).getByRole("alert")).toBeHidden();
  await list(page).getByRole("button", { name: "Delete “Gone”" }).click();
  await expect(list(page).getByRole("button", { name: "Undo" })).toBeVisible();
  await page.keyboard.press("Escape");
  await page.keyboard.press("Control+o");
  await expect(list(page)).toContainText("Nothing yet");
});

test("a file is kept as well, and another version of it that was here stays as a copy", async ({ designer, page }) => {
  await title(designer, "Twice");
  await designer.drag([[0.5, 0.5]]);
  const { text } = await designer.save();
  await expect(state(page)).toHaveText("Saved");
  // The keys that show the list go on to the files.
  await page.keyboard.press("Control+o");
  await expect(list(page)).toBeVisible();
  const chooser = page.waitForEvent("filechooser");
  await page.keyboard.press("Control+o");
  await chooser;
  await expect(list(page)).toBeHidden();
  // The file as it is here shows as the same design.
  await designer.load(text);
  await expect(designer.message()).toHaveText("Opened puzzle.json");
  await designer.drag([[1.5, 0.5]]);
  await expect(state(page)).toHaveText("Kept in this browser");
  await expect(state(page)).toHaveAttribute("title", "puzzle.json does not have the last changes");
  await designer.load(text);
  await expect(designer.message()).toHaveText("Opened puzzle.json. The other version of it that was here stays under Open, as a copy");
  await designer.expectMarks(["fill|g1/f:0,0"]);
  await page.keyboard.press("Control+o");
  await expect(names(page)).toHaveText(["Twice", "Twice"]);
  await list(page).getByRole("button", { name: "Twice" }).filter({ hasText: "a copy" }).click();
  await designer.expectMarks(["fill|g1/f:0,0", "fill|g1/f:1,0"]);
});

test("a design that no longer opens stays in the list and says why", async ({ designer, page }) => {
  await title(designer, "Old");
  await settled(page);
  await designer.create("Squares", { Columns: 4, Rows: 4 });
  await page.evaluate(() => new Promise<void>((resolve) => {
    const request = indexedDB.open("logic-grids");
    request.onsuccess = () => {
      const entries = request.result.transaction("entries", "readwrite").objectStore("entries");
      const all = entries.getAll();
      all.onsuccess = () => { entries.put({ ...all.result[0], version: 5 }).onsuccess = () => resolve(); };
    };
  }));
  await page.keyboard.press("Control+o");
  await expect(list(page).getByRole("listitem")).toContainText("An earlier prototype made this design");
  await expect(list(page).getByRole("button", { name: "Old" }).first()).toBeDisabled();
  await page.keyboard.press("Escape");
  // A new tab does not stumble over it.
  await (await another(designer)).drag([[0.5, 0.5]]);
});

test("every kind of look can be kept", async ({ designer, page }) => {
  const panel = page.getByRole("complementary", { name: "Settings" });
  await page.keyboard.press("f");
  await panel.getByRole("radio", { name: "Split" }).check();
  await designer.drag([[0.5, 0.5]]);
  await page.keyboard.press("l");
  await panel.getByRole("group", { name: "Ends with" }).last().getByRole("button", { name: "Arrow", exact: true }).click();
  await designer.drag([[0.5, 2.5], [3.5, 2.5]]);
  await expect(state(page)).toHaveText("Kept in this browser");
  await settled(page);
});
