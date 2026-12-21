import { keyOf, type SymbolMark } from "../src/document/design";
import { DesignDocument } from "../src/document/document";
import { newDesign, newGrid } from "../src/document/newDesign";
import { readDesign } from "../src/document/readFile";
import { writeDesign } from "../src/document/writeFile";
import { partName, spokeName } from "../src/geometry/names";
import { expect, test } from "./designer";
import { dot } from "./marks";

const spot: SymbolMark = { look: { shape: "dot", ink: "#c8452f", size: 0.45 } };
const border = { look: { ink: "auto", width: 0.05, dash: "solid" } } as const;

test("choose where to copy the dots, correct a missing grid and solve on the right", async ({ designer, page }, info) => {
  const { button } = designer;
  const size = { kind: "square", columns: 3, rows: 3 } as const;
  const grid = newGrid(size, { dots: true, lines: "solid", frame: "thin" });
  const design = newDesign(size);
  design.title = "Copy the dots";
  design.rules = "Copy the red dots from the left grid to the same corners of the right grid.";
  design.grids.set("g1", { ...grid, name: "Original" });
  design.grids.set("copy", { ...grid, name: "Copy", at: [4, 0] });
  const points = [[1, 1], [1, 2], [2, 2]] as const;
  for (const { id, lattice } of new DesignDocument(design).fields.list) {
    for (const [x, y] of points) {
      const corner = lattice.corners(lattice.cell(y, x))[0]!;
      (id === "copy" ? design.end : design.start).set(keyOf("symbol", corner), spot);
    }
  }
  await designer.load(writeDesign(design));
  await expect(designer.message()).toContainText("Opened");
  await button("End").click();
  await button("Fit").click();
  await page.getByLabel("Where for Place").click();
  const panel = page.getByRole("region", { name: "Answer tools" });
  const original = panel.getByLabel("Original", { exact: true });
  const copy = panel.getByLabel("Copy", { exact: true });
  await expect(original).not.toBeChecked();
  await expect(copy).toBeChecked();
  await original.check();
  await copy.uncheck();
  await expect(panel).toContainText("0 of 3 marks");
  await expect(panel.getByRole("button", { name: /Place is off on this grid/ })).toBeVisible();
  await button("Use grids from End").click();
  await expect(panel).toContainText("3 of 3 marks");
  const places = panel.getByRole("group", { name: "Places" });
  await places.getByLabel("Cells", { exact: true }).check();
  await places.getByLabel("Corners").uncheck();
  await expect(panel).toContainText("0 of 3 marks");
  await expect(panel.getByRole("button", { name: /kind of place/ })).toBeVisible();
  await button("Undo").click();
  await expect(places.getByLabel("Corners")).toBeChecked();
  await expect(panel).toContainText("3 of 3 marks");
  await places.scrollIntoViewIfNeeded();
  await page.screenshot({ path: info.outputPath("where.png") });
  const saved = (await designer.save()).text;
  expect(JSON.parse(saved).version).toBe(10);
  expect(readDesign(saved).play?.answers?.Place).toEqual({ on: ["cell", "corner"] });
  await button("Play").click();
  await expect(page.getByText("Place works on Copy.")).toBeVisible();
  const aim = page.getByRole("combobox", { name: "Aim at" });
  await aim.selectOption("corner");
  await designer.drag([[2, 1]]);
  await expect(button("Undo")).toBeDisabled();
  for (const [x, y] of points) await designer.drag([[x + 4, y]]);
  await button("Check").click();
  await expect(page.getByText("Solved!", { exact: true })).toBeVisible();
  await page.screenshot({ path: info.outputPath("copy.png") });
  await button("End").click();
  await button("Play").click();
  await expect(aim).toHaveValue("corner");
});

test("aim at whole cells and at pieces, and show the cut in the picture help", async ({ designer, page }) => {
  const { button } = designer;
  const design = newDesign({ kind: "square", columns: 2, rows: 1 });
  for (const x of [0, 1]) for (const from of [0, 4]) {
    design.start.set(keyOf("border", spokeName("g1/f:" + x + ",0", from)), border);
  }
  design.end.set(keyOf("symbol", partName("g1/f:0,0", 0, 3)), dot);
  design.end.set("symbol|g1/f:1,0", dot);
  await designer.load(writeDesign(design));
  await expect(designer.message()).toContainText("Opened");
  await button("Play").click();
  await button("Fit").click();
  const aim = page.getByRole("combobox", { name: "Aim at" });
  await aim.selectOption("piece");
  await button("Show me").click();
  await expect(page.getByRole("region", { name: "Help" })).toContainText("Click or drag");
  await button("Close").click();
  await designer.drag([[0.75, 0.25]]);
  await aim.selectOption("cell");
  await designer.drag([[1.75, 0.25]]);
  await button("Check").click();
  await expect(page.getByText("Solved!", { exact: true })).toBeVisible();
});

test("turn off cuts, get a reason, then restore them without touching the border", async ({ designer, page }) => {
  const { button } = designer;
  const design = newDesign({ kind: "square", columns: 3, rows: 2 });
  design.end.set(keyOf("border", spokeName("g1/f:0,0", 0)), border);
  await designer.load(writeDesign(design));
  await expect(designer.message()).toContainText("Opened");
  await button("End").click();
  await page.getByLabel("Where for Trace").click();
  await page.getByLabel("Cuts through cells").uncheck();
  await expect(page.getByRole("button", { name: /Trace cannot cut through cells/ })).toBeVisible();
  await button("Play").click();
  await button("Show me").click();
  const help = page.getByRole("region", { name: "Help" });
  await expect(help).toContainText("Hold Shift for half sides");
  await expect(help).not.toContainText("Hold Shift for cuts");
  await button("Close").click();
  await button("End").click();
  await expect(page.getByLabel("Cuts through cells")).toBeVisible();
  await page.getByLabel("Cuts through cells").check();
  await expect(page.getByRole("region", { name: "Answer tools" })).toContainText("1 of 1 mark");
  const copy = readDesign((await designer.save()).text);
  expect(copy.play).toBeUndefined();
  expect(copy.end).toEqual(design.end);
});
