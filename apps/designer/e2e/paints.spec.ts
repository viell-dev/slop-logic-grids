import { expect, test, type Designer } from "./designer";

interface Saved { looks: Record<string, { paint?: unknown; backingPaint?: unknown }>; start: Record<string, { look: string; from?: number; text?: string }> }
/** The marks of Start as the file has them: each place with its paint, or the paint behind its text, and where two colours start. */
async function saved(designer: Designer): Promise<Record<string, string>> {
  const file = JSON.parse((await designer.save()).text) as Saved;
  return Object.fromEntries(Object.entries(file.start).map(([key, mark]) => {
    const look = file.looks[mark.look]!;
    const paint = JSON.stringify(look.paint ?? look.backingPaint);
    return [key.replace(/\|g1\//, " "), `${paint}${mark.from ? ` from ${mark.from}` : ""}${mark.text ? ` ${mark.text}` : ""}`];
  }));
}

const TEAL_SAND = JSON.stringify({ split: ["#2f9c95", "#cdc7ba"] });

test("Fill paints a pattern, and two colours that R turns from cell to cell", async ({ designer, page }) => {
  await designer.create("Squares", { Columns: 4, Rows: 2 });
  await page.getByRole("radio", { name: "Pattern" }).check();
  await page.getByRole("radio", { name: "Dots" }).check();
  await page.locator("fieldset", { hasText: "Colour" }).getByRole("button", { name: "Red" }).click();
  await designer.drag([[0.5, 1.5], [1.5, 1.5]]);
  await page.getByRole("radio", { name: "Split" }).check();
  await page.locator("fieldset", { hasText: "First colour" }).getByRole("button", { name: "Teal" }).click();
  await page.locator("fieldset", { hasText: "Second colour" }).getByRole("button", { name: "Sand" }).click();
  await designer.drag([[0.5, 0.5]]);
  await page.keyboard.press("r");
  await designer.drag([[1.5, 0.5]]);
  await page.keyboard.press("Shift+R");
  await page.keyboard.press("Shift+R");
  await designer.drag([[2.5, 0.5]]);
  // The button turns as R does, and its picture shows the way.
  await page.getByRole("button", { name: "Turn the split" }).click();
  await designer.drag([[3.5, 0.5]]);
  expect(await saved(designer)).toEqual({
    "fill f:0,1": JSON.stringify({ pattern: "dots", ink: "#c8452f" }),
    "fill f:1,1": JSON.stringify({ pattern: "dots", ink: "#c8452f" }),
    "fill f:0,0": TEAL_SAND,
    "fill f:1,0": `${TEAL_SAND} from 2`,
    "fill f:2,0": `${TEAL_SAND} from 6`,
    "fill f:3,0": TEAL_SAND,
  });
});

test("a text stands on the same paints as Fill's, split by its own cell", async ({ designer, page }) => {
  await designer.create("Squares", { Columns: 3, Rows: 1 });
  await page.keyboard.press("t");
  await page.getByRole("radio", { name: "Place" }).check();
  await page.getByRole("radio", { name: "Split" }).check();
  await page.locator("fieldset", { hasText: "First colour" }).getByRole("button", { name: "Sand" }).click();
  await page.locator("fieldset", { hasText: "Second colour" }).getByRole("button", { name: "Teal" }).click();
  // R turns the backing while no caret takes the keys.
  await page.keyboard.press("r");
  await designer.drag([[1.5, 0.5]]);
  await page.keyboard.type("4");
  await page.keyboard.press("Enter");
  expect(await saved(designer)).toEqual({ "text f:1,0": `${TEAL_SAND} from 6 4` });
});
