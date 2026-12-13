import { expect, test, type Locator, type Page } from "@playwright/test";
import {
  analyze,
  answerModeButton,
  blankBoard,
  board,
  cell,
  checkStatus,
  chooseAnswerMode,
  chooseTool,
  expectCell,
  expectSide,
  exportPuzzle,
  NEW_BOARD_FIELDS,
  openApp,
  openPuzzleData,
  playInFreshBrowser,
  setMode,
  setSideClue,
  side,
} from "./helpers";

// Size differences: a number on a side gives how many cells the regions on either side differ by.
// Authors add, change and remove one side's number in a small dialog, independently of a fixed
// border or open side and a color relation on that side; players see it over every mark.

const differenceEditor = (page: Page): Locator => page.getByTestId("difference-editor");
const differenceInput = (page: Page): Locator => differenceEditor(page).getByTestId("difference-input");
const badges = (page: Page): Locator => board(page).getByTestId("difference-badge");
const badgeOn = (page: Page, key: string): Locator =>
  board(page).locator(`[data-testid="difference-badge"][data-side="${key}"]`);
const announcer = (page: Page): Locator => page.getByTestId("announcer");

const ZERO = "area difference 0 (one region, or two of equal size)";
const differs = (count: number): string =>
  `area difference ${count} (two regions, one with ${count} ${count === 1 ? "more cell" : "more cells"})`;

/** Three by three without B2, with only the three differences of the acceptance case. */
const RING = {
  version: 6,
  title: "Three differences",
  width: 3,
  height: 3,
  answerMode: "borders",
  holes: [4],
  colors: [],
  edges: [],
  relations: [],
  areas: [],
  differences: [
    [0, 1, 0],
    [2, 5, 1],
    [3, 6, 2],
  ],
  rules: { alternate: false, regionSize: null, regionShape: null, runs: null },
};

/** Every kind of side and cell clue on the same sides, in Both, with a two-digit difference. */
const CROWDED = {
  version: 6,
  title: "Crowded sides",
  width: 3,
  height: 2,
  answerMode: "both",
  holes: [],
  colors: [
    [0, "blue"],
    [1, "yellow"],
    [3, "yellow"],
  ],
  edges: [
    [0, 1, "border"],
    [0, 3, "open"],
    [1, 2, "border"],
  ],
  relations: [
    [0, 1, "different"],
    [1, 4, "same"],
  ],
  areas: [
    [0, 2],
    [1, 12],
    [3, 2],
    [4, 3],
  ],
  differences: [
    [0, 1, 0],
    [0, 3, 0],
    [1, 2, 10],
    [1, 4, 1],
    [4, 5, 0],
  ],
  rules: { alternate: false, regionSize: null, regionShape: null, runs: null },
};

/** A version 5 borders puzzle as an older copy of the app saved it. */
const OLDER = {
  version: 5,
  title: "Older areas",
  width: 2,
  height: 2,
  answerMode: "borders",
  holes: [],
  colors: [],
  edges: [[0, 1, "open"]],
  relations: [],
  areas: [[0, 2]],
  rules: { alternate: false, regionSize: null, regionShape: null, runs: null },
};

/** Opens a side's difference editor with the chosen tool, types a value and saves it. */
async function setDifference(page: Page, first: string, second: string, value: number): Promise<void> {
  await side(page, first, second).click();
  await expect(differenceEditor(page)).toBeVisible();
  await expect(differenceEditor(page)).toContainText(`Area difference on ${first}–${second}`);
  await differenceInput(page).fill(String(value));
  await differenceEditor(page).getByTestId("save-difference").click();
  await expect(differenceEditor(page)).toHaveCount(0);
}

/** Opens a side's difference editor with G, whatever the side tool, and removes the clue. */
async function removeDifference(page: Page, first: string, second: string): Promise<void> {
  await side(page, first, second).focus();
  await page.keyboard.press("g");
  await differenceEditor(page).getByTestId("remove-difference").click();
  await expect(differenceEditor(page)).toHaveCount(0);
}

