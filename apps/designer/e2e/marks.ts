/** Marks for a small grid, written down instead of drawn, for the tools that work on marks that there are already. */
import type { Page } from "@playwright/test";
import type { Design, Ink, Key, Mark } from "../src/document/design";
import { newDesign } from "../src/document/newDesign";
import { readDesign } from "../src/document/readFile";
import { writeDesign } from "../src/document/writeFile";
import { expect, type Designer } from "./designer";

export const fill = (paint: Ink): Mark => ({ look: { paint } });
export const text = (words: string): Mark => ({ look: { ink: "auto", size: 0.5, weight: 400, face: "sans" }, text: words });
export const dot: Mark = { look: { shape: "dot", ink: "#1a2030", size: 0.3 } };
export const thermometer = (...cells: string[]): Mark => ({ look: { ink: "#cdc6b8", width: 0.3, dash: "solid", ends: ["bulb", "none"] }, runs: [cells.map((cell) => `g1/f:${cell}`)] });
export const cage = (...cells: string[]): Mark => ({ look: { outline: "dashes", ink: "auto", width: 0.04 }, cells: cells.map((cell) => `g1/f:${cell}`) });

/** Four marks on one cell, from the top: a text, a line, a cage and a fill. */
export const STACK: Record<Key, Mark> = {
  "fill|g1/f:1,1": fill("#ffe08a"), "area|#1": cage("1,1", "1,2"), "line|#2": thermometer("1,1", "2,1", "3,1"), "text|g1/f:1,1": text("5"),
};

/** A grid of 6 × 6 squares with these marks, and a tool in hand. Sheet points are in cells, from the upper left corner of the grid. */
export async function start(designer: Designer, marks: Record<Key, Mark>, tool = "v"): Promise<void> {
  const design = newDesign({ kind: "square", columns: 6, rows: 6 });
  for (const [key, mark] of Object.entries(marks)) design.start.set(key, mark);
  await designer.load(writeDesign(design));
  await expect(designer.message()).toContainText("Opened");
  await designer.page.keyboard.press(tool);
}
export const saved = async (designer: Designer): Promise<Design["start"]> => readDesign((await designer.save()).text).start;

export const panel = (page: Page) => page.getByRole("complementary", { name: "Settings" });
