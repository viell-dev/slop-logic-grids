import { expect, test, type Locator, type Page } from "@playwright/test";
import {
  analyze,
  answerModeButton,
  blankBoard,
  cell,
  chooseAnswerMode,
  dragThrough,
  exportPuzzle,
  NEW_BOARD_FIELDS,
  openApp,
  openPuzzleData,
  playInFreshBrowser,
  setMode,
} from "./helpers";

// Path conditions: along a drawn path, every step or at least one step must match its = or ≠
// comparison, or that statement must fail. The cases below build, edit, inspect, play and save
// conditions. Those at the end need the engine to read version 9.

type Chain = {
  cells: number[];
  steps: ("same" | "different")[];
  join: "all" | "any";
  negate: boolean;
  display: "solid" | "dashed";
};

const RULES = { alternate: false, regionSize: null, regionShape: null, runs: null };

function colorsPuzzle(fields: Record<string, unknown>): Record<string, unknown> {
  return {
    version: 9,
    title: "Path conditions",
    answerMode: "colors",
    holes: [],
    colors: [],
    edges: [],
    relations: [],
    areas: [],
    differences: [],
    shapes: [],
    counts: [],
    chains: [],
    rules: RULES,
    ...fields,
  };
}

/** A1 → B1 → B2 → C2 must not match (different, different, same) at every step. */
const FIRST: Chain = { cells: [0, 1, 4, 5], steps: ["different", "different", "same"], join: "all", negate: true, display: "solid" };
/** A2 → B2 → B1 → C1 must match (same, different, different) at least once. */
const SECOND: Chain = { cells: [3, 4, 1, 2], steps: ["same", "different", "different"], join: "any", negate: false, display: "dashed" };
/** The issue's 3 × 2 board: A1 blue, one blue in row 1, two in row 2, and both paths across B1–B2. */
const CROSSING = colorsPuzzle({
  title: "Crossing paths",
  width: 3,
  height: 2,
  colors: [[0, "blue"]],
  counts: [
    { color: "blue", count: 1, target: { kind: "row", index: 0 }, display: "start" },
    { color: "blue", count: 2, target: { kind: "row", index: 1 }, display: "start" },
  ],
  chains: [FIRST, SECOND],
});

const announcer = (page: Page): Locator => page.getByTestId("announcer");
const editor = (page: Page): Locator => page.getByTestId("chain-editor");
const pickerCell = (page: Page, name: string): Locator =>
  editor(page).getByTestId("count-picker").getByRole("button", { name: new RegExp(`^${name}[:,]`) });
const keyEntries = (page: Page): Locator => page.getByTestId("chain-key-entry");
const paths = (page: Page): Locator => page.getByTestId("chain-path");
const stepRow = (page: Page, step: number): Locator => editor(page).locator(`[data-testid="chain-step-row"][data-step="${step}"]`);

async function choose(page: Page, group: "chain-join" | "chain-negate" | "chain-display", name: string): Promise<void> {
  const button = editor(page).getByTestId(group).getByRole("button", { name, exact: true });
  await button.click();
  await expect(button).toHaveAttribute("aria-pressed", "true");
}

async function setStep(page: Page, step: number, relation: "Same" | "Different"): Promise<void> {
  const button = stepRow(page, step).getByRole("button", { name: new RegExp(relation) });
  await button.click();
  await expect(button).toHaveAttribute("aria-pressed", "true");
}

async function saveChain(page: Page): Promise<void> {
  await editor(page).getByTestId("save-chain").click();
  await expect(editor(page)).toHaveCount(0);
}

async function exportedChains(page: Page, testInfo: Parameters<typeof exportPuzzle>[1]): Promise<unknown> {
  const { json } = await exportPuzzle(page, testInfo);
  return (json as { chains?: unknown }).chains;
}

