import { expect, test, type Locator, type Page } from "@playwright/test";
import { readFile } from "node:fs/promises";
import {
  answerModeButton,
  cell,
  checkStatus,
  expectSide,
  openApp,
  readFixture,
  setMode,
  side,
} from "./helpers";

// Play in a borders-only puzzle: paint, drawn lines, undo, and the checks that recognize a solution.
// Dragging and the drawing of paint on the board have their own tests.

interface PuzzleFile extends Record<string, unknown> {
  title: string;
  answerMode: "colors" | "borders" | "both";
}

const examples = readFixture<{ puzzle: PuzzleFile }[]>("modes.json");

function fixturePuzzle(title: string): PuzzleFile {
  const found = examples.find((example) => example.puzzle.title === title);
  if (found === undefined) throw new Error(`modes.json has no puzzle titled ${title}`);
  return found.puzzle;
}

/** 2 × 2 in regions of two with nothing fixed, so horizontal and vertical pairs both solve it. */
const PAIRS = fixturePuzzle("Pairs");
/** The same board with the top side fixed open, which leaves only horizontal pairs. */
const HORIZONTAL = fixturePuzzle("Horizontal pairs");
/** Three cells in a row with no rules, so any division into regions is correct. */
const ROW: PuzzleFile = {
  version: 2,
  title: "Open row",
  width: 3,
  height: 1,
  answerMode: "borders",
  holes: [],
  colors: [],
  edges: [],
  relations: [],
  rules: { alternate: false, regionSize: null },
};
/** A 2 × 2 board whose fixed sides already make horizontal pairs. */
const FIXED: PuzzleFile = {
  version: 2,
  title: "Fixed pairs",
  width: 2,
  height: 2,
  answerMode: "borders",
  holes: [],
  colors: [],
  edges: [
    [0, 1, "open"],
    [0, 2, "border"],
    [1, 3, "border"],
    [2, 3, "open"],
  ],
  relations: [],
  rules: { alternate: false, regionSize: 2 },
};

/** Horizontal pairs as the engine reads them: borders between the rows and open sides within them. */
const HORIZONTAL_ANSWER = {
  colors: [],
  edges: [
    [0, 1, "open"],
    [0, 2, "border"],
    [1, 3, "border"],
    [2, 3, "open"],
  ],
};

type ToolId = "border" | "blue" | "yellow" | "teal" | "coral" | "erase-paint" | "erase-border";
const TOOLS: readonly ToolId[] = ["border", "blue", "yellow", "teal", "coral", "erase-paint", "erase-border"];

/** A request the page sent to the engine worker and what became of it. */
interface EngineEntry {
  id: number;
  op: string;
  answer: unknown;
  /** `dropped` means the worker was stopped first, so no reply can arrive. */
  state: "pending" | "replied" | "dropped";
  status: string | null;
}

interface EngineControl {
  entries: EngineEntry[];
  hold: boolean;
  release(): void;
}

/**
 * Records every engine request and its fate. While `hold` is set, requests wait in the page until
 * `release()`, which lets a test edit the marks while a check is still outstanding.
 */
async function watchEngine(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const entries: EngineEntry[] = [];
    const held: (() => void)[] = [];
    const stopped = new WeakSet<Worker>();
    const listening = new WeakSet<Worker>();
    const owned = new Map<Worker, EngineEntry[]>();
    const control: EngineControl = {
      entries,
      hold: false,
      release: () => {
        for (const send of held.splice(0)) send();
      },
    };
    Object.assign(window, { __engine: control });
    const post = Worker.prototype.postMessage;
    const terminate = Worker.prototype.terminate;
    Worker.prototype.terminate = function (this: Worker): void {
      stopped.add(this);
      for (const entry of owned.get(this) ?? []) if (entry.state === "pending") entry.state = "dropped";
      terminate.call(this);
    };
    Worker.prototype.postMessage = function (this: Worker, message: unknown, ...rest: unknown[]): void {
      const data = message as { id?: unknown; json?: unknown } | null;
      if (typeof data?.id !== "number" || typeof data.json !== "string") {
        Reflect.apply(post, this, [message, ...rest]);
        return;
      }
      const request = JSON.parse(data.json) as { op: string; answer?: unknown };
      const entry: EngineEntry = { id: data.id, op: request.op, answer: request.answer ?? null, state: "pending", status: null };
      entries.push(entry);
      owned.set(this, [...(owned.get(this) ?? []), entry]);
      if (!listening.has(this)) {
        listening.add(this);
        this.addEventListener("message", (event: MessageEvent<{ id: number; ok: boolean; json?: string }>) => {
          const answered = entries.find((item) => item.id === event.data.id);
          if (answered === undefined) return;
          answered.state = "replied";
          answered.status =
            event.data.ok && typeof event.data.json === "string"
              ? (JSON.parse(event.data.json) as { status: string }).status
              : "failed";
        });
      }
      const send = (): void => {
        if (stopped.has(this)) entry.state = "dropped";
        else Reflect.apply(post, this, [message, ...rest]);
      };
      if (control.hold) held.push(send);
      else send();
    } as Worker["postMessage"];
  });
}

