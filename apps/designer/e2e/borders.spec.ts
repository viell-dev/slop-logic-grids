import { readFile } from "node:fs/promises";
import { keyOf } from "../src/document/design";
import { DesignDocument } from "../src/document/document";
import { newDesign, type Size } from "../src/document/newDesign";
import { readDesign } from "../src/document/readFile";
import { partName, spokeName, type Point } from "../src/geometry/names";
import { centreOf, middle, outlineOf, sidesOf, slicesOf, spokeEnd } from "../src/geometry/shape";
import { expect, test, type Designer } from "./designer";

/** The kinds of grid an author can make. Every gesture below works the same way on each of them. */
const KINDS: { name: "Squares" | "Triangles"; size: Size; fields: Record<string, number>; row: [line: number, from: number] }[] = [
  { name: "Squares", size: { kind: "square", columns: 8, rows: 5 }, fields: { Columns: 8, Rows: 5 }, row: [2, 1] },
  { name: "Triangles", size: { kind: "triangle", side: 3 }, fields: { "Cells along a side": 3 }, row: [2, 3] },
];

for (const { name, size, fields, row: [line, from] } of KINDS) {
  test.describe(name, () => {
    const { lattice } = new DesignDocument(newDesign(size)).fields.list[0]!;
    const cells = Array.from({ length: 5 }, (_, i) => lattice.cell(line, from + i));
    // The sides along the upper edge of the row, from left to right, and the corners between them.
    const along = cells.flatMap((cell) => {
      const outline = outlineOf(lattice, cell);
      const top = Math.min(...outline.map(([, y]) => y));
      const sides = sidesOf(lattice, cell);
      return outline.flatMap((a, i) => {
        const b = outline[(i + 1) % outline.length]!;
        return Math.abs(a[1] - top) < 1e-9 && Math.abs(b[1] - top) < 1e-9 ? [{ side: sides[i]!, ends: [a, b].sort((p, q) => p[0] - q[0]) }] : [];
      });
    }).sort((p, q) => p.ends[0]![0] - q.ends[0]![0]);
    const keys = along.map(({ side }) => keyOf("border", side));
    const corners: Point[] = [along[0]!.ends[0]!, ...along.map(({ ends }) => ends[1]!)];
    const start = async (designer: Designer) => {
      await designer.create(name, fields);
      await designer.page.keyboard.press("b");
    };

    test("a trace draws the sides on its way, backing up takes them back, the right button erases", async ({ designer }) => {
      await start(designer);
      await designer.press(corners[0]!);
      await designer.move(corners.at(-1)!);
      await designer.expectMarks(keys);
      await designer.move(corners[1]!);
      await designer.expectMarks(keys.slice(0, 1));
      await designer.page.mouse.up();
      await designer.drag([corners[0]!, corners.at(-1)!]);
      await designer.expectMarks([]);
      await designer.drag([corners[1]!, corners.at(-1)!]);
      await designer.drag([corners[0]!, corners.at(-1)!], "right");
      await designer.expectMarks([]);
      await designer.drag([corners[0]!]);
      await designer.expectMarks([]);
    });

    test("with Shift a trace cuts a cell through its centre, and Fill paints the pieces", async ({ designer, page }) => {
      await start(designer);
      const cell = cells[1]!;
      const outline = outlineOf(lattice, cell);
      const centre = centreOf(lattice, cell);
      const across = slicesOf(lattice, cell) / 2;
      await page.keyboard.down("Shift");
      await designer.drag([spokeEnd(outline, 0), centre, spokeEnd(outline, across)]);
      await page.keyboard.up("Shift");
      const cut = [0, across].map((spoke) => keyOf("border", spokeName(cell, spoke)));
      await designer.expectMarks(cut);
      await page.keyboard.press("f");
      const inside = middle(centre, middle(spokeEnd(outline, 0), spokeEnd(outline, 1)));
      await designer.drag([inside]);
      await designer.expectMarks([...cut, keyOf("fill", partName(cell, 0, across - 1))]);
    });

    test("the keyboard traces from corner to corner", async ({ designer, page }) => {
      await start(designer);
      await designer.sheet.focus();
      await page.keyboard.press("ArrowRight");
      await expect(designer.where()).toContainText("corner");
      await page.keyboard.press("Enter");
      await page.keyboard.press("ArrowRight");
      await page.keyboard.press("ArrowRight");
      await page.keyboard.press("Enter");
      // The sheet draws on the next frame, so the marks are read once they are there.
      await expect.poll(designer.marks).toHaveLength(2);
      const drawn = await designer.marks();
      expect(drawn.every((key) => key.startsWith("border|"))).toBe(true);
      await page.keyboard.press("ArrowRight");
      await designer.expectMarks(drawn);
      await page.keyboard.press("Control+z");
      await designer.expectMarks([]);
    });
  });
}

