import { expect, type Locator, type Page } from "@playwright/test";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

export const fixturePath = (name: string): string => fileURLToPath(new URL(`../fixtures/${name}`, import.meta.url));

export function readFixture<T = unknown>(name: string): T {
  return JSON.parse(readFileSync(fixturePath(name), "utf8")) as T;
}

const escape = (text: string): string => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** Opens the app with empty storage; each Playwright test already gets a fresh browser context. */
export async function openApp(page: Page): Promise<void> {
  await page.goto("./");
  await expect(board(page)).toBeVisible();
}

export function board(page: Page): Locator {
  return page.getByRole("group", { name: /board, \d+ columns? by \d+ rows?$/ });
}

/** A board cell by its coordinate, e.g. `A1`. */
export function cell(page: Page, name: string): Locator {
  return board(page).getByRole("button", { name: new RegExp(`^Cell ${escape(name)}:`) });
}

/** The shared side between two cells, e.g. `side(page, "A1", "B1")`. */
export function side(page: Page, first: string, second: string): Locator {
  return board(page).getByRole("button", { name: new RegExp(`^Side ${escape(first)}–${escape(second)}:`) });
}

export async function expectCell(page: Page, name: string, state: string): Promise<void> {
  await expect(cell(page, name)).toHaveAccessibleName(`Cell ${name}: ${state}`);
}

export async function expectSide(page: Page, first: string, second: string, state: string): Promise<void> {
  await expect(side(page, first, second)).toHaveAccessibleName(`Side ${first}–${second}: ${state}`);
}

export function analysisStatus(page: Page): Locator {
  return page.getByTestId("analysis-status");
}

export async function analyze(page: Page, verdict: "unique" | "multiple" | "none" | "inconclusive"): Promise<void> {
  await page.getByTestId("analyze").click();
  await expect(analysisStatus(page).locator("[data-verdict]")).toHaveAttribute("data-verdict", verdict, { timeout: 20_000 });
}

export type ToolName =
  | "Blue clue"
  | "Yellow clue"
  | "Cut / restore"
  | "Erase"
  | "Border / open"
  | "Same color"
  | "Different colors"
  | "Clear side";

export async function chooseTool(page: Page, name: ToolName): Promise<void> {
  await page.locator("label.tool", { hasText: name }).click();
  await expect(page.getByRole("radio", { name })).toBeChecked();
}

export type AnswerModeName = "Colors" | "Borders" | "Both";

export function answerModeButton(page: Page, name: AnswerModeName): Locator {
  return page.getByRole("group", { name: "Players answer with" }).getByRole("button", { name, exact: true });
}

/** Chooses an answer mode that removes nothing, so no confirmation is expected. */
export async function chooseAnswerMode(page: Page, name: AnswerModeName): Promise<void> {
  await answerModeButton(page, name).click();
  await expect(answerModeButton(page, name)).toHaveAttribute("aria-pressed", "true");
}

export async function setMode(page: Page, mode: "Design" | "Play"): Promise<void> {
  await page.getByRole("group", { name: "Mode" }).getByRole("button", { name: mode }).click();
  await expect(page.getByRole("group", { name: "Mode" }).getByRole("button", { name: mode })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
}

/** Clicks a side until its design clue reads as wanted (sides cycle: none → border → open → none). */
export async function setSideClue(page: Page, first: string, second: string, wanted: "border" | "open" | null): Promise<void> {
  const target = wanted === null ? "no clue" : `fixed ${wanted}`;
  for (let attempt = 0; attempt < 3; attempt += 1) {
    const name = await side(page, first, second).getAttribute("aria-label");
    if (name === `Side ${first}–${second}: ${target}`) return;
    await side(page, first, second).click();
  }
  await expectSide(page, first, second, target);
}

/** Turns the worked example into the unique acceptance case by fixing A1–B1 open. */
export async function makeUniqueFromExample(page: Page): Promise<void> {
  await setSideClue(page, "A1", "B1", "open");
}

/** Plays the known unique answer: a checkerboard with regions A1 B1 A2 and C1 B2 C2. */
export async function playUniqueAnswer(page: Page): Promise<void> {
  const clicks: [string, number][] = [
    ["B1", 2],
    ["C1", 1],
    ["A2", 2],
    ["B2", 1],
    ["C2", 2],
  ];
  for (const [name, count] of clicks) {
    for (let index = 0; index < count; index += 1) await cell(page, name).click();
  }
  for (const [first, second] of [
    ["B1", "C1"],
    ["B1", "B2"],
    ["A2", "B2"],
  ] as const) {
    await side(page, first, second).click();
    await expectSide(page, first, second, "border");
  }
}

export function checkStatus(page: Page): Locator {
  return page.getByTestId("check-status");
}
