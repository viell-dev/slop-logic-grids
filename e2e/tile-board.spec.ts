import { expect, test, type Locator, type Page } from "@playwright/test";
import { board, cell, expectCell, expectSide, openApp, openPuzzleData, setMode, side } from "./helpers";

// The board's side of tile puzzles: whole square tiles drawn from their inks with the letter that
// names them, confirmed background, undecided cells and holes kept apart, clue trays with each run's
// tile, strokes by mouse, touch and keyboard, picking a tile from a clue, and the layout of long
// clues. The toolbar, clue editor and palette around the board are covered with the shell.

type TileRun = [number, string];
type TileLine = TileRun[] | null;
type Tile = { id: string; kind: "solid"; ink: number } | { id: string; kind: "rising" | "falling"; top: number; bottom: number };

interface TileSpec {
  width: number;
  height: number;
  rows: TileLine[];
  columns: TileLine[];
  inks?: { id: number; color: string }[];
  tiles?: Tile[];
  background?: string;
  holes?: number[];
  fixed?: [number, string][];
  answerMode?: "colors" | "both";
  edges?: [number, number, "border" | "open"][];
  areas?: [number, number][];
  title?: string;
}

const INKS = [
  { id: 1, color: "#ffffff" },
  { id: 2, color: "#187ea8" },
  { id: 3, color: "#ffb54d" },
];
const TILES: Tile[] = [
  { id: "W", kind: "solid", ink: 1 },
  { id: "A", kind: "rising", top: 2, bottom: 3 },
  { id: "B", kind: "falling", top: 2, bottom: 3 },
];

function tilePuzzle(spec: TileSpec): Record<string, unknown> {
  return {
    version: 10,
    title: spec.title ?? "Tile board",
    width: spec.width,
    height: spec.height,
    answerMode: spec.answerMode ?? "colors",
    holes: spec.holes ?? [],
    colors: [],
    edges: spec.edges ?? [],
    relations: [],
    areas: spec.areas ?? [],
    differences: [],
    shapes: [],
    counts: [],
    chains: [],
    tileRuns: {
      background: spec.background ?? "#161820",
      inks: spec.inks ?? INKS,
      tiles: spec.tiles ?? TILES,
      fixed: spec.fixed ?? [],
      rows: spec.rows,
      columns: spec.columns,
    },
    rules: { alternate: false, regionSize: null, regionShape: null, runs: null },
  };
}

/** The issue's three by two example. Only `AB.` completes the second row. */
const TWIN = tilePuzzle({
  width: 3,
  height: 2,
  rows: [
    [
      [1, "W"],
      [1, "W"],
    ],
    [
      [1, "A"],
      [1, "B"],
    ],
  ],
  columns: [
    [
      [1, "W"],
      [1, "A"],
    ],
    [[1, "B"]],
    [[1, "W"]],
  ],
  title: "Twin",
});

function line(page: Page, axis: "row" | "column", index: number): Locator {
  return board(page).getByTestId(`run-${axis}-${index}`);
}

function pick(page: Page, axis: "row" | "column", index: number, entry: number): Locator {
  return board(page).getByTestId(`pick-${axis}-${index}-${entry}`);
}

async function chooseTile(page: Page, tool: string): Promise<void> {
  await page.getByTestId(`tile-tool-${tool}`).check();
  await expect(page.getByTestId(`tile-tool-${tool}`)).toBeChecked();
}

async function center(locator: Locator): Promise<{ x: number; y: number }> {
  const box = await locator.boundingBox();
  if (box === null) throw new Error("The element has no box");
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
}

async function dragThrough(page: Page, names: readonly string[], button: "left" | "right" = "left"): Promise<void> {
  await board(page).scrollIntoViewIfNeeded();
  const points = [];
  for (const name of names) points.push(await center(cell(page, name)));
  await page.mouse.move(points[0]!.x, points[0]!.y);
  await page.mouse.down({ button });
  for (const point of points.slice(1)) await page.mouse.move(point.x, point.y, { steps: 6 });
  await page.mouse.up({ button });
}

async function tileMarks(page: Page): Promise<Record<string, string>> {
  return board(page)
    .getByTestId("tile-mark")
    .evaluateAll((elements) =>
      Object.fromEntries(elements.map((element) => [element.getAttribute("data-cell"), element.getAttribute("data-tile")])),
    );
}

