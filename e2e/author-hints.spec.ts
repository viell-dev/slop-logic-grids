import { expect, test, type Locator, type Page } from "@playwright/test";
import { cell, openApp, setMode } from "./helpers";

// Written author hints from the author's and the player's side: the Design dialog writes, orders,
// previews and removes pages and saves them as one list; Play reveals one page at a time, rereads
// earlier pages without revealing more, and keeps every page's text inert and off the page until it
// is revealed. Files, drafts, undo and digit puzzles are covered with the app shells.

const editor = (page: Page): Locator => page.getByTestId("author-hints-editor");
const items = (page: Page): Locator => editor(page).getByTestId("author-hint-item");
const input = (page: Page, index: number): Locator => items(page).nth(index).getByTestId("author-hint-input");
const reader = (page: Page): Locator => page.getByTestId("author-hints");
const remaining = (page: Page): Locator => reader(page).getByTestId("author-hints-remaining");
const hintText = (page: Page): Locator => reader(page).getByTestId("author-hint-text");
const revealButton = (page: Page): Locator => reader(page).getByTestId("reveal-author-hint");

async function openEditor(page: Page): Promise<void> {
  await page.getByTestId("edit-author-hints").click();
  await expect(editor(page)).toBeVisible();
  await expect(editor(page)).toHaveAccessibleName("Author hints");
}

async function inputValues(page: Page): Promise<string[]> {
  return items(page).getByTestId("author-hint-input").evaluateAll((fields) =>
    fields.map((field) => (field as HTMLTextAreaElement).value),
  );
}

/** Adds each text as a new page at the end of the open editor. */
async function addHints(page: Page, texts: readonly string[]): Promise<void> {
  for (const text of texts) {
    const before = await items(page).count();
    await editor(page).getByTestId("add-author-hint").click();
    await expect(items(page)).toHaveCount(before + 1);
    // A new page's field takes focus, so the author can type straight away.
    await expect(input(page, before)).toBeFocused();
    await input(page, before).fill(text);
  }
}

async function saveHints(page: Page, texts: readonly string[]): Promise<void> {
  await openEditor(page);
  await addHints(page, texts);
  await editor(page).getByTestId("save-author-hints").click();
  await expect(editor(page)).toBeHidden();
}

/** Taps or clicks; `force` presses a control marked aria-disabled, which stays focusable and pressable. */
async function press(target: Locator, touch: boolean, force = false): Promise<void> {
  if (touch) await target.tap({ force });
  else await target.click({ force });
}