async function expectSolved(page: Page): Promise<void> {
  await expect(checkStatus(page).locator("[data-verdict]")).toHaveAttribute("data-verdict", "good", { timeout: 20_000 });
  await expect(page.getByTestId("solved-badge")).toBeVisible();
}

test("an author adds, inspects, changes and removes a difference, with undo", async ({ page }, testInfo) => {
  await openApp(page);
  await blankBoard(page, 3, 1);
  await chooseAnswerMode(page, "Borders");
  await expect(page.getByTestId("difference-summary")).toContainText("None yet.");
  await expect(page.getByTestId("legend-difference")).toBeVisible();

  // The digit chooses the tool; the dialog opens empty for a new clue.
  await side(page, "A1", "B1").focus();
  await page.keyboard.press("0");
  await expect(announcer(page)).toHaveText("Side tool: Area difference");
  await expect(page.getByRole("radio", { name: "Area difference" })).toBeChecked();
  await page.keyboard.press("Enter");
  await expect(differenceEditor(page)).toBeVisible();
  await expect(differenceInput(page)).toBeFocused();
  await expect(differenceInput(page)).toHaveValue("");
  await expect(differenceEditor(page).getByTestId("remove-difference")).toHaveCount(0);
  await expect(differenceEditor(page)).toContainText("To require two regions, add a fixed border here");
  await page.keyboard.type("0");
  await expect(differenceEditor(page).getByTestId("difference-status")).toHaveText(
    "One region holding both cells, or two regions of equal size.",
  );
  await page.keyboard.press("Enter");
  await expect(differenceEditor(page)).toHaveCount(0);
  await expect(side(page, "A1", "B1")).toBeFocused();
  await expect(announcer(page)).toHaveText("Set area difference 0 on A1–B1");
  // Zero shows as a number, so it is distinct from no clue.
  await expectSide(page, "A1", "B1", ZERO);
  await expect(badgeOn(page, "0-1")).toHaveAttribute("data-difference", "0");
  await expectSide(page, "B1", "C1", "no clue");

  await setDifference(page, "B1", "C1", 1);
  await expect(announcer(page)).toHaveText("Set area difference 1 on B1–C1");
  await expect(badges(page)).toHaveCount(2);
  await expect(page.getByTestId("difference-summary")).toContainText("2 numbered sides.");
  await expect(page.getByTestId("difference-warning")).toHaveCount(0);

  // Reopening shows the value; arrows step it; Cancel and Escape keep it.
  await side(page, "A1", "B1").click();
  await expect(differenceInput(page)).toHaveValue("0");
  await page.keyboard.press("ArrowUp");
  await expect(differenceInput(page)).toHaveValue("1");
  await differenceEditor(page).getByRole("button", { name: "Cancel" }).click();
  await expect(announcer(page)).toHaveText("Area difference on A1–B1 unchanged");
  await side(page, "A1", "B1").click();
  await page.keyboard.press("Escape");
  await expect(differenceEditor(page)).toHaveCount(0);
  await expectSide(page, "A1", "B1", ZERO);

  // Entries that cannot be read are refused; values the board cannot hold are kept with a warning.
  await side(page, "A1", "B1").click();
  await differenceInput(page).fill("64");
  await expect(differenceEditor(page).getByTestId("difference-status")).toHaveText("Differences go from 0 to 63.");
  await page.keyboard.press("Enter");
  await expect(differenceEditor(page)).toBeVisible();
  await expect(differenceInput(page)).toHaveAttribute("aria-invalid", "true");
  await differenceInput(page).fill("2");
  await expect(differenceEditor(page).getByTestId("difference-status")).toContainText("no two regions can differ by 2");
  await differenceEditor(page).getByTestId("save-difference").click();
  await expect(announcer(page)).toHaveText("Change area difference on A1–B1 from 0 to 2");
  await expect(page.getByTestId("difference-warning")).toContainText("With 3 active cells, the difference can be at most 1");
  await page.getByRole("button", { name: "Undo: Change area difference on A1–B1 from 0 to 2" }).click();
  await expect(page.getByTestId("difference-warning")).toHaveCount(0);
  await expectSide(page, "A1", "B1", ZERO);

  // Remove one clue; undo and redo step through it.
  await removeDifference(page, "B1", "C1");
  await expect(announcer(page)).toHaveText("Remove area difference 1 from B1–C1");
  await expect(badges(page)).toHaveCount(1);
  await page.keyboard.press("Control+z");
  await expectSide(page, "B1", "C1", differs(1));
  await page.keyboard.press("Control+Shift+z");
  await expectSide(page, "B1", "C1", "no clue");
  await page.keyboard.press("Control+z");

  const { json } = await exportPuzzle(page, testInfo);
  expect(json).toMatchObject({
    ...NEW_BOARD_FIELDS,
    answerMode: "borders",
    differences: [
      [0, 1, 0],
      [1, 2, 1],
    ],
  });
  expect(Object.keys(json as object)).not.toContain("attempt");
});

