import type { Point } from "../src/geometry/names";
import { expect, test, type Designer } from "./designer";

/** A grid of 4 × 4 squares with Symbol chosen by its key. Sheet points are in cells, from the upper left corner of the grid. */
const start = async (designer: Designer) => {
  await designer.create("Squares", { Columns: 4, Rows: 4 });
  await designer.page.keyboard.press("s");
  await expect(designer.tool("Symbol")).toHaveAttribute("aria-pressed", "true");
};

test("a click places a symbol on a side, a second click erases it, and Ctrl keeps a second one beside it", async ({ designer, page }) => {
  await start(designer);
  const side = "symbol|g1/e:1,1,W";
  await designer.drag([[1, 1.5]]);
  await designer.expectMarks([side]);
  await designer.drag([[1, 1.5]]);
  await designer.expectMarks([]);
  await designer.drag([[1, 1.5]]);
  // Without Ctrl the same dot again would erase it.
  await page.keyboard.down("Control");
  await designer.drag([[1, 1.5]]);
  await page.keyboard.up("Control");
  await designer.expectMarks([side, `${side}~1`]);
  await designer.drag([[1, 1.5]], "right");
  await designer.expectMarks([side]);
});

test("the panel picks a shape and where it lands, a drag stamps every cell it passes, and R turns the next symbol", async ({ designer, page }) => {
  await start(designer);
  await page.getByRole("searchbox", { name: "Search shapes" }).fill("st");
  await page.getByRole("button", { name: "star", exact: true }).click();
  await page.getByRole("radio", { name: "Cell" }).check();
  await designer.drag([[0.5, 0.5], [1.5, 0.5], [2.5, 0.5]]);
  await designer.expectMarks(["symbol|g1/f:0,0", "symbol|g1/f:1,0", "symbol|g1/f:2,0"]);
  await designer.sheet.hover();
  await page.keyboard.press("r");
  await expect(designer.message()).toContainText("45°");
  await designer.drag([[1.5, 2.5]]);
  const { text } = await designer.save();
  const file = JSON.parse(text) as { start: Record<string, { turn?: number }> };
  expect(file.start["symbol|g1/f:1,2"]?.turn).toBe(45);
  expect(file.start["symbol|g1/f:0,0"]?.turn).toBeUndefined();
});

test("the keyboard places a symbol where the arrows go, and Alt places one off the grid", async ({ designer, page }) => {
  await start(designer);
  await designer.sheet.focus();
  await page.keyboard.press("ArrowRight");
  await expect(designer.where()).toContainText("row 1");
  await page.keyboard.press("Enter");
  await expect.poll(async () => (await designer.marks()).length).toBe(1);
  await page.keyboard.down("Alt");
  await designer.drag([[2, 5]]);
  await page.keyboard.up("Alt");
  await expect.poll(async () => (await designer.marks()).filter((key) => /^symbol\|#\d+$/.test(key))).toHaveLength(1);
});

/** How close the printed lines come to a point of the sheet, in cells. */
const nearestLine = (designer: Designer, [x, y]: Point): Promise<number> =>
  designer.sheet.locator('[data-layer="printed"] path').evaluateAll((paths, [px, py]) => {
    let nearest = Infinity;
    for (const path of paths) {
      for (const run of (path.getAttribute("d") ?? "").replace(/Z/g, "").split("M").slice(1)) {
        const points = run.split("L").map((pair) => pair.trim().split(/[ ,]+/).map(Number) as [number, number]);
        for (let i = 1; i < points.length; i++) {
          const [[ax, ay], [bx, by]] = [points[i - 1]!, points[i]!];
          const along = Math.max(0, Math.min(1, ((px! - ax) * (bx - ax) + (py! - ay) * (by - ay)) / ((bx - ax) ** 2 + (by - ay) ** 2 || 1)));
          nearest = Math.min(nearest, Math.hypot(ax + along * (bx - ax) - px!, ay + along * (by - ay) - py!));
        }
      }
    }
    return nearest / 56;
  }, [x * 56, y * 56]);

test("a symbol on a corner opens the printed lines that meet there, and Undo closes them again", async ({ designer, page }) => {
  await designer.create("Squares", { Columns: 4, Rows: 4 });
  await page.keyboard.press("g");
  await page.getByRole("complementary", { name: "Settings" }).getByRole("button", { name: "Ruled" }).click();
  await page.keyboard.press("s");
  await page.getByRole("radio", { name: "Corner" }).check();
  expect(await nearestLine(designer, [2, 2])).toBeCloseTo(0);
  await designer.drag([[2, 2]]);
  await designer.expectMarks(["symbol|g1/v:2,2"]);
  // The dot is 0.3 of a cell across, and the lines stop 0.05 short of it.
  await expect.poll(() => nearestLine(designer, [2, 2])).toBeCloseTo(0.2);
  await page.keyboard.press("Control+z");
  await expect.poll(() => nearestLine(designer, [2, 2])).toBeCloseTo(0);
});
