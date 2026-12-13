import { expect, test, type Locator } from "@playwright/test";
import { analyze, board, openApp, openPuzzleData, setMode } from "./helpers";

// Two cells of one color with a zero between them. The only choice left is the border.
const pair = {
  version: 6,
  title: "Equal neighbors",
  width: 2,
  height: 1,
  answerMode: "both",
  holes: [],
  colors: [[0, "blue"]],
  edges: [],
  relations: [[0, 1, "same"]],
  areas: [],
  differences: [[0, 1, 0]],
  rules: { alternate: false, regionSize: null, regionShape: null, runs: null },
};

async function expectSeparateMarks(container: Locator, count: number): Promise<void> {
  const marks = container.locator(
    ".board__difference-badge, .board__relation circle, .board__bridge, .board__diff-mark, .board__pin",
  );
  await expect(marks).toHaveCount(count);
  const collisions = await marks.evaluateAll((elements) => {
    const boxes = elements.map((element) => element.getBoundingClientRect());
    const hits: string[] = [];
    for (const [i, a] of boxes.entries()) {
      for (const [j, b] of boxes.entries()) {
        if (j <= i) continue;
        if (a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top) {
          hits.push(`${elements[i]!.outerHTML} overlaps ${elements[j]!.outerHTML}`);
        }
      }
    }
    return hits;
  });
  expect(collisions).toEqual([]);
}

test("the mark comparing two answers leaves both clues readable", async ({ page }) => {
  await openApp(page);
  await openPuzzleData(page, pair);
  await setMode(page, "Design");
  await analyze(page, "multiple");
  const solutions = page.locator("figure").filter({ has: page.locator(".board__diff-mark") });
  await expect(solutions).toHaveCount(2);
  for (const solution of await solutions.all()) await expectSeparateMarks(solution, 4);
});

test("links on perpendicular sides stay clear of each other and fixed colors", async ({ page }) => {
  await openApp(page);
  const sides = [[0, 1], [0, 2], [1, 3], [2, 3]];
  const puzzle = {
    ...pair,
    height: 2,
    colors: [0, 1, 2, 3].map((id) => [id, "blue"]),
    edges: sides.map((side) => [...side, "open"]),
    relations: sides.map((side) => [...side, "same"]),
    differences: sides.map((side) => [...side, 0]),
    rules: { ...pair.rules, runs: { ink: "blue", rows: [[2], [2]], columns: [[2], [2]] } },
  };
  await openPuzzleData(page, puzzle);
  await expectSeparateMarks(board(page), 16);
  await page.reload();
  await openPuzzleData(page, { ...puzzle, title: "Links without color relations", relations: [] });
  await expectSeparateMarks(board(page), 12);
});