test("in Both, each clue on a side is edited and removed on its own, and Clear side takes them all", async ({ page }) => {
  await openApp(page);
  await openPuzzleData(page, CROWDED);
  await setMode(page, "Design");
  await expectSide(page, "A1", "B1", `fixed border; different colors; ${ZERO}`);
  await expectSide(page, "B1", "C1", `fixed border; ${differs(10)}`);
  await expectSide(page, "A1", "A2", `fixed open; ${ZERO}`);
  await expectSide(page, "B1", "B2", `same color; ${differs(1)}`);
  await expectCell(page, "B1", "yellow clue; its region has 12 cells");

  // Each letter toggles its own clue and leaves the others.
  await side(page, "A1", "B1").focus();
  await page.keyboard.press("d");
  await expectSide(page, "A1", "B1", `fixed border; ${ZERO}`);
  await page.keyboard.press("b");
  await expectSide(page, "A1", "B1", ZERO);
  await page.keyboard.press("g");
  await expect(differenceInput(page)).toHaveValue("0");
  await page.keyboard.press("Escape");
  await page.keyboard.press("Control+z");
  await page.keyboard.press("Control+z");
  await expectSide(page, "A1", "B1", `fixed border; different colors; ${ZERO}`);

  // The difference dialog reads the fixed side, and removing the difference keeps the rest.
  await page.keyboard.press("g");
  await expect(differenceEditor(page).getByTestId("difference-status")).toHaveText(
    "With the fixed border, two separate regions of equal size.",
  );
  await differenceEditor(page).getByTestId("remove-difference").click();
  await expectSide(page, "A1", "B1", "fixed border; different colors");
  await page.getByRole("button", { name: "Undo: Remove area difference 0 from A1–B1" }).click();

  // A fixed open side with a positive difference is warned about in the dialog and the settings.
  await side(page, "A1", "A2").focus();
  await page.keyboard.press("g");
  await differenceInput(page).fill("1");
  await expect(differenceEditor(page).getByTestId("difference-status")).toContainText("fixed open");
  await page.keyboard.press("Enter");
  const openWarning = page.getByTestId("difference-warning").filter({ hasText: "Side A1–A2 is fixed open" });
  await expect(openWarning).toHaveCount(1);
  // The 10 on B1–C1 is more than six cells allow, which stays explained.
  await expect(page.getByTestId("difference-warning")).toHaveCount(2);
  await page.keyboard.press("Control+z");
  await expect(openWarning).toHaveCount(0);
  await expect(page.getByTestId("difference-warning")).toContainText("Side B1–C1 calls for a difference of 10");

  // Delete clears the whole side; undo brings every clue back.
  await side(page, "A1", "B1").focus();
  await page.keyboard.press("Delete");
  await expect(announcer(page)).toHaveText("Clear side A1–B1");
  await expectSide(page, "A1", "B1", "no clue");
  await page.keyboard.press("Control+z");
  await expectSide(page, "A1", "B1", `fixed border; different colors; ${ZERO}`);
  await chooseTool(page, "Clear side");
  await side(page, "B1", "C1").click();
  await expectSide(page, "B1", "C1", "no clue");
  await page.keyboard.press("Control+z");
  await expectSide(page, "B1", "C1", `fixed border; ${differs(10)}`);

  // Colors cannot use differences: switching warns, removes them, and undo restores them.
  await answerModeButton(page, "Colors").click();
  const confirm = page.getByTestId("confirm-dialog");
  await expect(confirm).toContainText("5 area difference clues");
  await confirm.getByRole("button", { name: "Switch and remove" }).click();
  await expect(badges(page)).toHaveCount(0);
  await expect(page.getByRole("radio", { name: "Area difference" })).toHaveCount(0);
  await cell(page, "A1").press("0");
  await expect(announcer(page)).toHaveText("Area difference is not used when players answer with colors only");
  await side(page, "B1", "B2").focus();
  await page.keyboard.press("g");
  await expect(announcer(page)).toHaveText(/need a puzzle where players draw borders/);
  await expect(differenceEditor(page)).toHaveCount(0);
  await page.getByRole("button", { name: "Undo: Switch to colors only" }).click();
  await expect(badges(page)).toHaveCount(5);
});

