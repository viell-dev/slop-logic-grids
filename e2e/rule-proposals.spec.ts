import { expect, test, type Page } from "@playwright/test";
import { execFileSync } from "node:child_process";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";

const example = (file: string) => fileURLToPath(new URL(`../examples/rule-proposals/${file}`, import.meta.url));
const cell = (page: Page, id: number) => page.locator("#digit-board-frame").getByTestId(`digit-cell-${id}`);
const status = (page: Page) => page.getByTestId("analysis-status").locator("[data-verdict]");
const upload = (buffer: Buffer) => ({ name: "changes.json", mimeType: "application/json", buffer });

async function mode(page: Page, name: "Design" | "Play") {
  await page.getByRole("group", { name: "Mode" }).getByRole("button", { name }).click();
  await expect(page.locator(".app")).toHaveAttribute("data-mode", name.toLowerCase());
}

async function start(page: Page, name: "offsets" | "shading") {
  const puzzle = example(`${name}.logic-grid.json`);
  const cli = fileURLToPath(new URL("../scripts/rules.mjs", import.meta.url));
  const proposal = execFileSync(process.execPath, [cli, "propose", puzzle, example(`${name}.plan.json`)]);
  await page.goto("./");
  await page.getByTestId("file-input").setInputFiles(puzzle);
  await expect(cell(page, 0)).toBeVisible();
  return upload(proposal);
}

async function analyze(page: Page, result: "unique" | "multiple" | "none") {
  await page.getByTestId("analyze").click();
  await expect(status(page)).toHaveAttribute("data-verdict", result);
}

test("one edit adds shading and three clues, keeps marks and allows a hand correction", async ({ page }) => {
  const proposal = await start(page, "shading");
  await cell(page, 1).click();
  await page.keyboard.press("2");
  await cell(page, 3).click();
  await page.keyboard.press("n");
  await page.keyboard.press("3");
  await mode(page, "Design");
  await analyze(page, "multiple");
  const input = page.getByTestId("rule-proposal-file");
  await input.setInputFiles(proposal);
  await page.getByTestId("apply-rule-proposal").press("Control+z");
  await expect(page.getByTestId("digit-title")).toHaveValue("Even picture");
  await page.getByTestId("apply-rule-proposal").click();
  await expect(page.getByTestId("review-rule-proposal")).toBeFocused();
  await expect(status(page)).toHaveAttribute("data-verdict", "outdated");
  const summary = page.getByTestId("digit-run-summary");
  await expect(summary.locator("li")).toHaveText(["Row 3: 1 1", "Row 4: 2", "Column D: 2"]);
  await expect(page.getByTestId("digit-undo")).toHaveAccessibleName("Undo: Apply proposed rule changes");
  await page.getByTestId("digit-undo").click();
  await expect(summary).toHaveCount(0);
  await mode(page, "Play");
  await expect(cell(page, 1)).toHaveText("2");
  await expect(cell(page, 3)).toHaveAccessibleName(/notes 3/);
  await mode(page, "Design");
  await page.getByTestId("digit-redo").click();
  await analyze(page, "unique");
  await page.getByTestId("edit-digit-runs").click();
  await expect(page.getByTestId("shade-by-digit-2")).toBeChecked();
  await expect(page.getByTestId("shade-by-digit-4")).toBeChecked();
  await page.getByTestId("digit-run-input-column-3").fill("3");
  await page.getByTestId("save-digit-runs").click();
  await analyze(page, "none");
  await page.getByTestId("digit-undo").click();
  await expect(summary).toContainText("Column D: 2");
  await mode(page, "Play");
  await expect(cell(page, 1)).toHaveAttribute("data-shade", "shaded");
  await expect(cell(page, 3)).toHaveAccessibleName(/notes 3/);
  await page.reload();
  await expect(cell(page, 3)).toHaveAccessibleName(/notes 3/);
  await expect(page.getByTestId("rule-proposal-dialog")).toHaveCount(0);
});