test("undecided cells, background, tiles, fixed tiles and holes stay distinct", async ({ page }) => {
  await openApp(page);
  await openPuzzleData(
    page,
    tilePuzzle({
      width: 3,
      height: 2,
      holes: [4],
      fixed: [
        [0, "W"],
        [2, "."],
      ],
      rows: [[[1, "W"]], null],
      columns: [[[1, "W"]], [], null],
    }),
  );
  await expectCell(page, "A1", "tile W, fixed");
  await expectCell(page, "C1", "background, fixed");
  await expectCell(page, "B1", "undecided");
  await expect(cell(page, "B2")).toHaveCount(0);
  await expect(line(page, "row", 0)).toHaveAccessibleName("Row 1 clue 1W, satisfied if the undecided cells are background");
  await expect(line(page, "row", 1)).toHaveAccessibleName("Row 2 has no clue");
  await expect(line(page, "column", 1)).toHaveAccessibleName(
    "Column B clue 0, no tiles, satisfied if the undecided cells are background",
  );
  await expect(cell(page, "B1")).toHaveAccessibleDescription(/^Row 1 clue 1W.* Column B clue 0, no tiles/);

  const marks = board(page).getByTestId("tile-mark");
  await expect(marks).toHaveCount(2);
  await expect(board(page).locator("[data-testid='tile-mark'][data-cell='0']")).toHaveAttribute("data-kind", "solid");
  await expect(board(page).locator("[data-testid='tile-mark'][data-cell='2']")).toHaveAttribute("data-kind", "background");
  await expect(board(page).locator(".board__tile-pin")).toHaveCount(2);
  await expect(board(page).locator(".board__tile-cross")).toHaveCount(1);
  await expect(board(page).locator(".board__hole")).toHaveCount(1);

  // The key lists every tile in palette order, then background and undecided cells.
  await expect(page.getByTestId("legend-tile-A")).toContainText("split rising (/), ink 2 #187EA8 upper left, ink 3 #FFB54D lower right");
  await expect(page.getByTestId("legend-tile-B")).toContainText("upper right");
  await expect(page.getByTestId("legend-tile-background")).toContainText("#161820");
  await expect(page.getByTestId("legend-tile-undecided")).toBeVisible();

  // Fixed cells take no stroke.
  await chooseTile(page, "B");
  await cell(page, "A1").click();
  await cell(page, "C1").click();
  await expectCell(page, "A1", "tile W, fixed");
  await expectCell(page, "C1", "background, fixed");

  await setMode(page, "Design");
  await expectCell(page, "A1", "fixed tile W");
  await expectCell(page, "C1", "fixed background");
  await expectCell(page, "B1", "no fixed tile");
  // Authors read line states from the fixed tiles alone.
  await expect(line(page, "row", 0)).toHaveAccessibleName("Row 1 clue 1W, satisfied");
});

test("tiles with identical colors keep their letters and diagonals", async ({ page }) => {
  await openApp(page);
  const gray = [
    { id: 1, color: "#777777" },
    { id: 2, color: "#777777" },
  ];
  await openPuzzleData(
    page,
    tilePuzzle({
      width: 3,
      height: 1,
      inks: gray,
      background: "#777777",
      tiles: [
        { id: "P", kind: "solid", ink: 1 },
        { id: "Q", kind: "solid", ink: 2 },
        { id: "R", kind: "rising", top: 1, bottom: 2 },
        { id: "S", kind: "falling", top: 1, bottom: 2 },
      ],
      fixed: [
        [0, "P"],
        [1, "Q"],
        [2, "R"],
      ],
      rows: [[[1, "P"], [1, "Q"], [1, "R"], [1, "S"]]],
      columns: [null, null, null],
    }),
  );
  const letters = await board(page).locator(".board__tile-letter").allTextContents();
  expect(letters.map((text) => text.trim())).toEqual(["P", "Q", "R"]);
  await expect(board(page).locator("[data-cell='2'] .board__tile-divider")).toHaveCount(1);
  // The clue shows each run's tile with its letter.
  const clueLetters = await board(page).locator(".board__tile-clue-letter").allTextContents();
  expect(clueLetters.map((text) => text.trim())).toEqual(["P", "Q", "R", "S"]);
});