test("badges stay clear of every other mark on their sides and cells", async ({ page }) => {
  await openApp(page);
  await openPuzzleData(page, CROWDED);
  for (const mode of ["Play", "Design"] as const) {
    await setMode(page, mode);
    const overlaps = await board(page).evaluate((svg) => {
      const boxes = (selector: string) =>
        [...svg.querySelectorAll(selector)].map((element) => ({ selector, box: element.getBoundingClientRect() }));
      const others = [
        ...boxes(".board__area-tag"),
        ...boxes(".board__relation circle"),
        ...boxes(".board__rivet"),
        ...boxes(".board__bridge rect"),
        ...boxes(".board__glyph"),
        ...boxes(".board__pin"),
      ];
      const badges = boxes(".board__difference-badge");
      const hits: string[] = [];
      const overlap = (a: DOMRect, b: DOMRect) =>
        a.left < b.right - 0.5 && b.left < a.right - 0.5 && a.top < b.bottom - 0.5 && b.top < a.bottom - 0.5;
      for (const [index, badge] of badges.entries()) {
        for (const other of others) if (overlap(badge.box, other.box)) hits.push(`badge ${index} and ${other.selector}`);
        for (const [next, rest] of badges.entries()) {
          if (next > index && overlap(badge.box, rest.box)) hits.push(`badges ${index} and ${next}`);
        }
      }
      return { hits, count: badges.length };
    });
    expect(overlaps.count).toBe(5);
    expect(overlaps.hits).toEqual([]);
  }
});

test("a tap on a badge reaches its side, in design and in play", async ({ page, hasTouch }) => {
  await openApp(page);
  await openPuzzleData(page, RING);
  const tap = async (key: string): Promise<void> => {
    const box = await badgeOn(page, key).boundingBox();
    if (box === null) throw new Error(`Missing badge on ${key}`);
    const [x, y] = [box.x + box.width / 2, box.y + box.height / 2];
    if (hasTouch) await page.touchscreen.tap(x, y);
    else await page.mouse.click(x, y);
  };
  // Playing: the border tool draws over the number, which stays readable and named.
  await tap("3-6");
  await expectSide(page, "A2", "A3", `border; ${differs(2)}`);
  await expect(badgeOn(page, "3-6")).toBeVisible();
  await page.getByTestId("region-tool-erase-border").click();
  await tap("3-6");
  await expectSide(page, "A2", "A3", `open; ${differs(2)}`);

  await setMode(page, "Design");
  await chooseTool(page, "Area difference");
  await tap("2-5");
  await expect(differenceEditor(page)).toContainText("Area difference on C1–C2");
  await expect(differenceInput(page)).toHaveValue("1");
  await page.keyboard.press("Escape");
});

