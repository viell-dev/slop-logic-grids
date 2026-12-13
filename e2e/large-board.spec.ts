import { expect, test, type CDPSession, type Locator, type Page, type TestInfo } from "@playwright/test";
import { cell, openPuzzleData, setMode, side } from "./helpers";

// Boards larger than 8 cells a side work on a canvas: fitted to the room the shell leaves, zoomed in
// steps up to the largest cell, and scrolled by pointer, touch and keyboard. Marks and hit testing
// stay exact at every zoom, the clue margins and far corner stay reachable, and the page itself
// never overflows or scales. Smaller boards keep the shell's sizing.

const lines = <T>(count: number, make: (index: number) => T): T[] => Array.from({ length: count }, (_, index) => make(index));

function board14(width: number, height: number, fields: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    version: 14,
    title: "Large board",
    width,
    height,
    answerMode: "colors",
    holes: [],
    colors: [],
    edges: [],
    relations: [],
    areas: [],
    differences: [],
    shapes: [],
    counts: [],
    chains: [],
    tileRuns: null,
    rules: { alternate: false, regionSize: null, regionShape: null, runs: null },
    ...fields,
  };
}

/** Runs of every width a 25-cell line allows: one 25, thirteen 1s, and two-digit pairs. */
const longLine = (index: number): number[] =>
  index % 3 === 0 ? [12, 12] : index % 3 === 1 ? lines(13, () => 1) : [25];
const pictureBoard = board14(25, 25, {
  rules: { alternate: false, regionSize: null, regionShape: null, runs: { ink: "blue", rows: lines(25, longLine), columns: lines(25, (index) => longLine(index + 1)) } },
});

/** The frame from the acceptance example: full top and bottom rows and outside columns. */
const frameBoard = board14(20, 15, {
  rules: {
    alternate: false,
    regionSize: null,
    regionShape: null,
    runs: {
      ink: "blue",
      rows: lines(15, (row) => (row === 0 || row === 14 ? [20] : [1, 1])),
      columns: lines(20, (column) => (column === 0 || column === 19 ? [15] : [1, 1])),
    },
  },
});

/** A region board with a hole on row 11, a two-digit area at Y25 and a fixed side at the far corner. */
const regionBoard = board14(25, 25, {
  answerMode: "borders",
  holes: [10 * 25 + 2],
  edges: [[623, 624, "border"]],
  areas: [[624, 12]],
});

/** Tile clues as long as a line allows, so the margins are as wide as they get. */
const tileBoard = board14(25, 25, {
  tileRuns: {
    background: "#161820",
    inks: [
      { id: 1, color: "#ffffff" },
      { id: 2, color: "#187ea8" },
    ],
    tiles: [
      { id: "A", kind: "solid", ink: 1 },
      { id: "B", kind: "solid", ink: 2 },
    ],
    fixed: [],
    rows: lines(25, (row) => (row % 2 === 0 ? lines(13, (run) => [1, run % 2 === 0 ? "A" : "B"]) : [[25, "B"]])),
    columns: lines(25, (column) => (column % 2 === 0 ? [[12, "A"], [12, "B"]] : [[25, "A"]])),
  },
});

/** Two-digit row and column counts whose labels sit beyond the far corner. */
const countBoard = board14(25, 25, {
  counts: [
    { color: "blue", count: 13, target: { kind: "row", index: 24 }, display: "end" },
    { color: "yellow", count: 12, target: { kind: "column", index: 24 }, display: "end" },
  ],
});

const viewport = (page: Page): Locator => page.getByTestId("board-viewport");
const zoomStrip = (page: Page): Locator => page.getByTestId("board-zoom");

async function open(page: Page, puzzle: unknown, mode: "Design" | "Play", size: [number, number]): Promise<void> {
  await page.setViewportSize({ width: size[0], height: size[1] });
  await page.goto("./");
  await openPuzzleData(page, puzzle);
  await page.getByTestId("notice-info").getByRole("button", { name: "Dismiss" }).click();
  await setMode(page, mode);
  await expect(page.getByTestId("board-canvas")).toBeVisible();
}