test.describe("author hints", () => {
  test("the author writes, orders, previews and removes pages, saved as one list", async ({ page }) => {
    await openApp(page);
    await openEditor(page);
    await expect(editor(page).getByTestId("author-hints-empty")).toBeVisible();
    await expect(editor(page).getByTestId("add-author-hint")).toBeFocused();

    await addHints(page, ["Look at the two long diagonals 👀", "Which cells can take a 3?", "Spare page"]);
    // An emoji counts as one character, as in the file's limit.
    await expect(items(page).nth(0).getByTestId("author-hint-count")).toHaveText("32 / 500");

    // Moving keeps focus on the pressed button, which travels with its page.
    await items(page).nth(1).getByTestId("move-author-hint-up").click();
    expect(await inputValues(page)).toEqual(["Which cells can take a 3?", "Look at the two long diagonals 👀", "Spare page"]);
    await expect(items(page).nth(0).getByTestId("move-author-hint-up")).toBeFocused();
    await expect(items(page).nth(0).getByTestId("move-author-hint-up")).toHaveAttribute("aria-disabled", "true");
    await items(page).nth(0).getByTestId("move-author-hint-up").click({ force: true });
    await items(page).nth(0).getByTestId("move-author-hint-down").click();
    expect(await inputValues(page)).toEqual(["Look at the two long diagonals 👀", "Which cells can take a 3?", "Spare page"]);

    await items(page).nth(2).getByTestId("remove-author-hint").click();
    await expect(items(page)).toHaveCount(2);
    await expect(input(page, 1)).toBeFocused();

    // The preview is the player's view of the draft: nothing is revealed until asked.
    await editor(page).getByTestId("author-hints-tab-preview").click();
    const preview = editor(page).getByTestId("author-hints-preview");
    await expect(preview.getByTestId("author-hints-remaining")).toHaveText("2 hints, none revealed yet");
    await expect(preview).not.toContainText("diagonals");
    await preview.getByTestId("reveal-author-hint").click();
    await expect(preview.getByTestId("author-hint-text")).toHaveText("Look at the two long diagonals 👀");
    await expect(preview.getByTestId("author-hints-remaining")).toHaveText("1 of 2 hints still hidden");
    await editor(page).getByTestId("author-hints-tab-write").click();
    expect(await inputValues(page)).toEqual(["Look at the two long diagonals 👀", "Which cells can take a 3?"]);

    await editor(page).getByTestId("save-author-hints").click();
    await expect(editor(page)).toBeHidden();
    await expect(page.getByTestId("edit-author-hints")).toBeFocused();

    await openEditor(page);
    expect(await inputValues(page)).toEqual(["Look at the two long diagonals 👀", "Which cells can take a 3?"]);
    await expect(input(page, 0)).toBeFocused();
    await editor(page).getByTestId("cancel-author-hints").click();

    // Previewing revealed nothing for players.
    await setMode(page, "Play");
    await expect(remaining(page)).toHaveText("2 hints, none revealed yet");
    await expect(hintText(page)).toHaveCount(0);
  });

  test("cancel and Escape discard the draft", async ({ page }) => {
    await openApp(page);
    await saveHints(page, ["Start in the corner."]);

    await openEditor(page);
    await input(page, 0).fill("Changed text");
    await addHints(page, ["Extra"]);
    await page.keyboard.press("Escape");
    await expect(editor(page)).toBeHidden();

    await openEditor(page);
    expect(await inputValues(page)).toEqual(["Start in the corner."]);
    await items(page).nth(0).getByTestId("remove-author-hint").click();
    await editor(page).getByTestId("cancel-author-hints").click();
    await expect(editor(page)).toBeHidden();

    await openEditor(page);
    expect(await inputValues(page)).toEqual(["Start in the corner."]);
  });

  test("empty, blank and over-long pages are refused until fixed, and every page can be removed", async ({ page }) => {
    await openApp(page);
    await saveHints(page, ["Keep me", "And me"]);

    await openEditor(page);
    await addHints(page, [""]);
    // A new page is not called out until the author tries to save it.
    await expect(items(page).nth(2).getByTestId("author-hint-status")).toBeEmpty();
    await editor(page).getByTestId("save-author-hints").click();
    await expect(editor(page)).toBeVisible();
    await expect(editor(page).getByTestId("author-hints-problem")).toContainText("Hint 3: The hint is empty.");
    await expect(input(page, 2)).toBeFocused();
    await expect(input(page, 2)).toHaveAttribute("aria-invalid", "true");

    await input(page, 2).fill(" \n\t ");
    await expect(items(page).nth(2).getByTestId("author-hint-status")).toHaveText("The hint contains only whitespace.");

    await input(page, 2).fill("x".repeat(501));
    await expect(items(page).nth(2).getByTestId("author-hint-count")).toHaveText("501 / 500");
    await expect(items(page).nth(2).getByTestId("author-hint-status")).toHaveText(
      "The hint is longer than 500 characters.",
    );
    await editor(page).getByTestId("save-author-hints").click({ force: true });
    await expect(editor(page)).toBeVisible();

    await input(page, 2).fill("😀".repeat(500));
    await expect(items(page).nth(2).getByTestId("author-hint-count")).toHaveText("500 / 500");
    await expect(items(page).nth(2).getByTestId("author-hint-status")).toBeEmpty();
    await expect(editor(page).getByTestId("author-hints-problem")).toHaveCount(0);

    // Clearing every page, then saving, leaves the puzzle without hints.
    await editor(page).getByTestId("remove-all-author-hints").click();
    await expect(items(page)).toHaveCount(0);
    await expect(editor(page).getByTestId("author-hints-empty")).toBeVisible();
    await expect(editor(page).getByTestId("add-author-hint")).toBeFocused();
    await editor(page).getByTestId("save-author-hints").click();
    await expect(editor(page)).toBeHidden();

    await openEditor(page);
    await expect(items(page)).toHaveCount(0);
    await editor(page).getByTestId("cancel-author-hints").click();
    await setMode(page, "Play");
    await expect(reader(page)).toHaveCount(0);
  });

  test("a puzzle holds at most sixteen pages", async ({ page }) => {
    await openApp(page);
    await openEditor(page);
    const add = editor(page).getByTestId("add-author-hint");
    for (let index = 0; index < 16; index += 1) await add.click();
    await expect(items(page)).toHaveCount(16);
    await expect(add).toHaveAttribute("aria-disabled", "true");
    await expect(editor(page).getByTestId("author-hints-full")).toHaveText("A puzzle holds at most 16 hints.");
    await add.click({ force: true });
    await expect(items(page)).toHaveCount(16);
  });

  test("players reveal one page at a time, reread earlier pages and hide them again", async ({ page, isMobile }) => {
    await openApp(page);
    await saveHints(page, ["First: the diagonals.", "Second: a 3 on the main diagonal.", "Third: finish row 1."]);
    await setMode(page, "Play");

    await expect(reader(page).getByRole("heading", { name: "Author hints" })).toBeVisible();
    await expect(reader(page)).toContainText("The solver does not check it.");
    await expect(remaining(page)).toHaveText("3 hints, none revealed yet");
    // No hint text is on the page before it is revealed, not even hidden from view.
    expect(await page.content()).not.toContain("the diagonals");

    // A double tap or click reveals one page, not two.
    if (isMobile) {
      await revealButton(page).scrollIntoViewIfNeeded();
      const box = await revealButton(page).boundingBox();
      if (box === null) throw new Error("The reveal button has no box");
      await page.touchscreen.tap(box.x + box.width / 2, box.y + box.height / 2);
      await page.touchscreen.tap(box.x + box.width / 2, box.y + box.height / 2);
    } else {
      await revealButton(page).dblclick();
    }
    await expect(hintText(page)).toHaveText("First: the diagonals.");
    await expect(reader(page).getByTestId("author-hint-page")).toContainText("Hint 1 of 3");
    await expect(remaining(page)).toHaveText("2 of 3 hints still hidden");
    expect(await page.content()).not.toContain("main diagonal");

    // Turning past the last revealed page never reveals the next one.
    const later = reader(page).getByTestId("author-hint-later");
    const earlier = reader(page).getByTestId("author-hint-earlier");
    await expect(later).toHaveAttribute("aria-disabled", "true");
    await press(later, isMobile, true);
    await press(later, isMobile, true);
    await expect(hintText(page)).toHaveText("First: the diagonals.");
    await expect(remaining(page)).toHaveText("2 of 3 hints still hidden");

    await expect(revealButton(page)).toHaveText(/Reveal hint 2 of 3/);
    await press(revealButton(page), isMobile);
    await expect(hintText(page)).toHaveText("Second: a 3 on the main diagonal.");
    await press(earlier, isMobile);
    await expect(hintText(page)).toHaveText("First: the diagonals.");
    await expect(earlier).toHaveAttribute("aria-disabled", "true");
    await press(later, isMobile);
    await expect(hintText(page)).toHaveText("Second: a 3 on the main diagonal.");

    // Hiding takes the text off the page; showing again returns to the latest revealed page.
    await press(reader(page).getByTestId("hide-author-hints"), isMobile);
    await expect(hintText(page)).toHaveCount(0);
    await expect(remaining(page)).toHaveText("1 of 3 hints still hidden");
    await press(reader(page).getByTestId("show-author-hints"), isMobile);
    await expect(hintText(page)).toHaveText("Second: a 3 on the main diagonal.");

    // Marks and a new window size keep the player's place.
    await press(cell(page, "A1"), isMobile);
    await page.setViewportSize({ width: 360, height: 740 });
    await expect(hintText(page)).toHaveText("Second: a 3 on the main diagonal.");
    await expect(remaining(page)).toHaveText("1 of 3 hints still hidden");

    await press(revealButton(page), isMobile);
    await expect(hintText(page)).toHaveText("Third: finish row 1.");
    await expect(remaining(page)).toHaveText("All 3 hints revealed");
    await expect(revealButton(page)).toHaveCount(0);
    await expect(reader(page).getByTestId("author-hint-page")).toBeFocused();
  });

  test("the editor and reader work from the keyboard", async ({ page, isMobile }) => {
    test.skip(isMobile, "Keyboard use is checked on the desktop project.");
    await openApp(page);
    await page.getByTestId("edit-author-hints").focus();
    await page.keyboard.press("Enter");
    await expect(editor(page)).toBeVisible();
    await page.keyboard.press("Enter");
    await expect(input(page, 0)).toBeFocused();
    await page.keyboard.type("One\nline two");
    await page.keyboard.press("Shift+Tab");
    await page.keyboard.press("Shift+Tab");
    await page.keyboard.press("Shift+Tab");
    await expect(items(page).nth(0).getByTestId("move-author-hint-up")).toBeFocused();
    await editor(page).getByTestId("add-author-hint").focus();
    await page.keyboard.press("Enter");
    await page.keyboard.type("Two");
    await items(page).nth(1).getByTestId("move-author-hint-up").focus();
    await page.keyboard.press("Enter");
    expect(await inputValues(page)).toEqual(["Two", "One\nline two"]);
    await editor(page).getByTestId("save-author-hints").focus();
    await page.keyboard.press("Enter");
    await expect(editor(page)).toBeHidden();

    await setMode(page, "Play");
    await revealButton(page).focus();
    // Holding Enter repeats the key; only the first press reveals.
    await page.keyboard.down("Enter");
    await page.keyboard.down("Enter");
    await page.keyboard.down("Enter");
    await page.keyboard.up("Enter");
    await expect(hintText(page)).toHaveText("Two");
    await expect(remaining(page)).toHaveText("1 of 2 hints still hidden");
    await expect(revealButton(page)).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(hintText(page)).toHaveText("One\nline two");
    await expect(reader(page).getByTestId("author-hint-page")).toBeFocused();
  });

  test("hint text stays inert and wraps, with its line breaks and emoji", async ({ page }) => {
    const markup = `<img src="x" onerror="window.__authorHintRan = true"><b>bold</b> <script>window.__authorHintRan = true</script>`;
    const markdown = "**not bold** [not a link](https://example.com)";
    const long = "N".repeat(320);
    const text = `${markup}\n  ${markdown}\n\n${long} 🧩✨`;
    await openApp(page);
    await saveHints(page, [text]);
    await setMode(page, "Play");
    await page.setViewportSize({ width: 360, height: 740 });
    await revealButton(page).click();

    const shown = hintText(page);
    expect(await shown.evaluate((node) => node.textContent)).toBe(text);
    await expect(shown.locator("*")).toHaveCount(0);
    await expect(reader(page).locator("img, b, a, script")).toHaveCount(0);
    expect(await page.evaluate(() => (window as { __authorHintRan?: boolean }).__authorHintRan)).toBeUndefined();
    await expect(shown).toHaveCSS("white-space", "pre-wrap");
    // The longest unbroken word wraps inside the panel instead of widening it or the page.
    expect(await shown.evaluate((node) => node.scrollWidth <= node.clientWidth)).toBe(true);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    const lines = await shown.evaluate((node) => (node as HTMLElement).innerText.split("\n").length);
    expect(lines).toBeGreaterThanOrEqual(4);
  });
});