test("the recipe leaves four editable groups and a fresh player can solve the saved file offline", async ({
  page, browser,
}, testInfo) => {
  const proposal = await start(page, "offsets");
  await mode(page, "Design");
  await page.getByTestId("rule-proposal-file").setInputFiles(proposal);
  await page.getByTestId("apply-rule-proposal").click();
  await expect(page.getByTestId("digit-group-entry")).toHaveCount(4);
  await page.getByTestId("edit-digit-group").first().click();
  await page.getByTestId("group-cell-10").click();
  await page.getByTestId("save-digit-group").click();
  await expect(page.getByTestId("digit-undo")).toHaveAccessibleName(/Group 1/);
  await page.getByTestId("digit-undo").click();
  const downloading = page.waitForEvent("download");
  await page.getByTestId("export").click();
  const path = testInfo.outputPath("same-seat.logic-grid.json");
  await (await downloading).saveAs(path);
  const base = JSON.parse(await readFile(example("offsets.logic-grid.json"), "utf8"));
  const groups = [[0, 2, 8, 10], [1, 3, 9, 11], [4, 6, 12, 14], [5, 7, 13, 15]];
  expect(JSON.parse(await readFile(path, "utf8"))).toEqual({ ...base, version: 12, rules: { ...base.rules, groups } });

  // Load the app and its lazy WASM worker before going offline. This profile never sees the proposal.
  const { viewport, userAgent, deviceScaleFactor, isMobile, hasTouch, baseURL } = testInfo.project.use;
  const context = await browser.newContext({ viewport, userAgent, deviceScaleFactor, isMobile, hasTouch, baseURL });
  try {
    const player = await context.newPage();
    await player.goto("./");
    await player.getByTestId("switch-to-digits").click();
    await mode(player, "Design");
    await analyze(player, "unique");
    await context.setOffline(true);
    await player.getByTestId("file-input").setInputFiles(path);
    await expect(player.getByRole("heading", { level: 1 })).toHaveText("Same seat");
    for (const [id, digit] of [..."1234432121433412"].entries()) {
      if ([3, 4, 7, 8].includes(id)) continue;
      await cell(player, id).click();
      await player.keyboard.press(digit);
    }
    await expect(player.getByTestId("solved-badge")).toBeVisible();
  } finally {
    await context.close();
  }
});

test("invalid, unsupported and stale files cannot change the design or history", async ({ page }) => {
  const proposal = await start(page, "offsets");
  await mode(page, "Design");
  const input = page.getByTestId("rule-proposal-file");
  const error = page.getByTestId("rule-proposal-error");
  const raw = JSON.parse(proposal.buffer.toString());
  const undo = page.getByTestId("digit-undo");
  const before = await undo.getAttribute("aria-label");
  for (const [buffer, reason] of [
    [Buffer.alloc(256 * 1024 + 1), /256 KB/],
    [Buffer.from("{"), /valid JSON/],
    [Buffer.from([0xff]), /UTF-8/],
    [Buffer.from('{"changes":[], "changes":[]}'), /repeated key/i],
    [Buffer.from(JSON.stringify({ ...raw, changes: [{ op: "unknownRule" }] })), /changes|unsupported/i],
    [Buffer.from(JSON.stringify({ ...raw, script: "throw 1" })), /script|unknown field/i],
  ] as const) {
    await input.setInputFiles(upload(buffer));
    await expect(error).toContainText(reason);
    await expect(undo).toHaveAttribute("aria-label", before!);
    await expect(page.getByTestId("rule-proposal-dialog")).toHaveCount(0);
  }
  await page.getByTestId("digit-title").fill("A different draft");
  await input.setInputFiles(proposal);
  await expect(error).toContainText(/changed|stale|match/i);
  await expect(page.getByTestId("digit-title")).toHaveValue("A different draft");
  await undo.click();
  await input.setInputFiles(proposal);
  await expect(page.getByTestId("rule-proposal-dialog")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByTestId("review-rule-proposal")).toBeFocused();
  await expect(undo).toHaveAttribute("aria-label", before!);
  await expect(page.getByTestId("digit-redo")).toBeEnabled();
  await expect(page.getByTestId("digit-group-entry")).toHaveCount(0);
});

test("late reads and edits during review cannot overwrite newer work", async ({ page }) => {
  await page.addInitScript(() => {
    const read = File.prototype.arrayBuffer;
    File.prototype.arrayBuffer = async function () {
      const bytes = await read.call(this);
      if (this.name === "slow.json") {
        document.documentElement.dataset.reading = "yes";
        await new Promise<void>((done) => window.addEventListener("release", () => done(), { once: true }));
      }
      return bytes;
    };
  });
  const proposal = await start(page, "offsets");
  await mode(page, "Design");
  const input = page.getByTestId("rule-proposal-file");
  const title = page.getByTestId("digit-title");
  await input.setInputFiles({ ...proposal, name: "slow.json" });
  await expect(page.locator("html")).toHaveAttribute("data-reading", "yes");
  await input.setInputFiles(upload(Buffer.from("{")));
  await expect(page.getByTestId("rule-proposal-error")).toBeVisible();
  await page.evaluate(() => window.dispatchEvent(new Event("release")));
  await title.focus();
  await expect(page.getByTestId("rule-proposal-dialog")).toHaveCount(0);

  await input.setInputFiles(proposal);
  const apply = page.getByTestId("apply-rule-proposal");
  await expect(apply).toBeEnabled();
  // The dialog blocks user input on the underlying editor. Simulate an update from another source.
  await title.evaluate((field: HTMLInputElement) => {
    field.value = "A later edit";
    field.dispatchEvent(new Event("input", { bubbles: true }));
  });
  await expect(page.getByTestId("rule-proposal-stale")).toBeVisible();
  await expect(apply).toBeDisabled();
  await apply.click({ force: true });
  await expect(apply).toBeVisible();
  await page.getByTestId("cancel-rule-proposal").click();
  await expect(title).toHaveValue("A later edit");
  await expect(page.getByTestId("digit-group-entry")).toHaveCount(0);
});
