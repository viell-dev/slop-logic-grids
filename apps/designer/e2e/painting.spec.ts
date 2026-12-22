import { keyOf } from "../src/document/design";
import { newDesign, type Size } from "../src/document/newDesign";
import { DesignDocument } from "../src/document/document";
import type { Point } from "../src/geometry/names";
import { centreOf } from "../src/geometry/shape";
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
    const keys = cells.map((cell) => keyOf("fill", cell));
    const centres = cells.map((cell): Point => centreOf(lattice, cell));
    const start = async (designer: Designer) => designer.create(name, fields);

    test("a fast drag paints every cell on its way, and backing up takes them back", async ({ designer }) => {
      await start(designer);
      await designer.press(centres[0]!);
      await designer.move(centres[4]!);
      await designer.expectMarks(keys);
      await designer.move(centres[1]!);
      await designer.expectMarks(keys.slice(0, 2));
      await designer.page.mouse.up();
      await designer.expectMarks(keys.slice(0, 2));
    });

    test("cells painted alike share one path on the sheet, which keeps the keys of their marks", async ({ designer }) => {
      await start(designer);
      await designer.drag([centres[0]!, centres[2]!]);
      await designer.expectMarks(keys.slice(0, 3));
      // A dense grid has thousands of fills, and an element for each would be thousands for the browser to keep.
      const paths = () => designer.sheet.locator("[data-keys]").evaluateAll((marks) => marks.map((mark) => [mark.tagName, mark.getAttribute("data-keys")]));
      expect(await paths()).toEqual([["path", keys.slice(0, 3).join(" ")]]);
      // One that is painted otherwise has a path of its own, and the others keep theirs.
      await designer.button("Teal").click();
      await designer.drag([centres[1]!]);
      await expect.poll(paths).toEqual([["path", [keys[0], keys[2]].join(" ")], ["path", keys[1]]]);
    });

    test("a click paints and clears, the right button only clears", async ({ designer }) => {
      await start(designer);
      await designer.drag([centres[1]!]);
      await designer.expectMarks([keys[1]!]);
      await designer.drag([centres[1]!]);
      await designer.expectMarks([]);
      await designer.drag([centres[0]!, centres[4]!]);
      await designer.button("Teal").click();
      await designer.drag([centres[1]!, centres[2]!]);
      await designer.drag([centres[0]!, centres[2]!], "right");
      await designer.expectMarks(keys.slice(3));
      await designer.drag([centres[1]!], "right");
      await designer.expectMarks(keys.slice(3));
    });

    test("a drag is one step back and one step forward", async ({ designer }) => {
      await start(designer);
      await designer.drag([centres[0]!, centres[2]!]);
      await designer.button("Red").click();
      await designer.drag([centres[1]!, centres[4]!]);
      await designer.expectMarks(keys);
      await designer.page.keyboard.press("Control+z");
      await designer.expectMarks(keys.slice(0, 3));
      await designer.button("Undo").click();
      await designer.expectMarks([]);
      await expect(designer.button("Undo")).toBeDisabled();
      await designer.page.keyboard.press("Control+y");
      await designer.page.keyboard.press("Control+Shift+z");
      await designer.expectMarks(keys);
      await expect(designer.button("Redo")).toBeDisabled();
    });

    test("Esc drops a drag, and the rest of it draws nothing", async ({ designer }) => {
      await start(designer);
      await designer.drag([centres[3]!]);
      await designer.press(centres[0]!);
      await designer.move(centres[2]!);
      await designer.expectMarks(keys.slice(0, 4));
      await designer.page.keyboard.press("Escape");
      await designer.expectMarks([keys[3]!]);
      await designer.move(centres[4]!, centres[1]!);
      await designer.page.mouse.up();
      await designer.expectMarks([keys[3]!]);
      await designer.page.keyboard.press("Control+z");
      await designer.expectMarks([]);
    });

    test("a drag that ends outside of the window keeps what it has drawn", async ({ designer, page }) => {
      await start(designer);
      await designer.press(centres[0]!);
      await designer.move(centres[2]!);
      await designer.expectMarks(keys.slice(0, 3));
      const [, y] = await designer.at(centres[2]!);
      await page.mouse.move(-40, y);
      await page.mouse.up();
      await expect(designer.button("Undo")).toBeEnabled();
      const after = await designer.marks();
      expect(after).toContain(keys[0]);
      await designer.move(centres[4]!);
      await designer.expectMarks(after);
      await page.keyboard.press("Control+z");
      await designer.expectMarks([]);
    });

    test("the keyboard alone draws, and says where it is", async ({ designer, page }) => {
      await start(designer);
      await designer.sheet.focus();
      await page.keyboard.press("ArrowRight");
      const first = await designer.where().textContent();
      await page.keyboard.press("Enter");
      await page.keyboard.press("ArrowRight");
      await page.keyboard.press("ArrowRight");
      await expect(designer.where()).not.toHaveText(first!);
      await expect(designer.where()).toContainText("navy");
      await page.keyboard.press("Enter");
      const drawn = [0, 1, 2].map((i) => keyOf("fill", lattice.cell(0, i + (name === "Triangles" ? 5 : 0))));
      await designer.expectMarks(drawn);
      await page.keyboard.press("ArrowRight");
      await designer.expectMarks(drawn);
      await page.keyboard.press("Control+z");
      await designer.expectMarks([]);
      // Esc puts the cursor away, then leaves the sheet, and Tab goes on to the controls after it.
      await page.keyboard.press("Escape");
      await page.keyboard.press("Escape");
      await expect(designer.sheet).not.toBeFocused();
      await page.keyboard.press("Tab");
      await expect(page.getByRole("complementary", { name: "Settings" }).locator(":focus")).toBeVisible();
    });

    test("a saved file opens again and saves with the same bytes", async ({ designer }) => {
      await start(designer);
      await designer.drag([centres[0]!, centres[3]!]);
      await designer.page.getByRole("textbox", { name: "Title" }).fill("Tide / Tables");
      await designer.page.keyboard.press("Enter");
      const first = await designer.save();
      expect(first.name).toBe("Tide Tables.json");
      await expect(designer.page.getByText("Saved", { exact: true })).toBeVisible();
      await designer.create("Squares", { Columns: 2, Rows: 2 });
      await designer.expectMarks([]);
      await designer.load(first.text);
      await designer.expectMarks(keys.slice(0, 4));
      expect((await designer.save()).text).toBe(first.text);
    });
  });
}

test("where two grids overlap, the paint of the later one lies on top, whichever grid was painted first", async ({ designer }) => {
  await designer.create("Squares", { Columns: 3, Rows: 1 });
  const file = JSON.parse((await designer.save()).text);
  // A second grid over the last two cells of the first, with its first cell painted.
  file.grids.g2 = { ...file.grids.g1, name: "Second grid", at: [1, 0], cells: [[0, 0, 2]] };
  file.looks = { ...file.looks, l9: { paint: "#2f9c95" } };
  file.start = { ...file.start, "fill|g2/f:0,0": { look: "l9" } };
  await designer.load(JSON.stringify(file));
  await designer.expectMarks(["fill|g2/f:0,0"]);
  await designer.drag([[0.5, 0.5]]);
  await designer.expectMarks(["fill|g1/f:0,0", "fill|g2/f:0,0"]);
  const paths = await designer.sheet.locator("[data-keys]").evaluateAll((marks) => marks.map((mark) => mark.getAttribute("data-keys")));
  expect(paths).toEqual(["fill|g1/f:0,0", "fill|g2/f:0,0"]);
});