test("a click places the tool's tile, a second click erases it, and the lines follow", async ({ page }) => {
  await openApp(page);
  await openPuzzleData(page, TWIN);
  await expect(line(page, "row", 1)).toHaveAttribute("data-state", "open");
  await chooseTile(page, "A");
  await cell(page, "A2").click();
  await expectCell(page, "A2", "tile A");
  await chooseTile(page, "B");
  await cell(page, "B2").click();
  await expectCell(page, "B2", "tile B");
  // Undecided cells count as background only in the line's own judgement.
  await expect(line(page, "row", 1)).toHaveAttribute("data-state", "satisfied");
  await expectCell(page, "C2", "undecided");

  await cell(page, "B2").click();
  await expectCell(page, "B2", "undecided");
  await chooseTile(page, "W");
  await cell(page, "B1").click();
  await expect(line(page, "column", 1)).toHaveAttribute("data-state", "impossible");

  await chooseTile(page, "background");
  await cell(page, "C2").click();
  await expectCell(page, "C2", "background");
  await chooseTile(page, "erase");
  await cell(page, "C2").click();
  await cell(page, "B1").click();
  await expectCell(page, "C2", "undecided");
  await expectCell(page, "B1", "undecided");
});

test("choosing a run beside the board picks its tile and marks nothing", async ({ page }) => {
  await openApp(page);
  await openPuzzleData(page, TWIN);
  await chooseTile(page, "W");
  const before = await tileMarks(page);
  // Row 2's clue is 1A 1B; its second run sits next to the grid.
  await pick(page, "row", 1, 1).click();
  await expect(page.getByTestId("tile-tool-B")).toBeChecked();
  await expect(pick(page, "row", 1, 1)).toHaveAttribute("aria-pressed", "true");
  await expect(line(page, "row", 1)).toHaveAttribute("data-highlighted", "true");
  expect(await tileMarks(page)).toEqual(before);
  await pick(page, "column", 0, 1).click();
  await expect(page.getByTestId("tile-tool-A")).toBeChecked();
  expect(await tileMarks(page)).toEqual(before);
  await cell(page, "A2").click();
  await expectCell(page, "A2", "tile A");
});

test("the keyboard applies and erases the tool, and reaches the runs beside the board", async ({ page }) => {
  await openApp(page);
  await openPuzzleData(page, TWIN);
  await chooseTile(page, "W");
  await cell(page, "A1").focus();
  await page.keyboard.press("Space");
  await expectCell(page, "A1", "tile W");
  await page.keyboard.press("Enter");
  await expectCell(page, "A1", "undecided");
  await page.keyboard.press("Space");
  await page.keyboard.press("Delete");
  await expectCell(page, "A1", "undecided");

  // Left from the first column reaches the run nearest the grid, then the one before it.
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("ArrowLeft");
  await expect(pick(page, "row", 1, 1)).toBeFocused();
  await page.keyboard.press("ArrowLeft");
  await expect(pick(page, "row", 1, 0)).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page.getByTestId("tile-tool-A")).toBeChecked();
  await page.keyboard.press("ArrowUp");
  await expect(pick(page, "row", 0, 0)).toBeFocused();
  // Right past the last run goes into the line.
  await page.keyboard.press("ArrowRight");
  await page.keyboard.press("ArrowRight");
  await expect(cell(page, "A1")).toBeFocused();
  await page.keyboard.press("Space");
  await expectCell(page, "A1", "tile A");

  // Up from the top row reaches the column's runs.
  await page.keyboard.press("ArrowRight");
  await page.keyboard.press("ArrowUp");
  await expect(pick(page, "column", 1, 0)).toBeFocused();
  await page.keyboard.press("Space");
  await expect(page.getByTestId("tile-tool-B")).toBeChecked();
  await page.keyboard.press("ArrowDown");
  await expect(cell(page, "B1")).toBeFocused();
});

