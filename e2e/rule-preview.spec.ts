import { expect, test, type Locator, type Page, type TestInfo } from "@playwright/test";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { engineLog, holdEngine, settledLog, watchEngine } from "./engine-log";
import { setMode } from "./helpers";

// The rule proposal review dialog: what it shows, analysis only on request, and its layouts. Opening,
// applying and rejecting proposals are covered in rule-proposals.spec.ts.

type Example = "offsets" | "shading";

const example = (file: string): string => fileURLToPath(new URL(`../examples/rule-proposals/${file}`, import.meta.url));
const dialog = (page: Page): Locator => page.getByTestId("rule-proposal-dialog");
const result = (page: Page): Locator => page.getByTestId("rule-proposal-result");
const verdict = (page: Page): Locator => result(page).locator("[data-verdict]");
const preview = (page: Page, which: "current" | "proposed"): Locator => page.getByTestId(`rule-proposal-${which}`);

/** A proposal file as an agent would write one: the plan spread over the grid it was made for. */
async function proposalFile(name: Example, assumptions?: string[]) {
  const base: unknown = JSON.parse(await readFile(example(`${name}.logic-grid.json`), "utf8"));
  const plan = JSON.parse(await readFile(example(`${name}.plan.json`), "utf8")) as Record<string, unknown>;
  const data = { kind: "logic-grids-rule-proposal", version: 1, base, ...plan, ...(assumptions ? { assumptions } : {}) };
  return { name: "proposal.json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify(data)) };
}

/** Opens the example grid in Design and the proposal for it in the review dialog. */
async function review(page: Page, name: Example, assumptions?: string[]): Promise<void> {
  await page.goto("./");
  await page.getByTestId("file-input").setInputFiles(example(`${name}.logic-grid.json`));
  await expect(page.locator("#digit-board-frame").getByTestId("digit-cell-0")).toBeVisible();
  await setMode(page, "Design");
  await page.getByTestId("rule-proposal-file").setInputFiles(await proposalFile(name, assumptions));
  await expect(dialog(page)).toBeVisible();
}

const solves = async (page: Page) => (await engineLog(page)).filter((entry) => entry.op === "solve");

test.beforeEach(async ({ page }) => {
  await watchEngine(page);
});

test("shows both boards, the new groups and the proposal's own notes as plain text", async ({ page }) => {
  const note = "Line one\n<b>not bold</b> & <script>still text</script>";
  await review(page, "offsets", ["I used every position in a box, including both bottom corners.", note]);
  const box = dialog(page);
  await expect(box.getByRole("heading", { name: "Review rule changes" })).toBeFocused();
  await expect(page.getByTestId("rule-proposal-grid")).toHaveText("Same seat");
  await expect(page.getByRole("dialog", { name: "Review rule changes" })).toHaveAccessibleDescription("Same seat");

  // The app's own summary of the changes, apart from what the proposal says about itself.
  await expect(page.getByTestId("rule-proposal-changes").locator("li").first()).toBeVisible();
  const notes = page.getByTestId("rule-proposal-assumptions").locator("li");
  await expect(notes).toHaveCount(2);
  expect(await notes.nth(1).evaluate((item) => item.textContent)).toBe(note);
  await expect(notes.nth(1).locator("b, script")).toHaveCount(0);
  // Line breaks are kept as written.
  expect(await notes.nth(1).innerText()).toContain("Line one\n<b>");

  // Each new group picks out its cells on the proposed board, distributed ones included.
  const groups = page.getByTestId("rule-proposal-group");
  await expect(preview(page, "proposed").getByRole("table")).toHaveAccessibleName(
    "Proposed design, 4 columns by 4 rows, 4 custom groups",
  );
  await expect(groups).toHaveCount(4);
  await expect(groups.first()).toHaveAttribute("aria-pressed", "true");
  await expect(preview(page, "proposed").locator(".digit-board__cell.is-shown")).toHaveCount(4);
  await expect(groups.nth(1)).toHaveAccessibleName("Group 2 B1, D1, B3, D3");
  await expect(groups.nth(1)).toHaveAttribute("aria-pressed", "false");
  await groups.nth(1).click();
  await expect(groups.nth(1)).toHaveAttribute("aria-pressed", "true");
  await expect(preview(page, "proposed")).toContainText("group 2 shown");
  const shown = preview(page, "proposed").locator(".digit-board__cell.is-shown");
  await expect(shown).toHaveCount(4);
  expect(await shown.evaluateAll((cells) => cells.map((cell) => Number(cell.getAttribute("data-cell"))))).toEqual([1, 3, 9, 11]);
  await expect(preview(page, "current").locator(".is-shown")).toHaveCount(0);
  await groups.nth(3).click();
  await expect(groups.nth(1)).toHaveAttribute("aria-pressed", "false");
  await expect(groups.nth(3)).toHaveAttribute("aria-pressed", "true");
  await groups.nth(3).click();
  await expect(groups.nth(3)).toHaveAttribute("aria-pressed", "false");
  await expect(shown).toHaveCount(0);

  // Nothing is analyzed unless asked, and Escape leaves the design alone.
  await expect(result(page)).toBeEmpty();
  expect(await solves(page)).toEqual([]);
  await page.keyboard.press("Escape");
  await expect(dialog(page)).toHaveCount(0);
  await expect(page.getByTestId("digit-group-entry")).toHaveCount(0);
  expect(await solves(page)).toEqual([]);
});

test("analysis runs only on request, can be stopped and ends when the dialog closes", async ({ page }) => {
  await review(page, "shading");
  await expect(result(page)).toHaveAttribute("role", "status");
  expect(await solves(page)).toEqual([]);

  // Stop a running search.
  await holdEngine(page, true);
  await page.getByTestId("analyze-rule-proposal").click();
  await expect(verdict(page)).toHaveAttribute("data-verdict", "running");
  await expect.poll(async () => (await solves(page)).map((entry) => entry.state)).toEqual(["pending"]);
  await page.getByTestId("stop-rule-proposal-analysis").click();
  await expect(verdict(page)).toHaveAttribute("data-verdict", "cancelled");
  await expect(page.getByTestId("analyze-rule-proposal")).toBeFocused();
  await holdEngine(page, false);
  expect((await settledLog(page)).filter((entry) => entry.op === "solve").map((entry) => entry.state)).toEqual(["dropped"]);

  // The proposed grid, not the current one, is analyzed: shading and clues leave one answer.
  await page.getByTestId("analyze-rule-proposal").click();
  await expect(verdict(page)).toHaveAttribute("data-verdict", "unique", { timeout: 20_000 });
  await expect(verdict(page)).toHaveText("Exactly one answer.");
  const sent = await solves(page);
  expect(sent.at(-1)).toMatchObject({ state: "replied", status: "unique" });
  // No answer is revealed on either board.
  await expect(dialog(page).locator(".digit-board__value")).toHaveCount(2 * 3);

  // Closing the dialog abandons a search still running.
  await holdEngine(page, true);
  await page.getByTestId("analyze-rule-proposal").click();
  await expect(verdict(page)).toHaveAttribute("data-verdict", "running");
  await expect.poll(async () => (await solves(page)).filter((entry) => entry.state === "pending")).toHaveLength(1);
  await page.getByTestId("cancel-rule-proposal").click();
  await expect(dialog(page)).toHaveCount(0);
  await expect(page.getByTestId("review-rule-proposal")).toBeFocused();
  await holdEngine(page, false);
  expect((await settledLog(page)).filter((entry) => entry.op === "solve").at(-1)).toMatchObject({ state: "dropped" });
  await expect(page.getByTestId("digit-run-summary")).toHaveCount(0);
});

/** Checks what a layout must keep and attaches a picture of the dialog for review. */
async function checkLayout(page: Page, testInfo: TestInfo, label: string): Promise<void> {
  const viewport = page.viewportSize()!;
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(overflow, label).toBeLessThanOrEqual(0);
  const frame = (await dialog(page).boundingBox())!;
  expect(frame.x, label).toBeGreaterThanOrEqual(16 - 0.5);
  expect(frame.x + frame.width, label).toBeLessThanOrEqual(viewport.width - 16 + 0.5);
  expect(frame.y + frame.height, label).toBeLessThanOrEqual(viewport.height);
  // Apply and Cancel stay on screen however long the body is.
  for (const id of ["apply-rule-proposal", "cancel-rule-proposal"]) {
    await expect(page.getByTestId(id)).toBeInViewport({ ratio: 1 });
    expect((await page.getByTestId(id).boundingBox())!.height, `${label} ${id}`).toBeGreaterThanOrEqual(44);
  }
  for (const target of await dialog(page).locator("button:visible").all()) {
    expect((await target.boundingBox())!.height, label).toBeGreaterThanOrEqual(44);
  }
  await testInfo.attach(label, { body: await page.screenshot(), contentType: "image/png" });
}

test("wide screens compare the boards side by side at one scale, narrow ones switch between them", async ({ page }, testInfo) => {
  const assumptions = [
    "I took “the last column” to mean D and “the bottom row” to mean row 4.",
    "Shading follows the digits 2 and 4.\nNo other cells are shaded.",
  ];
  await page.setViewportSize({ width: 1280, height: 900 });
  await review(page, "shading", assumptions);
  await page.getByTestId("analyze-rule-proposal").click();
  await expect(verdict(page)).toHaveAttribute("data-verdict", "unique", { timeout: 20_000 });
  const current = preview(page, "current");
  const proposed = preview(page, "proposed");

  for (const colors of ["light", "dark", "forced"] as const) {
    await page.emulateMedia(colors === "forced" ? { colorScheme: "light", forcedColors: "active" } : { colorScheme: colors, forcedColors: "none" });

    await page.setViewportSize({ width: 1280, height: 900 });
    await expect(page.getByTestId("rule-proposal-show-current")).toBeHidden();
    await expect(current).toBeVisible();
    await expect(proposed).toBeVisible();
    await expect(current.getByRole("table")).toHaveAccessibleName("Current design, 4 columns by 4 rows");
    // The proposed board gains clue margins, but its cells stay the size of the current board's.
    const one = (await current.getByTestId("digit-cell-0").boundingBox())!;
    const two = (await proposed.getByTestId("digit-cell-0").boundingBox())!;
    expect(Math.abs(one.width - two.width)).toBeLessThanOrEqual(0.5);
    expect(Math.abs(one.y + one.height - (two.y + two.height))).toBeLessThanOrEqual(0.5);
    await expect(proposed.getByTestId("digit-shaded-board")).toBeVisible();
    await checkLayout(page, testInfo, `wide-${colors}`);

    await page.setViewportSize({ width: 360, height: 820 });
    const showCurrent = page.getByTestId("rule-proposal-show-current");
    const showProposed = page.getByTestId("rule-proposal-show-proposed");
    await expect(showProposed).toHaveAttribute("aria-pressed", "true");
    await expect(proposed).toBeVisible();
    await expect(current).toBeHidden();
    await checkLayout(page, testInfo, `narrow-${colors}-proposed`);
    await showCurrent.click();
    await expect(showCurrent).toHaveAttribute("aria-pressed", "true");
    await expect(current).toBeVisible();
    await expect(proposed).toBeHidden();
    await checkLayout(page, testInfo, `narrow-${colors}-current`);
    await showProposed.click();
    await expect(proposed).toBeVisible();
  }
});

test("on a narrow screen a new group is shown on the proposed board", async ({ page }, testInfo) => {
  await page.setViewportSize({ width: 360, height: 820 });
  await review(page, "offsets");
  await page.getByTestId("rule-proposal-show-current").click();
  await expect(preview(page, "proposed")).toBeHidden();
  const group = page.getByTestId("rule-proposal-group").first();
  await group.scrollIntoViewIfNeeded();
  await group.click();
  await expect(group).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByTestId("rule-proposal-show-proposed")).toHaveAttribute("aria-pressed", "true");
  await expect(preview(page, "proposed").locator(".digit-board__cell.is-shown")).toHaveCount(4);
  await checkLayout(page, testInfo, "narrow-group");
  // Keyboard users reach every control and the actions without leaving the dialog.
  await page.getByTestId("cancel-rule-proposal").focus();
  await page.keyboard.press("Tab");
  await expect(page.getByTestId("apply-rule-proposal")).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(dialog(page)).toHaveCount(0);
  await expect(page.getByTestId("digit-group-entry")).toHaveCount(4);
});
