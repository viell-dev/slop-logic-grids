import { expect, test, type Page } from "@playwright/test";
import { board, cell, checkStatus, expectCell, expectSide, openApp, side } from "./helpers";

// Pointer strokes on a borders-only board: one gesture draws a divider that turns corners or paints
// a run of cells, shows its marks while the pointer moves, and commits them as one edit on release.
// Positions are in cell widths from the grid's top-left corner, so (2, 1) is where the corners of
// B1, C1, B2, and C2 meet.

type GridPoint = readonly [number, number];

interface RegionPuzzle {
  width: number;
  height: number;
  holes?: number[];
  edges?: [number, number, "border" | "open"][];
  regionSize?: number | null;
}

/** Opens a borders-only puzzle from a file, which starts play with no marks. */
async function openPuzzle(page: Page, { width, height, holes = [], edges = [], regionSize = 3 }: RegionPuzzle): Promise<void> {
  const puzzle = {
    version: 2,
    title: "Strokes",
    width,
    height,
    answerMode: "borders",
    holes,
    colors: [],
    edges,
    relations: [],
    rules: { alternate: false, regionSize },
  };
  await openApp(page);
  await page.getByTestId("file-input").setInputFiles({
    name: "strokes.json",
    mimeType: "application/json",
    buffer: Buffer.from(JSON.stringify(puzzle)),
  });
  await expect(page.getByTestId("notice-info")).toContainText("You are in play mode");
  await expect(page.getByTestId("region-undo")).toBeDisabled();
}

async function chooseTool(page: Page, tool: string): Promise<void> {
  await page.getByTestId(`region-tool-${tool}`).check();
}

/** Viewport coordinates of grid points, read from the board's own coordinate system. */
async function toViewport(page: Page, points: readonly GridPoint[]): Promise<{ x: number; y: number }[]> {
  await board(page).scrollIntoViewIfNeeded();
  return board(page).evaluate((element, gridPoints) => {
    const svg = element as unknown as SVGSVGElement;
    const matrix = svg.getScreenCTM();
    const columns = Number(svg.getAttribute("aria-label")?.match(/(\d+) columns? by/)?.[1]);
    if (matrix === null || !Number.isInteger(columns)) throw new Error("The board has no screen position");
    // Cells are 100 units wide, with the same margin for coordinates on every side of the grid.
    const margin = (svg.viewBox.baseVal.width - columns * 100) / 2;
    return gridPoints.map(([x, y]) => {
      const point = new DOMPoint(margin + x * 100, margin + y * 100).matrixTransform(matrix);
      return { x: point.x, y: point.y };
    });
  }, points);
}

/** Moves between the given points in small steps, the way a hand would. */
function steps(points: readonly { x: number; y: number }[], count = 6): { x: number; y: number }[] {
  const result: { x: number; y: number }[] = [];
  for (let index = 1; index < points.length; index += 1) {
    const from = points[index - 1]!;
    const to = points[index]!;
    for (let step = 1; step <= count; step += 1) {
      result.push({ x: from.x + ((to.x - from.x) * step) / count, y: from.y + ((to.y - from.y) * step) / count });
    }
  }
  return result;
}

/** Presses the mouse at the first point and moves through the rest without releasing it. */
async function mousePress(page: Page, path: readonly GridPoint[]): Promise<void> {
  const points = await toViewport(page, path);
  await page.mouse.move(points[0]!.x, points[0]!.y);
  await page.mouse.down();
  for (const point of steps(points)) await page.mouse.move(point.x, point.y);
}

async function mouseDrag(page: Page, path: readonly GridPoint[]): Promise<void> {
  await mousePress(page, path);
  await page.mouse.up();
}