interface Box {
  x: number;
  y: number;
  width: number;
  height: number;
}

interface CanvasMeasure {
  port: Box;
  client: { width: number; height: number };
  scroll: { width: number; height: number; left: number; top: number };
  board: Box;
  pageOverflow: boolean;
}

async function measure(page: Page): Promise<CanvasMeasure> {
  return viewport(page).evaluate((port) => {
    const box = (element: Element): Box => {
      const { x, y, width, height } = element.getBoundingClientRect();
      return { x, y, width, height };
    };
    return {
      port: box(port),
      client: { width: port.clientWidth, height: port.clientHeight },
      scroll: { width: port.scrollWidth, height: port.scrollHeight, left: port.scrollLeft, top: port.scrollTop },
      board: box(port.querySelector("svg.board")!),
      pageOverflow: document.documentElement.scrollWidth > window.innerWidth,
    };
  });
}

async function zoomLevel(page: Page): Promise<number> {
  return Number(await zoomStrip(page).getAttribute("data-zoom"));
}

async function zoomInFully(page: Page): Promise<void> {
  const zoomIn = page.getByTestId("zoom-in");
  for (let step = 0; step < 12 && (await zoomIn.getAttribute("aria-disabled")) !== "true"; step += 1) await zoomIn.click();
  await expect(zoomIn).toHaveAttribute("aria-disabled", "true");
}

async function box(locator: Locator): Promise<Box> {
  const found = await locator.boundingBox();
  expect(found).not.toBeNull();
  return found!;
}

const inside = (inner: Box, outer: Box, slack = 1): boolean =>
  inner.x >= outer.x - slack &&
  inner.y >= outer.y - slack &&
  inner.x + inner.width <= outer.x + outer.width + slack &&
  inner.y + inner.height <= outer.y + outer.height + slack;

const overlaps = (a: Box, b: Box): boolean =>
  a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;

async function shot(page: Page, testInfo: TestInfo, name: string): Promise<void> {
  const body = await page.screenshot({ path: testInfo.outputPath(`${name}.png`) });
  await testInfo.attach(name, { body, contentType: "image/png" });
}

/** Sends one multi-finger touch event through the browser's input pipeline. */
async function touches(cdp: CDPSession, type: "touchStart" | "touchMove" | "touchEnd", points: { x: number; y: number }[]): Promise<void> {
  await cdp.send("Input.dispatchTouchEvent", { type, touchPoints: points.map(({ x, y }, id) => ({ x, y, id })) });
}

/** Drags the given fingers together by a distance, in small steps as a hand would. */
async function drag(cdp: CDPSession, from: { x: number; y: number }[], by: { x: number; y: number }, spread = 0): Promise<void> {
  await touches(cdp, "touchStart", from);
  const steps = 8;
  for (let step = 1; step <= steps; step += 1) {
    const share = step / steps;
    const center = from.reduce((sum, point) => sum + point.x, 0) / from.length;
    await touches(
      cdp,
      "touchMove",
      from.map((point) => ({
        x: point.x + by.x * share + Math.sign(point.x - center) * spread * share,
        y: point.y + by.y * share,
      })),
    );
  }
  await touches(cdp, "touchEnd", []);
}

/** The middle of the canvas, scrolled onto the screen first so a finger can reach it. */
async function middle(page: Page): Promise<{ x: number; y: number }> {
  await viewport(page).evaluate((port) => port.scrollIntoView({ block: "end" }));
  const { port } = await measure(page);
  const bottom = Math.min(port.y + port.height, page.viewportSize()!.height);
  const top = Math.max(port.y, 0);
  return { x: port.x + port.width / 2, y: (top + bottom) / 2 };
}

const inkCount = (page: Page): Promise<number> => page.locator("#board svg.board .board__cell--ink").count();

