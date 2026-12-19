/** Change it everywhere in the picker of a colour line: one colour of the design becomes another, wherever it is. */
import type { Locator, Page } from "@playwright/test";
import type { Ink, Key, Mark } from "../src/document/design";
import { newDesign } from "../src/document/newDesign";
import { writeDesign } from "../src/document/writeFile";
import { expect, test, type Designer } from "./designer";
import { fill, panel, saved, start, text, thermometer } from "./marks";

const PLUM = "#7a3b69";
const line = (page: Page, name: string) => panel(page).getByRole("group", { name, exact: true });
const own = (colours: Locator) => colours.getByRole("button", { name: "Own colour" });
const everywhere = (colours: Locator) => colours.getByRole("checkbox", { name: "Change it everywhere" });
const code = (colours: Locator) => colours.getByRole("textbox", { name: "Code" });
const pressed = (colours: Locator, name: string) => expect(colours.getByRole("button", { name, exact: true })).toHaveAttribute("aria-pressed", "true");
const inked = (words: string, ink: Ink): Mark => ({ ...text(words), look: { ink, size: 0.5, weight: 400, face: "sans" } }) as Mark;

/** The colours of the marks as the file has them, by place. */
async function inks(designer: Designer): Promise<Record<Key, unknown>> {
  const marks = [...await saved(designer)] as [Key, { look: { paint?: unknown; ink?: Ink } }][];
  return Object.fromEntries(marks.map(([key, { look }]) => [key.replace("|g1", " ").replace(" .", " ").replace("/f:", " ").replace("  ", " "), look.paint ?? look.ink]));
}

/** A picture of two colours with its clues on top, and Fill in hand with the first of them. */
async function picture(designer: Designer): Promise<void> {
  const design = newDesign({ kind: "square", columns: 6, rows: 6 }, undefined, { sides: [{ axis: "y", end: "start" }], slots: 2 });
  const marks: Record<Key, Mark> = {
    "fill|g1/f:0,0": fill(PLUM), "fill|g1/f:1,0": fill(PLUM), "fill|g1/f:2,0": fill("#2f9c95"),
    "text|g1.top/f:0;0": inked("1", PLUM), "text|g1.top/f:1;0": inked("1", PLUM), "text|g1.top/f:2;0": inked("1", "#2f9c95"),
  };
  for (const [key, mark] of Object.entries(marks)) design.start.set(key, mark);
  await designer.load(writeDesign(design));
  await expect(designer.message()).toContainText("Opened");
  await designer.page.keyboard.press("f");
  await line(designer.page, "Colour").getByRole("button", { name: PLUM, exact: true }).click();
}

