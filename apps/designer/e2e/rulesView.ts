/** What the tests of the Rules view share: a puzzle that has rules, and the parts of the panel beside it. */
import { readFileSync } from "node:fs";
import type { Locator, Page } from "@playwright/test";
import type { Point } from "../src/geometry/names";
import { expect, type Designer } from "./designer";

export const withEngine = process.env.VITE_ENGINE !== "off";
export type File = {
  version: number;
  grids: Record<string, { cells: number[][] }>;
  looks: Record<string, object>;
  start: Record<string, { look: string; text?: string; cells?: string[] }>;
  end: Record<string, { look: string; text?: string }>;
  meaning?: { marks: object; rules: { use: string; with: Record<string, unknown> }[]; numbers?: object };
  play?: object;
};
/** Without a name five by five with three cages, two dots, three rules and one answer. */
export const puzzle = (change: (file: File) => void = () => {}, name = "dots-and-cages", folder = "../examples"): string => {
  const file = JSON.parse(readFileSync(new URL(`${folder}/${name}.json`, import.meta.url), "utf8")) as File;
  change(file);
  return JSON.stringify(file);
};
/** Takes the rules out. */
export const bare = (file: File) => { delete file.meaning; };
/** Takes out what the player enters as well, where only the author can say that. */
export const undecided = (file: File) => {
  bare(file);
  delete file.play;
};

export const panel = (page: Page) => page.getByRole("complementary", { name: "What it means" });
export const row = (page: Page, name: string) => panel(page).locator("button.row", { hasText: name });
export const rulesFor = (page: Page, name: string) => panel(page).getByRole("list", { name: `Rules for ${name}`, exact: true }).getByRole("listitem");
export const offers = (page: Page, name: string) => panel(page).getByRole("list", { name: `Ready-made rules for ${name}`, exact: true });
export const prove = (page: Page) => panel(page).getByRole("button", { name: "Prove", exact: true });
export const verdict = (page: Page) => panel(page).getByRole("status").first();
/** The workbench, and what is in it. */
export const bench = (page: Page) => page.getByRole("region", { name: "Build a rule" });
export const search = (page: Page) => bench(page).getByRole("combobox", { name: "What goes there" });
export const fits = (page: Page) => bench(page).getByRole("listbox", { name: "What fits" }).getByRole("option");
export const says = (page: Page) => bench(page).getByRole("group", { name: "What it says" });
/** How many outlines there are on the sheet of the view, around marks or cells that are lit, and around those that are wrong. */
export const outlines = (page: Page, layer: "selection" | "overlay") => page.getByRole("region", { name: "Puzzle" }).locator(`[data-layer="${layer}"] > g`);

/** Types what is searched for, and takes the first thing that fits. */
export async function put(page: Page, words: string, text: string | RegExp): Promise<void> {
  await expect(search(page)).toBeFocused();
  await page.keyboard.type(words);
  await expect(fits(page).first()).toHaveText(text);
  await page.keyboard.press("Enter");
  await expect(search(page)).toHaveValue("");
}

export async function open(designer: Designer, text: string): Promise<void> {
  await designer.load(text);
  await expect(designer.message()).toContainText("puzzle.json");
  await show(designer);
}
/** Opens the view and waits until every rule has its sentence. The lines grow then, and a button that moves away under the pointer isn't clicked. */
export async function show(designer: Designer): Promise<void> {
  await designer.button("Rules").click();
  await expect(panel(designer.page)).toBeVisible();
  await expect(panel(designer.page).locator(".state.waiting")).toHaveCount(0);
}
/** Clicks as soon as the sheet is still: it fits itself again when a panel opens. */
export async function clickAt(page: Page, [x, y]: Point): Promise<void> {
  const where = () => page.getByRole("region", { name: "Puzzle" }).evaluate((host, [x, y]) => {
    const { a, e, f } = new DOMMatrix(getComputedStyle(host.querySelector(".world")!).transform);
    const { left, top } = host.getBoundingClientRect();
    return [left + e + x * 56 * a, top + f + y * 56 * a] as const;
  }, [x, y] as const);
  let place = await where();
  await expect.poll(async () => {
    const before = place;
    place = await where();
    return place.every((at, k) => at === before[k]);
  }, { intervals: [50] }).toBe(true);
  await page.mouse.click(...place);
}
export const add = async (page: Page, list: Locator, sentence: string | RegExp) => {
  await list.getByRole("button", { name: sentence }).click();
  await expect(list).toBeHidden();
};