function engineLog(page: Page): Promise<EngineEntry[]> {
  return page.evaluate(() =>
    (window as unknown as { __engine: EngineControl }).__engine.entries.map((entry) => ({ ...entry })),
  );
}

/** The engine requests once every one has been answered or abandoned. */
async function settledLog(page: Page): Promise<EngineEntry[]> {
  await expect
    .poll(async () => (await engineLog(page)).filter((entry) => entry.state === "pending").length, { timeout: 20_000 })
    .toBe(0);
  return engineLog(page);
}

async function checks(page: Page): Promise<EngineEntry[]> {
  return (await settledLog(page)).filter((entry) => entry.op === "check");
}

async function lastCheck(page: Page): Promise<EngineEntry> {
  const all = await checks(page);
  const last = all.at(-1);
  if (last === undefined) throw new Error("No check was sent to the engine");
  return last;
}

async function holdEngine(page: Page, hold: boolean): Promise<void> {
  await page.evaluate((value) => {
    const control = (window as unknown as { __engine: EngineControl }).__engine;
    control.hold = value;
    if (!value) control.release();
  }, hold);
}

/** Opens a puzzle file the way a player would, which starts it in Play. */
async function openPuzzle(page: Page, puzzle: PuzzleFile): Promise<void> {
  await page.getByTestId("file-input").setInputFiles({
    name: "regions.logic-grid.json",
    mimeType: "application/json",
    buffer: Buffer.from(JSON.stringify(puzzle)),
  });
  await expect(page.getByTestId("notice-info")).toContainText("You are in play mode");
  await expect(page.getByTestId("region-tool-border")).toBeChecked();
}

async function useTool(page: Page, tool: ToolId): Promise<void> {
  await page.getByTestId(`region-tool-${tool}`).click();
  await expect(page.getByTestId(`region-tool-${tool}`)).toBeChecked();
}

const progress = (page: Page): Locator => page.getByTestId("play-progress");
const verdicts = (page: Page): Locator => checkStatus(page).locator("[data-verdict]");
const solvedBadge = (page: Page): Locator => page.getByTestId("solved-badge");

async function expectSolved(page: Page): Promise<void> {
  await expect(verdicts(page)).toHaveAttribute("data-verdict", "good", { timeout: 20_000 });
  await expect(checkStatus(page)).toContainText("Solved!");
  await expect(solvedBadge(page)).toBeVisible();
}

async function expectNothingReported(page: Page): Promise<void> {
  await expect(verdicts(page)).toHaveCount(0);
  await expect(solvedBadge(page)).toHaveCount(0);
}

test.beforeEach(async ({ page }) => {
  await watchEngine(page);
  await openApp(page);
});

