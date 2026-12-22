import { readFileSync } from "node:fs";
import { keyOf } from "../src/document/design";
import { newDesign } from "../src/document/newDesign";
import { readDesign } from "../src/document/readFile";
import { writeDesign } from "../src/document/writeFile";
import { Fields } from "../src/geometry/fields";
import { expect, test, type Designer } from "./designer";
import { cage, fill, start, text, thermometer } from "./marks";

const load = async (designer: Designer, file: string) => {
  await designer.load(file);
  await expect(designer.message()).toContainText("Opened");
};

// The unique solution established in examples/nine-boxes.test.ts. The exercise itself has only Start.
const rows = ["836915274", "957642183", "412738956", "368294715", "529371468", "741586329", "174863592", "283159647", "695427831"];
const example = (name: string) => readFileSync(new URL(`../examples/${name}.json`, import.meta.url), "utf8");

for (const by of ["keyboard", "mouse"]) {
  test(`play Nine boxes by ${by} alone`, async ({ page, designer }, info) => {
    const design = readDesign(example("nine-boxes"));
    const answers: { x: number; y: number; digit: string }[] = [];
    rows.forEach((row, y) => [...row].forEach((digit, x) => {
      const key = keyOf("text", `g1/f:${x},${y}`);
      if (design.start.has(key)) return;
      design.end.set(key, text(digit));
      answers.push({ x, y, digit });
    }));
    const file = writeDesign(design);
    await load(designer, file);
    const { button } = designer;
    if (by === "keyboard") await page.keyboard.press("Alt+p");
    else await button("Play").click();
    await expect(button("Play")).toHaveAttribute("aria-pressed", "true");
    await expect(page.getByRole("switch", { name: "Tell me when it is solved" })).not.toBeChecked();
    await designer.expectMarks([...design.start.keys()]);
    const solved = page.getByText("Solved!", { exact: true });
    for (const [i, { x, y, digit }] of answers.entries()) {
      if (by === "keyboard") {
        await page.keyboard.press("Tab");
        await page.keyboard.press(digit);
      } else {
        await designer.drag([[x + 0.5, y + 0.5]]);
        await button(digit).click();
      }
      if (i === 26) await page.screenshot({ path: info.outputPath("playing.png") });
    }
    await expect(solved).toBeHidden();
    if (by === "keyboard") {
      await page.keyboard.press("Control+Enter");
    } else await button("Check").click();
    await expect(solved).toBeVisible();
    await page.screenshot({ path: info.outputPath("solved.png") });
    await button("Start again").click();
    await expect(solved).toBeHidden();
    await designer.expectMarks([...design.start.keys()]);
    await button("Undo").click();
    await button("Check").click();
    await expect(solved).toBeVisible();
    await button("Start").click();
    await expect(button("Undo")).toBeDisabled();
    expect((await designer.save()).text).toBe(file);
  });
}

test("a row pasted over givens, checking, erasing and undo stay separate from the design", async ({ designer, page, context }) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await start(designer, { "text|g1/f:1,0": text("7") });
  await page.keyboard.press("x");
  await page.getByRole("button", { name: /^Answer digit/ }).click();
  await page.evaluate(() => navigator.clipboard.writeText("070"));
  await designer.drag([[0.5, 0.5]]);
  await page.keyboard.press("Control+v");
  const { button } = designer;
  await expect(page.getByRole("region", { name: "Answer tools" })).toContainText("2 of 2");
  await button("Play").click();
  await button("Check").click();
  await expect(page.getByText("This does not match the saved answer.")).toBeVisible();
  await designer.drag([[0.5, 0.5], [2.5, 0.5]]);
  await button("Answer").click();
  await page.keyboard.press("0");
  await expect(page.getByText("This does not match the saved answer.")).toBeHidden();
  await expect(designer.sheet.locator('[data-key="text|g1/f:1,0"]')).toHaveText("7");
  await button("Check").click();
  const solved = page.getByText("Solved!", { exact: true });
  await expect(solved).toBeVisible();
  await page.keyboard.press("0");
  await designer.expectMarks(["text|g1/f:1,0"]);
  await page.getByRole("switch", { name: "Tell me when it is solved" }).click();
  await button("Undo").click();
  await expect(solved).toBeVisible();
  await designer.drag([[0.5, 0.5], [2.5, 0.5]], "right");
  await expect(solved).toBeHidden();
  await button("Undo").click();
  await expect(solved).toBeVisible();
  await button("End").click();
  await button("Undo").click();
  expect(readDesign((await designer.save()).text).end.size).toBe(0);
});

