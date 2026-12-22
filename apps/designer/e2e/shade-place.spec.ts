import { readFileSync } from "node:fs";
import { keyOf } from "../src/document/design";
import { newDesign } from "../src/document/newDesign";
import { readDesign } from "../src/document/readFile";
import { writeDesign } from "../src/document/writeFile";
import { Fields, toSheet } from "../src/geometry/fields";
import { centreOf, pointOf, sidesOf } from "../src/geometry/shape";
import { expect, test, type Designer } from "./designer";
import { dot, fill, text } from "./marks";

const load = async (designer: Designer, file: string) => {
  await designer.load(file);
  await expect(designer.message()).toContainText("Opened");
  await designer.button("Play").click();
  await designer.button("Fit").click();
};
const example = (name: string) => readFileSync(new URL(`../examples/${name}.json`, import.meta.url), "utf8");

const picture = [
  "..OOOOOO..", ".ObPPPPaO.", "ObPPPPPPaO", "OOOOOOOOOO",
  ".PaOOOObP.", "..PaOObP..", "...PabP...", "....PP....",
];

for (const by of ["keys", "panel", "clues"]) {
  test(`solve Split-colour picture choosing every tile by ${by} alone`, async ({ page, designer }, info) => {
    const file = example("split-colour-picture");
    const { button, sheet } = designer;
    await load(designer, file);
    const block = new Fields(readDesign(file).grids).get("g1.left")!;
    const picks = page.locator(".picks button");
    await expect(picks).toHaveCount(5);
    const choose = async (index: number) => {
      if (by === "keys") await page.keyboard.press(String(index));
      else if (by === "panel") await picks.nth(index).click();
      else {
        const cell = `g1.left/f:1;${[0, 0, 2, 3, 1][index]}`;
        const point = toSheet(block, centreOf(block.lattice, cell));
        await page.mouse.move(...await designer.at(point));
        await expect(sheet).toHaveClass(/picking/);
        await designer.drag([point]);
      }
      await expect(picks.nth(index)).toHaveAttribute("aria-pressed", "true");
    };
    for (const [i, tile] of [..."OPba"].entries()) {
      await choose(i + 1);
      for (const [y, row] of picture.entries()) {
        for (const run of row.matchAll(new RegExp(tile + "+", "g"))) {
          await designer.drag([[run.index + 0.5, y + 0.5], [run.index + run[0].length - 0.5, y + 0.5]]);
        }
      }
    }
    await designer.drag([[0.5, 0.5], [1.5, 0.5]], "right");
    const alone = button("Show the picture alone");
    await expect(alone).toHaveCount(0);
    await button("Check").click();
    await expect(page.getByText("Solved!", { exact: true })).toBeVisible();
    if (by === "clues") {
      await page.screenshot({ path: info.outputPath("tiles.png") });
      const before = await designer.view();
      const marks = await designer.marks();
      const crosses = sheet.locator('[data-layer="selection"] path');
      await expect(crosses).toHaveCount(2);
      await page.getByRole("switch", { name: "Lines through the pointer" }).check();
      await alone.click();
      await designer.move([2.5, 0.5]);
      await expect(sheet.locator('[data-layer="printed"] svg:visible, [data-layer="guides"] svg:visible, [data-layer="start text"] svg:visible')).toHaveCount(0);
      await expect(sheet.locator('[data-layer="end fill"] svg').first()).toBeVisible();
      await expect(crosses).toHaveCount(0);
      await page.screenshot({ path: info.outputPath("picture.png") });
      await button("Zoom out").click();
      await button("Show the whole puzzle").click();
      await expect.poll(() => designer.view()).toEqual(before);
      await expect(sheet.locator('[data-layer="start text"] svg').first()).toBeVisible();
      await expect(crosses).toHaveCount(2);
      await designer.expectMarks(marks);
    }
    // The other diagonal has the same two colours. A stray whole tile fails independently.
    for (const x of [2.5, 0.5]) {
      await choose(4);
      await designer.drag([[x, x === 2.5 ? 1.5 : 0.5]]);
      await button("Check").click();
      await expect(page.getByText("This does not match the saved answer.")).toBeVisible();
      await button("Undo").click();
      await button("Check").click();
      await expect(page.getByText("Solved!", { exact: true })).toBeVisible();
    }
    await button("Start").click();
    expect((await designer.save()).text).toBe(file);
  });
}

