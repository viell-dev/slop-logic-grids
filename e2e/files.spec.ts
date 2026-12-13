import { expect, test } from "@playwright/test";
import { readFile } from "node:fs/promises";
import {
  analyze,
  cell,
  checkStatus,
  expectCell,
  expectSide,
  fixturePath,
  makeUniqueFromExample,
  openApp,
  playUniqueAnswer,
  readFixture,
  setMode,
  side,
} from "./helpers";

const DRAFT_KEY = "logic-grids.draft.v1";

test("opening another puzzle during play starts with its own feedback", async ({ page }) => {
  await openApp(page);
  const input = page.getByTestId("file-input");
  await input.setInputFiles(fixturePath("unique.json"));
  await expect(page.getByTestId("notice-info")).toContainText("Opened");
  await playUniqueAnswer(page);
  await page.getByTestId("check").click();
  await expect(checkStatus(page)).toContainText("Solved!");

  const next = readFixture<{ title: string }>("multiple.json");
  await input.setInputFiles(fixturePath("multiple.json"));
  await expect(page.getByRole("heading", { name: next.title, exact: true })).toBeVisible();
  await expect(checkStatus(page)).toBeEmpty();
  await expect(page.getByTestId("notice-info")).toHaveCount(1);
  await expect(page.getByTestId("notice-info")).toContainText(next.title);
});