test.describe("pointer strokes", () => {
  test.skip(({ isMobile }) => isMobile, "mouse buttons need a desktop pointer");

  test("a drag places a tile in one step, and a drag from that tile erases only it", async ({ page }) => {
    await openApp(page);
    await openPuzzleData(
      page,
      tilePuzzle({ width: 4, height: 1, fixed: [[3, "W"]], rows: [[[2, "A"]]], columns: [null, null, null, null] }),
    );
    await chooseTile(page, "A");
    await dragThrough(page, ["A1", "B1", "C1", "D1"]);
    for (const name of ["A1", "B1", "C1"]) await expectCell(page, name, "tile A");
    await expectCell(page, "D1", "tile W, fixed");

    await chooseTile(page, "B");
    await cell(page, "C1").click();
    await chooseTile(page, "A");
    await dragThrough(page, ["A1", "B1", "C1"]);
    for (const name of ["A1", "B1"]) await expectCell(page, name, "undecided");
    await expectCell(page, "C1", "tile B");
  });

  test("the right button marks background without opening a menu", async ({ page }) => {
    await openApp(page);
    await openPuzzleData(page, TWIN);
    await chooseTile(page, "A");
    let menus = 0;
    await page.exposeFunction("countMenu", () => (menus += 1));
    await page.evaluate(() =>
      window.addEventListener("contextmenu", (event) => {
        if (!event.defaultPrevented) (window as unknown as { countMenu: () => void }).countMenu();
      }),
    );
    await dragThrough(page, ["A2", "B2", "C2"], "right");
    for (const name of ["A2", "B2", "C2"]) await expectCell(page, name, "background");
    await cell(page, "C2").click({ button: "right" });
    await expectCell(page, "C2", "undecided");
    expect(menus).toBe(0);
    await expect(page.getByTestId("tile-tool-A")).toBeChecked();
  });

  test("sides keep drawing borders and holes stay out of strokes when players also divide regions", async ({ page }) => {
    await openApp(page);
    await openPuzzleData(
      page,
      tilePuzzle({
        width: 3,
        height: 2,
        answerMode: "both",
        holes: [4],
        areas: [[0, 2]],
        rows: [[[2, "A"]], null],
        columns: [null, null, null],
      }),
    );
    await expect(board(page).getByTestId("area-tag")).toHaveCount(1);
    await chooseTile(page, "A");
    await side(page, "A1", "B1").click();
    await expectSide(page, "A1", "B1", "border");
    await expectCell(page, "A1", "undecided; its region has 2 cells");
    await expectCell(page, "B1", "undecided");
    await dragThrough(page, ["A2", "C2"]);
    await expectCell(page, "A2", "tile A");
    await expectCell(page, "C2", "tile A");
    await expect(board(page).locator("[data-testid='tile-mark'][data-cell='4']")).toHaveCount(0);
  });
});

test("a finger draws tiles without scrolling the page", async ({ page, isMobile }) => {
  test.skip(!isMobile, "touch input needs a touch screen");
  await openApp(page);
  await openPuzzleData(page, TWIN);
  await chooseTile(page, "W");
  await board(page).scrollIntoViewIfNeeded();
  await cell(page, "C1").tap();
  await expectCell(page, "C1", "tile W");
  const client = await page.context().newCDPSession(page);
  const touch = async (type: "touchStart" | "touchMove" | "touchEnd", point?: { x: number; y: number }) =>
    client.send("Input.dispatchTouchEvent", { type, touchPoints: point === undefined ? [] : [{ ...point, id: 1 }] });
  const start = await center(cell(page, "A2"));
  const end = await center(cell(page, "C2"));
  const scrolled = await page.evaluate(() => window.scrollY);
  await touch("touchStart", start);
  for (let step = 1; step <= 12; step += 1) {
    await touch("touchMove", { x: start.x + ((end.x - start.x) * step) / 12, y: start.y });
  }
  await touch("touchEnd");
  for (const name of ["A2", "B2", "C2"]) await expectCell(page, name, "tile W");
  expect(await page.evaluate(() => window.scrollY)).toBe(scrolled);
  // A tap on a run picks its tile without painting.
  await pick(page, "row", 1, 0).tap();
  await expect(page.getByTestId("tile-tool-A")).toBeChecked();
  await expectCell(page, "A2", "tile W");
});

const EIGHT: TileLine = [
  [1, "A"],
  [1, "B"],
  [1, "A"],
  [1, "B"],
  [1, "A"],
  [1, "B"],
  [1, "A"],
  [1, "B"],
];