for (const [width, height, count] of [[1366, 650, 2], [1280, 720, 4]] as const) {
  test(`all digits and Delete fit on a laptop with ${count} answer tools`, async ({ designer, page }, info) => {
    await page.setViewportSize({ width, height });
    const design = readDesign(example("nine-boxes-play"));
    design.end.set("fill|g1/f:0,0", fill("#ffe08a"));
    if (count === 4) {
      design.end.set("border|g1/e:1,0,N", { look: { ink: "#2f6fbf", dash: "solid", width: 0.1 } });
      design.end.set("line|#1", thermometer("0,1", "1,1", "2,1"));
    }
    await designer.button("Player").click();
    await designer.chooseFile(writeDesign(design));
    const tools = page.getByRole("complementary", { name: "Answer tools" });
    await expect(tools.getByRole("button", { name: /^(Write|Shade|Trace|Connect)$/ })).toHaveCount(count);
    await page.keyboard.press("Tab");
    await page.screenshot({ path: info.outputPath(`keypad-${count}.png`) });
    for (const name of [..."123456789", "Delete"]) {
      await expect(designer.button(name)).toBeInViewport({ ratio: 1 });
    }
    expect(await tools.evaluate((panel) => panel.scrollTop)).toBe(0);
    await expect(tools.getByText("Select cells, then type", { exact: false })).toBeVisible();
    await designer.button("Shade").click();
    await expect(tools.getByText("Click or drag to colour", { exact: false })).toBeVisible();
    await expect(tools.getByText("Select cells, then type", { exact: false })).toBeHidden();
  });
}

test("Rules and Check stay together across the sheet from the keypad", async ({ designer, page }, info) => {
  const { button, sheet } = designer;
  await load(designer, example("binary-strip"));
  await button("Play").click();
  const puzzle = page.getByRole("complementary", { name: "Puzzle" });
  const tools = page.getByRole("complementary", { name: "Answer tools" });
  await expect(tools.getByRole("heading").first()).toHaveText("How to answer");
  await expect(puzzle.getByRole("heading", { name: "Rules" })).toBeVisible();
  await expect(puzzle).toContainText("printed reminders");
  await puzzle.getByRole("button", { name: "Check" }).click();
  await expect(puzzle.getByRole("status")).toContainText("It may be unfinished. Or the end state may need correcting.");
  const left = (await puzzle.boundingBox())!;
  const middle = (await sheet.boundingBox())!;
  expect(left.x + left.width).toBeLessThanOrEqual(middle.x);
  expect(middle.x + middle.width).toBeLessThanOrEqual((await tools.boundingBox())!.x);
  const digits = tools.getByRole("button", { name: /^[0-9]$/ });
  await expect(digits).toHaveText([..."1234567890"]);
  const eight = (await button("8").boundingBox())!;
  const zero = (await button("0").boundingBox())!;
  expect(zero.x).toBe(eight.x);
  expect(zero.y).toBeGreaterThan(eight.y);
  await page.screenshot({ path: info.outputPath("check.png") });

  await page.keyboard.press("Tab");
  await button("0").click();
  await page.keyboard.press("Tab");
  await button("1").click();
  await button("Delete").click();
  const original = readDesign(example("binary-strip")).start.size;
  await expect(sheet.locator("[data-key]")).toHaveCount(original + 1);
  await expect(page.getByText("This does not match the saved answer.")).toBeHidden();
  await button("Undo").click();
  await expect(sheet.locator("[data-key]")).toHaveCount(original + 2);
});

test("Check stays in reach with long rules and picture help open", async ({ designer, page }) => {
  const design = readDesign(example("binary-strip"));
  design.rules = design.rules.repeat(30);
  await page.setViewportSize({ width: 1100, height: 650 });
  await load(designer, writeDesign(design));
  const { button } = designer;
  await button("Play").click();
  await button("Help").click();
  await expect(page.getByRole("region", { name: "Help" })).toBeVisible();
  await expect(button("Check")).toBeInViewport({ ratio: 1 });
  await button("Check").click();
  await expect(page.getByText("This does not match the saved answer.")).toBeInViewport({ ratio: 1 });
  await expect(button("Check")).toBeInViewport({ ratio: 1 });
});