test("place stars, replace them with crosses and back up", async ({ designer, page }, info) => {
  await load(designer, example("one-star-per-region"));
  const { button } = designer;
  await expect(button("Place")).toHaveAttribute("aria-pressed", "true");
  await expect(button("Empty")).toHaveCount(0);
  await designer.drag([[0.5, 0.5], [4.5, 0.5]], "right");
  for (const [y, x] of [3, 0, 2, 4, 1].entries()) await designer.drag([[x + 0.5, y + 0.5]]);
  await designer.drag([[1.5, 0.5], [3.5, 0.5], [1.5, 0.5]], "right");
  await button("Check").click();
  const solved = page.getByText("Solved!", { exact: true });
  await expect(solved).toBeVisible();
  await page.screenshot({ path: info.outputPath("stars.png") });
  await designer.drag([[3.5, 0.5]]);
  await designer.drag([[4.5, 0.5]]);
  await button("Check").click();
  await expect(page.getByText("This does not match the saved answer.")).toBeVisible();
});

test("shade all three directions of the triangular picture with a zero and blank lines", async ({ designer, page }, info) => {
  const file = example("three-axis-with-zero");
  await load(designer, file);
  const field = new Fields(readDesign(file).grids).get("g1")!;
  const rows = ["....R..", "....RRR..", "..R.RRRRR..", "..NNNNNNNNN", "..NNNNNNN", "......."];
  const cells = [...field.cells];
  const colours = rows.join("");
  expect(cells).toHaveLength(colours.length);
  for (const letter of ["R", "N"]) {
    await page.keyboard.press(letter === "R" ? "1" : "2");
    for (const [i, cell] of cells.entries()) {
      if (colours[i] === letter) await designer.drag([toSheet(field, centreOf(field.lattice, cell))]);
    }
  }
  await designer.button("Check").click();
  await expect(page.getByText("Solved!", { exact: true })).toBeVisible();
  await page.screenshot({ path: info.outputPath("triangles.png") });
  await designer.button("Show the picture alone").click();
  await expect(designer.sheet.locator('[data-layer="start text"] svg:visible')).toHaveCount(0);
  await page.screenshot({ path: info.outputPath("triangle-picture.png") });
  await designer.drag([toSheet(field, centreOf(field.lattice, cells[4]!))]);
  await expect(designer.sheet.locator('[data-layer="printed"] svg').first()).toBeVisible();
  await expect(designer.button("Show the picture alone")).toHaveCount(0);
  await expect(designer.button("Show the whole puzzle")).toHaveCount(0);
  await designer.button("Check").click();
  await expect(page.getByText("This does not match the saved answer.")).toBeVisible();
});

test("the selected answer tool owns the keys and the open pictures", async ({ designer, page }, info) => {
  const design = newDesign({ kind: "square", columns: 3, rows: 1 });
  design.title = "Three ways to answer";
  design.rules = "Write 7, shade the middle cell blue and put a dot in the last cell.";
  design.end.set(keyOf("text", "g1/f:0,0"), text("7"));
  design.end.set(keyOf("fill", "g1/f:1,0"), fill("#2f6fbf"));
  design.end.set(keyOf("symbol", "g1/f:2,0"), dot);
  await load(designer, writeDesign(design));
  const { button } = designer;
  const help = page.getByRole("region", { name: "Help" });
  const title = help.getByRole("heading", { level: 2 });
  await expect(page.getByText("Help follows the selected tool.")).toBeVisible();
  await button("Show me").click();
  await expect(title).toHaveText("Write");
  await page.keyboard.press("Alt+2");
  await expect(title).toHaveText("Shade");
  await page.screenshot({ path: info.outputPath("help-shade.png") });
  await button("Place").click();
  await expect(title).toHaveText("Place");
  await page.keyboard.press("F1");
  await expect(help).toBeHidden();
  await designer.drag([[2.5, 0.5]]);
  await button("Shade").click();
  await designer.drag([[1.5, 0.5]]);
  await button("Check").click();
  await expect(page.getByText("This does not match the saved answer.")).toBeVisible();
  await page.keyboard.press("Alt+1");
  await page.keyboard.press("Tab");
  await page.keyboard.press("7");
  await button("Check").click();
  await expect(page.getByText("Solved!", { exact: true })).toBeVisible();
  await button("End").click();
  await expect(page.getByRole("region", { name: "Answer tools" })).toContainText("3 of 3 marks");
});

