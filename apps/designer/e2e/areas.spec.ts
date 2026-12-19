import { expect, test, type Designer } from "./designer";

/** A grid of 4 × 4 squares with Area chosen by its key. Sheet points are in cells, from the upper left corner of the grid. */
const start = async (designer: Designer) => {
  await designer.create("Squares", { Columns: 4, Rows: 4 });
  await designer.page.keyboard.press("a");
  await expect(designer.tool("Area")).toHaveAttribute("aria-pressed", "true");
};

interface Saved { looks: Record<string, { outline?: string }>; start: Record<string, { look: string; cells?: string[]; text?: string }> }
/** The areas of Start as the file has them, by their cells and outline, and the texts by place. */
async function saved(designer: Designer): Promise<{ areas: string[]; texts: Record<string, string> }> {
  const file = JSON.parse((await designer.save()).text) as Saved;
  const local = (place: string) => place.replace(/^g1\//, "");
  const entries = Object.entries(file.start);
  return {
    areas: entries.filter(([key]) => key.startsWith("area|")).map(([, area]) => `${file.looks[area.look]?.outline} ${area.cells!.map(local).join(" ")}`),
    texts: Object.fromEntries(entries.filter(([key]) => key.startsWith("text|")).map(([key, text]) => [local(key.slice(5)), text.text!])),
  };
}

test("a drag draws a cage, the caret waits in its corner for the total, and the next drag writes it and draws on", async ({ designer, page }) => {
  await start(designer);
  await designer.drag([[0.5, 0.5], [1.5, 0.5], [1.5, 1.5]]);
  // Digits go to the label, not to the shortcuts of the tools.
  await page.keyboard.type("15");
  await expect(designer.tool("Area")).toHaveAttribute("aria-pressed", "true");
  await designer.drag([[3.5, 0.5], [3.5, 2.5]]);
  await page.keyboard.type("7");
  await page.keyboard.press("Enter");
  expect(await saved(designer)).toEqual({
    areas: ["dashes f:0,0 f:1,0 f:1,1", "dashes f:3,0 f:3,1 f:3,2"],
    texts: { "f:0,0#0": "15", "f:3,0#0": "7" },
  });
});

test("words beside the pointer ask for the total until it is typed, also at the edge of the sheet", async ({ designer, page }) => {
  await start(designer);
  const asks = page.getByText("Type a total, or go on drawing");
  const hint = page.locator("footer").getByText("the total");
  await expect(hint).toHaveCount(0);
  await designer.drag([[0.5, 0.5], [1.5, 0.5]]);
  await expect(asks).toBeVisible();
  await expect(hint).toBeVisible();
  const [x] = await designer.at([1.5, 0.5]);
  expect((await asks.boundingBox())!.x).toBeCloseTo(x + 28, 0);
  // Where the sheet ends they keep inside it.
  const sheet = (await designer.sheet.boundingBox())!;
  await page.mouse.move(sheet.x + sheet.width - 5, sheet.y + sheet.height - 5);
  await expect.poll(async () => {
    const box = (await asks.boundingBox())!;
    return [box.x + box.width, box.y + box.height].map(Math.round);
  }).toEqual([sheet.x + sheet.width, sheet.y + sheet.height].map(Math.round));
  await page.keyboard.type("1");
  await expect(asks).toHaveCount(0);
  await page.keyboard.press("Enter");
  await expect(hint).toHaveCount(0);
});

test("Tab takes a total to the next corner of its cage, and a mark placed on that corner moves it aside", async ({ designer, page }) => {
  await start(designer);
  await designer.drag([[1.5, 1.5], [2.5, 1.5]]);
  await page.keyboard.type("15");
  await page.keyboard.press("Tab");
  await page.keyboard.press("Enter");
  expect(await saved(designer)).toEqual({ areas: ["dashes f:1,1 f:2,1"], texts: { "f:2,1#2": "15" } });
  /** Where the total stands, and how the outline of its cage runs. */
  const drawn = async () => ({
    total: Number(await designer.sheet.locator('[data-key="text|g1/f:2,1#2"]').getAttribute("x")),
    cage: await designer.sheet.locator('[data-layer="start area"] path').first().getAttribute("d"),
  });
  const before = await drawn();
  await page.keyboard.press("s");
  await page.getByRole("radio", { name: "Corner" }).check();
  await designer.drag([[3, 1]]);
  await expect.poll(designer.marks).toContain("symbol|g1/v:3,1");
  await expect.poll(async () => (await drawn()).total).toBeLessThan(before.total);
  expect((await drawn()).cage).not.toBe(before.cage);
  await page.keyboard.press("Control+z");
  await expect.poll(drawn).toEqual(before);
});

test("a click while the caret waits only ends the typing, and a drag out of a cage grows it", async ({ designer, page }) => {
  await start(designer);
  await designer.drag([[0.5, 0.5], [1.5, 0.5]]);
  await page.keyboard.type("3");
  await designer.drag([[2.5, 2.5]]);
  expect((await saved(designer)).areas).toEqual(["dashes f:0,0 f:1,0"]);
  // A click with no caret draws a cage of one cell. A drag from the first cage out of it grows that cage.
  await designer.drag([[2.5, 2.5]]);
  await page.keyboard.press("Escape");
  await designer.drag([[1.5, 0.5], [2.5, 0.5], [2.5, 1.5]]);
  await page.keyboard.press("Escape");
  expect(await saved(designer)).toEqual({ areas: ["dashes f:0,0 f:1,0 f:2,0 f:2,1", "dashes f:2,2"], texts: { "f:0,0#0": "3" } });
});

test("a region along the sides lives with a cage, and the panel sets round corners, a wash and no label", async ({ designer, page }) => {
  await start(designer);
  await page.getByRole("checkbox", { name: "Label" }).uncheck();
  await designer.drag([[1.5, 0.5], [1.5, 1.5]]);
  await page.getByRole("radio", { name: "Sides" }).check();
  await page.getByRole("checkbox", { name: "Round corners" }).check();
  await page.locator("fieldset", { hasText: "Wash" }).getByRole("button", { name: "Teal" }).click();
  await designer.drag([[0.5, 0.5], [2.5, 0.5]]);
  const file = JSON.parse((await designer.save()).text) as Saved;
  expect(Object.values(file.looks)).toEqual(expect.arrayContaining([expect.objectContaining({ outline: "sides", round: true, wash: "#2f9c95" })]));
  expect((await saved(designer)).areas).toEqual(["dashes f:1,0 f:1,1", "sides f:0,0 f:1,0 f:2,0"]);
});
