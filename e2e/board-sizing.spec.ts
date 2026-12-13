import { expect, test, type Page } from "@playwright/test";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { openApp, openPuzzleData } from "./helpers";

// The main board grows with the screen up to a cap per cell, uses the height the shell leaves it,
// and widens the page past its usual 1380px only as far as a large board needs.

const example = (name: string): unknown =>
  JSON.parse(readFileSync(fileURLToPath(new URL(`../examples/${name}.logic-grid.json`, import.meta.url)), "utf8"));

const colors = (width: number, height: number, runs: { rows: number[][]; columns: number[][] } | null = null) => ({
  version: 4,
  title: "Sizing",
  width,
  height,
  answerMode: "colors",
  holes: [],
  colors: [],
  edges: [],
  relations: [],
  rules: { alternate: false, regionSize: null, regionShape: null, runs: runs && { ink: "blue", ...runs } },
});

const nine = example("crossing-nine") as { rules: object };
const shadedNine = {
  ...nine,
  version: 13,
  rules: { ...nine.rules, shading: { rows: [[1, 1, 1, 1], ...Array(8).fill(null)], columns: [[2, 2], ...Array(8).fill(null)], digits: [2, 4] } },
};
const lines = (count: number) => Array.from({ length: count }, (_, index) => (index % 2 === 0 ? [1, 1, 1, 1] : [2, 3]));

interface Size {
  /** One cell's width on screen, from the cell element or the board's scale. */
  cell: number;
  board: { x: number; y: number; width: number; height: number };
  app: number;
  panel: number;
  overflow: boolean;
}

async function open(page: Page, puzzle: unknown, mode: "Design" | "Play", viewport: [number, number]): Promise<Size> {
  await page.setViewportSize({ width: viewport[0], height: viewport[1] });
  await page.goto("./");
  await openPuzzleData(page, puzzle);
  await page.getByTestId("notice-info").getByRole("button", { name: "Dismiss" }).click();
  await page.getByRole("group", { name: "Mode" }).getByRole("button", { name: mode }).click();
  await expect(page.locator(".app")).toHaveAttribute("data-mode", mode.toLowerCase());
  return page.evaluate(() => {
    const box = (element: Element | null) => {
      const { x, y, width, height } = element!.getBoundingClientRect();
      return { x, y, width, height };
    };
    const digits = document.querySelector("#digit-board-frame");
    let cell: number;
    let board: Size["board"];
    if (digits) {
      cell = box(digits.querySelector('[data-testid="digit-cell-0"]')).width;
      board = box(digits.firstElementChild);
    } else {
      // A color board's cell is 100 units of its view box; measure what is drawn, not the element.
      const svg = document.querySelector<SVGSVGElement>("#board svg.board")!;
      const scale = svg.getScreenCTM()!.a;
      const view = svg.viewBox.baseVal;
      const { x, y } = box(svg);
      cell = scale * 100;
      board = { x, y, width: view.width * scale, height: view.height * scale };
    }
    return {
      cell,
      board,
      app: box(document.querySelector(".app")).width,
      panel: box(document.querySelector(".panel")).x,
      overflow: document.documentElement.scrollWidth > innerWidth,
    };
  });
}