test("differences stay on their sides through resizing, cutting and undo", async ({ page }) => {
  await openApp(page);
  await blankBoard(page, 3, 2);
  await chooseAnswerMode(page, "Borders");
  await chooseTool(page, "Area difference");
  await setDifference(page, "B1", "C1", 1);
  await setDifference(page, "B1", "B2", 0);
  await setDifference(page, "A2", "B2", 2);

  await page.getByRole("button", { name: "Increase columns" }).click();
  await expectSide(page, "B1", "C1", differs(1));
  await expectSide(page, "B1", "B2", ZERO);
  await expectSide(page, "A2", "B2", differs(2));
  await expectSide(page, "C1", "D1", "no clue");
  await page.getByRole("button", { name: "Decrease rows" }).click();
  await page.getByRole("button", { name: "Resize and remove" }).click();
  await expect(badges(page)).toHaveCount(1);
  await page.getByRole("button", { name: /^Undo: Resize board to 4 × 1/ }).click();
  await expectSide(page, "A2", "B2", differs(2));

  // Cutting a cell removes the differences around it; undo restores both.
  // In Borders, cell tools are switches that start off.
  await page.locator("label.tool", { hasText: "Cut / restore" }).click();
  await cell(page, "B2").click();
  await expectCell(page, "B2", "cut out");
  await expect(badges(page)).toHaveCount(1);
  await expectSide(page, "B1", "C1", differs(1));
  await page.getByRole("button", { name: "Undo: Cut out B2" }).click();
  await expect(badges(page)).toHaveCount(3);
  await expectSide(page, "B1", "B2", ZERO);
});

test("an older file keeps its version until a difference is added, and undo returns to it", async ({ page }, testInfo) => {
  await openApp(page);
  await openPuzzleData(page, OLDER);
  await setMode(page, "Design");
  expect((await exportPuzzle(page, testInfo)).json).toEqual(OLDER);

  await side(page, "A2", "B2").focus();
  await page.keyboard.press("g");
  await page.keyboard.type("0");
  await page.keyboard.press("Enter");
  expect((await exportPuzzle(page, testInfo)).json).toEqual({ ...OLDER, version: 6, differences: [[2, 3, 0]] });

  await page.getByRole("button", { name: "Undo: Set area difference 0 on A2–B2" }).click();
  expect((await exportPuzzle(page, testInfo)).json).toEqual(OLDER);
});

test("differences survive a draft reload and stay fixed in play, which saves no marks", async ({ page }, testInfo) => {
  await openApp(page);
  await openPuzzleData(page, RING);
  await expect(badges(page)).toHaveCount(3);
  await expect(page.getByTestId("legend-difference")).toBeVisible();
  await expect(page.locator(".panel")).toContainText("A number on a side gives the difference in size");
  await expect(page.locator(".panel")).toContainText("A fixed border on that side rules out the single region.");

  await page.getByTestId("region-tool-teal").click();
  await cell(page, "A1").click();
  await page.getByTestId("region-tool-border").click();
  await side(page, "C1", "C2").click();
  await page.reload();
  await expect(board(page)).toBeVisible();
  await expectCell(page, "A1", "painted teal");
  await expectSide(page, "C1", "C2", `border; ${differs(1)}`);
  await expectSide(page, "A1", "B1", `open; ${ZERO}`);
  // Keys that edit clues in Design do nothing to differences in Play.
  await side(page, "A1", "B1").focus();
  await page.keyboard.press("g");
  await expect(differenceEditor(page)).toHaveCount(0);

  const { json } = await exportPuzzle(page, testInfo);
  expect(json).toEqual(RING);
});

// ----- The acceptance cases, which need the engine to read version 6 -----

