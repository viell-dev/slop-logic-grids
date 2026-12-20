/**
 * Measures how long the browser's main thread works for one pointer move and for one step of zoom: the handler, and the
 * style, layout and paint of the next frame, without the wait for that frame. Run it with `npm run speed`.
 */
import { type CDPSession, type Page } from "@playwright/test";
import { writeDesign } from "../src/document/writeFile";
import { expect, test } from "../e2e/designer";
import { denseDesign, solved } from "./dense";

test.use({ viewport: { width: 1600, height: 1000 } });
test.describe.configure({ timeout: 180_000 });

/** Milliseconds the main thread has worked so far. */
async function worked(session: CDPSession): Promise<number> {
  const { metrics } = await session.send("Performance.getMetrics");
  return metrics.find((metric) => metric.name === "TaskDuration")!.value * 1000;
}
/** Two frames: the one that shows the change, and the one after it has been painted. */
const frames = (page: Page) => page.evaluate(() => new Promise<void>((done) => requestAnimationFrame(() => requestAnimationFrame(() => done()))));

async function cost(page: Page, session: CDPSession, act: (i: number) => Promise<void>, count: number): Promise<number[]> {
  const times: number[] = [];
  for (let i = 0; i < count; i++) {
    await frames(page);
    const before = await worked(session);
    await act(i);
    await frames(page);
    times.push(await worked(session) - before);
  }
  return times.sort((a, b) => a - b);
}
const part = (times: readonly number[], share: number) => times[Math.min(times.length - 1, Math.floor(times.length * share))]!;