test("an author drags the three-cell example, flips it, saves it and plays it", async ({ page, isMobile }, testInfo) => {
  await openApp(page);
  await blankBoard(page, 3, 1);
  await chooseAnswerMode(page, "Colors");
  await expect(page.getByTestId("legend-chain")).toBeVisible();

  await page.getByTestId("add-chain").click();
  await expect(editor(page)).toBeVisible();
  await expect(editor(page).getByTestId("save-chain")).toHaveAttribute("aria-disabled", "true");
  await dragThrough(page, ["A1", "B1", "C1"].map((name) => pickerCell(page, name)), isMobile);
  await expect(editor(page).getByTestId("chain-where")).toHaveText("Path A1 → B1 → C1, 3 cells.");
  await expect(pickerCell(page, "C1")).toHaveAccessibleName("C1: path end, cell 3");
  await expect(editor(page).getByTestId("picker-step")).toHaveCount(2);
  await expect(editor(page).getByTestId("chain-status")).toHaveText("On the path from A1 to C1, every step changes color.");

  await choose(page, "chain-negate", "False");
  await expect(editor(page).getByTestId("chain-requirement")).toHaveText("So not every step holds.");
  await expect(editor(page).getByTestId("chain-status")).toHaveText("On the path from A1 to C1, at least one step keeps its color.");
  await saveChain(page);
  await expect(announcer(page)).toHaveText("Add path condition not all on the path A1 → B1 → C1");

  await expect(paths(page)).toHaveCount(1);
  await expect(page.getByTestId("chain-badge")).toHaveText("not all");
  await expect(page.getByTestId("chain-step")).toHaveCount(2);
  await expect(page.getByTestId("chain-step").first()).toHaveAttribute("data-relation", "different");
  await expect(cell(page, "B1")).toHaveAccessibleName("Cell B1: no clue; in path condition 1");
  await expect(keyEntries(page).first()).toContainText("A1–B1 different");

  const { json } = await exportPuzzle(page, testInfo);
  expect(json).toMatchObject({
    ...NEW_BOARD_FIELDS,
    chains: [{ cells: [0, 1, 2], steps: ["different", "different"], join: "all", negate: true, display: "solid" }],
  });

  await page.getByRole("button", { name: /^Undo: Add path condition not all/ }).click();
  await expect(paths(page)).toHaveCount(0);
  await expect(page.getByTestId("chain-key")).toHaveCount(0);
  await page.keyboard.press("Control+Shift+z");
  await expect(paths(page)).toHaveCount(1);

  // Local feedback in Play reads only the visible colors.
  await setMode(page, "Play");
  const reading = keyEntries(page).first().getByTestId("chain-reading");
  await expect(reading).toHaveAttribute("data-state", "open");
  await cell(page, "A1").click();
  await cell(page, "B1").click();
  await expect(cell(page, "B1")).toHaveAccessibleName(/^Cell B1: blue/);
  // Blue, blue, blank already keeps the color once, which settles the negated "every step changes".
  await expect(reading).toHaveAttribute("data-state", "met");
  await expect(reading).toHaveText("Met by the colors so far: 0 steps hold, 1 fails, 1 has a blank cell.");
  await expect(page.getByTestId("chain-badge")).toHaveAttribute("data-result", "met");
  // Blue, yellow, blank stays undecided even though the statement is negated.
  await cell(page, "B1").click();
  await expect(reading).toHaveAttribute("data-state", "open");
  await cell(page, "C1").click();
  await expect(reading).toHaveAttribute("data-state", "broken");
  await cell(page, "C1").click();
  await expect(cell(page, "C1")).toHaveAccessibleName(/^Cell C1: yellow/);
  await expect(reading).toHaveAttribute("data-state", "met");
  await page.getByTestId("check").click();
  await expect(page.getByTestId("check-status")).toContainText("Solved");
});