test("incomplete coverage leads back to the marks that cannot be answered", async ({ designer, page }) => {
  const { button } = designer;
  await button("Play").click();
  await button("Check").click();
  await expect(page.getByText("There is nothing to check.")).toBeVisible();
  await button("Start").click();
  const design = newDesign({ kind: "square", columns: 3, rows: 1 });
  design.end.set("text|g1/f:0,0", text("11"));
  design.end.set("area|#1", cage("0,0", "3,0"));
  await load(designer, writeDesign(design));
  await button("Play").click();
  await expect(page.getByRole("switch", { name: "Tell me when it is solved" })).toHaveCount(0);
  await page.keyboard.press("Tab");
  await page.keyboard.type("11");
  await expect(designer.sheet.locator('[data-key="text|g1/f:0,0"]')).toHaveText("11");
  await page.keyboard.press("Backspace");
  await expect(designer.sheet.locator('[data-key="text|g1/f:0,0"]')).toHaveText("1");
  await button("Check").click();
  await button("See answer tools in End").click();
  const panel = page.getByRole("region", { name: "Answer tools" });
  await expect(panel).toContainText("1 of 2 marks");
  await panel.getByRole("button", { name: /whole cells on one grid/ }).click();
  await expect(button("Move to Start")).toBeVisible();
});

test("the puzzle's own characters in the keypad, help and keyboard input", async ({ designer, page }, info) => {
  await load(designer, example("four-elements"));
  await designer.button("Play").click();
  await designer.button("Show me").click();
  const help = page.getByRole("region", { name: "Help" });
  await expect(help.locator("svg.frame").first()).toBeVisible();
  await expect(help).toContainText("🜁");
  await page.screenshot({ path: info.outputPath("how-to-answer.png") });
  await expect(designer.button("Help")).toHaveAttribute("aria-expanded", "true");
  await designer.button("Help").click();
  await expect(help).toBeHidden();
  await page.keyboard.press("F1");
  await expect(designer.button("Show me")).toHaveAttribute("aria-expanded", "true");
  await expect(help).toContainText("🜁");
  await designer.button("Close").click();
  await designer.button("Write").click();
  await page.keyboard.press("Tab");
  await page.keyboard.insertText("🜁");
  await expect(designer.sheet.locator("[data-key]")).toHaveCount(7);
  await page.keyboard.press("Escape");
  await page.keyboard.press("Tab");
  await expect(page.getByRole("textbox", { name: "Write in the selection" })).not.toBeFocused();
});

for (const name of ["binary-strip", "four-elements"]) {
  test(`play ${name} with a saved answer, and keep the helper for the next game`, async ({ designer, page }) => {
    const file = example(name);
    const design = readDesign(file);
    await load(designer, file);
    const { button } = designer;
    await button("Play").click();
    await page.getByRole("switch", { name: "Tell me when it is solved" }).click();
    const cells = new Fields(design.grids).list[0]!.cells;
    const answers = [...cells].flatMap((cell) => {
      const mark = design.end.get(keyOf("text", cell));
      return mark && "text" in mark ? [mark.text] : [];
    });
    const solved = page.getByText("Solved!", { exact: true });
    for (const value of answers) {
      await page.keyboard.press("Tab");
      await button(value).click();
    }
    await expect(solved).toBeVisible();
    await page.keyboard.press("Delete");
    await expect(solved).toBeHidden();
    await button("Check").click();
    await expect(page.getByText("This does not match the saved answer.")).toBeVisible();
    await button("Start").click();
    await button("Play").click();
    await button("Undo").click();
    await expect(solved).toBeVisible();
    await button("Start").click();
    await load(designer, example(name === "binary-strip" ? "four-elements" : "binary-strip"));
    await button("Play").click();
    await expect(page.getByRole("switch", { name: "Tell me when it is solved" })).toBeChecked();
    await expect(solved).toBeHidden();
  });
}