test("paint, drawn lines, or both send the worker the same answer for horizontal pairs", async ({ page }) => {
  await openPuzzle(page, PAIRS);
  const answers: unknown[] = [];

  // 1. Paint the top row blue and the bottom row yellow, drawing nothing.
  await useTool(page, "blue");
  await cell(page, "A1").click();
  await cell(page, "B1").click();
  await useTool(page, "yellow");
  await cell(page, "A2").click();
  await expect(progress(page)).toHaveText("0 borders drawn · 3 cells painted");
  // B2 could still join either row, so nothing is checked or reported yet.
  expect(await checks(page)).toEqual([]);
  await expectNothingReported(page);
  await cell(page, "B2").click();
  await expectSolved(page);
  await expect(progress(page)).toHaveText("0 borders drawn · 4 cells painted");
  answers.push((await lastCheck(page)).answer);
  await page.getByRole("button", { name: "Reset" }).click();
  await expect(progress(page)).toHaveText("0 borders drawn");
  await expectNothingReported(page);

  // 2. Draw the two segments between the rows on a blank board. One segment with an open path
  // around it is checked, fails, and is not reported as wrong.
  await useTool(page, "border");
  await side(page, "A1", "A2").click();
  await expect(progress(page)).toHaveText("1 border drawn");
  expect(await lastCheck(page)).toMatchObject({ status: "invalid" });
  await expectNothingReported(page);
  await side(page, "B1", "B2").click();
  await expectSolved(page);
  answers.push((await lastCheck(page)).answer);
  await page.getByRole("button", { name: "Reset" }).click();

  // 3. Paint all four cells one color and draw both segments.
  await useTool(page, "blue");
  for (const name of ["A1", "B1", "A2", "B2"]) await cell(page, name).click();
  await expect(progress(page)).toHaveText("0 borders drawn · 4 cells painted");
  expect(await lastCheck(page)).toMatchObject({ status: "invalid" });
  await expectNothingReported(page);
  await useTool(page, "border");
  await side(page, "A1", "A2").click();
  await side(page, "B1", "B2").click();
  await expectSolved(page);
  answers.push((await lastCheck(page)).answer);

  expect(answers).toEqual([HORIZONTAL_ANSWER, HORIZONTAL_ANSWER, HORIZONTAL_ANSWER]);
  // Recognizing a solution never asks the solver for one.
  expect((await engineLog(page)).map((entry) => entry.op)).not.toContain("solve");
});

test("opening, clearing, bringing back, undoing to blank, and reloading never claim a solve", async ({ page }) => {
  await openPuzzle(page, HORIZONTAL);
  await expectNothingReported(page);
  expect(await engineLog(page)).toEqual([]);

  await side(page, "A1", "A2").click();
  await side(page, "B1", "B2").click();
  await expectSolved(page);
  const count = (await checks(page)).length;

  await page.getByRole("button", { name: "Reset" }).click();
  await expect(progress(page)).toHaveText("0 borders drawn");
  await expectNothingReported(page);
  await page.getByRole("button", { name: "Bring them back" }).click();
  await expect(progress(page)).toHaveText("2 borders drawn");
  await expectNothingReported(page);
  expect(await checks(page)).toHaveLength(count);
  // Asking still confirms the marks.
  await page.getByTestId("check").click();
  await expectSolved(page);

  // Undo takes back one stroke at a time; undoing to a blank board checks nothing.
  const undo = page.getByTestId("region-undo");
  await expect(undo).toHaveAccessibleName("Undo: Draw border B1–B2");
  await undo.click();
  await expect(progress(page)).toHaveText("1 border drawn");
  await expectNothingReported(page);
  const beforeBlank = (await checks(page)).length;
  await expect(undo).toHaveAccessibleName("Undo: Draw border A1–A2");
  await undo.click();
  await expect(progress(page)).toHaveText("0 borders drawn");
  await expect(undo).toBeDisabled();
  await expect(page.getByTestId("region-redo")).toHaveAccessibleName("Redo: Draw border A1–A2");
  await expectNothingReported(page);
  expect(await checks(page)).toHaveLength(beforeBlank);

  // The keyboard redoes and undoes the same steps; returning to checked marks shows them solved.
  await page.keyboard.press("Control+Shift+Z");
  await expect(progress(page)).toHaveText("1 border drawn");
  await page.keyboard.press("Control+y");
  await expectSolved(page);
  await page.keyboard.press("Control+z");
  await expect(progress(page)).toHaveText("1 border drawn");
  await expectNothingReported(page);
  await page.keyboard.press("Control+Shift+Z");
  await expectSolved(page);

  // The draft keeps the marks but not the history, and loading it checks nothing.
  await page.reload();
  await expect(progress(page)).toHaveText("2 borders drawn");
  await expect(page.getByTestId("region-tool-border")).toBeChecked();
  await expect(undo).toBeDisabled();
  await expectNothingReported(page);
  expect(await engineLog(page)).toEqual([]);
  await page.getByTestId("check").click();
  await expectSolved(page);

  // Undoing a reset brings the marks back unchecked, as Bring them back does.
  const settled = (await checks(page)).length;
  await page.getByRole("button", { name: "Reset" }).click();
  await expect(progress(page)).toHaveText("0 borders drawn");
  await expect(undo).toHaveAccessibleName("Undo: Clear all marks");
  await page.keyboard.press("Control+z");
  await expect(progress(page)).toHaveText("2 borders drawn");
  await page.keyboard.press("Control+Shift+Z");
  await expect(progress(page)).toHaveText("0 borders drawn");
  await undo.click();
  await expect(progress(page)).toHaveText("2 borders drawn");
  await expectNothingReported(page);
  expect(await checks(page)).toHaveLength(settled);
});

