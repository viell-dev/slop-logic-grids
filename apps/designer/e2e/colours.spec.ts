import type { Point } from "../src/geometry/names";
import { expect, test, type Designer } from "./designer";

interface Saved { colours: string[]; looks: Record<string, { paint?: unknown; ink?: string }>; start: Record<string, { look: string; text?: string }> }
/** The design's own colours, and each mark of Start by place with its paint or ink, as the file has them. */
async function saved(designer: Designer): Promise<{ colours: string[]; marks: Record<string, unknown> }> {
  const file = JSON.parse((await designer.save()).text) as Saved;
  const marks = Object.fromEntries(Object.entries(file.start).map(([key, mark]) => {
    const look = file.looks[mark.look]!;
    return [key.replace(/\|g1\//, " "), look.paint ?? look.ink];
  }));
  return { colours: file.colours, marks };
}

test("an own colour by its code and opacity paints, and is then on every tool's line", async ({ designer, page }) => {
  await designer.create("Squares", { Columns: 3, Rows: 1 });
  await page.getByRole("button", { name: "Own colour" }).click();
  const code = page.getByRole("textbox", { name: "Code" });
  await code.fill("#e07a1f");
  await designer.drag([[0.5, 0.5]]);
  // A code that is not one changes nothing.
  await code.fill("#e07a1");
  await expect(code).toHaveAttribute("aria-invalid", "true");
  await designer.drag([[1.5, 0.5]]);
  await code.fill("e07a1f");
  await page.getByRole("slider", { name: "Opacity" }).fill("50");
  await expect(code).toHaveValue("#e07a1f80");
  await designer.drag([[2.5, 0.5]]);
  await page.keyboard.press("t");
  await expect(page.locator("fieldset", { hasText: "Ink" }).getByRole("button", { name: "#e07a1f", exact: true })).toBeVisible();
  expect(await saved(designer)).toEqual({
    colours: ["#e07a1f", "#e07a1f80"],
    marks: { "fill f:0,0": "#e07a1f", "fill f:1,0": "#e07a1f", "fill f:2,0": "#e07a1f80" },
  });
});

test("the pipette takes the half of a tile and the ink of a number, draws nothing, and Esc puts it away", async ({ designer, page }) => {
  await designer.create("Squares", { Columns: 4, Rows: 2 });
  await page.getByRole("radio", { name: "Split" }).check();
  await page.locator("fieldset", { hasText: "First colour" }).getByRole("button", { name: "Teal" }).click();
  await page.locator("fieldset", { hasText: "Second colour" }).getByRole("button", { name: "Sand" }).click();
  await designer.drag([[0.5, 0.5]]);
  await page.keyboard.press("t");
  await page.locator("fieldset", { hasText: "Ink" }).getByRole("button", { name: "Red", exact: true }).click();
  await designer.drag([[2.5, 0.5]]);
  await page.keyboard.type("8");
  await page.keyboard.press("Enter");

  // Text's ink takes teal from the upper right half of the tile. The colour and its code show before the click.
  const pipette = (line: string) => page.locator("fieldset", { hasText: line }).getByRole("button", { name: "Pipette" });
  await pipette("Ink").click();
  await expect(pipette("Ink")).toHaveAttribute("aria-pressed", "true");
  await designer.move([0.75, 0.25]);
  await expect(page.locator(".taking")).toHaveText("#2f9c95");
  await designer.drag([[0.75, 0.25]]);
  await expect(pipette("Ink")).toHaveAttribute("aria-pressed", "false");
  await expect(page.locator("fieldset", { hasText: "Ink" }).getByRole("button", { name: "Teal" })).toHaveAttribute("aria-pressed", "true");

  // Fill takes the red of the number, and then paints with it.
  await page.keyboard.press("f");
  await page.getByRole("radio", { name: "Solid" }).check();
  await pipette("Colour").click();
  await designer.drag([[2.5, 0.5]]);
  await designer.drag([[3.5, 1.5]]);
  // Esc puts the pipette away, and the next click paints.
  await pipette("Colour").click();
  await page.keyboard.press("Escape");
  await expect(pipette("Colour")).toHaveAttribute("aria-pressed", "false");
  await designer.drag([[0.5, 1.5]]);
  expect((await saved(designer)).marks).toEqual({
    "fill f:0,0": { split: ["#2f9c95", "#cdc7ba"] },
    "text f:2,0": "#c8452f",
    "fill f:3,1": "#c8452f",
    "fill f:0,1": "#c8452f",
  });
});

test("with the keyboard, Enter on the sheet takes the colour at the cursor", async ({ designer, page }) => {
  await designer.create("Squares", { Columns: 3, Rows: 1 });
  await page.getByRole("button", { name: "Teal" }).click();
  await designer.drag([[0.5, 0.5], [2.5, 0.5]]);
  await page.getByRole("button", { name: "Navy" }).click();
  await designer.sheet.focus();
  await page.keyboard.press("ArrowRight");
  await page.getByRole("button", { name: "Pipette" }).click();
  await designer.sheet.focus();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("button", { name: "Teal" })).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByRole("button", { name: "Pipette" })).toHaveAttribute("aria-pressed", "false");
  expect(Object.keys((await saved(designer)).marks)).toHaveLength(3);
});