test("borders go on in grids with gaps and in clue blocks of the example", async ({ designer }) => {
  const text = await readFile(new URL("../examples/gaps-and-clues.json", import.meta.url), "utf8");
  await designer.load(text, "gaps-and-clues.json");
  await expect(designer.message()).toHaveText("Opened gaps-and-clues.json");
  const before = await designer.marks();
  expect(before.length).toBeGreaterThan(10);
  expect((await designer.save()).text).toBe(text);

  const document = new DesignDocument(readDesign(text));
  const onSheet = (id: string) => {
    const { at, unit } = document.fields.get(id)!;
    return ([x, y]: Point): Point => [at[0] + x * unit, at[1] + y * unit];
  };
  // Fit brings the grid of triangles into the window as well.
  await designer.page.keyboard.press("Control+0");
  await designer.page.keyboard.press("b");
  // Two slots of the clue block above the squares.
  const block = document.fields.get("g1.top")!;
  const slot = (line: number) => outlineOf(block.lattice, block.lattice.cell(line, 0)).map(onSheet("g1.top"));
  await designer.drag([slot(4)[0]!, slot(5)[1]!]);
  const sides = [4, 5].map((line) => sidesOf(block.lattice, block.lattice.cell(line, 0))[0]!);
  await designer.expectMarks([...before, ...sides.map((side) => keyOf("border", side))]);
  // A side of the triangles beyond their gap.
  const grid = document.fields.get("g2")!;
  const cell = grid.lattice.cell(4, 6);
  const outline = outlineOf(grid.lattice, cell).map(onSheet("g2"));
  await designer.drag([outline[0]!, outline[1]!]);
  await expect.poll(designer.marks).toContain(keyOf("border", sidesOf(grid.lattice, cell)[0]!));
});

test("the keyboard traces along the slanted outer edge of a clue block, and Blank takes away the line of its boxes", async ({ designer, page }) => {
  const text = await readFile(new URL("../examples/gaps-and-clues.json", import.meta.url), "utf8");
  await designer.load(text, "gaps-and-clues.json");
  await expect(designer.message()).toHaveText("Opened gaps-and-clues.json");
  const before = await designer.marks();
  const document = new DesignDocument(readDesign(text));
  const { lattice, at: [left, top] } = document.fields.get("g2.down")!;
  await page.keyboard.press("Control+0");
  await page.keyboard.press("b");
  await page.getByRole("radio", { name: "Blank" }).check({ force: true });
  // The right corner of the first clue of the last strip. From there the stroke runs along the outer side of the block.
  const line = Math.max(...[...document.fields.get("g2.down")!.cells].map((cell) => lattice.position(cell).line));
  const corner = outlineOf(lattice, lattice.cell(line, 0)).toSorted((a, b) => b[0] - a[0])[0]!;
  await page.mouse.move(...(await designer.at([left + corner[0], top + corner[1]])));
  await designer.sheet.focus();
  const boxes = () => designer.sheet.locator("[data-layer=printed] path").evaluateAll((paths) => paths.map((path) => path.getAttribute("d")).join(" "));
  const printed = await boxes();
  await page.keyboard.press("ArrowRight");
  await page.keyboard.press("Enter");
  await page.keyboard.press("ArrowRight");
  await page.keyboard.press("Enter");
  await expect.poll(async () => (await designer.marks()).length).toBe(before.length + 1);
  const [drawn] = (await designer.marks()).filter((key) => !before.includes(key));
  expect(drawn).toBe(`border|g2.down/e:${line};1,H`);
  await expect.poll(boxes).not.toBe(printed);
  await page.keyboard.press("Control+z");
  await expect.poll(boxes).toBe(printed);
});

test("two arrows held together trace a slanted side, also when the first arrow had begun on another side", async ({ designer, page }) => {
  const slanted = async (first: string, second: string) => {
    await designer.create("Triangles", { "Cells along a side": 3 });
    await page.keyboard.press("b");
    await designer.sheet.focus();
    await page.keyboard.press("ArrowRight");
    // A side of the same look lies to the right, so the first arrow alone would erase it.
    await page.keyboard.press("Enter");
    await page.keyboard.press("ArrowRight");
    await page.keyboard.press("Enter");
    // The sheet draws on the next frame, so the marks are read once they are there.
    await expect.poll(designer.marks).toHaveLength(1);
    const [side] = await designer.marks();
    await page.keyboard.press("ArrowLeft");
    await page.keyboard.press("Enter");
    await page.keyboard.down(first);
    await page.keyboard.down(second);
    await page.keyboard.up(second);
    await page.keyboard.up(first);
    await page.keyboard.press("Enter");
    await expect.poll(designer.marks).toHaveLength(2);
    const marks = await designer.marks();
    expect(marks).toContain(side);
    return marks;
  };
  const rightFirst = await slanted("ArrowRight", "ArrowDown");
  // The design before is left without saving.
  page.once("dialog", (dialog) => dialog.accept());
  expect(await slanted("ArrowDown", "ArrowRight")).toEqual(rightFirst);
});

test("undo takes the keyboard's cursor off a piece that is no longer there", async ({ designer, page }) => {
  await designer.create("Squares", { Columns: 4, Rows: 4 });
  await page.keyboard.press("b");
  await page.keyboard.down("Shift");
  await designer.drag([[1, 1], [1.5, 1.5], [2, 2]]);
  await page.keyboard.up("Shift");
  await page.keyboard.press("f");
  await designer.move([1.8, 1.2]);
  await designer.sheet.focus();
  await page.keyboard.press("ArrowRight");
  await expect(designer.where()).toContainText("piece");
  await page.keyboard.press("Control+z");
  await expect(designer.where()).not.toContainText("piece");
  await page.keyboard.press("Enter");
  await page.keyboard.press("Enter");
  await designer.expectMarks(["fill|g1/f:1,1"]);
});

test("a border on a clue line that the grid does not have is kept, and the rest opens", async ({ designer }) => {
  const file = JSON.parse(await readFile(new URL("../examples/gaps-and-clues.json", import.meta.url), "utf8"));
  file.start["border|g1.top/e:8;0,A"] = { look: "l1" };
  await designer.load(JSON.stringify(file), "missing-line.json");
  await expect(designer.message()).toHaveText("Opened missing-line.json");
  await designer.page.keyboard.press("Control+0");
  expect((await designer.save()).text).toContain('"border|g1.top/e:8;0,A"');
});