test("fixed clues alone never count, and erasers leave them in place", async ({ page }) => {
  await openPuzzle(page, FIXED);
  await expectNothingReported(page);

  await useTool(page, "erase-border");
  await side(page, "A1", "A2").click();
  await expect(page.getByTestId("announcer")).toHaveText("Side A1–A2 is fixed border");
  await expectSide(page, "A1", "A2", "border, fixed");

  // Paint that shows no boundary of its own is not checked until every cell is painted.
  await useTool(page, "teal");
  await cell(page, "A1").click();
  await cell(page, "B1").click();
  await useTool(page, "coral");
  await cell(page, "A2").click();
  await expect(progress(page)).toHaveText("0 borders drawn · 3 cells painted");
  expect(await engineLog(page)).toEqual([]);
  await cell(page, "B2").click();
  await expectSolved(page);

  await useTool(page, "erase-paint");
  await cell(page, "B2").click();
  await expectNothingReported(page);
  for (const name of ["A1", "B1", "A2"]) await cell(page, name).click();
  await expect(progress(page)).toHaveText("0 borders drawn");
  await expectSide(page, "A1", "A2", "border, fixed");
  expect(await checks(page)).toHaveLength(1);
  // The fixed sides already answer the puzzle, which an explicit check confirms.
  await page.getByTestId("check").click();
  await expectSolved(page);
});

test("a blank cell between two paints is settled by a line or more paint, and erasers keep the other mark", async ({
  page,
}) => {
  await openPuzzle(page, ROW);
  // Every side open is a correct answer here, which only an explicit check reports.
  await expectNothingReported(page);
  await page.getByTestId("check").click();
  await expectSolved(page);

  await useTool(page, "blue");
  await cell(page, "A1").click();
  await expectNothingReported(page);
  await useTool(page, "yellow");
  await cell(page, "C1").click();
  await page.getByTestId("check").click();
  await expect(checkStatus(page)).toContainText("The regions are not clear yet.");
  await expect(checkStatus(page)).toContainText("Paint those cells or draw a border between them.");
  await expect(verdicts(page)).toHaveAttribute("data-verdict", "warn");
  expect(await checks(page)).toHaveLength(1);

  // A line next to C1 keeps B1 with A1.
  await useTool(page, "border");
  await side(page, "B1", "C1").click();
  await expectSolved(page);
  const byLine = (await lastCheck(page)).answer;
  expect(byLine).toEqual({ colors: [], edges: [[0, 1, "open"], [1, 2, "border"]] });

  // Painting B1 like A1 instead says the same, with the boundary implied by the paint.
  await page.keyboard.press("Control+z");
  await expect(progress(page)).toHaveText("0 borders drawn · 2 cells painted");
  await expectNothingReported(page);
  await useTool(page, "blue");
  await cell(page, "B1").click();
  await expectSolved(page);
  expect((await lastCheck(page)).answer).toEqual(byLine);
  await expectSide(page, "B1", "C1", "implied border");

  // A line drawn over the implied boundary, then erased, leaves the paint and the boundary.
  await useTool(page, "border");
  await side(page, "B1", "C1").click();
  await expect(progress(page)).toHaveText("1 border drawn · 3 cells painted");
  await expectSolved(page);
  await useTool(page, "erase-border");
  await side(page, "B1", "C1").click();
  await expect(progress(page)).toHaveText("0 borders drawn · 3 cells painted");
  await expectSide(page, "B1", "C1", "implied border");
  await expectSolved(page);

  // Erasing paint keeps a drawn line.
  await useTool(page, "border");
  await side(page, "A1", "B1").click();
  await useTool(page, "erase-paint");
  await cell(page, "C1").click();
  await expect(progress(page)).toHaveText("1 border drawn · 2 cells painted");
  await expectSide(page, "A1", "B1", "border");
  await expectSolved(page);
  expect((await lastCheck(page)).answer).toEqual({ colors: [], edges: [[0, 1, "border"], [1, 2, "open"]] });
});

