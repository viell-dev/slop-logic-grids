import { newDesign } from "../src/document/newDesign";
import { readDesign } from "../src/document/readFile";
import { writeDesign } from "../src/document/writeFile";
import { expect, test } from "./designer";
import { fill, text, thermometer } from "./marks";

test("set a palette using Fill without touching End, find a missing choice and solve in two colours", async ({ designer, page }, info) => {
  const { button } = designer;
  const design = newDesign({ kind: "square", columns: 5, rows: 5 });
  design.title = "Four corners";
  design.rules = "Colour the four corner squares. Use any colours you like.";
  design.start.set("text|g1/f:2,2", text("4"));
  for (const x of [0, 4]) for (const y of [0, 4]) design.end.set("fill|g1/f:" + x + "," + y, fill("#c8452f"));
  await designer.load(writeDesign(design));
  await expect(designer.message()).toContainText("Opened");
  await button("End").click();
  await button("Fit").click();
  await designer.tool("Fill").click();
  const panel = page.getByRole("region", { name: "Answer tools" });
  await button("Blue").click();
  await panel.getByRole("button", { name: /Add to Shade/ }).click();
  await expect(panel.getByRole("button", { name: /Already in Shade/ })).toBeDisabled();
  await button("Remove red").click();
  await expect(panel).toContainText("0 of 4 marks");
  await expect(panel.getByRole("button", { name: /does not offer this paint/ })).toBeVisible();
  await panel.getByLabel("Any colour counts as filled").check();
  await expect(panel).toContainText("4 of 4 marks");
  await button("Teal").click();
  await panel.getByRole("button", { name: /Add to Shade/ }).click();
  await panel.getByLabel("Any colour counts as filled").scrollIntoViewIfNeeded();
  await page.screenshot({ path: info.outputPath("palette.png") });
  const saved = (await designer.save()).text;
  expect(JSON.parse(saved).version).toBe(9);
  const reopened = readDesign(saved);
  expect(reopened.end).toEqual(design.end);
  expect(reopened.play?.answers?.Shade?.choices).toHaveLength(2);
  await button("Play").click();
  await expect(page.getByText("Any colour counts as filled.")).toBeVisible();
  for (const [x, colour] of [[0.5, "teal"], [4.5, "blue"]] as const) {
    await button(colour).click();
    for (const y of [0.5, 4.5]) await designer.drag([[x, y]]);
  }
  await button("Check").click();
  await expect(page.getByText("Solved!", { exact: true })).toBeVisible();
  await page.screenshot({ path: info.outputPath("coloured.png") });
  await button("End").click();
  await button("Use choices from End").click();
  await expect(panel.getByRole("img", { name: "red" })).toBeVisible();
  await expect(panel.getByLabel("Any colour counts as filled")).toBeChecked();
});

test("Connect can check each drag from its bulb, with a matching example in Help", async ({ designer, page }, info) => {
  const { button } = designer;
  const design = newDesign({ kind: "square", columns: 5, rows: 3 });
  design.title = "From A to B";
  design.rules = "Draw a single straight line from A to B.";
  design.start.set("text|g1/f:0,1", text("A"));
  design.start.set("text|g1/f:4,1", text("B"));
  design.end.set("line|#1", thermometer("0,1", "1,1", "2,1", "3,1", "4,1"));
  await designer.load(writeDesign(design));
  await expect(designer.message()).toContainText("Opened");
  await button("End").click();
  const panel = page.getByRole("region", { name: "Answer tools" });
  await panel.getByRole("combobox", { name: "Compare" }).selectOption("lines");
  await panel.getByLabel("Count direction from the arrow or bulb").check();
  await button("Play").click();
  await button("Fit").click();
  await button("Show me").click();
  await expect(page.getByRole("region", { name: "Help" })).toContainText("Drag from the bulb end");
  await button("Close").click();
  await designer.drag([[4.5, 1.5], [0.5, 1.5]]);
  await button("Check").click();
  await expect(page.getByText("This does not match the saved answer.")).toBeVisible();
  await button("Undo").click();
  await designer.drag([[0.5, 1.5], [4.5, 1.5]]);
  await button("Check").click();
  await expect(page.getByText("Solved!", { exact: true })).toBeVisible();
  await page.screenshot({ path: info.outputPath("directed.png") });
});

test("add drawing tools without a saved answer and remove them again", async ({ designer, page }) => {
  const { button } = designer;
  await button("End").click();
  const panel = page.getByRole("region", { name: "Answer tools" });
  const before = (await designer.save()).text;
  for (const [tool, answer] of [["Fill", "Shade"], ["Symbol", "Place"], ["Border", "Trace"], ["Line", "Connect"]] as const) {
    await designer.tool(tool).click();
    await panel.getByRole("button", { name: new RegExp("Add " + answer) }).click();
  }
  await button("+ Add Divide").click();
  await button("Play").click();
  for (const name of ["Shade", "Place", "Trace", "Connect", "Divide"]) await button(name).click();
  await button("Check").click();
  await expect(page.getByText("There is nothing to check.")).toBeVisible();
  await button("End").click();
  for (const name of ["Shade", "Place", "Trace", "Connect", "Divide"]) await button("Remove " + name).click();
  expect((await designer.save()).text).toBe(before);
});