for (const [width, height] of [
  [360, 820],
  [1280, 820],
] as const) {
  for (const scheme of ["light", "dark"] as const) {
    test(`an eight by eight board with maximal clues stays usable at ${width}×${height} (${scheme})`, async ({ page }, testInfo) => {
      await page.setViewportSize({ width, height });
      await page.emulateMedia({ colorScheme: scheme });
      await openApp(page);
      await openPuzzleData(
        page,
        tilePuzzle({
          width: 8,
          height: 8,
          holes: [27],
          fixed: [
            [9, "W"],
            [10, "."],
          ],
          rows: [EIGHT, [[2, "W"]], [], null, EIGHT, [[8, "A"]], [[1, "B"]], [[3, "W"]]],
          columns: [EIGHT, [[1, "A"]], [], null, [[2, "B"]], EIGHT, [[1, "W"]], [[6, "A"]]],
        }),
      );
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
      await chooseTile(page, "A");
      await cell(page, "H8").scrollIntoViewIfNeeded();
      await cell(page, "H8").click();
      await expectCell(page, "H8", "tile A");
      await cell(page, "A1").scrollIntoViewIfNeeded();
      await cell(page, "A1").click();
      await expectCell(page, "A1", "tile A");

      const size = await cell(page, "E5").boundingBox();
      expect(size!.width).toBeGreaterThanOrEqual(25);

      // Every run of the longest clues sits inside its tray, in order, without overlapping.
      for (const axis of ["row", "column"] as const) {
        const layout = await line(page, axis, 0).evaluate((target) => {
          const tray = target.getBoundingClientRect();
          const group = [...target.closest("svg")!.querySelectorAll(".board__run-clue")].find((element) => {
            const box = element.querySelector(".board__run-tray")!.getBoundingClientRect();
            return Math.abs(box.x - tray.x) < 0.5 && Math.abs(box.y - tray.y) < 0.5;
          })!;
          const box = (element: Element) => {
            const rect = element.getBoundingClientRect();
            return { left: rect.left, right: rect.right, top: rect.top, bottom: rect.bottom };
          };
          return {
            tray: box(target),
            swatches: [...group.querySelectorAll(".board__tile-clue")].map(box),
            numbers: [...group.querySelectorAll(".board__run-number")].map(box),
          };
        });
        expect(layout.swatches).toHaveLength(8);
        expect(layout.numbers).toHaveLength(8);
        const parts = layout.swatches.flatMap((swatch, index) => [swatch, layout.numbers[index]!]);
        for (const part of parts) {
          expect(part.left).toBeGreaterThanOrEqual(layout.tray.left - 0.5);
          expect(part.right).toBeLessThanOrEqual(layout.tray.right + 0.5);
          expect(part.top).toBeGreaterThanOrEqual(layout.tray.top - 0.5);
          expect(part.bottom).toBeLessThanOrEqual(layout.tray.bottom + 0.5);
        }
        for (let index = 1; index < layout.swatches.length; index += 1) {
          if (axis === "row") expect(layout.swatches[index]!.left).toBeGreaterThan(layout.numbers[index - 1]!.right - 1);
          else expect(layout.swatches[index]!.top).toBeGreaterThan(layout.swatches[index - 1]!.bottom);
        }
        expect(layout.swatches[0]!.right - layout.swatches[0]!.left).toBeGreaterThanOrEqual(7);
      }
      await expect(board(page).locator(".board__hole")).toHaveCount(1);
      await expect(line(page, "row", 2)).toHaveAccessibleName(/^Row 3 clue 0, no tiles/);
      await testInfo.attach(`tile-board-${width}-${scheme}`, {
        body: await page.locator(".board-frame").screenshot(),
        contentType: "image/png",
      });
    });
  }
}

test("forced colors keep tile colors, letters and the undecided tone apart", async ({ page }) => {
  await page.emulateMedia({ forcedColors: "active" });
  await openApp(page);
  await openPuzzleData(page, TWIN);
  await chooseTile(page, "A");
  await cell(page, "A2").click();
  const fills = await board(page).evaluate((svg) => {
    const fill = (selector: string) => getComputedStyle(svg.querySelector(selector)!).fill;
    return { piece: fill(".board__tile-piece"), letter: fill(".board__tile-letter"), chip: fill(".board__tile-chip") };
  });
  expect(fills.piece).toBe("rgb(24, 126, 168)");
  expect(fills.letter).not.toBe(fills.chip);
});