test.describe("on a desktop", () => {
  test.skip(({ isMobile }) => isMobile, "Desktop layouts only");

  test("a 25 × 25 board fits beside its strip, zooms in steps to the largest cell, and fits again", async ({ page }, testInfo) => {
    await open(page, pictureBoard, "Play", [1920, 1080]);
    const fitted = await measure(page);
    expect(fitted.pageOverflow).toBe(false);
    // The whole board is in view, below the bottom of the screen nothing is cut off.
    expect(fitted.scroll.width).toBeLessThanOrEqual(fitted.client.width + 1);
    expect(fitted.scroll.height).toBeLessThanOrEqual(fitted.client.height + 1);
    expect(fitted.port.y + fitted.port.height).toBeLessThanOrEqual(1080);
    expect(await zoomLevel(page)).toBe(100);
    await expect(page.getByTestId("zoom-fit")).toHaveAttribute("aria-pressed", "true");
    await expect(page.getByTestId("zoom-out")).toHaveAttribute("aria-disabled", "true");
    // The strip stands just beside the board.
    const strip = await box(zoomStrip(page));
    expect(strip.x).toBeGreaterThanOrEqual(fitted.port.x + fitted.port.width - 1);
    expect(strip.x - (fitted.port.x + fitted.port.width)).toBeLessThan(24);
    await shot(page, testInfo, "desktop-25-fit");

    const fitCell = (await box(cell(page, "A1"))).width;
    await page.getByTestId("zoom-in").click();
    expect(await zoomLevel(page)).toBe(150);
    expect((await box(cell(page, "A1"))).width).toBeCloseTo(fitCell * 1.5, 0);
    const zoomed = await measure(page);
    expect(zoomed.scroll.width).toBeGreaterThan(zoomed.client.width);
    expect(zoomed.pageOverflow).toBe(false);
    await expect(page.getByTestId("zoom-fit")).toHaveAttribute("aria-pressed", "false");

    await zoomInFully(page);
    expect((await box(cell(page, "A1"))).width).toBeCloseTo(108, 0);
    // Zoomed in, the board scrolls inside the same height rather than running off the screen.
    const largest = await measure(page);
    expect(largest.port.y + largest.port.height).toBeLessThanOrEqual(1080);
    await shot(page, testInfo, "desktop-25-largest");
    await page.getByTestId("zoom-out").click();
    expect((await box(cell(page, "A1"))).width).toBeLessThan(108);

    await page.getByTestId("zoom-fit").click();
    expect(await zoomLevel(page)).toBe(100);
    const again = await measure(page);
    expect(again.scroll.width).toBeLessThanOrEqual(again.client.width + 1);
    expect(again.scroll.height).toBeLessThanOrEqual(again.client.height + 1);
  });

  test("the keyboard reaches Y25 on a zoomed board, scrolls it into view and marks it", async ({ page }) => {
    await open(page, pictureBoard, "Play", [1280, 800]);
    await zoomInFully(page);
    await cell(page, "A1").focus();
    for (let step = 0; step < 24; step += 1) await page.keyboard.press("ArrowRight");
    for (let step = 0; step < 24; step += 1) await page.keyboard.press("ArrowDown");
    await expect(cell(page, "Y25")).toBeFocused();
    const port = await measure(page);
    expect(inside(await box(cell(page, "Y25")), port.port)).toBe(true);
    await page.keyboard.press("Space");
    await expect(cell(page, "Y25")).toHaveAccessibleName(/^Cell Y25: ink/);
    // Back across to the first column the row's clue margin comes into view with it.
    for (let step = 0; step < 24; step += 1) await page.keyboard.press("ArrowLeft");
    await expect(cell(page, "A25")).toBeFocused();
    expect(inside(await box(cell(page, "A25")), (await measure(page)).port)).toBe(true);
  });

  test("sides hit exactly at every zoom, and the pan switch and Ctrl+wheel move the view without marking", async ({ page }, testInfo) => {
    await open(page, regionBoard, "Play", [1440, 900]);
    // In Play a hole takes no input, so it is drawn but has no button of its own.
    await expect(page.locator("#board .board__hole")).toHaveCount(1);
    await expect(cell(page, "C11")).toHaveCount(0);
    await expect(cell(page, "Y25")).toHaveAccessibleName(/its region has 12 cells/);
    await expect(side(page, "X25", "Y25")).toHaveAccessibleName(/^Side X25–Y25: border, fixed/);

    // At the fitted size, a click on the line between A1 and B1 draws that border.
    const clickSide = async (left: string, right: string): Promise<void> => {
      const a = await box(cell(page, left));
      await page.mouse.click(a.x + a.width, a.y + a.height / 2);
    };
    await clickSide("A1", "B1");
    await expect(side(page, "A1", "B1")).toHaveAccessibleName(/^Side A1–B1: border/);

    await zoomInFully(page);
    await cell(page, "X24").scrollIntoViewIfNeeded();
    await clickSide("W24", "X24");
    await expect(side(page, "W24", "X24")).toHaveAccessibleName(/^Side W24–X24: border/);
    await clickSide("X24", "Y24");
    await expect(side(page, "X24", "Y24")).toHaveAccessibleName(/^Side X24–Y24: border/);
    await shot(page, testInfo, "desktop-regions-corner");

    const drawn = await page.locator("#board .board__border--drawn").count();
    await page.getByTestId("zoom-pan").click();
    await expect(page.getByTestId("zoom-pan")).toHaveAttribute("aria-pressed", "true");
    const before = await measure(page);
    const center = { x: before.port.x + before.port.width / 2, y: before.port.y + before.port.height / 2 };
    await page.mouse.move(center.x, center.y);
    await page.mouse.down();
    await page.mouse.move(center.x + 120, center.y + 90, { steps: 6 });
    await page.mouse.up();
    const after = await measure(page);
    expect(before.scroll.left - after.scroll.left).toBeCloseTo(120, -1);
    expect(before.scroll.top - after.scroll.top).toBeCloseTo(90, -1);
    // A plain click while panning marks nothing either.
    await page.mouse.click(center.x, center.y);
    expect(await page.locator("#board .board__border--drawn").count()).toBe(drawn);
    await page.getByTestId("zoom-pan").click();

    await page.getByTestId("zoom-fit").click();
    await page.mouse.move(center.x, center.y);
    await page.keyboard.down("Control");
    await page.mouse.wheel(0, -100);
    await page.keyboard.up("Control");
    await expect.poll(() => zoomLevel(page)).toBe(150);
    expect((await measure(page)).pageOverflow).toBe(false);
  });

  test("a 20 × 15 picture puzzle and a 2560 × 1440 screen keep the strip close and the cells large", async ({ page }, testInfo) => {
    await open(page, frameBoard, "Design", [1920, 1080]);
    const frame = await measure(page);
    expect(frame.scroll.height).toBeLessThanOrEqual(frame.client.height + 1);
    expect((await box(cell(page, "T15"))).width).toBeGreaterThan(36);
    await cell(page, "T15").click();
    await expect(cell(page, "T15")).toHaveAccessibleName(/^Cell T15: blue clue/);
    await shot(page, testInfo, "desktop-20x15-design");

    await open(page, pictureBoard, "Design", [2560, 1440]);
    const wide = await measure(page);
    expect(wide.pageOverflow).toBe(false);
    expect(wide.port.y + wide.port.height).toBeLessThanOrEqual(1440);
    const strip = await box(zoomStrip(page));
    expect(strip.x - (wide.port.x + wide.port.width)).toBeLessThan(24);
    await shot(page, testInfo, "wide-25-design");
  });
});

