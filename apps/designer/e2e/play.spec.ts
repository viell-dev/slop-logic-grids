import { readFileSync } from "node:fs";
import { keyOf } from "../src/document/design";
import { newDesign } from "../src/document/newDesign";
import { readDesign } from "../src/document/readFile";
import { writeDesign } from "../src/document/writeFile";
import { Fields } from "../src/geometry/fields";
import { expect, test, type Designer } from "./designer";
import { fill, start, text } from "./marks";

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
        if (i) await page.keyboard.press("Tab");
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
  await page.keyboard.press("0");
  await expect(page.getByText("This does not match the saved answer.")).toBeHidden();
  await expect(designer.sheet.locator('[data-key="text|g1/f:1,0"]')).toHaveText("7");
  await button("Check").click();
  const solved = page.getByText("Solved!", { exact: true });
  await expect(solved).toBeVisible();
  await page.keyboard.press("0");
  await designer.expectMarks(["text|g1/f:1,0"]);
  await page.getByRole("switch").click();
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

test("incomplete coverage leads back to the marks that cannot be answered", async ({ designer, page }) => {
  const { button } = designer;
  await button("Play").click();
  await button("Check").click();
  await expect(page.getByText("There is nothing to check.")).toBeVisible();
  await button("Start").click();
  const design = newDesign({ kind: "square", columns: 3, rows: 1 });
  design.end.set("text|g1/f:0,0", text("11"));
  design.end.set("fill|g1/f:0,0", fill("#112233"));
  await load(designer, writeDesign(design));
  await button("Play").click();
  await expect(page.getByRole("switch")).toHaveCount(0);
  await page.keyboard.type("11");
  await expect(designer.sheet.locator('[data-key="text|g1/f:0,0"]')).toHaveText("11");
  await page.keyboard.press("Backspace");
  await expect(designer.sheet.locator('[data-key="text|g1/f:0,0"]')).toHaveText("1");
  await button("Check").click();
  await button("See answer tools in End").click();
  const panel = page.getByRole("region", { name: "Answer tools" });
  await expect(panel).toContainText("1 of 2 marks");
  await panel.getByRole("button", { name: /fill marks/ }).click();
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
  await designer.button("Close").click();
  await designer.button("Write").click();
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
    await page.getByRole("switch").click();
    const cells = new Fields(design.grids).list[0]!.cells;
    const answers = [...cells].flatMap((cell) => {
      const mark = design.end.get(keyOf("text", cell));
      return mark && "text" in mark ? [mark.text] : [];
    });
    const solved = page.getByText("Solved!", { exact: true });
    for (const [i, value] of answers.entries()) {
      if (i) await page.keyboard.press("Tab");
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
    await expect(page.getByRole("switch")).toBeChecked();
    await expect(solved).toBeHidden();
  });
}
