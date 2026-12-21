/** The page that is exported: its settings, the picture that is saved from it, and the way there and back. */
import { readFile } from "node:fs/promises";
import type { Page } from "@playwright/test";
import { Designer, expect, test } from "./designer";

const panel = (page: Page) => page.getByRole("complementary", { name: "Export" });
const sheet = (page: Page) => page.getByRole("region", { name: "Page" }).locator("svg");
const choose = (page: Page, group: string, name: string) => panel(page).getByRole("group", { name: group }).getByText(name, { exact: true }).click();
const example = (name: string) => readFile(new URL(`../examples/${name}.json`, import.meta.url), "utf8");
/** Opens an example with other words, and shows its page. */
async function show(designer: Designer, name: string, words: { title?: string; rules?: string } = {}): Promise<void> {
  await designer.load(JSON.stringify({ ...JSON.parse(await example(name)), ...words }));
  await expect(designer.message()).toContainText("Opened");
  await designer.button("Export").click();
}

async function savePicture(page: Page): Promise<{ name: string; url: string; width: number; height: number }> {
  const download = page.waitForEvent("download");
  await panel(page).getByRole("button", { name: "Save PNG" }).click();
  const file = await download;
  const bytes = await readFile(await file.path());
  expect(bytes.subarray(1, 4).toString()).toBe("PNG");
  return { name: file.suggestedFilename(), url: `data:image/png;base64,${bytes.toString("base64")}`, width: bytes.readUInt32BE(16), height: bytes.readUInt32BE(20) };
}

/**
 * Which part of two pictures of one size differs clearly, and which part of the first one is not of its corner's colour.
 * They are compared at a quarter of their size, as the browser smooths letters in another way on the page than in a file.
 */
const compare = (page: Page, one: string, other: string) => page.evaluate(async (urls) => {
  const [a, b] = await Promise.all(urls.map(async (url) => {
    const image = new Image();
    image.src = url;
    await image.decode();
    const canvas = document.createElement("canvas");
    [canvas.width, canvas.height] = [Math.ceil(image.naturalWidth / 4), Math.ceil(image.naturalHeight / 4)];
    const context = canvas.getContext("2d")!;
    context.imageSmoothingQuality = "high";
    context.drawImage(image, 0, 0, canvas.width, canvas.height);
    return Object.assign(context.getImageData(0, 0, canvas.width, canvas.height), { size: `${image.naturalWidth} × ${image.naturalHeight}` });
  })) as [ImageData & { size: string }, ImageData & { size: string }];
  if (a.size !== b.size) throw new Error(`${a.size} is not ${b.size}`);
  let [differs, drawn] = [0, 0];
  for (let i = 0; i < a.data.length; i += 4) {
    const apart = (from: ImageData, at: number, to: ImageData) => Math.max(...[0, 1, 2].map((n) => Math.abs(from.data[at + n]! - to.data[i + n]!)));
    if (apart(a, i, b) > 40) differs++;
    if (apart(a, 0, a) > 40) drawn++;
  }
  const count = a.data.length / 4;
  return { differs: differs / count, drawn: drawn / count };
}, [one, other]);

for (const name of ["layered-5x5", "three-axis-picture"]) {
  test(`the saved picture of ${name} shows what the preview shows`, async ({ designer, page }) => {
    await page.setViewportSize({ width: 1900, height: 1200 });
    await show(designer, name);
    await panel(page).getByLabel("By").fill("Alex");
    await choose(page, "Drawing", "End");
    await choose(page, "Size", "1×");
    await expect(page.getByLabel("Zoom", { exact: true })).toHaveText("100%");
    const preview = (await sheet(page).screenshot()).toString("base64");
    const saved = await savePicture(page);
    const { differs, drawn } = await compare(page, saved.url, `data:image/png;base64,${preview}`);
    expect(drawn).toBeGreaterThan(0.05);
    expect(differs).toBeLessThan(0.0005);
  });
}