test("two cells with a zero: two answers, one with a fixed side, none once it reads 1", async ({ page }) => {
  await openApp(page);
  await blankBoard(page, 2, 1);
  await chooseAnswerMode(page, "Borders");
  await chooseTool(page, "Area difference");
  await setDifference(page, "A1", "B1", 0);
  await analyze(page, "multiple");

  await chooseTool(page, "Border / open");
  await setSideClue(page, "A1", "B1", "border");
  await expectSide(page, "A1", "B1", `fixed border; ${ZERO}`);
  await analyze(page, "unique");
  await setSideClue(page, "A1", "B1", "open");
  await analyze(page, "unique");

  await side(page, "A1", "B1").focus();
  await page.keyboard.press("g");
  await differenceInput(page).fill("1");
  await page.keyboard.press("Enter");
  await analyze(page, "none");
  await setSideClue(page, "A1", "B1", null);
  await expectSide(page, "A1", "B1", differs(1));
  await analyze(page, "none");
});

test("on the ring, the three differences give one answer, and A2–A3 decides how many", async ({ page }) => {
  await openApp(page);
  await openPuzzleData(page, RING);
  await setMode(page, "Design");
  await analyze(page, "unique");
  await chooseTool(page, "Area difference");
  await setDifference(page, "A2", "A3", 3);
  await analyze(page, "multiple");
  await setDifference(page, "A2", "A3", 4);
  await analyze(page, "none");
  await page.getByRole("button", { name: /^Undo: Change area difference on A2–A3 from 3 to 4/ }).click();
  await page.getByRole("button", { name: /^Undo: Change area difference on A2–A3 from 2 to 3/ }).click();
  await analyze(page, "unique");

  // Each clue matters: removing any one leaves several answers.
  for (const [first, second] of [
    ["A1", "B1"],
    ["C1", "C2"],
    ["A2", "A3"],
  ] as const) {
    await removeDifference(page, first, second);
    await analyze(page, "multiple");
    await page.keyboard.press("Control+z");
  }
  await chooseTool(page, "Border / open");
  await setSideClue(page, "A1", "B1", "border");
  await analyze(page, "none");
});

test("a fresh player solves the ring with paint, and another with drawn borders", async ({ page, browser }, testInfo) => {
  await openApp(page);
  await openPuzzleData(page, RING);
  await setMode(page, "Design");
  const { file } = await exportPuzzle(page, testInfo);

  await playInFreshBrowser(browser, file, async (player) => {
    await expect(badges(player)).toHaveCount(3);
    for (const [paint, cells] of [
      ["blue", ["A1", "B1", "A2"]],
      ["yellow", ["C2", "C3"]],
      ["teal", ["C1", "A3"]],
      ["coral", ["B3"]],
    ] as const) {
      await player.getByTestId(`region-tool-${paint}`).click();
      for (const name of cells) await cell(player, name).click();
    }
    await expectSolved(player);
    await expect(badges(player)).toHaveCount(3);
  });

  await playInFreshBrowser(browser, file, async (player) => {
    await expect(player.getByTestId("region-tool-border")).toBeChecked();
    for (const [first, second] of [
      ["B1", "C1"],
      ["C1", "C2"],
      ["A2", "A3"],
      ["A3", "B3"],
      ["B3", "C3"],
    ] as const) {
      await side(player, first, second).click();
    }
    await expectSolved(player);
    await expectSide(player, "C1", "C2", `border; ${differs(1)}`);
  });
});