test.describe("on a large screen", () => {
  test.skip(({ isMobile }) => isMobile, "Desktop layouts only");

  test("Prime time fits below the open-file notice and grows when it is dismissed", async ({ page }) => {
    await openApp(page);
    for (const [width, height] of [[1920, 1080], [2560, 1440]] as const) {
      await page.setViewportSize({ width, height });
      await openPuzzleData(page, example("prime-time"));
      const dismiss = page.getByTestId("notice-info").getByRole("button", { name: "Dismiss" });
      await expect(dismiss).toBeVisible();
      const frame = page.locator("#digit-board-frame");
      await expect(frame).toBeInViewport({ ratio: 1 });
      const before = await frame.evaluate((element) => element.clientHeight);
      await dismiss.click();
      await expect(frame).toBeInViewport({ ratio: 1 });
      expect(await frame.evaluate((element) => element.clientHeight)).toBeGreaterThan(before);
    }
  });

  test("dense grids reach the cell cap while small ones stay compact", async ({ page }) => {
    for (const mode of ["Design", "Play"] as const) {
      const four = await open(page, example("four-corners"), mode, [2560, 1440]);
      expect(four.cell, `4 × 4 digits, ${mode}`).toBeLessThanOrEqual(108);
      expect(four.board.width, `4 × 4 digits, ${mode}`).toBeLessThanOrEqual(440);
      expect(four.app, `4 × 4 digits, ${mode}`).toBe(1380);

      const nineBoard = await open(page, nine, mode, [2560, 1440]);
      expect(nineBoard.cell, `9 × 9 digits, ${mode}`).toBeGreaterThan(100);
      expect(nineBoard.cell, `9 × 9 digits, ${mode}`).toBeLessThanOrEqual(108);
      expect(nineBoard.app, `9 × 9 digits, ${mode}`).toBeGreaterThan(1380);
      // The page widens only as far as the board needs, so the controls stay beside it.
      expect(nineBoard.panel - (nineBoard.board.x + nineBoard.board.width), `9 × 9 digits, ${mode}`).toBeLessThan(100);

      const eight = await open(page, colors(8, 8), mode, [2560, 1440]);
      expect(eight.cell, `8 × 8 colors, ${mode}`).toBeGreaterThan(104);
      expect(eight.cell, `8 × 8 colors, ${mode}`).toBeLessThanOrEqual(108.5);

      const small = await open(page, colors(4, 4), mode, [2560, 1440]);
      expect(small.cell, `4 × 4 colors, ${mode}`).toBeLessThanOrEqual(108.5);
      expect(small.app, `4 × 4 colors, ${mode}`).toBe(1380);
    }
  });

  test("a board fits the height of a 1080p screen and a wide one uses the width", async ({ page }) => {
    for (const [name, puzzle, mode, least] of [
      ["9 × 9 digits", nine, "Play", 80],
      ["9 × 9 digits with runs", shadedNine, "Design", 60],
      ["8 × 8 colors", colors(8, 8), "Play", 82],
    ] as const) {
      const size = await open(page, puzzle, mode, [1920, 1080]);
      expect(size.cell, name).toBeGreaterThanOrEqual(least);
      expect(size.board.y + size.board.height, name).toBeLessThanOrEqual(1080);
    }
    const wide = await open(page, colors(8, 2), "Design", [1920, 1080]);
    expect(wide.cell, "8 × 2 colors").toBeGreaterThan(104);
    expect(wide.app, "8 × 2 colors").toBeGreaterThan(1380);
    expect(wide.overflow, "8 × 2 colors").toBe(false);
  });

  test("clue margins count toward the footprint, and an ultrawide screen keeps the controls close", async ({ page }) => {
    const clues = await open(page, colors(8, 8, { rows: lines(8), columns: lines(8) }), "Play", [3440, 1440]);
    expect(clues.board.y + clues.board.height).toBeLessThanOrEqual(1440);
    expect(clues.cell).toBeLessThanOrEqual(108.5);
    expect(clues.app).toBeLessThan(2200);
    expect(clues.panel - (clues.board.x + clues.board.width)).toBeLessThan(100);
    expect(clues.overflow).toBe(false);
  });

  test("a 1280 × 820 screen keeps the board the size it had", async ({ page }) => {
    expect((await open(page, nine, "Play", [1280, 820])).board.width).toBeCloseTo(530, -1);
    expect((await open(page, colors(8, 8), "Design", [1280, 820])).board.height).toBeCloseTo(541, -1);
  });
});

test("a phone keeps the full-width board", async ({ page, isMobile }) => {
  test.skip(!isMobile, "Phone layout only");
  const size = await open(page, nine, "Play", [412, 839]);
  expect(size.board.width).toBeGreaterThan(330);
  expect(size.overflow).toBe(false);
});