test("a given dot shares a side with an arrow picked from outside the grid", async ({ designer, page }) => {
  const design = newDesign({ kind: "square", columns: 3, rows: 2 });
  const field = new Fields(design.grids).list[0]!;
  const side = (column: number) => sidesOf(field.lattice, field.lattice.cell(0, column))[1]!;
  const given = keyOf("symbol", side(0));
  const arrow = { look: { shape: "arrow", ink: "#2f6fbf", size: 0.45 }, turn: 90 } as const;
  design.start.set(given, dot);
  design.start.set("symbol|g1/f:0,-1", { ...arrow, look: { ...arrow.look, size: 0.35 } });
  design.end.set(given, arrow);
  design.end.set(keyOf("symbol", side(1)), dot);
  await load(designer, writeDesign(design));
  const { button, sheet } = designer;
  await designer.drag([[0.5, -0.5]]);
  await expect(page.locator(".picks button").nth(2)).toHaveAttribute("aria-pressed", "true");
  await designer.drag([pointOf(field.lattice, side(0))]);
  const pair = sheet.locator(`[data-key="${given}"]`);
  await expect(pair).toHaveCount(2);
  const first = (await pair.first().boundingBox())!;
  const last = (await pair.last().boundingBox())!;
  expect(Math.abs(first.y + first.height / 2 - last.y - last.height / 2)).toBeGreaterThan(5);
  await designer.drag([pointOf(field.lattice, side(0))], "right");
  await page.keyboard.press("1");
  await designer.drag([pointOf(field.lattice, side(1))]);
  await button("Check").click();
  await expect(page.getByText("Solved!", { exact: true })).toBeVisible();
});

test("turn back and go up a row without leaving a hole, then undo the whole drag", async ({ designer, page }, info) => {
  const design = newDesign({ kind: "square", columns: 15, rows: 15 });
  design.title = "Fifteen by fifteen";
  design.rules = "Test a long run beside a split tile. Use the right button to mark the empty cells.";
  for (let x = 0; x < 10; x++) design.end.set(`fill|g1/f:${x},6`, fill("#319695"));
  design.end.set("fill|g1/f:11,6", { look: { paint: { split: ["#319695", "#d17927"] } }, from: 2 });
  await load(designer, writeDesign(design));
  const { button, sheet } = designer;
  for (let y = 0; y < 15; y++) await designer.drag([[0.5, y + 0.5], [14.5, y + 0.5]], "right");
  await page.keyboard.press("2");
  await designer.drag([[11.5, 6.5]]);
  // Each cross adds two strokes to one shared path.
  const crosses = async () => (await sheet.locator('[data-layer="selection"] path').first().getAttribute("d"))!.split("M").length - 1;
  expect(await crosses()).toBe(2 * (225 - 1));
  await page.keyboard.press("1");
  await designer.drag([[0.5, 6.5], [11.5, 6.5], [10.5, 6.5], [10.5, 5.5]]);
  await designer.expectMarks([...Array.from({ length: 12 }, (_, x) => `fill|g1/f:${x},6`), "fill|g1/f:10,5"]);
  expect(await crosses()).toBe(2 * (225 - 13));
  await page.screenshot({ path: info.outputPath("turn.png") });
  await button("Undo").click();
  await designer.expectMarks(["fill|g1/f:11,6"]);
  expect(await crosses()).toBe(2 * (225 - 1));
  await button("Redo").click();
  await expect.poll(crosses).toBe(2 * (225 - 13));
  await button("Undo").click();
  await designer.drag([[0.5, 6.5], [9.5, 6.5], [7.5, 6.5]]);
  await button("Check").click();
  await expect(page.getByText("Solved!", { exact: true })).toBeVisible();
  await page.screenshot({ path: info.outputPath("shaded.png") });
  await button("Undo").click();
  await expect(sheet.locator("[data-key]")).toHaveCount(1);
  await button("Redo").click();
  await page.keyboard.press("0");
  await designer.drag([[9.5, 6.5], [10.5, 6.5]]);
  await button("Check").click();
  await expect(page.getByText("This does not match the saved answer.")).toBeVisible();
});