/** Sends real touch events through the browser, which turns them into touch pointer events. */
async function touchDrag(page: Page, path: readonly GridPoint[], end: "touchEnd" | "touchCancel" = "touchEnd"): Promise<void> {
  const points = await toViewport(page, path);
  const session = await page.context().newCDPSession(page);
  try {
    const first = points[0]!;
    await session.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x: first.x, y: first.y }] });
    for (const point of steps(points)) {
      await session.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x: point.x, y: point.y }] });
    }
    await session.send("Input.dispatchTouchEvent", { type: end, touchPoints: [] });
  } finally {
    await session.detach();
  }
}

async function expectSides(page: Page, state: string, sides: readonly (readonly [string, string])[]): Promise<void> {
  for (const [first, second] of sides) await expectSide(page, first, second, state);
}

// The stepped divider from the issue on a 3 × 2 board: A A B / A B B.
const STEPPED_PATH: GridPoint[] = [
  [2, 0.5],
  [2, 1],
  [1, 1],
  [1, 2],
];
const STEPPED_SIDES = [
  ["B1", "C1"],
  ["B1", "B2"],
  ["A2", "B2"],
] as const;
const OTHER_SIDES = [
  ["A1", "B1"],
  ["A1", "A2"],
  ["C1", "C2"],
  ["B2", "C2"],
] as const;

test("in forced colors the toolbar and painted cells share distinct initials", async ({ page }) => {
  await page.emulateMedia({ forcedColors: "active" });
  await openPuzzle(page, { width: 3, height: 2 });
  const swatches = page.getByTestId("region-toolbar").locator(".paint-initial:visible");
  const letters = board(page).locator(".paint-initial:visible");
  const initials = ["B", "Y", "T", "C"];
  await expect(swatches).toHaveText(initials);
  await expect(letters).toHaveCount(0);
  for (const [tool, name] of [["blue", "A1"], ["yellow", "B1"], ["teal", "C1"], ["coral", "A2"]] as const) {
    await chooseTool(page, tool);
    await cell(page, name).click();
  }
  await expect(letters).toHaveText(initials);
  await page.emulateMedia({ forcedColors: "none" });
  await expect(letters).toHaveCount(0);
  await expect(swatches).toHaveCount(0);
  await expectCell(page, "C1", "painted teal");
});

test("a divider traced with the mouse turns corners and commits as one edit on release", async ({ page }) => {
  await openPuzzle(page, { width: 3, height: 2 });
  await expect(page.getByTestId("region-tool-border")).toBeChecked();

  await mousePress(page, STEPPED_PATH);
  // The marks show while the pointer is down, but nothing is committed or checked yet.
  await expectSides(page, "border", STEPPED_SIDES);
  await expect(page.getByTestId("region-undo")).toBeDisabled();
  await expect(checkStatus(page)).not.toContainText("Solved!");
  await page.mouse.up();

  await expectSides(page, "border", STEPPED_SIDES);
  await expectSides(page, "open", OTHER_SIDES);
  await expect(checkStatus(page)).toContainText("Solved!");

  await page.getByTestId("region-undo").click();
  await expectSides(page, "open", [...STEPPED_SIDES, ...OTHER_SIDES]);
  await expect(page.getByTestId("region-undo")).toBeDisabled();
  await page.getByTestId("region-redo").click();
  await expectSides(page, "border", STEPPED_SIDES);
});

test("losing pointer capture restores the solved board before the button is released", async ({ page }) => {
  await openPuzzle(page, { width: 3, height: 2 });
  await mouseDrag(page, STEPPED_PATH);
  await expect(checkStatus(page)).toContainText("Solved!");

  // Start erasing, then force the browser to stop delivering the captured pointer to the board.
  await board(page).evaluate((element) => {
    element.addEventListener("gotpointercapture", (event) => {
      if (event.target instanceof Element) event.target.releasePointerCapture((event as PointerEvent).pointerId);
    }, { once: true });
  });
  await mousePress(page, STEPPED_PATH.slice(0, 2));
  await expectSides(page, "border", STEPPED_SIDES);
  await expect(checkStatus(page)).toContainText("Solved!");
  await page.mouse.up();
  await page.getByTestId("region-undo").click();
  await expectSides(page, "open", STEPPED_SIDES);
});