test("with B1 alone, the difference across A1–A2 sets the count, and 2 gives the bottom row", async ({ page }) => {
  await openApp(page);
  await blankBoard(page, 3, 2);
  await chooseAnswerMode(page, "Borders");
  await page.locator("label.tool", { hasText: "Area size" }).click();
  await cell(page, "B1").click();
  await page.getByTestId("area-input").fill("1");
  await page.getByTestId("save-area").click();
  await page.locator("label.tool", { hasText: "Area size" }).click();
  await chooseTool(page, "Area difference");
  for (const [value, verdict] of [
    [0, "multiple"],
    [1, "multiple"],
    [3, "unique"],
    [4, "none"],
    [2, "unique"],
  ] as const) {
    await setDifference(page, "A1", "A2", value);
    await analyze(page, verdict);
  }

  // The answer for 2: the bottom row is one region and the top row three singletons.
  await setMode(page, "Play");
  for (const [first, second] of [
    ["A1", "B1"],
    ["B1", "C1"],
    ["A1", "A2"],
    ["B1", "B2"],
    ["C1", "C2"],
  ] as const) {
    await side(page, first, second).click();
  }
  await expectSolved(page);
});

// ----- Appearance -----

test("badges stay legible over every mark in both themes, on wide and 360px screens", async ({ page }, testInfo) => {
  await openApp(page);
  const project = testInfo.project.name;
  const boards: [string, Record<string, unknown>, (page: Page) => Promise<void>][] = [
    [
      "borders-play",
      RING,
      async (p) => {
        await p.getByTestId("region-tool-blue").click();
        for (const name of ["A1", "B1"]) await cell(p, name).click();
        await p.getByTestId("region-tool-yellow").click();
        await cell(p, "A2").click();
        await p.getByTestId("region-tool-border").click();
        await side(p, "C1", "C2").click();
      },
    ],
    [
      "both-play",
      CROWDED,
      async (p) => {
        await cell(p, "C1").click();
        await side(p, "B1", "B2").click();
      },
    ],
    ["both-design", CROWDED, (p) => setMode(p, "Design")],
  ];
  for (const [name, puzzle, act] of boards) {
    // Each opened file adds a notice; a reload clears them and keeps the draft.
    await page.reload();
    await openPuzzleData(page, puzzle);
    await act(page);
    for (const scheme of ["light", "dark"] as const) {
      await page.emulateMedia({ colorScheme: scheme });
      for (const width of [project === "desktop" ? 1280 : 412, 360]) {
        await page.setViewportSize({ width, height: 800 });
        const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
        expect(overflow, `${name} at ${width}px in ${scheme}`).toBeLessThanOrEqual(0);
        // Kept beside the test's other output, so the board can be reviewed in each theme.
        const path = testInfo.outputPath(`${name}-${scheme}-${width}.png`);
        await page.locator(".board-frame").screenshot({ path });
        await testInfo.attach(`${name}-${scheme}-${width}`, { path, contentType: "image/png" });
        // The number keeps a readable size on a phone.
        const height = await badges(page).first().locator("text").evaluate((text) => text.getBoundingClientRect().height);
        expect(height, `${name} at ${width}px`).toBeGreaterThanOrEqual(12);
      }
      const colors = await badges(page).first().evaluate((badge) => ({
        badge: getComputedStyle(badge.querySelector("path")!).fill,
        text: getComputedStyle(badge.querySelector("text")!).fill,
      }));
      expect(colors.badge).not.toBe(colors.text);
    }
    await page.emulateMedia({ colorScheme: "light" });
  }

  // The editor at 360px.
  await page.reload();
  await openPuzzleData(page, CROWDED);
  await setMode(page, "Design");
  await page.setViewportSize({ width: 360, height: 800 });
  await side(page, "B1", "C1").focus();
  await page.keyboard.press("g");
  await expect(differenceEditor(page)).toBeVisible();
  const editorShot = testInfo.outputPath("editor-360.png");
  await page.screenshot({ path: editorShot });
  await testInfo.attach("editor-360", { path: editorShot, contentType: "image/png" });
  const dialogBox = await differenceEditor(page).boundingBox();
  expect(dialogBox!.x).toBeGreaterThanOrEqual(0);
  expect(dialogBox!.x + dialogBox!.width).toBeLessThanOrEqual(360);
  await page.keyboard.press("Escape");
  await expect(differenceEditor(page)).toBeHidden();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);
});