test("an edit discards an automatic or explicit check that is still running", async ({ page }) => {
  await openPuzzle(page, HORIZONTAL);
  await side(page, "A1", "A2").click();
  expect(await lastCheck(page)).toMatchObject({ status: "invalid" });

  // The finishing stroke's check is held back, and an edit comes before its answer.
  await holdEngine(page, true);
  await side(page, "B1", "B2").click();
  await expect.poll(async () => (await engineLog(page)).filter((entry) => entry.state === "pending").length).toBe(1);
  await useTool(page, "erase-border");
  await side(page, "A1", "A2").click();
  await expect(progress(page)).toHaveText("1 border drawn");
  await holdEngine(page, false);
  const log = await checks(page);
  expect(log.at(-2)).toMatchObject({ state: "dropped" });
  expect(log.at(-1)).toMatchObject({ state: "replied", status: "invalid" });
  await expectNothingReported(page);

  // An explicit check stops showing as soon as the marks change.
  await holdEngine(page, true);
  await page.getByTestId("check").click();
  await expect(verdicts(page)).toHaveAttribute("data-verdict", "busy");
  await useTool(page, "teal");
  await cell(page, "A1").click();
  await expect(verdicts(page)).toHaveCount(0);
  await holdEngine(page, false);
  await settledLog(page);
  await expectNothingReported(page);
  expect((await checks(page)).filter((entry) => entry.state === "dropped")).toHaveLength(2);

  // Clearing the board starts no check of its own, so the finishing check must still be dropped.
  await page.getByRole("button", { name: "Reset" }).click();
  await useTool(page, "border");
  await side(page, "A1", "A2").click();
  await settledLog(page);
  await holdEngine(page, true);
  await side(page, "B1", "B2").click();
  await expect.poll(async () => (await engineLog(page)).filter((entry) => entry.state === "pending").length).toBe(1);
  await page.getByRole("button", { name: "Reset" }).click();
  await expect(progress(page)).toHaveText("0 borders drawn");
  await holdEngine(page, false);
  expect(await lastCheck(page)).toMatchObject({ state: "dropped" });
  await expectNothingReported(page);
});

test("leaving borders-only lists the paint it removes, and design undo brings it back", async ({ page }) => {
  await openPuzzle(page, PAIRS);
  await useTool(page, "coral");
  await cell(page, "A1").click();
  await cell(page, "B1").click();
  await useTool(page, "border");
  await side(page, "A1", "A2").click();
  await expect(progress(page)).toHaveText("1 border drawn · 2 cells painted");

  await setMode(page, "Design");
  await expect(page.getByTestId("answer-mode-description")).toHaveText(
    "Players divide the board into regions. They can draw borders, paint cells, or mix the two.",
  );
  await answerModeButton(page, "Both").click();
  const toBoth = page.getByRole("dialog", { name: "Switch to colors and borders?" });
  await expect(toBoth).toContainText("Players will color cells instead of painting regions");
  await expect(toBoth.getByRole("listitem")).toHaveText(["2 cells painted in Play"]);
  await toBoth.getByRole("button", { name: "Switch and remove" }).click();
  await setMode(page, "Play");
  await expect(page.getByTestId("region-toolbar")).toHaveCount(0);
  await expect(progress(page)).toHaveText("0 of 4 cells colored · 1 border drawn");

  await setMode(page, "Design");
  await page.getByRole("button", { name: "Undo: Switch to colors and borders" }).click();
  await answerModeButton(page, "Colors").click();
  const toColors = page.getByRole("dialog", { name: "Switch to colors only?" });
  await expect(toColors.getByRole("listitem")).toHaveText([
    "the region size rule (2 cells)",
    "1 border drawn in Play",
    "2 cells painted in Play",
  ]);
  await toColors.getByRole("button", { name: "Cancel" }).click();
  await setMode(page, "Play");
  await expect(progress(page)).toHaveText("1 border drawn · 2 cells painted");
});

