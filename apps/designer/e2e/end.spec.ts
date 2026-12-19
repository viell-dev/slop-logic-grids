/** End: the solution drawn on top of Start, which lies beneath it and is locked. */
import type { Locator, Page } from "@playwright/test";
import type { Design, Key, Mark } from "../src/document/design";
import { newDesign } from "../src/document/newDesign";
import { readDesign } from "../src/document/readFile";
import { writeDesign } from "../src/document/writeFile";
import { expect, test, type Designer } from "./designer";
import { cage, dot, fill, panel, text, thermometer } from "./marks";

/** A grid of 6 × 6 squares with these marks. */
function drawn(start: Record<Key, Mark>, end: Record<Key, Mark> = {}): Design {
  const design = newDesign({ kind: "square", columns: 6, rows: 6 });
  for (const [key, mark] of Object.entries(start)) design.start.set(key, mark);
  for (const [key, mark] of Object.entries(end)) design.end.set(key, mark);
  return design;
}
/** Opens one with End on top and a tool in hand. */
async function solve(designer: Designer, start: Record<Key, Mark>, tool = "f", end: Record<Key, Mark> = {}): Promise<void> {
  await designer.load(writeDesign(drawn(start, end)));
  await expect(designer.message()).toContainText("Opened");
  await designer.page.keyboard.press("x");
  await designer.page.keyboard.press(tool);
}
const file = async (designer: Designer): Promise<Design> => readDesign((await designer.save()).text);
const words = (marks: ReadonlyMap<Key, Mark>) => Object.fromEntries([...marks].flatMap(([key, mark]) => ("text" in mark ? [[key.split("/f:")[1], mark.text]] : [])));

test("the switch and X go to End, which cannot be mistaken for Start", async ({ designer, page }) => {
  const status = page.locator("footer").getByText("Start", { exact: true });
  const tab = page.getByText("Start is underneath and locked");
  await expect(designer.button("Start")).toHaveAttribute("aria-pressed", "true");
  await expect(status).toBeVisible();
  await expect(tab).toBeHidden();
  await page.keyboard.press("x");
  await expect(designer.button("End")).toHaveAttribute("aria-pressed", "true");
  await expect(page.locator("footer").getByText("End", { exact: true })).toBeVisible();
  await expect(tab).toBeVisible();
  await designer.button("Start").click();
  await expect(tab).toBeHidden();
  // While the caret shows X is a letter, and Alt helps.
  await designer.tool("Text").click();
  await designer.drag([[0.5, 0.5]]);
  await page.keyboard.press("x");
  await expect(designer.button("Start")).toHaveAttribute("aria-pressed", "true");
  await page.keyboard.press("Alt+x");
  await expect(designer.button("End")).toHaveAttribute("aria-pressed", "true");
  const { start, end } = await file(designer);
  expect([words(start), end.size]).toEqual([{ "0,0": "x" }, 0]);
});

test("a given that is corrected in Start is corrected in End, also after its row was pasted there", async ({ designer, page, context }) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await solve(designer, { "text|g1/f:1,0": text("7"), "text|g1/f:3,0": text("2") });
  await page.getByRole("button", { name: /^Answer digit/ }).click();
  await page.evaluate(() => navigator.clipboard.writeText("573214"));
  await designer.drag([[0.5, 0.5]]);
  await page.keyboard.press("Control+v");
  await expect(designer.message()).toHaveText("2 marks left out, as Start has the same");
  const pasted = await file(designer);
  expect(words(pasted.end)).toEqual({ "0,0": "5", "2,0": "3", "4,0": "1", "5,0": "4" });
  // Back to Start: the given gets another digit, and End shows that one and no other.
  await page.keyboard.press("Alt+x");
  await page.getByRole("button", { name: /^Given digit/ }).click();
  await designer.drag([[1.5, 0.5]]);
  await page.keyboard.type("8");
  await page.keyboard.press("Alt+x");
  await expect(designer.sheet.locator('[data-key="text|g1/f:1,0"]')).toHaveCount(1);
  await expect(designer.sheet.locator('[data-key="text|g1/f:1,0"]')).toHaveText("8");
  expect(words((await file(designer)).end)).toEqual(words(pasted.end));
});

test("typing goes past the givens, and the caret says what Start has where a click puts it", async ({ designer, page }) => {
  await solve(designer, { "text|g1/f:1,0": text("7"), "text|g1/f:2,0": text("2") });
  await page.getByRole("button", { name: /^Answer digit/ }).click();
  await panel(page).getByRole("checkbox", { name: "Continue" }).check();
  await designer.drag([[0.5, 0.5]]);
  await page.keyboard.type("56");
  expect(words((await file(designer)).end)).toEqual({ "0,0": "5", "3,0": "6" });
  await designer.drag([[1.5, 0.5]]);
  await expect(designer.where()).toContainText("“7” of Start");
});

