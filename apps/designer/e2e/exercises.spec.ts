/**
 * The exercises of the plan, drawn from New with ideal aim. An action is a click, a drag or a key press, and pointing
 * that a tool aims by without a click is counted apart. The finished drawing is kept in `examples/`, so that the count
 * can be repeated and the drawing opened.
 */
import { readFile } from "node:fs/promises";
import type { Point } from "../src/geometry/names";
import { expect, test } from "./designer";

test("the layered 5 × 5 takes at most 100 actions from New, without its clue blocks, which come with slice 7", async ({ designer, page }) => {
  let actions = 0;
  const act = async (run: () => Promise<unknown>) => {
    actions += 1;
    await run();
  };
  const key = (name: string) => act(() => page.keyboard.press(name));
  /** Characters typed one key each. */
  const type = async (text: string) => { for (const character of text) await key(character); };
  const click = (point: Point) => act(() => designer.drag([point]));
  const drag = (...points: Point[]) => act(() => designer.drag(points));
  const pick = (name: string) => act(() => page.getByRole("navigation", { name: "Toolset" }).getByRole("button", { name }).click());

  await act(() => designer.button("New").click());
  const dialog = page.getByRole("dialog", { name: "New design" });
  await act(() => dialog.getByLabel("Columns", { exact: true }).click());
  await key("Control+a");
  await type("5");
  await key("Tab");
  await type("5");
  await act(() => dialog.getByRole("button", { name: "Create" }).click());

  // Four cages with their totals, from Number grids. The total waits for its digits after each drag.
  await key("5");
  for (const [cells, total] of [
    [[[0.5, 0.5], [1.5, 0.5]], "3"],
    [[[3.5, 0.5], [4.5, 0.5], [4.5, 1.5]], "15"],
    [[[0.5, 3.5], [0.5, 4.5], [1.5, 4.5]], "11"],
    [[[3.5, 4.5], [4.5, 4.5], [4.5, 3.5]], "8"],
  ] as [Point[], string][]) {
    await drag(...cells);
    await type(total);
  }
  await key("Enter");
  // A bent line with Line as it starts, then two thermometers beside it. A ready-made tool sets every setting of its
  // rail tool, so Line keeps the thermometers' look after them.
  await key("l");
  await drag([0.5, 1.5], [0.5, 2.5], [1.5, 2.5]);
  await key("6");
  await drag([1.5, 1.5], [2.5, 1.5], [3.5, 1.5]);
  await drag([1.5, 3.5], [2.5, 3.5], [3.5, 3.5]);
  // A grey cell, and a chevron on each of its sides that points away from it, as the click beside the side aims.
  await key("f");
  await act(() => page.locator("fieldset", { hasText: "Colour" }).getByRole("button", { name: "Grey", exact: true }).click());
  await click([2.5, 2.5]);
  await key("0");
  for (const point of [[2.5, 1.9], [3.1, 2.5], [2.5, 3.1], [1.9, 2.5]] as Point[]) await click(point);
  // Four dots on sides, two white and two black.
  await key("8");
  await click([4.5, 2]);
  await click([0.5, 1]);
  await key("9");
  await click([1, 0.5]);
  await click([3.5, 4]);
  // Four letters on sides, small enough to sit there.
  await key("3");
  for (const [point, letter] of [[[2, 0.5], "X"], [[4, 3.5], "V"], [[0.5, 3], "X"], [[2.5, 4], "V"]] as [Point, string][]) {
    await click(point);
    await type(letter);
  }
  // Three ringed numbers on corners. Taking up a tool writes what was typed.
  await pick("Ringed number");
  for (const [point, number] of [[[4, 1], "4"], [[1, 3], "2"], [[3, 4], "1"]] as [Point, string][]) {
    await click(point);
    await type(number);
  }
  await key("Escape");

  const saved = JSON.parse((await designer.save()).text) as Record<string, unknown>;
  const kept = JSON.parse(await readFile(new URL("../examples/layered-5x5.json", import.meta.url), "utf8")) as Record<string, unknown>;
  // The file of the example has a name and says what it is.
  expect({ ...saved, id: kept.id, title: kept.title, rules: kept.rules }).toEqual(kept);
  expect(actions).toBeLessThanOrEqual(100);
  test.info().annotations.push({ type: "actions", description: `${actions} actions, no pointing` });
});