test("a picture has the size and the background that were chosen, and a name of its own", async ({ designer, page }) => {
  await show(designer, "split-sums");
  const size = panel(page).getByRole("group", { name: "Size" }).getByRole("status");
  const corner = async (url: string) => page.evaluate(async (source) => {
    const image = new Image();
    image.src = source;
    await image.decode();
    const context = document.createElement("canvas").getContext("2d")!;
    context.drawImage(image, 0, 0);
    return [...context.getImageData(2, 2, 1, 1).data];
  }, url);
  const first = await savePicture(page);
  // At first it is as large as the page at 100 %.
  await expect(panel(page).getByRole("radio", { name: "1×" })).toBeChecked();
  await expect(size).toHaveText(`${first.width} × ${first.height} pixels`);
  expect(first.name).toBe("Split sums.png");
  expect(await corner(first.url)).toEqual([0xfc, 0xfa, 0xf5, 255]);
  await choose(page, "Size", "3×");
  await choose(page, "Background", "White");
  await choose(page, "Drawing", "End");
  const second = await savePicture(page);
  expect([second.width, second.height]).toEqual([first.width * 3, first.height * 3]);
  expect(second.name).toBe("Split sums (End).png");
  expect(await corner(second.url)).toEqual([255, 255, 255, 255]);
  await choose(page, "Background", "None");
  expect(await corner((await savePicture(page)).url)).toEqual([0, 0, 0, 0]);
  await expect(designer.message()).toHaveText("Saved as Split sums (End).png");
});

test("rules stand on the page as typed, but for the formatting, and nothing is cut off", async ({ designer, page }) => {
  const rules = "> points at the **smaller** one\n# is a wall\n\n- <b>not bold</b> &amp; `so`\n- " + "a rule that goes on and on ".repeat(30) + "\n\n" + "w".repeat(200);
  await show(designer, "two-grids", { title: "A title that says all that there is to say about this one puzzle, and more", rules });
  await panel(page).getByLabel("By").fill("Somebody");
  for (const where of ["Right", "Below"]) {
    await choose(page, "Rules", where);
    const words = sheet(page).locator(":scope > text");
    for (const line of ["> points at the smaller one", "# is a wall", "<b>not bold</b> &amp; `so`", "by Somebody", "Rules"]) await expect(words.filter({ hasText: line }).first()).toBeVisible();
    await expect(words.locator("tspan[font-weight]").filter({ hasText: /^smaller$/ })).toHaveCount(1);
    const outside = await sheet(page).evaluate((svg: SVGSVGElement) => {
      const { width, height } = svg.viewBox.baseVal;
      return [...svg.querySelectorAll("text, path, circle, rect")].filter((one) => {
        const scale = svg.getBoundingClientRect().width / width;
        const [box, own] = [one.getBoundingClientRect(), svg.getBoundingClientRect()];
        const room = one.tagName === "rect" ? -1 : 20 * scale;
        return box.left < own.left + room || box.top < own.top + room || box.right > own.left + width * scale - room || box.bottom > own.top + height * scale - room;
      }).length;
    });
    expect(outside).toBe(0);
  }
});

test("each design keeps its last settings, and a new one starts with the name and the title of the rules", async ({ designer, page }) => {
  await show(designer, "split-sums");
  await panel(page).getByLabel("By").fill("Alex");
  await panel(page).getByLabel("Title of the rules").fill("How to");
  await choose(page, "Rules", "Below");
  await expect(sheet(page).locator(":scope > text").first()).toHaveText("Split sums");
  await expect(sheet(page).getByText("by Alex")).toBeVisible();
  await show(designer, "two-grids");
  await expect(panel(page).getByLabel("By")).toHaveValue("Alex");
  await expect(panel(page).getByLabel("Title of the rules")).toHaveValue("How to");
  await expect(panel(page).getByRole("radio", { name: "Right" })).toBeChecked();
  await page.reload();
  await expect(designer.sheet).toBeVisible();
  await page.keyboard.press("Control+o");
  await page.getByRole("dialog", { name: "Open" }).getByRole("button", { name: /^Split sums/ }).click();
  await designer.button("Export").click();
  await expect(panel(page).getByRole("radio", { name: "Below" })).toBeChecked();
  expect((await designer.save()).text).not.toContain("Alex");
});