test("End's paint lies under the clues, and its lines lie over the symbols", async ({ designer, page }) => {
  await solve(designer, { "text|g1/f:1,1": text("5"), "symbol|g1/f:3,1": dot }, "f");
  await designer.drag([[0.5, 1.5], [1.5, 1.5]]);
  await page.keyboard.press("l");
  await designer.drag([[2.5, 1.5], [4.5, 1.5]]);
  const { start, end } = await file(designer);
  expect(start.size).toBe(2);
  expect([...end.keys()].map((key) => key.split("|")[0]).sort()).toEqual(["fill", "fill", "line"]);
  // The colour on top, as the pipette finds it: the number over the paint, and the line over the dot.
  const layers = await designer.sheet.locator(".world > div").evaluateAll((all) => all.filter((one) => one.querySelector("[data-key], [data-keys]"))
    .map((one) => (one as HTMLElement).dataset.layer));
  expect(layers).toEqual(["end fill", "start symbol", "end line", "start text"]);
});

test("nothing in End takes or changes a mark of Start, and a click on one says whose it is", async ({ designer, page }) => {
  const start = { "fill|g1/f:0,0": fill("#22335c"), "text|g1/f:1,1": text("5"), "area|#1": cage("3,3", "4,3"), "line|#2": thermometer("1,4", "2,4") };
  await solve(designer, start, "v");
  await designer.move([1.5, 1.5]);
  await expect(designer.where()).toHaveText("row 2 · column 2 · Text “5” of Start, locked");
  await designer.drag([[1.5, 1.5]]);
  await expect(designer.message()).toHaveText("Text “5” is in Start. X goes there");
  await page.keyboard.press("Control+a");
  await expect(designer.message()).toHaveText("There is nothing to select");
  await page.keyboard.press("e");
  await designer.drag([[0.5, 0.5]]);
  await expect(designer.message()).toContainText("Fill · navy is in Start");
  await designer.drag([[0.5, 4.5], [3.5, 4.5], [3.5, 0.5]]);
  // The right button of a tool takes what that tool draws, and only from End.
  for (const [tool, at] of [["f", [0.5, 0.5]], ["t", [1.5, 1.5]], ["a", [3.5, 3.5]], ["l", [1.5, 4.5]]] as const) {
    await page.keyboard.press(tool);
    await designer.drag([at as [number, number]], "right");
  }
  const after = await file(designer);
  expect([...after.start.keys()].sort()).toEqual(Object.keys(start).sort());
  expect(after.end.size).toBe(0);
  await expect(designer.button("Undo")).toBeDisabled();
});

test("where End draws is judged by End: the same paint is added beside Start's, and taken away again", async ({ designer }) => {
  await solve(designer, { "fill|g1/f:0,0": fill("#22335c") });
  // The drag begins on a navy cell of Start, and draws all the same.
  await designer.drag([[0.5, 0.5], [2.5, 0.5]]);
  expect([...(await file(designer)).end.keys()].sort()).toEqual(["fill|g1/f:1,0", "fill|g1/f:2,0"]);
  await designer.drag([[1.5, 0.5], [2.5, 0.5]]);
  expect((await file(designer)).end.size).toBe(0);
});

test("Show only what End adds hides Start for a moment", async ({ designer, page }) => {
  await solve(designer, { "fill|g1/f:0,0": fill("#22335c") }, "f", { "fill|g1/f:1,0": fill("#c8452f") });
  await designer.expectMarks(["fill|g1/f:0,0", "fill|g1/f:1,0"]);
  await page.getByRole("button", { name: "Show only what End adds" }).click();
  await designer.expectMarks(["fill|g1/f:1,0"]);
  await page.getByRole("button", { name: "Show Start again" }).click();
  await designer.expectMarks(["fill|g1/f:0,0", "fill|g1/f:1,0"]);
  await page.keyboard.press("x");
  await designer.expectMarks(["fill|g1/f:0,0"]);
});

test("undo goes back to the drawing that the change was made in, and says so", async ({ designer, page }) => {
  await designer.drag([[0.5, 0.5]]);
  await page.keyboard.press("x");
  await designer.drag([[1.5, 0.5]]);
  await page.keyboard.press("Control+z");
  await designer.expectMarks(["fill|g1/f:0,0"]);
  await expect(designer.message()).toHaveText("Undone");
  await page.keyboard.press("Control+z");
  await designer.expectMarks([]);
  await expect(designer.message()).toHaveText("Undone in Start, where you are now");
  await expect(designer.button("Start")).toHaveAttribute("aria-pressed", "true");
});

