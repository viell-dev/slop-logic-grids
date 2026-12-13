import { expect, test } from "@playwright/test";
import { board, cell, openApp, openPuzzleData, setMode } from "./helpers";

// Two rows of three. Each row makes a straight region, so the four links in the
// rows and the three borders between rows all carry a zero and a color relation.
const ids = [0, 1, 2, 3, 4, 5];
const sides = [[0, 1], [1, 2], [3, 4], [4, 5], [0, 3], [1, 4], [2, 5]] as const;
const bar = { cells: [[0, 0], [1, 0], [2, 0]], transformations: "rotations" };
const puzzle = {
  version: 7,
  title: "Two straight rows",
  width: 3,
  height: 2,
  answerMode: "both",
  holes: [],
  colors: ids.map((id) => [id, "yellow"]),
  edges: sides.map(([a, b]) => [a, b, b - a === 1 ? "open" : "border"]),
  relations: sides.map(([a, b]) => [a, b, "same"]),
  areas: ids.map((id) => [id, 3]),
  differences: sides.map(([a, b]) => [a, b, 0]),
  shapes: ids.map((id) => [id, bar]),
  rules: { alternate: false, regionSize: null, regionShape: null, runs: null },
};

test("a highlighted shape does not follow its letter to another puzzle", async ({ page }) => {
  await openApp(page);
  await openPuzzleData(page, puzzle);
  await page.getByTestId("notice-info").getByRole("button", { name: "Dismiss" }).click();
  const show = page.getByTestId("show-shape");
  await show.click();
  await expect(board(page).getByTestId("shape-ring")).toHaveCount(6);

  const elbow = { ...bar, cells: [[0, 0], [1, 0], [1, 1]] };
  await openPuzzleData(page, { ...puzzle, title: "Two elbows", shapes: [[0, elbow]], edges: [] });
  await expect(board(page).getByTestId("shape-badge")).toHaveCount(1);
  await expect(show).toHaveAttribute("aria-pressed", "false");
  await expect(board(page).getByTestId("shape-ring")).toHaveCount(0);
});

const paths = ids.map((id) => ({
  target: { kind: "path", cells: [id, (id + 3) % 6] },
  color: "yellow",
  count: 2,
  display: "solid",
}));

for (const withPaths of [false, true]) {
  for (const runs of [false, true]) {
    const marks = runs ? "background crosses" : "color marks";
    const clues = withPaths ? "shape, area and path" : "shape and area";
    test(`${clues} clues stay clear of side marks and ${marks}`, async ({ page }) => {
      await openApp(page);
      await openPuzzleData(page, {
        ...puzzle,
        ...(withPaths && { version: 8, counts: paths }),
        ...(runs && { rules: { ...puzzle.rules, runs: { ink: "blue", rows: [[], []], columns: [[], [], []] } } }),
      });
      for (const mode of ["Play", "Design"] as const) {
        await setMode(page, mode);
        const svg = board(page);
        await expect(svg.getByTestId("shape-badge")).toHaveCount(6);
        await expect(svg.getByTestId("count-badge")).toHaveCount(withPaths ? 6 : 0);
        await expect(svg.locator(runs ? ".board__run-cross" : ".board__glyph")).toHaveCount(6);
        const overlaps = await svg.evaluate((root) => {
          const cells = [...root.querySelectorAll(".board__shape-tag, .board__area-tag, .board__run-cross, .board__glyph, .count-badge__tag")];
          const sides = root.querySelectorAll(".board__relation circle, .board__bridge, .board__difference-badge");
          const hits = [];
          for (const [i, mark] of cells.entries()) {
            const a = mark.getBoundingClientRect();
            for (const other of [...cells.slice(i + 1), ...sides]) {
              const b = other.getBoundingClientRect();
              if (a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom) {
                hits.push([mark.outerHTML, other.outerHTML]);
              }
            }
          }
          return hits;
        });
        expect(overlaps).toEqual([]);
      }
    });
  }
}

for (const target of ["row", "path"] as const) {
  test(`all 64 counts sharing a ${target} are reachable without shrinking the cells`, async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 800 });
    await openApp(page);
    const row = { target: { kind: "row", index: 0 }, color: "yellow", count: 3, display: "start" };
    const counts = Array.from({ length: 64 }, () => target === "row" ? row : paths[0]);
    await openPuzzleData(page, { ...puzzle, version: 8, counts });
    const svg = board(page);
    const labels = svg.getByTestId(target === "row" ? "count-label" : "count-badge");
    const show = page.getByTestId("show-count");
    await expect(show).toHaveCount(64);
    await expect(labels).toHaveCount(target === "row" ? 3 : 1);
    await show.last().click();
    await expect(labels.last()).toHaveAttribute("data-index", "63");
    await expect(svg.getByTestId("count-ring")).toHaveCount(target === "row" ? 3 : 2);
    const start = cell(page, "A1");
    await svg.scrollIntoViewIfNeeded();
    await expect(start).toBeInViewport();
    expect((await start.boundingBox())!.width).toBeGreaterThanOrEqual(26);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(360);
  });
}
