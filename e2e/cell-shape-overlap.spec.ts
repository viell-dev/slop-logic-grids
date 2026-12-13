import { expect, test } from "@playwright/test";
import { board, openApp, openPuzzleData, setMode } from "./helpers";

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

for (const runs of [false, true]) {
  test(`shape and area clues stay clear of side marks and ${runs ? "background crosses" : "color marks"}`, async ({ page }) => {
    await openApp(page);
    await openPuzzleData(page, runs ? {
      ...puzzle,
      rules: { ...puzzle.rules, runs: { ink: "blue", rows: [[], []], columns: [[], [], []] } },
    } : puzzle);
    for (const mode of ["Play", "Design"] as const) {
      await setMode(page, mode);
      const svg = board(page);
      await expect(svg.getByTestId("shape-badge")).toHaveCount(6);
      await expect(svg.locator(runs ? ".board__run-cross" : ".board__glyph")).toHaveCount(6);
      const overlaps = await svg.evaluate((root) => {
        const cells = [...root.querySelectorAll(".board__shape-tag, .board__area-tag, .board__run-cross, .board__glyph")];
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