test("Copy a look and the pipette take from Start as well, and what they give is drawn in End", async ({ designer, page }) => {
  await solve(designer, { "line|#1": thermometer("0,2", "1,2"), "fill|g1/f:3,0": fill("#e0a91f") });
  await designer.move([0.5, 2.5]);
  await page.keyboard.down("i");
  await designer.drag([[0.5, 2.5]]);
  await page.keyboard.up("i");
  await expect(designer.message()).toHaveText("");
  await designer.drag([[2.5, 4.5], [4.5, 4.5]]);
  await page.keyboard.press("f");
  await panel(page).getByRole("button", { name: "Pipette" }).click();
  await designer.drag([[3.5, 0.5]]);
  await designer.drag([[5.5, 5.5]]);
  const { start, end } = await file(designer);
  const [line] = [...end].filter(([key]) => key.startsWith("line|"));
  expect(line![1].look).toEqual(start.get("line|#1")!.look);
  expect(end.get("fill|g1/f:5,5")).toEqual(fill("#e0a91f"));
});

/** The list of what End adds, in the panel. */
const added = (page: Page): Locator => page.getByRole("region", { name: "What End adds" });

test("What End adds counts the marks of End by their look, and a click on a line selects them", async ({ designer, page }) => {
  await solve(designer, { "text|g1/f:0,0": text("3") }, "v", { "fill|g1/f:0,0": fill("#22335c"), "fill|g1/f:1,0": fill("#22335c"), "symbol|g1/f:4,4": dot });
  await expect(added(page).getByRole("heading")).toHaveText("What End adds3 marks");
  await expect(added(page).getByRole("listitem")).toHaveText([/^2navy cellfills in cells$/i, /^1.*symbol in cells$/]);
  // The grid is a matter of Start, and Grid sets it in End as well.
  await expect(page.getByRole("region", { name: "Grids" })).toBeHidden();
  await added(page).getByRole("button", { name: "navy cell" }).click();
  await expect(designer.message()).toHaveText("2 marks selected");
  await page.keyboard.press("Delete");
  await designer.expectMarks(["symbol|g1/f:4,4", "text|g1/f:0,0"]);
  await expect(added(page).getByRole("heading")).toHaveText("What End adds1 mark");
  await page.keyboard.press("x");
  await expect(added(page)).toBeHidden();
  await expect(page.getByRole("region", { name: "Grids" })).toBeVisible();
});

test("a mark that Start says as well by now adds nothing and is counted apart, and so is one over another text", async ({ designer, page }) => {
  await solve(designer, {}, "v", { "text|g1/f:0,0": text("3"), "text|g1/f:1,0": text("4") });
  await expect(added(page).getByRole("heading")).toHaveText("What End adds2 marks");
  // Two givens are put beneath them in Start: the one says the same, the other does not.
  await page.keyboard.press("x");
  await designer.tool("Text").click();
  await designer.drag([[0.5, 0.5]]);
  await page.keyboard.type("3");
  await page.keyboard.press("ArrowRight");
  await page.keyboard.type("5");
  await page.keyboard.press("Escape");
  await page.keyboard.press("v");
  await page.keyboard.press("x");
  await expect(added(page).getByRole("heading")).toHaveText("What End adds1 mark");
  await expect(added(page).getByRole("button", { name: "the same as Start" })).toHaveText("1the same as Start, adding nothing");
  await added(page).getByRole("button", { name: "over another text" }).click();
  await page.keyboard.press("Delete");
  expect(words((await file(designer)).end)).toEqual({ "0,0": "3" });
});

test("Move to End and Move to Start take what is selected along, as one step", async ({ designer, page }) => {
  await designer.load(writeDesign(drawn({ "fill|g1/f:1,1": fill("#22335c"), "text|g1/f:1,1": text("5") })));
  await expect(designer.message()).toContainText("Opened");
  await page.keyboard.press("v");
  await designer.drag([[1.1, 1.1]]);
  await designer.button("Move to End").click();
  await expect(designer.message()).toHaveText("1 mark moved to End");
  await expect(designer.button("End")).toHaveAttribute("aria-pressed", "true");
  const both = await file(designer);
  expect([[...both.start.keys()], [...both.end.keys()]]).toEqual([["text|g1/f:1,1"], ["fill|g1/f:1,1"]]);
  // It is still selected, and goes back just the same.
  await designer.button("Move to Start").click();
  expect((await file(designer)).end.size).toBe(0);
  await page.keyboard.press("Control+z");
  await expect(designer.button("End")).toHaveAttribute("aria-pressed", "true");
  await page.keyboard.press("Control+z");
  await expect(designer.button("Start")).toHaveAttribute("aria-pressed", "true");
  const { start, end } = await file(designer);
  expect([[...start.keys()].sort(), end.size]).toEqual([["fill|g1/f:1,1", "text|g1/f:1,1"], 0]);
});