test.describe("on a 360 pixel phone", () => {
  test.skip(({ isMobile }) => !isMobile, "Phone layout only");

  test("fits the whole board, and touch zooms, taps Y25, and pans without drawing", async ({ page }, testInfo) => {
    await open(page, pictureBoard, "Play", [360, 740]);
    const fitted = await measure(page);
    expect(fitted.pageOverflow).toBe(false);
    expect(fitted.scroll.width).toBeLessThanOrEqual(fitted.client.width + 1);
    // The strip sits above the board on a narrow screen and stays clear of it.
    const strip = await box(zoomStrip(page));
    expect(strip.y + strip.height).toBeLessThanOrEqual(fitted.port.y + 1);
    for (const button of ["zoom-fit", "zoom-out", "zoom-in", "zoom-pan"]) {
      expect((await box(page.getByTestId(button))).width).toBeGreaterThanOrEqual(36);
    }
    await shot(page, testInfo, "phone-25-fit");

    await page.getByTestId("zoom-in").tap();
    await page.getByTestId("zoom-in").tap();
    await page.getByTestId("zoom-in").tap();
    expect((await box(cell(page, "A1"))).width).toBeGreaterThan(30);
    await cell(page, "Y25").scrollIntoViewIfNeeded();
    await cell(page, "Y25").tap();
    await expect(cell(page, "Y25")).toHaveAccessibleName(/^Cell Y25: ink/);
    expect(await inkCount(page)).toBe(1);
    expect((await measure(page)).pageOverflow).toBe(false);
    await shot(page, testInfo, "phone-25-corner");

    const cdp = await page.context().newCDPSession(page);

    // Two fingers on the cells move the board, and the stroke the first one began is dropped.
    let at = await middle(page);
    const before = await measure(page);
    await drag(cdp, [{ x: at.x - 40, y: at.y }, { x: at.x + 40, y: at.y }], { x: 90, y: 70 });
    const moved = await measure(page);
    expect(before.scroll.left - moved.scroll.left).toBeCloseTo(90, -1);
    expect(before.scroll.top - moved.scroll.top).toBeCloseTo(70, -1);
    expect(await inkCount(page)).toBe(1);

    // Spreading them zooms in around them.
    const level = await zoomLevel(page);
    at = await middle(page);
    await drag(cdp, [{ x: at.x - 30, y: at.y }, { x: at.x + 30, y: at.y }], { x: 0, y: 0 }, 40);
    expect(await zoomLevel(page)).toBeGreaterThan(level);
    expect(await inkCount(page)).toBe(1);

    // With the pan switch on, one finger scrolls even on the cells, and a tap marks nothing.
    await page.getByTestId("zoom-pan").tap();
    await expect(page.getByTestId("zoom-pan")).toHaveAttribute("aria-pressed", "true");
    at = await middle(page);
    const panned = await measure(page);
    await drag(cdp, [at], { x: 0, y: 120 });
    expect(panned.scroll.top - (await measure(page)).scroll.top).toBeCloseTo(120, -1);
    await page.touchscreen.tap(at.x, at.y);
    expect(await inkCount(page)).toBe(1);
    await page.getByTestId("zoom-pan").tap();
    at = await middle(page);
    await page.touchscreen.tap(at.x, at.y);
    await expect.poll(() => inkCount(page)).toBe(2);
    expect((await measure(page)).pageOverflow).toBe(false);
  });
});