test("a saved file holds the puzzle without paint, lines, or progress", async ({ page }, testInfo) => {
  await openPuzzle(page, PAIRS);
  await useTool(page, "blue");
  await cell(page, "A1").click();
  await useTool(page, "border");
  await side(page, "B1", "B2").click();
  await expect(progress(page)).toHaveText("1 border drawn · 1 cell painted");

  const downloading = page.waitForEvent("download");
  await page.getByTestId("export").click();
  const download = await downloading;
  const file = testInfo.outputPath(download.suggestedFilename());
  await download.saveAs(file);
  expect(JSON.parse(await readFile(file, "utf8"))).toEqual(PAIRS);
});

test("the play tools and undo work from the keyboard", async ({ page }) => {
  await openPuzzle(page, PAIRS);
  await expect(page.getByTestId("region-undo")).toBeDisabled();
  await cell(page, "A1").focus();
  await page.keyboard.press("2");
  await expect(page.getByTestId("region-tool-blue")).toBeChecked();
  await expect(page.getByTestId("announcer")).toHaveText("Tool: Blue paint");
  await expect(page.getByTestId("play-hint")).toContainText("Blue paint");
  await page.keyboard.press("Space");
  await expect(progress(page)).toHaveText("0 borders drawn · 1 cell painted");
  await page.keyboard.press("ArrowRight");
  await page.keyboard.press("Enter");
  await expect(progress(page)).toHaveText("0 borders drawn · 2 cells painted");

  await page.keyboard.press("1");
  await expect(page.getByTestId("region-tool-border")).toBeChecked();
  await page.keyboard.press("Shift+ArrowDown");
  await expect(side(page, "B1", "B2")).toBeFocused();
  await page.keyboard.press("Space");
  await expect(progress(page)).toHaveText("1 border drawn · 2 cells painted");
  await page.keyboard.press("Control+z");
  await expect(progress(page)).toHaveText("0 borders drawn · 2 cells painted");
  await page.keyboard.press("Control+y");
  await expect(progress(page)).toHaveText("1 border drawn · 2 cells painted");

  // The palette is a radio group: arrows move between tools, and shortcuts still work from it.
  await page.getByTestId("region-tool-border").focus();
  await page.keyboard.press("ArrowRight");
  await expect(page.getByTestId("region-tool-blue")).toBeChecked();
  await page.keyboard.press("Control+z");
  await expect(progress(page)).toHaveText("0 borders drawn · 2 cells painted");
  await page.keyboard.press("6");
  await expect(page.getByTestId("region-tool-erase-paint")).toBeChecked();

  // Delete removes paint from the selected cell.
  await cell(page, "A1").focus();
  await page.keyboard.press("Delete");
  await expect(progress(page)).toHaveText("0 borders drawn · 1 cell painted");
  await expect(page.getByTestId("region-undo")).toHaveAccessibleName("Undo: Erase paint from A1");

  // A cell action the border tool cannot do says what to choose instead.
  await page.keyboard.press("1");
  await page.keyboard.press("Space");
  await expect(page.getByTestId("announcer")).toHaveText("Border works on the lines between cells. Choose a paint to fill cells.");
});

test("the play tools fit one row on wide and narrow screens in both themes", async ({ page }) => {
  await openPuzzle(page, PAIRS);
  // The tool row loses space when history moves beside it and again when the sidebar appears.
  const widths = new Set([page.viewportSize()?.width ?? 1280, 360, 640, 641, 960, 961, 1280, 1440]);
  const paints: Record<string, string> = {};
  for (const scheme of ["light", "dark"] as const) {
    await page.emulateMedia({ colorScheme: scheme });
    for (const width of widths) {
      await page.setViewportSize({ width, height: 740 });
      const boxes = await Promise.all(TOOLS.map((tool) => page.getByTestId(`region-tool-${tool}`).boundingBox()));
      const tops = new Set(boxes.map((box) => Math.round(box?.y ?? -1)));
      expect(tops.size, `one row at ${width}px in ${scheme}`).toBe(1);
      for (const box of boxes) expect(box?.width ?? 0).toBeGreaterThanOrEqual(40);
      await expect(page.getByTestId("region-undo")).toBeInViewport();
      await expect(page.getByTestId("region-redo")).toBeInViewport();
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      expect(overflow).toBeLessThanOrEqual(0);
    }
    paints[scheme] = await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue("--paint-blue").trim());
  }
  expect(paints.light).not.toBe("");
  expect(paints.dark).not.toBe("");
  expect(paints.light).not.toBe(paints.dark);
});