test("touch drags trace a divider and paint cells without scrolling the page", async ({ page, hasTouch }) => {
  test.skip(!hasTouch, "Touch input needs a touch screen");
  await openPuzzle(page, { width: 3, height: 2 });
  await board(page).scrollIntoViewIfNeeded();
  const scroll = await page.evaluate(() => window.scrollY);

  await touchDrag(page, STEPPED_PATH);
  await expectSides(page, "border", STEPPED_SIDES);
  await expectSides(page, "open", OTHER_SIDES);
  expect(await page.evaluate(() => window.scrollY)).toBe(scroll);

  await chooseTool(page, "teal");
  await touchDrag(page, [
    [0.5, 0.5],
    [1.5, 0.5],
    [0.5, 1.5],
  ]);
  for (const name of ["A1", "B1", "A2"]) await expectCell(page, name, "painted teal");
  for (const name of ["C1", "B2", "C2"]) await expectCell(page, name, "no color needed");

  // Each gesture is one step back.
  await page.getByTestId("region-undo").click();
  for (const name of ["A1", "B1", "A2"]) await expectCell(page, name, "no color needed");
  await expectSides(page, "border", STEPPED_SIDES);
  await page.getByTestId("region-undo").click();
  await expectSides(page, "open", STEPPED_SIDES);
});

test("retracing keeps a gesture's action, and a gesture that starts on a border erases", async ({ page }) => {
  await openPuzzle(page, { width: 3, height: 2 });
  const row = [
    ["A1", "A2"],
    ["B1", "B2"],
    ["C1", "C2"],
  ] as const;

  // Back and forth along the same line: the sides stay drawn and the whole gesture is one edit.
  await mousePress(page, [
    [0, 1],
    [3, 1],
    [0.4, 1],
  ]);
  await expectSides(page, "border", row);
  const points = await toViewport(page, [
    [0.4, 1],
    [2.6, 1],
  ]);
  for (const point of steps(points)) await page.mouse.move(point.x, point.y);
  await expectSides(page, "border", row);
  await page.mouse.up();
  await expectSides(page, "border", row);
  await page.getByTestId("region-undo").click();
  await expectSides(page, "open", row);
  await page.getByTestId("region-redo").click();
  await expectSides(page, "border", row);

  // Starting on a drawn border erases along the whole stroke, whatever the pointer passes later.
  await mouseDrag(page, [
    [1.5, 1],
    [3, 1],
    [0, 1],
  ]);
  await expectSides(page, "open", row);

  // Starting on an open side draws, and drawn sides along the way stay drawn.
  await side(page, "B1", "B2").click();
  await expectSide(page, "B1", "B2", "border");
  await mouseDrag(page, [
    [0.5, 1],
    [3, 1],
  ]);
  await expectSides(page, "border", row);

  // A tap on a drawn border takes it away, once: the click after the tap does not draw it again.
  await side(page, "C1", "C2").click();
  await expectSide(page, "C1", "C2", "open");
  await side(page, "C1", "C2").click();
  await expectSide(page, "C1", "C2", "border");
});

test("a cancelled stroke leaves the marks as they were", async ({ page, hasTouch }) => {
  await openPuzzle(page, { width: 3, height: 2 });

  // Escape drops a mouse stroke; the release then commits nothing.
  await mousePress(page, STEPPED_PATH.slice(0, 3));
  await expectSide(page, "B1", "B2", "border");
  await page.keyboard.press("Escape");
  await expectSides(page, "open", STEPPED_SIDES);
  await page.mouse.up();
  await expectSides(page, "open", STEPPED_SIDES);
  await expect(page.getByTestId("region-undo")).toBeDisabled();

  if (hasTouch) {
    // The browser cancels a touch, as when the system takes over the gesture.
    await touchDrag(page, STEPPED_PATH, "touchCancel");
  } else {
    // The browser cancels a pointer, as when the system takes over the gesture.
    await page.evaluate(() => {
      const svg = document.querySelector("svg.board");
      svg?.addEventListener(
        "pointerdown",
        (event) => {
          window.setTimeout(() =>
            svg.dispatchEvent(new PointerEvent("pointercancel", { pointerId: (event as PointerEvent).pointerId, bubbles: true })),
          );
        },
        { once: true },
      );
    });
    await mousePress(page, STEPPED_PATH);
    await page.mouse.up();
  }
  await expectSides(page, "open", STEPPED_SIDES);
  await expect(page.getByTestId("region-undo")).toBeDisabled();
});