test("a colour of a picture is mixed anew in its cells and its clues, as one step", async ({ designer, page }) => {
  await picture(designer);
  const colour = line(page, "Colour");
  await own(colour).click();
  await expect(everywhere(colour)).not.toBeChecked();
  await expect(colour.locator(".everywhere small")).toHaveText("4 marks");
  await everywhere(colour).check();
  const hue = colour.getByRole("slider", { name: "Hue" });
  await hue.scrollIntoViewIfNeeded();
  const { x, y, width, height } = (await hue.boundingBox())!;
  await page.mouse.move(x + 0.8 * width, y + height / 2);
  await page.mouse.down();
  await page.mouse.move(x + 0.4 * width, y + height / 2, { steps: 8 });
  // The sheet shows it while the slider is held.
  await expect.poll(() => designer.sheet.locator(`[fill="${PLUM}"]`).count()).toBe(0);
  await expect(designer.message()).toHaveText("Changed in 4 marks");
  await page.mouse.up();
  const green = (await code(colour).inputValue()) as Ink;
  expect(green).not.toBe(PLUM);
  expect(await inks(designer)).toEqual({
    "fill 0,0": green, "fill 1,0": green, "fill 2,0": "#2f9c95", "text top 0;0": green, "text top 1;0": green, "text top 2;0": "#2f9c95",
  });
  // It has the place of the old one, on every line.
  await expect(colour.getByRole("button", { name: /^#/ })).toHaveCount(1);
  await pressed(colour, green);
  // It stays on for the next change.
  await expect(everywhere(colour)).toBeChecked();

  await designer.button("Undo").click();
  await expect(designer.button("Undo")).toBeDisabled();
  await pressed(colour, PLUM);
  await expect(everywhere(colour)).not.toBeChecked();
  expect(Object.values(await inks(designer)).filter((ink) => ink === PLUM)).toHaveLength(4);
});

test("a colour that is there to take is taken once, and Auto, None and a closed picker are for the line alone", async ({ designer, page }) => {
  await picture(designer);
  const colour = line(page, "Colour");
  await expect(everywhere(colour)).toHaveCount(0);
  await own(colour).click();
  await everywhere(colour).check();
  await colour.getByRole("button", { name: "Navy" }).click();
  await expect(everywhere(colour)).not.toBeChecked();
  await colour.getByRole("button", { name: "Red", exact: true }).click();
  await expect(everywhere(colour)).toBeDisabled();
  await expect(colour.locator(".everywhere small")).toHaveText("Nothing has this colour yet");
  expect(await inks(designer)).toMatchObject({ "fill 0,0": "#22335c", "text top 0;0": "#22335c", "fill 2,0": "#2f9c95" });

  // The pipette takes a colour from the sheet for all of them.
  await colour.getByRole("button", { name: "Navy" }).click();
  await everywhere(colour).check();
  await colour.getByRole("button", { name: "Pipette" }).click();
  await page.mouse.click(...(await designer.at([2.2, 0.8])));
  await pressed(colour, "Teal");
  await expect(everywhere(colour)).not.toBeChecked();
  expect(new Set(Object.values(await inks(designer)))).toEqual(new Set(["#2f9c95"]));
  // Two steps: Navy, and Teal.
  await designer.button("Undo").click();
  await designer.button("Undo").click();
  await expect(designer.button("Undo")).toBeDisabled();

  await everywhere(colour).check();
  await own(colour).click();
  await own(colour).click();
  await expect(everywhere(colour)).not.toBeChecked();
  await page.keyboard.press("t");
  const ink = line(page, "Ink");
  await ink.getByRole("button", { name: PLUM, exact: true }).click();
  await own(ink).click();
  await everywhere(ink).check();
  await ink.getByRole("button", { name: "Auto" }).click();
  await expect(everywhere(ink)).not.toBeChecked();
  await expect(everywhere(ink)).toBeDisabled();
  await expect(designer.button("Undo")).toBeDisabled();
});

test("the marks that are selected, a text that is edited and the paper of a grid change with it", async ({ designer, page }) => {
  await start(designer, { "fill|g1/f:0,0": fill(PLUM), "text|g1/f:3,3": inked("5", PLUM), "line|#1": { ...thermometer("0,4", "1,4"), look: { ink: PLUM, width: 0.3, dash: "solid", ends: ["bulb", "none"] } } as Mark });
  await page.keyboard.press("g");
  const paper = line(page, "Paper");
  await own(paper).click();
  await code(paper).fill(PLUM);
  await expect(everywhere(paper)).toBeVisible();
  await expect(paper.locator(".everywhere small")).toHaveText("3 marks and 1 paper");

  // A double click on a text edits it, and its colour is the design's.
  await designer.tool("Select").click();
  await page.mouse.dblclick(...(await designer.at([3.5, 3.5])));
  const ink = line(page, "Ink");
  await own(ink).click();
  await everywhere(ink).check();
  await code(ink).fill("#336699");
  await code(ink).press("Enter");
  await expect(designer.message()).toHaveText("Changed in 3 marks and 1 paper");
  await pressed(ink, "#336699");
  expect(await inks(designer)).toEqual({ "fill 0,0": "#336699", "text 3,3": "#336699", "line|#1": "#336699" });
  await expect(designer.sheet.locator("[data-layer=paper] path")).toHaveAttribute("fill", "#336699");
  // They are still selected, so the next change is theirs alone.
  await everywhere(ink).uncheck();
  await ink.getByRole("button", { name: "Red", exact: true }).click();
  expect(await inks(designer)).toEqual({ "fill 0,0": "#336699", "text 3,3": "#c8452f", "line|#1": "#336699" });
  await designer.button("Undo").click();
  await designer.button("Undo").click();
  expect(await inks(designer)).toEqual({ "fill 0,0": PLUM, "text 3,3": PLUM, "line|#1": PLUM });
  await expect(designer.sheet.locator("[data-layer=paper] path")).toHaveAttribute("fill", PLUM);

  // And from the paper's own line.
  await designer.tool("Grid").click();
  await own(paper).click();
  await everywhere(paper).check();
  await code(paper).fill("#0f0");
  await code(paper).press("Enter");
  expect(new Set(Object.values(await inks(designer)))).toEqual(new Set(["#00ff00"]));
  await expect(designer.sheet.locator("[data-layer=paper] path")).toHaveAttribute("fill", "#00ff00");
});
