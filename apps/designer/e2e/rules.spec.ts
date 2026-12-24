/** Writing the rules for the player: how they show, the keys of the field, and what Undo and the file make of it. */
import type { Page } from "@playwright/test";
import { expect, test, type Designer } from "./designer";

const rules = (page: Page) => page.getByRole("region", { name: "Rules" });
const field = (page: Page) => rules(page).getByRole("textbox", { name: "Rules" });
async function write(designer: Designer): Promise<void> {
  await designer.button("Rules").click();
  await rules(designer.page).getByRole("button", { name: "Write the rules…" }).click();
}
/** Fills a cell of the first row in Start. */
async function fill(designer: Designer, x: number): Promise<void> {
  if (await designer.button("Start").getAttribute("aria-pressed") === "false") await designer.button("Start").click();
  await designer.drag([[x, 0.5]]);
}

test("rules are typed with stars and lists, show formatted and open again with a click", async ({ designer, page }) => {
  await write(designer);
  await page.keyboard.type("Put 1 to 5 in every row.\n\n- ");
  await page.keyboard.press("Control+b");
  await page.keyboard.type("Cage:");
  await page.keyboard.press("Control+b");
  await page.keyboard.type(" an ");
  await page.keyboard.press("Control+i");
  await page.keyboard.type("odd");
  await page.keyboard.press("Control+i");
  // Enter goes on with the list, and in an empty item it ends the list.
  await page.keyboard.type(" total\nno letters of tools: fbtx12\n\n> is # or <b>less</b> &amp; **more**");
  const typed = "Put 1 to 5 in every row.\n\n- **Cage:** an *odd* total\n- no letters of tools: fbtx12\n\n> is # or <b>less</b> &amp; **more**";
  await expect(field(page)).toHaveValue(typed);
  await page.keyboard.press("Escape");
  await expect(field(page)).toHaveCount(0);
  await expect(rules(page).getByRole("listitem")).toHaveText([/Cage: an odd total$/, /no letters of tools: fbtx12$/]);
  await expect(rules(page).locator("strong")).toHaveText(["Cage:", "more"]);
  await expect(rules(page).locator("em")).toHaveText("odd");
  await expect(rules(page)).toContainText("> is # or <b>less</b> &amp; more");
  await expect(rules(page).locator("b")).toHaveCount(0);
  await expect(designer.tool("Fill")).toHaveAttribute("aria-pressed", "true");

  await rules(page).getByText("no letters of tools").click();
  await expect(field(page)).toHaveValue(typed);
  await expect(field(page)).toBeFocused();
});

test("the buttons put signs around what is selected, and the field takes them back on its own", async ({ designer, page }) => {
  await write(designer);
  await page.keyboard.type("Walls\nDots");
  await page.keyboard.press("Control+a");
  await rules(page).getByRole("button", { name: "Numbered list" }).click();
  await expect(field(page)).toHaveValue("1. Walls\n2. Dots");
  await rules(page).getByRole("button", { name: "List", exact: true }).click();
  await expect(field(page)).toHaveValue("- Walls\n- Dots");
  await page.keyboard.press("Control+z");
  await expect(field(page)).toHaveValue("1. Walls\n2. Dots");
  await page.keyboard.press("Control+End");
  await page.keyboard.press("Control+Shift+ArrowLeft");
  await rules(page).getByRole("button", { name: "Bold" }).click();
  await expect(field(page)).toHaveValue("1. Walls\n2. **Dots**");
  await expect(field(page)).toBeFocused();
  // With the keyboard the buttons are there too, and only leaving all of them closes the field.
  await page.keyboard.press("Shift+Tab");
  await expect(rules(page).getByRole("button", { name: "Numbered list" })).toBeFocused();
  await expect(field(page)).toBeVisible();
  await page.getByRole("region", { name: "Puzzle" }).click();
  await expect(field(page)).toHaveCount(0);
});

test("all that is written until the field is left is one step", async ({ designer, page }) => {
  await fill(designer, 0.5);
  await write(designer);
  await page.keyboard.type("First");
  // Longer than the field waits before it gives its text.
  await page.waitForTimeout(500);
  await page.keyboard.type(" and second");
  await fill(designer, 2.5);
  await designer.button("Rules").click();
  await expect(rules(page)).toContainText("First and second");
  await rules(page).getByRole("button", { name: "Edit" }).click();
  await page.keyboard.type(", third");
  await page.keyboard.press("Escape");
  await page.keyboard.press("Control+z");
  await expect(rules(page).locator("p")).toHaveText("First and second");
  await page.keyboard.press("Control+z");
  await page.keyboard.press("Control+z");
  await expect(rules(page).getByRole("button", { name: "Write the rules…" })).toBeVisible();
  await page.keyboard.press("Control+y");
  await expect(rules(page).locator("p")).toHaveText("First and second");
  await designer.button("Start").click();
  await designer.expectMarks(["fill|g1/f:0,0"]);
});

test("looking at the rules as they were typed is no step", async ({ designer, page }) => {
  await write(designer);
  await page.keyboard.type("As it was");
  await page.keyboard.press("Escape");
  await fill(designer, 0.5);
  await designer.button("Rules").click();
  await rules(page).getByText("As it was").click();
  await page.keyboard.press("Escape");
  await page.keyboard.press("Control+z");
  await expect(rules(page).locator("p")).toHaveText("As it was");
  await designer.button("Start").click();
  await designer.expectMarks([]);
});

test("rules are saved and kept while they are still being typed", async ({ designer, page }) => {
  await write(designer);
  await page.keyboard.type("- Kept");
  expect(JSON.parse((await designer.save()).text).rules).toBe("- Kept");
  await rules(page).getByText("Kept").click();
  await page.keyboard.type(" to the last letter");
  await page.reload();
  await designer.button("Rules").click();
  await expect(rules(page).getByRole("listitem")).toHaveText(/Kept to the last letter$/);
});

test("help shows typed rules beside what they become", async ({ designer, page }) => {
  await designer.button("Help").click();
  const help = page.getByRole("region", { name: "Help" });
  await help.getByRole("button", { name: "Rules" }).click();
  // With the engine it begins with how marks get rules.
  await expect(help.getByRole("heading", { level: 3 }).first()).toContainText(process.env.VITE_ENGINE === "off" ? "Two stars make bold" : "The words on the left");
  await expect(help.locator("strong").first()).toHaveText("Cage:");
});
