import { readFileSync } from "node:fs";
import { readDesign } from "../src/document/readFile";
import { Fields, toSheet } from "../src/geometry/fields";
import { centreOf } from "../src/geometry/shape";
import { expect, test, type Designer } from "./designer";

async function open(designer: Designer, name: string) {
  const file = readFileSync(new URL(`../examples/${name}.json`, import.meta.url), "utf8");
  const design = readDesign(file);
  await designer.page.goto("./?play");
  await designer.chooseFile(file);
  await designer.button("Fit").click();
  // The number and its coloured backing both carry the key of the same printed clue.
  await expect.poll(async () => new Set(await designer.marks())).toEqual(new Set(design.start.keys()));
  const fields = new Fields(design.grids);
  return (x: number, y: number, grid = "g1") => {
    const field = fields.get(grid)!;
    return toSheet(field, centreOf(field.lattice, field.lattice.cell(y, x)));
  };
}

test("Fireflies opens with its own tools and pictures and needs the last light", async ({ designer, page }, info) => {
  const { button } = designer;
  const cell = await open(designer, "fireflies");
  await expect(button("Firefly")).toHaveAttribute("aria-pressed", "true");
  await expect(page.locator("#playing-where")).toBeEmpty();
  await expect(button("★")).toBeDisabled();
  await expect(button("★")).toHaveAttribute("aria-keyshortcuts", "1");
  await page.screenshot({ path: info.outputPath("fireflies.png") });
  const view = await designer.view();
  await button("Show me").click();
  const help = page.getByRole("region", { name: "Help" });
  await expect(help).toContainText("★");
  await expect(help.locator("svg.frame").first()).toBeVisible();
  await page.screenshot({ path: info.outputPath("firefly-help.png") });
  await button("Close").click();
  // The sheet recentres on the next resize after Help gives the space back.
  await expect.poll(() => designer.view()).toEqual(view);
  await designer.drag([cell(0, 0)]);
  await page.keyboard.press("Shift+Digit1");
  await expect(designer.sheet.locator('[data-note="corner"]')).toHaveText("★");
  await button("Start again").click();
  await expect(page.locator("#playing-where")).toBeEmpty();
  for (const [x, y] of [[2, 1], [0, 2], [3, 3]] as const) {
    await designer.drag([cell(x, y)]);
    if (y === 2) await button("★").click();
    else await page.keyboard.press("1");
  }
  await button("Shade").click();
  await designer.drag([cell(0, 0)]);
  await designer.drag([cell(2, 0)]);
  await designer.drag([cell(1, 1)]);
  await designer.drag([cell(1, 2), cell(3, 2)]);
  await designer.drag([cell(0, 3)]);
  await button("Check").click();
  await expect(page.locator(".result")).toContainText("It may be unfinished.");
  await designer.drag([cell(2, 3)]);
  await button("Check").click();
  await expect(page.getByText("Solved!", { exact: true })).toBeVisible();
});

test("Shaded Latin board checks writing and shading separately, even in one cell", async ({ designer, page }, info) => {
  const { button, sheet } = designer;
  const cell = await open(designer, "shaded-latin-board");
  const errors = sheet.locator("[data-mistake]");
  await page.getByRole("switch", { name: "Show mistakes at once" }).check();
  // Only the blanks, in reading order. Leave the first digit in the second row wrong.
  for (const digit of "13232413241") {
    await page.keyboard.press("Tab");
    await page.keyboard.press(digit);
  }
  await button("Shade").click();
  await designer.drag([cell(2, 0), cell(3, 0)]);
  await designer.drag([cell(3, 1)]);
  await designer.drag([cell(0, 2), cell(1, 2)]);
  await designer.drag([cell(1, 3), cell(2, 3)]);
  await designer.drag([cell(0, 1)]);
  await button("Check").click();
  await expect(page.locator(".result")).toContainText("It may be unfinished.");
  await expect(errors).toHaveAttribute("data-mistake", "Write");
  await page.screenshot({ path: info.outputPath("wrong-digit.png") });
  await button("Write").click();
  await designer.drag([cell(0, 1)]);
  await button("4").click();
  await expect(errors).toHaveCount(0);
  await button("Shade").click();
  await designer.drag([cell(0, 1)]);
  await button("Check").click();
  await expect(page.locator(".result")).toContainText("It may be unfinished.");
  await expect(errors).toHaveCount(0);
  await button("Undo").click();
  await button("Check").click();
  await expect(page.getByText("Solved!", { exact: true })).toBeVisible();
  await page.screenshot({ path: info.outputPath("latin.png") });
});

test("Up and away, with keys, clue picking and one undo over a tile and a cross", async ({ designer, page }, info) => {
  test.slow(); // Play every run of the 15 × 15 picture with the pointer.
  const { button, sheet } = designer;
  const cell = await open(designer, "up-and-away");
  const clue = (slot: number) => cell(slot, 7, "g1.left");
  const crosses = sheet.locator('[data-layer="selection"] path');
  const before = [...await designer.marks(), "fill|g1/f:13,7"];
  await designer.drag([cell(14, 7)], "right");
  await designer.drag([clue(0)]);
  await designer.drag([cell(13, 7)]);
  await designer.expectMarks(before);
  await page.keyboard.press("2");
  await designer.drag([cell(2, 7), cell(14, 7), cell(12, 7)]);
  await expect(crosses).toHaveCount(0);
  await button("Undo").click();
  await designer.expectMarks(before);
  await expect(crosses).toHaveCount(2);
  await designer.drag([cell(2, 7), cell(12, 7)]);
  await designer.drag([clue(2)]);
  await designer.drag([cell(1, 7)]);
  for (const slot of [0, 1, 2]) await designer.drag([clue(slot)], "right");
  await expect(sheet.locator("[data-finished]")).toHaveCount(1);
  await page.screenshot({ path: info.outputPath("picture-run.png") });

  const picture = [
    ".....RRRRR.....", "...RRbYYYaRR...", "..RRbYYYYYaRR..", ".RRbYYYYYYYaRR.", ".RbYYYYYYYYYaR.",
    "RbYYYYYYYYYYYaR", "TTTTTTTTTTTTTTT", ".bYYYYYYYYYYYa.", "..RRYYYYYYYRR..", "...RRYYYYYRR...",
    "....RRYYYRR....", ".....TTTTT.....", ".....T...T.....", ".....YYYYY.....", "......RRR......",
  ];
  for (const [index, tile] of [..."RYTab"].entries()) {
    await page.keyboard.press(String(index + 1));
    for (const [y, row] of picture.entries()) {
      if (y === 7) continue;
      for (const run of row.matchAll(new RegExp(tile + "+", "g"))) {
        await designer.drag([cell(run.index, y), cell(run.index + run[0].length - 1, y)]);
      }
    }
  }
  await button("Check").click();
  await expect(page.getByText("Solved!", { exact: true })).toBeVisible();
  await button("Show the picture alone").click();
  await page.screenshot({ path: info.outputPath("balloon.png") });
});