test("a paper colour is one colour and one step, however long it is mixed", async ({ designer, page }) => {
  await designer.create("Squares", { Columns: 3, Rows: 3 });
  await page.keyboard.press("g");
  const paper = page.getByRole("group", { name: "Paper" });
  const fresh = paper.getByRole("button", { name: /^#/ });
  const sheet = () => designer.sheet.locator("[data-layer=paper] path").evaluateAll((paths) => paths.map((path) => path.getAttribute("fill")));
  await paper.getByRole("button", { name: "Own colour" }).click();
  const slide = async (name: string, from: Point, to: Point) => {
    const slider = paper.getByRole("slider", { name });
    await slider.scrollIntoViewIfNeeded();
    const { x, y, width, height } = (await slider.boundingBox())!;
    await page.mouse.move(x + from[0] * width, y + from[1] * height);
    await page.mouse.down();
    await page.mouse.move(x + to[0] * width, y + to[1] * height, { steps: 12 });
  };

  // The grid shows the colour while the slider is held.
  await slide("Hue", [0.1, 0.5], [0.6, 0.5]);
  await expect.poll(sheet).toHaveLength(1);
  await expect(fresh).toHaveCount(0);
  await page.mouse.up();
  await expect(fresh).toHaveCount(1);
  await slide("Paper: saturation and brightness", [0.2, 0.8], [0.8, 0.2]);
  await page.mouse.up();
  await expect(fresh).toHaveCount(2);
  // A code passes three and four digits on its way to six.
  await paper.getByRole("textbox", { name: "Code" }).fill("");
  await paper.getByRole("textbox", { name: "Code" }).pressSequentially("e07a1f");
  await page.keyboard.press("Enter");
  await expect(fresh).toHaveCount(3);
  await expect.poll(sheet).toEqual(["#e07a1f"]);
  await paper.getByRole("button", { name: "Sand" }).click();
  // What is still held is in a file that is saved then.
  await slide("Opacity", [0.95, 0.5], [0.5, 0.5]);
  const { colours } = JSON.parse((await designer.save()).text) as Saved;
  await page.mouse.up();
  expect(colours).toEqual([expect.stringMatching(/^#cdc7ba[0-9a-f]{2}$/)]);
  await expect(fresh).toHaveCount(4);
  for (let i = 0; i < 5; i++) await designer.button("Undo").click();
  await expect(designer.button("Undo")).toBeDisabled();
  await expect(paper.getByRole("button", { name: "None" })).toHaveAttribute("aria-pressed", "true");
});