for (const side of [50, 100]) {
  test(`${side} × ${side}`, async ({ designer, page }) => {
    const session = await page.context().newCDPSession(page);
    await session.send("Performance.enable");
    await designer.load(writeDesign(denseDesign(side)));
    await expect(designer.message()).toContainText("Opened");
    await page.keyboard.press("Control+0");
    await expect.poll(() => designer.marks().then((marks) => marks.length)).toBeGreaterThanOrEqual(side * side);

    const report = (what: string, times: readonly number[], limits: { median?: number; high?: number; most?: number }) => {
      const [median, high, most] = [part(times, 0.5), part(times, 0.95), times.at(-1)!];
      console.log(`${side} × ${side}  ${what.padEnd(12)} median ${median.toFixed(1)} ms, 95th percentile ${high.toFixed(1)} ms, longest ${most.toFixed(1)} ms`);
      if (limits.median) expect.soft(median, `${what}, median`).toBeLessThan(limits.median);
      if (limits.high) expect.soft(high, `${what}, 95th percentile`).toBeLessThan(limits.high);
      if (limits.most) expect.soft(most, `${what}, longest`).toBeLessThan(limits.most);
    };
    /**
     * A measurement of few steps can fall whole into a moment in which the computer is busy with something else. It is
     * taken up to three times, until it is within its limits, and the quickest counts. What is slow by itself is slow
     * every time.
     */
    const reportQuickest = async (what: string, measure: () => Promise<number[]>, limits: Parameters<typeof report>[2]) => {
      const { median = Infinity, high = Infinity, most = Infinity } = limits;
      let quickest: number[] | undefined;
      for (let i = 0; i < 3; i++) {
        const times = await measure();
        const within = part(times, 0.5) < median && part(times, 0.95) < high && times.at(-1)! < most;
        if (within || !quickest || part(times, 0.5) < part(quickest, 0.5)) quickest = times;
        if (within) break;
      }
      report(what, quickest!, limits);
    };
    // On the larger grid nothing may take longer than a tenth of a second. On the smaller one the plan is stricter.
    const limits = (median: number) => (side === 50 ? { median, high: 2 * median } : { most: 100 });

    // The sheet is drawn sharp again a moment after the zoom of Ctrl+0, which is not part of doing nothing.
    await page.waitForTimeout(400);
    report("nothing", await cost(page, session, async () => {}, 20), { median: 8, high: 16 });

    const way = Array.from({ length: 100 }, (_, i): [number, number] => [(i % 50) + 0.5, 10.5 + Math.floor(i / 50)]);
    await page.keyboard.press("f");
    const places = await Promise.all(way.map((point) => designer.at(point)));
    await page.mouse.move(...places[0]!);
    await page.mouse.down();
    report("paint", await cost(page, session, (i) => page.mouse.move(...places[i]!), 100), limits(8));
    report("back up", await cost(page, session, (i) => page.mouse.move(...places[99 - i]!), 100), limits(8));
    await page.mouse.move(...places[99]!);
    await page.mouse.up();

    report("hover", await cost(page, session, (i) => page.mouse.move(places[i]![0], places[i]![1] + 90), 50), limits(8));
    await page.keyboard.down("Control");
    report("zoom", await cost(page, session, (i) => page.mouse.wheel(0, i % 40 < 20 ? -60 : 60), 80), limits(16));
    await page.keyboard.up("Control");
    await page.waitForTimeout(400);
    await reportQuickest("undo", () => cost(page, session, (i) => page.keyboard.press(i % 2 ? "Control+y" : "Control+z"), 10), limits(16));

    // Select outlines what lies under the pointer, and takes a mark along from cell to cell.
    await page.keyboard.press("v");
    const row = await Promise.all(Array.from({ length: 40 }, (_, i) => designer.at([i + 0.5, 10.5])));
    report("select", await cost(page, session, (i) => page.mouse.move(...row[i]!), 40), limits(8));
    await page.mouse.down();
    report("move a mark", await cost(page, session, (i) => page.mouse.move(...row[38 - i]!), 30), limits(8));
    await page.mouse.up();
    // The Eraser looks at everything that it runs over, however long the way from one move to the next is.
    await page.keyboard.press("e");
    const below = await Promise.all(Array.from({ length: 40 }, (_, i) => designer.at([i + 0.5, 13.4])));
    await page.mouse.move(...below[0]!);
    await page.mouse.down();
    report("erase", await cost(page, session, (i) => page.mouse.move(...below[i]!), 40), limits(8));
    await page.mouse.up();
    await page.keyboard.press("v");
    // An outline goes round every mark. It is put away while the view moves and comes back, as wide on the screen as before.
    await page.keyboard.press("Control+a");
    await page.keyboard.down("Control");
    await reportQuickest("zoom on all", () => cost(page, session, (i) => page.mouse.wheel(0, i % 4 < 2 ? -60 : 60), 8), limits(16));
    await page.keyboard.up("Control");
    await page.waitForTimeout(1500);

    // A grip of Grid is so many pixels above the middle of the grid. Each step adds or takes away lines, or slots, after
    // which the grid itself is worked out again, so that a step may take longer than a move that draws.
    await page.keyboard.press("g");
    await designer.button("Fit").click();
    await page.waitForTimeout(400);
    const { zoom } = await designer.view();
    const [x, top] = await designer.at([side / 2, 0]);
    const pull = async (what: string, above: number, way: 1 | -1) => {
      await page.mouse.move(x, top - above);
      await page.mouse.down();
      const step = (i: number) => way * 56 * zoom * (i < 5 ? i + 1 : 9 - i);
      await reportQuickest(what, () => cost(page, session, (i) => page.mouse.move(x, top - above + step(i)), 10), { median: side === 50 ? 75 : 200 });
      await page.mouse.up();
    };
    await pull("push a side", 11, 1);
    await pull("pull clues", 47, -1);

    // The name of the grid takes it along. Each step is half a cell, so that every one of them moves it.
    const name = (await designer.sheet.locator("[data-layer=overlay] text", { hasText: "grid" }).boundingBox())!;
    const [left, middle] = [name.x + name.width / 2, name.y + name.height / 2];
    await page.mouse.move(left, middle);
    await page.mouse.down();
    await reportQuickest("move a grid", () => cost(page, session, (i) => page.mouse.move(left + 28 * zoom * (i + 1), middle), 20), { median: side === 50 ? 75 : 100 });
    await page.mouse.up();

    // End shows all of Start beneath it, which stays as it is drawn when End comes or goes. What is painted there is held against Start.
    await page.keyboard.press("f");
    await reportQuickest("switch", () => cost(page, session, () => page.keyboard.press("x"), 6), limits(50));
    await page.keyboard.press("x");
    await expect(designer.button("End")).toHaveAttribute("aria-pressed", "true");
    const over = await Promise.all(way.map((point) => designer.at(point)));
    await page.mouse.move(...over[0]!);
    await page.mouse.down();
    report("paint in End", await cost(page, session, (i) => page.mouse.move(...over[i]!), 100), limits(8));
    await page.mouse.up();

    // What End adds is counted after every step, here of a solution that has something in every cell.
    await designer.load(writeDesign(solved(denseDesign(side))));
    await expect(designer.message()).toContainText("Opened");
    await page.keyboard.press("Control+0");
    await page.keyboard.press("x");
    await expect(page.getByRole("region", { name: "What End adds" })).toContainText("marks");
    await reportQuickest("a step in a full End", () => cost(page, session, (i) => page.mouse.click(...over[i]!), 10), limits(50));

    // The page for export is one large drawing, which moves without being painted anew. That took the main thread 60 ms a move at 100 × 100.
    await page.keyboard.press("Control+e");
    await page.keyboard.press("Control+0");
    await page.waitForTimeout(1000);
    const [middleX, middleY] = [700, 500];
    await page.mouse.move(middleX, middleY);
    await page.mouse.down();
    await reportQuickest("drag the page", () => cost(page, session, (i) => page.mouse.move(middleX + i * 8, middleY + i * 5), 30), side === 50 ? limits(8) : { median: 30, most: 100 });
    await page.mouse.up();
  });
}