test("the rules can have larger letters, which each design keeps", async ({ designer, page }) => {
  await show(designer, "split-sums", { rules: "Few words." });
  const words = sheet(page).getByText("Few words.");
  const letters = async () => Number(await words.locator("xpath=ancestor-or-self::*[local-name()='text']").getAttribute("font-size"));
  const slider = panel(page).getByRole("slider", { name: "Text size of the rules" });
  const usual = await letters();
  await slider.focus();
  for (let i = 0; i < 5; i++) await page.keyboard.press("ArrowRight");
  await expect(slider).toHaveAttribute("aria-valuetext", "1.5 times");
  expect(await letters()).toBeCloseTo(usual * 1.5, 1);
  await page.keyboard.press("Escape");
  await designer.button("Export").click();
  await expect(slider).toHaveValue("1.5");
  await choose(page, "Rules", "None");
  await expect(slider).toHaveCount(0);
});

test("a design without a title and rules says where they are written, and has a page all the same", async ({ designer, page }) => {
  await designer.drag([[0.5, 0.5]]);
  await page.keyboard.press("Control+e");
  await expect(panel(page)).toContainText("no title yet");
  await expect(panel(page)).toContainText("no rules yet");
  await expect(panel(page).getByRole("radio", { name: "Right" })).toBeDisabled();
  await expect(sheet(page).locator(":scope > text")).toHaveCount(0);
  await page.getByLabel("Title", { exact: true }).and(page.locator(".title input")).fill("Now it has one");
  await page.keyboard.press("Enter");
  await expect(sheet(page).getByText("Now it has one")).toBeVisible();
  expect((await savePicture(page)).name).toBe("Now it has one.png");
});

test("the keys of the tools rest while the page shows, and Esc goes back to them", async ({ designer, page }) => {
  await designer.create("Squares", { Columns: 4, Rows: 4 });
  await designer.drag([[0.5, 0.5]]);
  await page.keyboard.press("Control+e");
  await expect(designer.message()).toHaveText("The page as the picture will show it");
  for (const key of ["b", "1", "Delete", "Control+a", "Enter", "ArrowRight"]) await page.keyboard.press(key);
  await page.keyboard.press("x");
  await expect(page.locator("footer")).toContainText("Export · End");
  const zoom = page.getByLabel("Zoom", { exact: true });
  await page.keyboard.press("+");
  await expect(zoom).toHaveText("125%");
  await page.keyboard.press("Control+0");
  await expect(zoom).toHaveText("100%");
  const box = (await sheet(page).boundingBox())!;
  await page.mouse.move(box.x + 50, box.y + 50);
  await page.mouse.down();
  await page.mouse.move(box.x + 90, box.y + 20);
  await page.mouse.up();
  expect(await sheet(page).boundingBox()).toMatchObject({ x: box.x + 40, y: box.y - 30 });
  await page.keyboard.press("Escape");
  await expect(panel(page)).toHaveCount(0);
  await expect(designer.tool("Fill")).toHaveAttribute("aria-pressed", "true");
  await expect(page.locator("footer strong")).toHaveText("Start");
  await designer.expectMarks(["fill|g1/f:0,0"]);
  await page.keyboard.press("b");
  await expect(designer.tool("Border")).toHaveAttribute("aria-pressed", "true");
});

test("what is being typed is on the page", async ({ designer, page }) => {
  await designer.tool("Text").click();
  await designer.drag([[1.5, 1.5]]);
  await page.keyboard.type("42");
  await page.keyboard.press("Control+e");
  await expect(sheet(page).getByText("42")).toBeVisible();
  await page.keyboard.press("Escape");
  await page.keyboard.press("Control+z");
  await designer.expectMarks([]);
});

test("a page that is too large for a picture three times as large offers the smaller sizes", async ({ designer, page }) => {
  await designer.create("Squares", { Columns: 100, Rows: 100 });
  await page.keyboard.press("Control+e");
  await choose(page, "Size", "2×");
  await expect(panel(page).getByRole("radio", { name: "3×" })).toBeDisabled();
  await expect(panel(page)).toContainText("16,384 pixels");
});

test("help shows the page with its settings while it is exported, and the tool again afterwards", async ({ page, designer }) => {
  await designer.drag([[0.5, 0.5]]);
  await page.keyboard.press("Control+e");
  await page.keyboard.press("F1");
  const help = page.getByRole("region", { name: "Help" });
  await expect(help.getByRole("heading", { level: 2 })).toHaveText("Export");
  await expect(help.getByRole("heading", { level: 3 })).toHaveCount(5);
  await page.keyboard.press("Escape");
  await expect(help.getByRole("heading", { level: 2 })).toHaveText("Fill");
});