test("reopening the same file starts a fresh attempt and Design undo recovers the first", async ({ page }) => {
  const pairs = readFixture<{ puzzle: { title: string } }[]>("modes.json").find(({ puzzle }) => puzzle.title === "Pairs");
  if (!pairs) throw new Error("Missing Pairs fixture");
  const file = { name: "pairs.json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify(pairs.puzzle)) };
  await openApp(page);
  const input = page.getByTestId("file-input");
  await input.setInputFiles(file);
  await side(page, "A1", "A2").click();
  await side(page, "B1", "B2").click();
  await expect(page.getByTestId("solved-badge")).toBeVisible();

  await input.setInputFiles(file);
  await expect(page.getByTestId("solved-badge")).toBeHidden();
  await expect(page.getByTestId("region-undo")).toBeDisabled();
  await expect(page.getByTestId("region-redo")).toBeDisabled();
  await page.getByTestId("check").click();
  await expect(checkStatus(page)).toContainText("Not a solution yet");

  await setMode(page, "Design");
  await page.getByRole("button", { name: /^Undo: Open/ }).click();
  await setMode(page, "Play");
  await page.getByTestId("check").click();
  await expect(checkStatus(page)).toContainText("Solved!");
});

test("the draft survives a reload, including play marks and mode", async ({ page }) => {
  await openApp(page);
  await page.getByLabel("Puzzle title").fill("Saved across reloads");
  await makeUniqueFromExample(page);
  await expect(page.getByTestId("save-state")).toHaveText(/Draft saved in this browser/);

  await page.reload();
  await expect(page.getByLabel("Puzzle title")).toHaveValue("Saved across reloads");
  await expectSide(page, "A1", "B1", "fixed open");

  await setMode(page, "Play");
  await cell(page, "B1").click();
  await page.reload();
  await expect(page.getByRole("heading", { level: 1, name: "Saved across reloads" })).toBeVisible();
  await expectCell(page, "B1", "blue");
});

test("an exported file opens and solves in a fresh browser profile", async ({ page, browser }, testInfo) => {
  await openApp(page);
  await page.getByLabel("Puzzle title").fill("Shared puzzle ✓");
  await makeUniqueFromExample(page);
  await analyze(page, "unique");

  const downloading = page.waitForEvent("download");
  await page.getByTestId("export").click();
  const download = await downloading;
  expect(download.suggestedFilename()).toBe("shared-puzzle.logic-grid.json");
  const file = testInfo.outputPath(download.suggestedFilename());
  await download.saveAs(file);
  const exported = JSON.parse(await readFile(file, "utf8")) as unknown;
  expect(exported).toEqual({
    version: 1,
    title: "Shared puzzle ✓",
    width: 3,
    height: 2,
    holes: [],
    colors: [[0, "blue"]],
    edges: [
      [0, 1, "open"],
      [0, 3, "open"],
    ],
    rules: { alternate: true, regionSize: 3 },
  });

  // A separate context shares no storage with the author's.
  const player = await browser.newContext();
  try {
    const playerPage = await player.newPage();
    await openApp(playerPage);
    await expect(playerPage.getByLabel("Puzzle title")).toHaveValue("Groups of three");
    await playerPage.getByTestId("file-input").setInputFiles(file);
    await expect(playerPage.getByRole("heading", { level: 1, name: "Shared puzzle ✓" })).toBeVisible();
    await expect(playerPage.getByTestId("notice-info")).toContainText("You are in play mode");
    await expectCell(playerPage, "B1", "uncolored");
    await playUniqueAnswer(playerPage);
    await playerPage.getByTestId("check").click();
    await expect(checkStatus(playerPage)).toContainText("Solved!");

    // The opened puzzle is the player's draft now and survives a reload.
    await playerPage.reload();
    await expect(playerPage.getByRole("heading", { level: 1, name: "Shared puzzle ✓" })).toBeVisible();
  } finally {
    await player.close();
  }
});

test("an invalid file is reported and leaves the current draft untouched", async ({ page }) => {
  await openApp(page);
  await page.getByLabel("Puzzle title").fill("Keep me");
  const input = page.getByTestId("file-input");

  await input.setInputFiles({ name: "broken.json", mimeType: "application/json", buffer: Buffer.from("{ not json") });
  const error = page.getByTestId("notice-error");
  await expect(error).toContainText("Could not open “broken.json”");
  await expect(error).toContainText("not valid JSON");
  await expect(error).toContainText("Your current puzzle is unchanged");
  await expect(page.getByLabel("Puzzle title")).toHaveValue("Keep me");

  const withExtra = { ...readFixture<Record<string, unknown>>("unique.json"), solution: [] };
  await input.setInputFiles({
    name: "extra.json",
    mimeType: "application/json",
    buffer: Buffer.from(JSON.stringify(withExtra)),
  });
  await expect(page.getByTestId("notice-error").filter({ hasText: "extra.json" })).toContainText(
    "not a Logic Grids puzzle",
  );
  await expect(page.getByLabel("Puzzle title")).toHaveValue("Keep me");
  await page.reload();
  await expect(page.getByLabel("Puzzle title")).toHaveValue("Keep me");
});

for (const name of ["multiple.json", "unique.json", "none.json"] as const) {
  test(`the shared fixture ${name} opens and analyzes as expected`, async ({ page }) => {
    const expected = readFixture<Record<string, { status: "multiple" | "unique" | "none" }>>("expected.json");
    const status = expected[name]?.status;
    expect(status).toBeDefined();
    await openApp(page);
    await page.getByTestId("file-input").setInputFiles(fixturePath(name));
    await expect(page.getByTestId("notice-info")).toContainText("Opened");
    await setMode(page, "Design");
    await analyze(page, status!);

    // Undo returns to the previous draft.
    await page.getByRole("button", { name: /^Undo: Open/ }).click();
    await expect(page.getByLabel("Puzzle title")).toHaveValue("Groups of three");
  });
}

test("failed saves are reported", async ({ page }) => {
  await page.addInitScript(() => {
    Storage.prototype.setItem = function setItem() {
      throw new DOMException("Quota exceeded in test", "QuotaExceededError");
    };
  });
  await openApp(page);
  await expect(page.getByTestId("save-error")).toContainText("Your draft is not being saved");
  await expect(page.getByTestId("save-error")).toContainText("storage for this site is full");
  await expect(page.getByTestId("save-state")).toHaveText(/Draft not saved/);
  // Editing keeps working; only persistence fails.
  await makeUniqueFromExample(page);
  await expectSide(page, "A1", "B1", "fixed open");
});

test("a failed backup leaves the original draft intact", async ({ page }) => {
  await page.addInitScript((key) => {
    localStorage.setItem(key, "{ broken");
    const write = Storage.prototype.setItem;
    Storage.prototype.setItem = function (name, value) {
      if (name === `${key}.unreadable`) throw new DOMException("Full", "QuotaExceededError");
      write.call(this, name, value);
    };
  }, DRAFT_KEY);
  await openApp(page);
  await expect(page.getByTestId("save-error")).toContainText("left in place");
  await makeUniqueFromExample(page);
  expect(await page.evaluate((key) => localStorage.getItem(key), DRAFT_KEY)).toBe("{ broken");
});

test("an unreadable saved draft is kept aside and reported", async ({ page }) => {
  await page.addInitScript((key) => {
    if (sessionStorage.getItem("seeded") === null) {
      sessionStorage.setItem("seeded", "1");
      localStorage.setItem(key, "{ broken");
    }
  }, DRAFT_KEY);
  await openApp(page);
  await expect(page.getByTestId("notice-error")).toContainText("The saved draft could not be read");
  await expect(page.getByLabel("Puzzle title")).toHaveValue("Groups of three");
  const kept = await page.evaluate((key) => localStorage.getItem(`${key}.unreadable`), DRAFT_KEY);
  expect(kept).toBe("{ broken");
});