test("P starts a path from the keyboard, steps follow their cells, and reversing keeps the meaning", async ({ page }, testInfo) => {
  await openApp(page);
  await openPuzzleData(page, CROSSING);
  await setMode(page, "Design");

  await cell(page, "A1").focus();
  await page.keyboard.press("p");
  await expect(editor(page)).toBeVisible();
  await expect(pickerCell(page, "A1")).toBeFocused();
  await page.keyboard.press("Shift+ArrowRight");
  await page.keyboard.press("Shift+ArrowDown");
  await expect(editor(page).getByTestId("chain-where")).toHaveText("Path A1 → B1 → B2, 3 cells.");
  await setStep(page, 0, "Same");
  await setStep(page, 1, "Different");
  // Taking back the end and drawing on keeps the first step's choice; the new step follows the last choice.
  await pickerCell(page, "B2").focus();
  await page.keyboard.press("Backspace");
  await expect(editor(page).getByTestId("chain-step-row")).toHaveCount(1);
  await pickerCell(page, "B1").focus();
  await page.keyboard.press("Shift+ArrowRight");
  await expect(editor(page).getByTestId("chain-where")).toHaveText("Path A1 → B1 → C1, 3 cells.");
  await expect(stepRow(page, 0).getByRole("button", { name: /Same/ })).toHaveAttribute("aria-pressed", "true");
  await expect(stepRow(page, 1).getByRole("button", { name: /Different/ })).toHaveAttribute("aria-pressed", "true");
  await expect(editor(page).getByTestId("chain-status")).toHaveText(
    "On the path from A1 to C1 (same, different), every step matches its comparison.",
  );

  await editor(page).getByTestId("reverse-chain").click();
  await expect(editor(page).getByTestId("chain-where")).toHaveText("Path C1 → B1 → A1, 3 cells.");
  await expect(stepRow(page, 0)).toContainText("C1 → B1");
  await expect(stepRow(page, 0).getByRole("button", { name: /Different/ })).toHaveAttribute("aria-pressed", "true");
  await choose(page, "chain-join", "At least one");
  await choose(page, "chain-display", "Dashed");
  await saveChain(page);
  await expect(announcer(page)).toHaveText("Add path condition any on the path C1 → B1 → A1");

  await page.getByTestId("add-chain").click();
  await pickerCell(page, "C2").click();
  await pickerCell(page, "B2").click();
  await editor(page).getByTestId("chain-all-same").click();
  await saveChain(page);

  expect(await exportedChains(page, testInfo)).toEqual([
    FIRST,
    SECOND,
    { cells: [2, 1, 0], steps: ["different", "same"], join: "any", negate: false, display: "dashed" },
    { cells: [5, 4], steps: ["same"], join: "all", negate: false, display: "solid" },
  ]);
  // Every condition is listed on its own, and three of them start in different cells with their own badge.
  await expect(keyEntries(page)).toHaveCount(4);
  await expect(page.getByTestId("chain-badge")).toHaveCount(4);
});

test("overlapping conditions are edited and removed on their own, and the dialog cancels a drag first", async ({ page }) => {
  await openApp(page);
  await openPuzzleData(page, CROSSING);
  await setMode(page, "Design");
  // The paths share B1–B2, so they are drawn in different lanes.
  const first = await paths(page).nth(0).locator(".board__chain-line").getAttribute("d");
  const second = await paths(page).nth(1).locator(".board__chain-line").getAttribute("d");
  expect(first).not.toBe(second);
  await expect(paths(page).nth(1)).toHaveAttribute("data-style", "dashed");
  await expect(cell(page, "B2")).toHaveAccessibleName("Cell B2: no clue; in count clue 2; in path conditions 1 and 2");

  await keyEntries(page).nth(1).getByTestId("edit-chain").click();
  await expect(editor(page).getByTestId("chain-where")).toHaveText("Path A2 → B2 → B1 → C1, 4 cells.");
  await expect(editor(page).getByTestId("chain-status")).toHaveText(
    "On the path from A2 to C1 (same, different, different), at least one step matches its comparison.",
  );
  // Escape during a drag puts the path back and keeps the dialog open.
  const a2 = await pickerCell(page, "A2").boundingBox();
  const b2 = await pickerCell(page, "B2").boundingBox();
  await page.mouse.move(a2!.x + a2!.width / 2, a2!.y + a2!.height / 2);
  await page.mouse.down();
  await page.mouse.move(b2!.x + b2!.width / 2, b2!.y + b2!.height / 2, { steps: 8 });
  await expect(editor(page).getByTestId("chain-where")).toHaveText("Path A2 → B2, 2 cells.");
  await page.keyboard.press("Escape");
  await page.mouse.up();
  await expect(editor(page)).toBeVisible();
  await expect(editor(page).getByTestId("chain-where")).toHaveText("Path A2 → B2 → B1 → C1, 4 cells.");
  await page.keyboard.press("Escape");
  await expect(editor(page)).toHaveCount(0);
  await expect(announcer(page)).toHaveText("Path condition #2 unchanged");

  await keyEntries(page).nth(0).getByTestId("edit-chain").click();
  await editor(page).getByTestId("remove-chain-clue").click();
  await expect(keyEntries(page)).toHaveCount(1);
  await expect(keyEntries(page).first()).toContainText("A2–B2 same");
  await keyEntries(page).first().getByTestId("remove-chain").click();
  await expect(announcer(page)).toHaveText("Remove path condition #1, any on the path A2 → … → C1 (4 cells)");
  await expect(page.getByTestId("chain-key")).toHaveCount(0);
  await page.keyboard.press("Control+z");
  await page.keyboard.press("Control+z");
  await expect(keyEntries(page)).toHaveCount(2);
  await expect(keyEntries(page).first()).toContainText("A1–B1 different");
});

