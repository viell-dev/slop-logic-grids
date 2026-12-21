import { newDesign } from "../src/document/newDesign";
import { readDesign } from "../src/document/readFile";
import { writeDesign } from "../src/document/writeFile";
import { expect, test } from "./designer";
import { fill, text } from "./marks";

test("outline the given numbers and blocked cells without editing Start, then count across the gaps", async ({ designer, page }, info) => {
  const { button } = designer;
  const design = newDesign({ kind: "square", columns: 4, rows: 3 }, { dots: false, lines: "solid", frame: "thin" });
  design.title = "Count across";
  design.rules = "Count up by one from left to right in each row. Skip the dark squares.";
  const moves: [number, number, number][] = [];
  for (let y = 0; y < 3; y++) {
    design.start.set("text|g1/f:0," + y, text(String(1 + y)));
    let digit = y + 1;
    for (let x = 1; x < 4; x++) {
      const cell = "g1/f:" + x + "," + y;
      if (x + y === 3) design.start.set("fill|" + cell, fill("#1a2030"));
      else {
        moves.push([x, y, ++digit]);
        design.end.set("text|" + cell, text(String(digit)));
      }
    }
  }
  await designer.load(writeDesign(design));
  await expect(designer.message()).toContainText("Opened");
  await button("End").click();
  await button("Fit").click();
  const panel = page.getByRole("region", { name: "Answer tools" });
  await panel.getByLabel("Marks in Start for Write").click();
  const given = panel.getByRole("button", { name: "3 given" });
  const blocked = panel.getByRole("button", { name: "3 left out" });
  const outline = designer.sheet.locator('[data-layer="selection"] > g');
  await given.click();
  await expect(given).toHaveAttribute("aria-pressed", "true");
  await expect(outline).toHaveCount(1);
  await blocked.click();
  await expect(given).toHaveAttribute("aria-pressed", "false");
  await expect(blocked).toHaveAttribute("aria-pressed", "true");
  const cells = panel.getByRole("combobox", { name: /^Cells with / });
  await cells.selectOption("open");
  await expect(outline).toHaveCount(0);
  await expect(panel.getByRole("button", { name: "3 open" })).toBeVisible();
  await button("Undo").click();
  await expect(cells).toHaveValue("auto");
  await cells.selectOption("skip");
  await blocked.click();
  await blocked.scrollIntoViewIfNeeded();
  await page.screenshot({ path: info.outputPath("count.png") });
  await blocked.click();
  await expect(outline).toHaveCount(0);
  const saved = readDesign((await designer.save()).text);
  expect(saved.start).toEqual(design.start);
  expect(saved.play?.answers?.Write?.locks).toEqual([{ role: "skip", look: { paint: "#1a2030" } }]);
  await button("Play").click();
  for (const x of [0, 3]) {
    await designer.drag([[x + 0.5, 0.5]]);
    await page.keyboard.press("9");
    await expect(button("Undo")).toBeDisabled();
  }
  for (const [x, y, value] of moves) {
    await designer.drag([[x + 0.5, y + 0.5]]);
    await page.keyboard.press(String(value));
  }
  await button("Check").click();
  await expect(page.getByText("Solved!", { exact: true })).toBeVisible();
  await page.screenshot({ path: info.outputPath("solved.png") });
});

test("let the solver paint over a colour that was automatically a given", async ({ designer, page }, info) => {
  const { button } = designer;
  const design = newDesign({ kind: "square", columns: 3, rows: 2 }, { dots: false, lines: "solid", frame: "thin" });
  design.title = "Move the colour";
  design.rules = "Paint the two red squares blue. Paint the square between them red. Leave the bottom row empty.";
  for (const x of [0, 2]) {
    design.start.set("fill|g1/f:" + x + ",0", fill("#c8452f"));
    design.end.set("fill|g1/f:" + x + ",0", fill("#2f6fbf"));
  }
  design.end.set("fill|g1/f:1,0", fill("#c8452f"));
  await designer.load(writeDesign(design));
  await expect(designer.message()).toContainText("Opened");
  await button("End").click();
  await button("Fit").click();
  const panel = page.getByRole("region", { name: "Answer tools" });
  await expect(panel).toContainText("2 A different answer is locked in Start");
  await panel.getByLabel("Marks in Start for Shade").click();
  const marks = panel.getByRole("combobox", { name: /^Marks with / });
  await marks.selectOption("scenery");
  await expect(panel).toContainText("3 of 3 marks");
  await panel.getByRole("button", { name: "2 as scenery" }).click();
  await page.screenshot({ path: info.outputPath("scenery.png") });
  await button("Undo").click();
  await expect(panel).toContainText("1 of 3 marks");
  await button("Redo").click();
  await expect(marks).toHaveValue("scenery");
  await button("Play").click();
  await button("Fit").click();
  await button("blue").click();
  for (const x of [0.5, 2.5]) await designer.drag([[x, 0.5]]);
  await button("red").click();
  await designer.drag([[1.5, 0.5]]);
  await button("Check").click();
  await expect(page.getByText("Solved!", { exact: true })).toBeVisible();
  await button("End").click();
  await marks.selectOption("auto");
  expect(readDesign((await designer.save()).text).play).toBeUndefined();
});
