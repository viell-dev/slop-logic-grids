/** My tools: what is kept of the tool in use, in this browser, and what becomes of it. */
import type { Page } from "@playwright/test";
import { Designer, expect, test } from "./designer";
import { panel, saved } from "./marks";

const column = (page: Page) => page.getByRole("navigation", { name: "Toolset" });
const list = (page: Page) => page.getByRole("combobox", { name: "Toolset" });
const ready = (page: Page, name: string) => column(page).getByRole("listitem").getByRole("button", { name, exact: true });
const names = (page: Page) => column(page).getByRole("listitem").locator("span");
const button = (page: Page, name: string) => column(page).getByRole("button", { name, exact: true });
const nameField = (page: Page) => page.getByLabel("Name of the tool");
const red = (page: Page) => panel(page).getByRole("button", { name: "Red", exact: true });

/** Keeps the tool in use under a name. */
async function keep(page: Page, name: string): Promise<void> {
  await button(page, "Save current as tool").click();
  await page.keyboard.type(name);
  await page.keyboard.press("Enter");
}

test("a tool is kept under a name, is there again later, and comes up with its number", async ({ designer, page }) => {
  await designer.create("Squares", { Columns: 4, Rows: 3 });
  await list(page).selectOption("My tools");
  await expect(column(page)).toContainText("No tools yet");
  await page.keyboard.press("l");
  await red(page).click();
  await panel(page).getByText("Dashed", { exact: true }).click();
  await button(page, "Save current as tool").click();
  // A name is there to begin with, and typing replaces it. No letter of it is a shortcut.
  await expect(nameField(page)).toHaveValue("Dashed red line");
  // The name was for the line, so another tool puts it away.
  await designer.tool("Border").click();
  await expect(nameField(page)).toBeHidden();
  await designer.tool("Line").click();
  await button(page, "Save current as tool").click();
  await page.keyboard.type("Big route");
  await page.keyboard.press("Enter");
  await expect(designer.message()).toHaveText("Saved “Big route” in My tools");
  await expect(ready(page, "Big route")).toHaveAttribute("aria-pressed", "true");
  await expect(designer.tool("Line")).toHaveAttribute("aria-pressed", "true");

  await page.reload();
  await designer.create("Squares", { Columns: 4, Rows: 3 });
  await list(page).selectOption("My tools");
  await page.keyboard.press("1");
  await expect(ready(page, "Big route")).toHaveAttribute("aria-pressed", "true");
  await designer.drag([[0.5, 0.5], [2.5, 0.5]]);
  expect([...(await saved(designer)).values()]).toMatchObject([{ look: { ink: "#c8452f", dash: "dashed" } }]);
  // Here calls a mark by the name of the tool that draws such marks.
  await page.keyboard.press("v");
  await designer.drag([[1.5, 0.5]]);
  await expect(page.getByRole("region", { name: "Here" })).toContainText("Big route");
});

test("a kept tool takes on changed settings, gets another name, and goes", async ({ designer, page }) => {
  await designer.create("Squares", { Columns: 4, Rows: 3 });
  await page.keyboard.press("b");
  await keep(page, "Wall");
  await page.keyboard.press("a");
  await keep(page, "Cage");
  await expect(names(page)).toHaveText(["Wall", "Cage"]);
  await ready(page, "Wall").click();
  await expect(button(page, "Update Wall")).toBeHidden();
  await red(page).click();
  await expect(ready(page, "Wall")).toHaveAttribute("aria-pressed", "false");
  await button(page, "Update Wall").click();
  await expect(ready(page, "Wall")).toHaveAttribute("aria-pressed", "true");

  await button(page, "Rename").click();
  await expect(nameField(page)).toHaveValue("Wall");
  await page.keyboard.press("Escape");
  await expect(nameField(page)).toBeHidden();
  await button(page, "Rename").click();
  await page.keyboard.type("Red wall");
  await button(page, "Rename").click();
  await expect(names(page)).toHaveText(["Red wall", "Cage"]);
  // A name that another tool has says that it takes its place.
  await ready(page, "Cage").click();
  await button(page, "Save current as tool").click();
  await expect(nameField(page)).toHaveValue("Cage 2");
  await nameField(page).fill("Red wall");
  await button(page, "Replace").click();
  await expect(names(page)).toHaveText(["Red wall", "Cage"]);
  // A long name leaves room for its key.
  await button(page, "Rename").click();
  await page.keyboard.type("Cage with the sum of its digits in a corner");
  await page.keyboard.press("Enter");
  await expect(column(page).getByRole("listitem").first().locator("kbd")).toBeInViewport({ ratio: 1 });
  await page.keyboard.press("1");
  await button(page, "Remove").click();
  await expect(names(page)).toHaveText(["Cage"]);
  await page.reload();
  await list(page).selectOption("My tools");
  await expect(names(page)).toHaveText(["Cage"]);
});

test("the column keeps no tool that does not draw, and typing goes on after one was kept", async ({ designer, page }) => {
  await page.keyboard.press("h");
  await expect(button(page, "Save current as tool")).toBeDisabled();
  await page.keyboard.press("1");
  await panel(page).getByText("Continue in the next place").click();
  await designer.drag([[0.5, 0.5]]);
  await page.keyboard.type("12");
  await keep(page, "Run of digits");
  await page.keyboard.type("3");
  await page.keyboard.press("Enter");
  expect([...(await saved(designer)).values()]).toMatchObject([{ text: "1" }, { text: "2" }, { text: "3" }]);
});

test("another window has the same tools, and neither loses what the other keeps", async ({ designer, page, context }) => {
  await designer.create("Squares", { Columns: 4, Rows: 3 });
  const other = await context.newPage();
  await new Designer(other).open();
  await list(other).selectOption("My tools");
  await page.keyboard.press("b");
  await keep(page, "Wall");
  await expect(names(other)).toHaveText(["Wall"]);
  await other.keyboard.press("a");
  await keep(other, "Cage");
  await expect(names(page)).toHaveText(["Wall", "Cage"]);
  await other.close();
});

test("damaged tools are left out, and a browser that keeps nothing has them while the page is open", async ({ designer, page }) => {
  await page.evaluate(() => localStorage.setItem("logic-grids/my-tools/1", '[{"name":"Wall"},{"name":"Ink","tool":"border","settings":{"ink":"auto","width":0.2,"dash":"solid"}}]'));
  await page.reload();
  await list(page).selectOption("My tools");
  await expect(names(page)).toHaveText(["Ink"]);
  await page.evaluate(() => { Storage.prototype.setItem = () => { throw new DOMException("full", "QuotaExceededError"); }; });
  await page.keyboard.press("b");
  await keep(page, "Wall");
  await expect(designer.message()).toContainText("only until the page closes");
  await page.keyboard.press("a");
  await keep(page, "Cage");
  await expect(names(page)).toHaveText(["Ink", "Wall", "Cage"]);
});