test("a cutout or a smaller board drops the conditions it breaks, says so, and undo brings them back", async ({ page }) => {
  await openApp(page);
  await openPuzzleData(page, CROSSING);
  await setMode(page, "Design");
  const notice = (title: string): Locator => page.getByTestId("notice-info").filter({ hasText: title });

  await cell(page, "B1").press("x");
  await expect(notice("2 path conditions removed.")).toContainText("Their paths lost cells. Undo brings them back.");
  await expect(paths(page)).toHaveCount(0);
  await page.getByRole("button", { name: "Undo: Cut out B1 (removes 2 path conditions)" }).click();
  await expect(paths(page)).toHaveCount(2);

  await page.getByRole("button", { name: "Decrease rows" }).click();
  await page.getByRole("button", { name: "Resize and remove" }).click();
  await expect(notice("1 count clue and 2 path conditions removed.")).toContainText("Their paths or lines lost cells.");
  await expect(keyEntries(page)).toHaveCount(0);
  await page.getByRole("button", { name: "Undo: Resize board to 3 × 1 (removes 1 count clue and 2 path conditions)" }).click();
  await expect(keyEntries(page)).toHaveCount(2);

  // Switching to borders warns about the conditions, and undo restores them.
  await answerModeButton(page, "Borders").click();
  await expect(page.getByTestId("confirm-dialog")).toContainText("2 path conditions");
  await page.getByTestId("confirm-dialog").getByRole("button", { name: "Switch and remove" }).click();
  await expect(page.getByTestId("chain-key")).toHaveCount(0);
  await expect(page.getByTestId("add-chain")).toHaveCount(0);
  await page.keyboard.press("Control+z");
  await expect(keyEntries(page)).toHaveCount(2);
});

test("an older file keeps its version until a condition is added, and undo returns to it", async ({ page }, testInfo) => {
  const older = { ...CROSSING, version: 8 } as Record<string, unknown>;
  delete older.chains;
  await openApp(page);
  await openPuzzleData(page, older);
  await setMode(page, "Design");
  expect((await exportPuzzle(page, testInfo)).json).toEqual(older);

  await cell(page, "C1").focus();
  await page.keyboard.press("p");
  await page.keyboard.press("Shift+ArrowDown");
  await saveChain(page);
  expect((await exportPuzzle(page, testInfo)).json).toEqual({
    ...older,
    version: 9,
    chains: [{ cells: [2, 5], steps: ["different"], join: "all", negate: false, display: "solid" }],
  });
  await page.keyboard.press("Control+z");
  expect((await exportPuzzle(page, testInfo)).json).toEqual(older);
});

// ----- Cases that need the engine to read version 9 -----

test("the 3 × 2 example has one answer, and each change in the issue gives the stated verdict", async ({ page }) => {
  await openApp(page);
  await openPuzzleData(page, CROSSING);
  await setMode(page, "Design");
  await analyze(page, "unique");

  // Omitting any one of the five clues leaves several answers.
  await cell(page, "A1").press("Delete");
  await analyze(page, "multiple");
  await page.keyboard.press("Control+z");
  for (const [kind, index] of [["count", 0], ["count", 1], ["chain", 0], ["chain", 1]] as const) {
    await page.getByTestId(`${kind}-key-entry`).nth(index).getByTestId(`remove-${kind}`).click();
    await analyze(page, "multiple");
    await page.keyboard.press("Control+z");
  }
  await analyze(page, "unique");

  // The first path's requirement as all, negated all, any and negated any gives 1, 1, 2 and 0 answers.
  const requirements = [
    ["Every step", "True", "unique"],
    ["Every step", "False", "unique"],
    ["At least one", "True", "multiple"],
    ["At least one", "False", "none"],
  ] as const;
  for (const [join, truth, verdict] of requirements) {
    await keyEntries(page).nth(0).getByTestId("edit-chain").click();
    await choose(page, "chain-join", join);
    await choose(page, "chain-negate", truth);
    await saveChain(page);
    await analyze(page, verdict);
  }
  for (let edit = 0; edit < requirements.length; edit += 1) await page.keyboard.press("Control+z");
  await expect(keyEntries(page).nth(0)).toContainText("at least one step breaks its comparison");
  await analyze(page, "unique");

  // Reversing both lists keeps the answer; reversing the cells alone gives two.
  for (const index of [0, 1]) {
    await keyEntries(page).nth(index).getByTestId("edit-chain").click();
    await editor(page).getByTestId("reverse-chain").click();
    await editor(page).getByTestId("chain-display").getByRole("button", { name: "Solid" }).click();
    await saveChain(page);
    await analyze(page, "unique");
    const original = [FIRST, SECOND][index]!.steps;
    await keyEntries(page).nth(index).getByTestId("edit-chain").click();
    for (const [step, relation] of original.entries()) await setStep(page, step, relation === "same" ? "Same" : "Different");
    await saveChain(page);
    await analyze(page, "multiple");
    await page.keyboard.press("Control+z");
    await page.keyboard.press("Control+z");
  }
  await analyze(page, "unique");
});