test("strokes never mark a cutout or change a fixed side", async ({ page }) => {
  await openPuzzle(page, { width: 3, height: 3, holes: [4], edges: [[0, 1, "open"]], regionSize: 2 });

  // Across the middle row line: the hole's sides are not sides between two cells.
  await mouseDrag(page, [
    [0, 1],
    [3, 1],
  ]);
  await expectSides(page, "border", [
    ["A1", "A2"],
    ["C1", "C2"],
  ]);
  await expect(side(page, "B1", "B2")).toHaveCount(0);

  // Down the first column line: the fixed side and the hole's side stay as they are.
  await mouseDrag(page, [
    [1, 0],
    [1, 3],
  ]);
  await expectSide(page, "A1", "B1", "open, fixed");
  await expect(side(page, "A2", "B2")).toHaveCount(0);
  await expectSide(page, "A3", "B3", "border");

  // Painting across the hole fills the cells on both sides and nothing in it.
  await chooseTool(page, "coral");
  await mouseDrag(page, [
    [0.5, 1.5],
    [2.5, 1.5],
  ]);
  await expectCell(page, "A2", "painted coral");
  await expectCell(page, "C2", "painted coral");
  await expect(cell(page, "B2")).toHaveCount(0);

  for (let edit = 0; edit < 3; edit += 1) await page.getByTestId("region-undo").click();
  await expect(page.getByTestId("region-undo")).toBeDisabled();
  await expectCell(page, "A2", "no color needed");
  await expectSides(page, "open", [
    ["A1", "A2"],
    ["A3", "B3"],
  ]);
});

test("keys paint, draw, and erase one mark at a time, and paint changes imply borders", async ({ page }) => {
  await openPuzzle(page, { width: 3, height: 2 });

  await chooseTool(page, "blue");
  await cell(page, "A1").focus();
  await page.keyboard.press("Space");
  await expectCell(page, "A1", "painted blue");
  await chooseTool(page, "yellow");
  await cell(page, "A1").focus();
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("Enter");
  await expectCell(page, "A2", "painted yellow");
  // Different paints imply the side between them; a drawn border replaces the implied one.
  await expectSide(page, "A1", "A2", "implied border");

  await page.keyboard.press("Shift+ArrowUp");
  await expect(side(page, "A1", "A2")).toBeFocused();
  await page.keyboard.press("b");
  await expectSide(page, "A1", "A2", "border");
  await page.keyboard.press("o");
  await expectSide(page, "A1", "A2", "implied border");
  await page.keyboard.press("Space");
  await expectSide(page, "A1", "A2", "border");
  await page.keyboard.press("Delete");
  await expectSide(page, "A1", "A2", "implied border");

  // Erasing paint keeps drawn borders, and Delete on a cell erases its paint.
  await page.keyboard.press("Enter");
  await page.keyboard.press("ArrowDown");
  await expect(cell(page, "A2")).toBeFocused();
  await page.keyboard.press("Delete");
  await expectCell(page, "A2", "no color needed");
  await expectSide(page, "A1", "A2", "border");

  // Every key edit is its own step back.
  await page.getByTestId("region-undo").click();
  await expectCell(page, "A2", "painted yellow");
  await page.getByTestId("region-undo").click();
  await expectSide(page, "A1", "A2", "implied border");
});