test("long run, tile and count clues keep their margins clear of the grid and reachable", async ({ page, isMobile }, testInfo) => {
  const size: [number, number] = isMobile ? [360, 740] : [1280, 800];
  await open(page, pictureBoard, "Design", size);
  const grid = await box(cell(page, "A1"));
  for (const tray of ["run-row-1", "run-row-3", "run-column-0", "run-column-24"]) {
    const clue = await box(page.getByTestId(tray));
    if (tray.startsWith("run-row")) expect(clue.x + clue.width).toBeLessThanOrEqual(grid.x + 1);
    else expect(clue.y + clue.height).toBeLessThanOrEqual(grid.y + 1);
  }
  // Two-digit numbers and thirteen single ones each keep their own space at a readable size.
  await zoomInFully(page);
  for (const row of [0, 1]) {
    const numbers = page.locator(`#board .board__run-clue--row`).nth(row).locator(".board__run-number");
    const boxes = await Promise.all((await numbers.all()).map((number) => box(number)));
    expect(boxes.length).toBe(row === 0 ? 2 : 13);
    // Two-digit neighbors keep a clear gap, so `12 12` never reads as one number.
    if (row === 0) expect(boxes[1]!.x - (boxes[0]!.x + boxes[0]!.width)).toBeGreaterThan(boxes[0]!.width / 3);
    for (let index = 1; index < boxes.length; index += 1) {
      expect(overlaps(boxes[index - 1]!, boxes[index]!), JSON.stringify([row, boxes[index - 1], boxes[index]])).toBe(false);
    }
  }
  // A tray of thirteen runs is wider than a phone at the largest cell, so it shows in part.
  await page.getByTestId("run-row-24").scrollIntoViewIfNeeded();
  await expect(page.getByTestId("run-row-24")).toBeInViewport({ ratio: isMobile ? 0.5 : 0.99 });

  await open(page, tileBoard, "Play", size);
  await zoomInFully(page);
  // Simulate wider digit metrics even on hosts with a narrow system font. Column A has two 12s,
  // each sharing a fixed-width tray with its tile.
  const wide = await page.addStyleTag({ content: ".board__run-clue--column .board__run-number { letter-spacing: 0.2em; }" });
  const column = page.locator("#board .board__run-clue--column").first();
  for (const index of [0, 1]) {
    const tile = await box(column.locator(".board__tile-clue-rim").nth(index));
    const number = await box(column.locator(".board__run-number").nth(index));
    expect(number.x).toBeGreaterThan(tile.x + tile.width);
  }
  await wide.evaluate((style) => style.parentNode!.removeChild(style));
  const farRun = page.getByTestId("pick-row-0-0");
  await farRun.scrollIntoViewIfNeeded();
  expect(inside(await box(farRun), (await measure(page)).port, 2)).toBe(true);
  await farRun.click();
  await expect(farRun).toHaveAttribute("aria-pressed", "true");
  await shot(page, testInfo, `${isMobile ? "phone" : "desktop"}-tile-margin`);

  await open(page, countBoard, "Play", size);
  const labels = page.locator('#board [data-testid="count-label"]');
  await expect(labels).toHaveCount(2);
  const corner = await box(cell(page, "Y25"));
  const rowLabel = await box(labels.and(page.locator('[data-side="right"]')));
  const columnLabel = await box(labels.and(page.locator('[data-side="bottom"]')));
  expect(rowLabel.x).toBeGreaterThanOrEqual(corner.x + corner.width - 1);
  expect(columnLabel.y).toBeGreaterThanOrEqual(corner.y + corner.height - 1);
  await zoomInFully(page);
  await labels.first().scrollIntoViewIfNeeded();
  expect(inside(await box(labels.first()), (await measure(page)).port, 2)).toBe(true);
});

test("boards up to 8 × 8 keep the shell's sizing, and a larger one that fits shows no strip", async ({ page, isMobile }) => {
  await page.setViewportSize(isMobile ? { width: 360, height: 740 } : { width: 1920, height: 1080 });
  await page.goto("./");
  await openPuzzleData(page, { ...board14(8, 8), version: 10 });
  await expect(page.locator("#board svg.board")).toBeVisible();
  await expect(page.getByTestId("board-canvas")).toHaveCount(0);

  await openPuzzleData(page, board14(9, 2));
  await expect(page.getByTestId("board-canvas")).toBeVisible();
  if (isMobile) await expect(zoomStrip(page)).toBeVisible();
  else await expect(zoomStrip(page)).toHaveCount(0);
  await expect(cell(page, "I2")).toBeVisible();
});
