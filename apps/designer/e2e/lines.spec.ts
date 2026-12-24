import { expect, test, type Designer } from "./designer";

/** A grid of 4 × 4 squares with Line chosen by its key. Sheet points are in cells, from the upper left corner of the grid. */
const start = async (designer: Designer) => {
  await designer.create("Squares", { Columns: 4, Rows: 4 });
  await designer.page.keyboard.press("l");
  await expect(designer.tool("Line")).toHaveAttribute("aria-pressed", "true");
};

interface Saved { looks: Record<string, { ends?: string[] }>; start: Record<string, { look: string; runs: string[][] }> }
/** The lines of Start as the file has them: their runs, and the ends of their look. */
async function saved(designer: Designer): Promise<{ runs: string[][]; ends: string[] | undefined }[]> {
  const file = JSON.parse((await designer.save()).text) as Saved;
  return Object.entries(file.start)
    .filter(([key]) => key.startsWith("line|"))
    .map(([, line]) => ({ runs: line.runs.map((run) => run.map((stop) => stop.replace(/^g1\//, ""))), ends: file.looks[line.look]?.ends }));
}

test("a drag through cells draws one line, which goes on from its end, branches, and the right button erases", async ({ designer }) => {
  await start(designer);
  await designer.drag([[0.5, 0.5], [2.5, 0.5], [3.5, 1.5]]);
  await designer.expectMarks(["line|#1"]);
  // On from its end, and a branch from its middle: still one line.
  await designer.drag([[3.5, 1.5], [3.5, 2.5]]);
  await designer.drag([[1.5, 0.5], [1.5, 2.5]]);
  await designer.expectMarks(["line|#1"]);
  expect((await saved(designer)).map(({ runs }) => runs)).toEqual([[["f:0,0", "f:1,0", "f:2,0", "f:3,1", "f:3,2"], ["f:1,0", "f:1,1", "f:1,2"]]]);
  // The right button takes a piece of the top row away, and what is left falls into two lines.
  await designer.drag([[1.5, 0.5], [2.5, 0.5]], "right");
  await designer.expectMarks(["line|#1", "line|#2"]);
  await designer.drag([[0.5, 2.5], [0.5, 3.5]]);
  await designer.expectMarks(["line|#1", "line|#2", "line|#3"]);
});

test("the panel sets the stops and the ends, and Swap ends turns them round", async ({ designer, page }) => {
  await start(designer);
  await page.getByRole("radio", { name: "Corners" }).check();
  await page.getByRole("group", { name: "Starts with" }).getByRole("button", { name: "Bulb" }).click();
  await page.getByRole("group", { name: "Ends with" }).getByRole("button", { name: "Arrow" }).click();
  await designer.drag([[1.05, 1.05], [2, 1], [3, 1], [3, 2]]);
  await page.getByRole("button", { name: "Swap ends" }).click();
  await expect(page.getByRole("group", { name: "Starts with" }).getByRole("button", { name: "Arrow" })).toHaveAttribute("aria-pressed", "true");
  await designer.drag([[0.05, 3.05], [3, 3]]);
  expect(await saved(designer)).toEqual([
    { runs: [["v:1,1", "v:2,1", "v:3,1", "v:3,2"]], ends: ["bulb", "arrow"] },
    { runs: [["v:0,3", "v:1,3", "v:2,3", "v:3,3"]], ends: ["arrow", "bulb"] },
  ]);
});

test("a ring covers two cells, on a line that is drawn and on one that is selected", async ({ designer, page }) => {
  const saves = async () => {
    const file = JSON.parse((await designer.save()).text) as { start: Record<string, { over?: number }> };
    return Object.entries(file.start).filter(([key]) => key.startsWith("line|")).map(([, line]) => line.over);
  };
  await start(designer);
  // The choice is there only with an end that can cover several cells.
  await expect(page.getByRole("group", { name: "Cells under the ring" })).toBeHidden();
  await page.getByRole("group", { name: "Starts with" }).getByRole("button", { name: "Ring" }).click();
  await page.getByRole("group", { name: "Ends with" }).getByRole("button", { name: "Arrow" }).click();
  await designer.drag([[0.5, 0.5], [3.5, 0.5]]);
  await page.getByRole("group", { name: "Cells under the ring" }).getByRole("radio", { name: "2" }).check();
  await designer.drag([[0.5, 2.5], [3.5, 2.5]]);
  await designer.expectMarks(["line|#1", "line|#2"]);
  expect(await saves()).toEqual([undefined, 2]);
  // Select, the first line, and the same choice in the panel.
  await page.keyboard.press("v");
  await designer.drag([[2.5, 0.5]]);
  await page.getByRole("group", { name: "Cells under the ring" }).getByRole("radio", { name: "3" }).check();
  expect(await saves()).toEqual([3, 2]);
});

test("the keyboard draws a line where the arrows go, and Shift with an arrow goes on to the middle of a side", async ({ designer, page }) => {
  await start(designer);
  await designer.sheet.focus();
  await page.keyboard.press("ArrowRight");
  await expect(designer.where()).toContainText("centre of");
  await page.keyboard.press("Enter");
  await page.keyboard.press("ArrowRight");
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("Shift+ArrowRight");
  await page.keyboard.press("Enter");
  await designer.expectMarks(["line|#1"]);
  const [line] = await saved(designer);
  expect(line!.runs).toEqual([["f:0,0", "f:1,0", "f:1,1", "e:2,1,W"]]);
});

test("Alt draws one straight piece, through the cells it runs exactly through and on to a free point", async ({ designer, page }) => {
  await start(designer);
  await page.keyboard.down("Alt");
  await designer.drag([[0.5, 0.5], [3.4, 0.6], [2.5, 2.5]]);
  await designer.drag([[3.5, 0.5], [5.2, 1.3]]);
  await page.keyboard.up("Alt");
  await designer.expectMarks(["line|#1", "line|#2"]);
  expect((await saved(designer)).map(({ runs }) => runs)).toEqual([[["f:0,0", "f:1,1", "f:2,2"]], [["f:3,0", "@5.2,1.3"]]]);
});

test("Alt pressed during a drag goes straight from the last cell reached, and letting go of it traces on", async ({ designer, page }) => {
  await start(designer);
  await designer.press([0.5, 0.5]);
  await designer.move([1.5, 0.5], [1.6, 0.7]);
  // Alt during a drag is the line's alone: the browser does not also take it, to open its menu.
  await page.evaluate(() => {
    const seen: boolean[] = ((window as unknown as { altKept: boolean[] }).altKept = []);
    for (const type of ["keydown", "keyup"]) window.addEventListener(type, (event) => seen.push((event as KeyboardEvent).defaultPrevented));
  });
  await page.keyboard.down("Alt");
  await designer.move([3.5, 2.5]);
  // Alt is let go with the pointer still, and the trace goes on from the end of the piece.
  await page.keyboard.up("Alt");
  expect(await page.evaluate(() => (window as unknown as { altKept: boolean[] }).altKept)).toEqual([true, true]);
  await designer.move([3.5, 3.5]);
  await page.mouse.up();
  await designer.expectMarks(["line|#1"]);
  expect((await saved(designer)).map(({ runs }) => runs)).toEqual([[["f:0,0", "f:1,0", "f:2,1", "f:3,2", "f:3,3"]]]);
});