test("a fresh player inspects both conditions across B1–B2 without changing marks and solves the board", async ({ page, browser }, testInfo) => {
  await openApp(page);
  await openPuzzleData(page, CROSSING);
  await setMode(page, "Design");
  const { file } = await exportPuzzle(page, testInfo);

  await playInFreshBrowser(browser, file, async (player) => {
    const entries = player.getByTestId("chain-key-entry");
    await expect(entries).toHaveCount(2);
    await expect(player.getByTestId("legend-chain")).toBeVisible();
    await expect(player.getByRole("complementary", { name: "Play controls" })).toContainText("A path condition follows");
    await expect(entries.nth(0)).toContainText("Undecided by the colors so far");

    await entries.nth(1).getByRole("button", { name: "Show path condition #2" }).click();
    await expect(player.locator(".board__chain.is-lit")).toHaveAttribute("data-index", "1");
    await expect(player.getByTestId("chain-ring")).toHaveCount(4);

    // I on B1 names the row count and both conditions, then steps through them.
    await cell(player, "B1").focus();
    await player.keyboard.press("i");
    await expect(player.getByTestId("announcer")).toContainText("B1: 1 count through it: #1");
    await expect(player.getByTestId("announcer")).toContainText("2 path conditions through it: #1, not all on");
    await expect(player.getByTestId("announcer")).toContainText("Showing count #1; press I again for the next.");
    await player.keyboard.press("i");
    await expect(entries.nth(0)).toHaveClass(/is-lit/);
    await expect(player.getByTestId("announcer")).toContainText("Showing path condition #1");
    await player.keyboard.press("i");
    await expect(entries.nth(1)).toHaveClass(/is-lit/);
    await expect(cell(player, "B1")).toHaveAccessibleName(/^Cell B1: uncolored/);

    // B1 yellow keeps the first path open; B2 yellow fails its second step, which settles the negation.
    await cell(player, "B1").click();
    await cell(player, "B1").click();
    await expect(entries.nth(0).getByTestId("chain-reading")).toHaveAttribute("data-state", "open");
    await cell(player, "B2").click();
    await cell(player, "B2").click();
    await expect(entries.nth(0).getByTestId("chain-reading")).toHaveAttribute("data-state", "met");
    await expect(entries.nth(1).getByTestId("chain-reading")).toHaveAttribute("data-state", "open");
    await entries.nth(0).getByRole("button", { name: "Show path condition #1" }).click();
    const steps = player.locator('[data-testid="chain-steps"][data-index="0"] [data-testid="chain-step"]');
    await expect(steps.nth(0)).toHaveAttribute("data-state", "holds");
    await expect(steps.nth(1)).toHaveAttribute("data-state", "fails");
    await expect(steps.nth(2)).toHaveAttribute("data-state", "open");

    // The answer: A1, A2 and B2 blue.
    await cell(player, "B2").click();
    for (const name of ["A2", "B2"]) await cell(player, name).click();
    for (const name of ["C1", "C2"]) {
      await cell(player, name).click();
      await cell(player, name).click();
    }
    await expect(entries.nth(0).getByTestId("chain-reading")).toHaveAttribute("data-state", "met");
    await expect(entries.nth(1).getByTestId("chain-reading")).toHaveAttribute("data-state", "met");
    await player.getByTestId("check").click();
    await expect(player.getByTestId("check-status")).toContainText("Solved");
  });
});