test("the perforated grid takes at most 100 actions from New: nine holes, walls with a diamond on each, sixteen small clues", async ({ designer, page }) => {
  let actions = 0;
  const act = async (run: () => Promise<unknown>) => {
    actions += 1;
    await run();
  };
  const key = (name: string) => act(() => page.keyboard.press(name));
  const click = (point: Point) => act(() => designer.drag([point]));
  const drag = (...points: Point[]) => act(() => designer.drag(points));
  const panel = page.getByRole("complementary", { name: "Settings" });

  // Ten columns and nine rows, dragged over the picture of New from the first cell to the last.
  await act(() => designer.button("New").click());
  const dialog = page.getByRole("dialog", { name: "New design" });
  const picture = dialog.locator(".picture svg");
  const inPicture = ([x, y]: Point) =>
    picture.evaluate((svg: SVGSVGElement, [x, y]) => {
      const p = new DOMPoint(x * 56, y * 56).matrixTransform(svg.getScreenCTM()!);
      return [p.x, p.y] as Point;
    }, [x, y] as const);
  const [from, to] = [await inPicture([0.5, 0.5]), await inPicture([9.5, 8.5])];
  await act(async () => {
    await page.mouse.move(...from);
    await page.mouse.down();
    await page.mouse.move(...to);
    await page.mouse.up();
  });
  await act(() => dialog.getByRole("button", { name: "Create" }).click());

  // Ruled, and nine holes in three rows, the middle row a column further on.
  await key("g");
  await act(() => panel.getByRole("button", { name: "Ruled" }).click());
  for (const [x, y] of [[1, 1], [4, 1], [7, 1], [2, 4], [5, 4], [8, 4], [1, 7], [4, 7], [7, 7]] as Point[]) await click([x + 0.5, y + 0.5]);

  // Twelve walls from Number grids, each one or three sides long, so that a side is in the middle of each.
  const walls: [Point, Point][] = [
    [[3, 0], [3, 1]], [[6, 0], [6, 3]], [[9, 1], [10, 1]], [[0, 3], [3, 3]], [[7, 3], [10, 3]], [[4, 3], [4, 4]],
    [[7, 4], [7, 5]], [[0, 6], [1, 6]], [[3, 5], [3, 8]], [[5, 6], [8, 6]], [[9, 6], [9, 9]], [[6, 8], [6, 9]],
  ];
  await key("4");
  for (const [start, end] of walls) await drag(start, end);
  // A diamond on the middle of each wall, from Symbol with its shape chosen once. The wall stops at the diamond.
  await key("s");
  await act(() => panel.getByRole("button", { name: "diamond", exact: true }).click());
  for (const [[a, b], [c, d]] of walls) await click([(a + c) / 2, (b + d) / 2]);

  // Sixteen small numbers in cells. Each takes a click and its digit, and Esc ends the typing.
  await key("3");
  const clues: [Point, string][] = [
    [[1, 0], "2"], [[8, 0], "1"], [[0, 2], "3"], [[5, 2], "1"], [[9, 2], "2"], [[3, 3], "1"], [[6, 3], "2"], [[1, 4], "2"],
    [[4, 5], "3"], [[7, 5], "1"], [[9, 5], "2"], [[2, 6], "1"], [[6, 7], "2"], [[0, 8], "1"], [[3, 8], "2"], [[8, 8], "3"],
  ];
  for (const [[x, y], digit] of clues) {
    await click([x + 0.5, y + 0.5]);
    await key(digit);
  }
  await key("Escape");

  const saved = JSON.parse((await designer.save()).text) as Record<string, unknown>;
  const kept = JSON.parse(await readFile(new URL("../examples/perforated-grid.json", import.meta.url), "utf8")) as Record<string, unknown>;
  expect({ ...saved, id: kept.id, title: kept.title, rules: kept.rules }).toEqual(kept);
  expect(actions).toBeLessThanOrEqual(100);
  test.info().annotations.push({ type: "actions", description: `${actions} actions, no pointing` });
});
