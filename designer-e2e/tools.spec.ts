import { expect, test } from "@playwright/test";
import { at, chooseTool, drag, open, openDesigner, save, stage, waitForStableGrid } from "./helpers";

test.use({ viewport: { width: 1024, height: 700 } });

test("the last chosen size carries over to new text, inspecting another label leaves it alone", async ({ page }, info) => {
  await openDesigner(page);
  const grid = await waitForStableGrid(page, 9, 9);
  const write = async (x: number, text: string) => {
    const point = at(grid, x, 1.5);
    await page.mouse.click(point.x, point.y);
    await expect(page.getByTestId("label-editor")).toBeFocused();
    await page.keyboard.insertText(text);
    await page.keyboard.press("Enter");
  };
  await write(0.5, "A");
  await write(1.5, "龍");
  await page.locator("#size").press("End");
  await write(2.5, "V");
  const height = (text: string) => stage(page).getByText(text, { exact: true }).getAttribute("font-size");
  expect(await height("V")).toBe(await height("龍"));
  await chooseTool(page, "Select");
  const a = at(grid, 0.5, 1.5);
  await page.mouse.click(a.x, a.y);
  await expect(page.locator("#size")).toHaveValue("0.55");
  await chooseTool(page, "Text");
  await write(3.5, "B");
  const { design } = await save(page, info.outputPath("sizes.json"));
  expect(design.start.labels.map((label) => label.size)).toEqual([0.55, 1, 1, 1]);
});

test("hover gives a small text caret or a faint cell tint and leaves existing labels alone", async ({ page }) => {
  await openDesigner(page);
  const grid = await waitForStableGrid(page, 9, 9);
  const point = at(grid, 2.5, 1.5);
  const hover = stage(page).locator("[data-hover]");
  await page.mouse.move(point.x, point.y);
  await expect(hover).toHaveAttribute("data-hover", "point");
  expect((await hover.boundingBox())!.width).toBeLessThanOrEqual(2);
  await page.mouse.click(point.x, point.y);
  await page.keyboard.type("A");
  await page.keyboard.press("Enter");
  for (const tool of ["Select", "Text", "Hand", "Border"] as const) {
    await chooseTool(page, tool);
    await page.mouse.move(point.x, point.y);
    await expect(hover).toHaveCount(0);
  }
  await chooseTool(page, "Fill");
  await page.mouse.move(point.x, point.y);
  await expect(hover).toHaveAttribute("data-hover", "fill");
  await expect(hover).toHaveCSS("stroke", "none");
  await expect(hover).toHaveCSS("fill", "rgba(35, 43, 56, 0.06)");
});

test("the custom picker stays in the window and applies colours independently", async ({ page }, info) => {
  await openDesigner(page);
  const trigger = page.getByRole("button", { name: "Custom colour" });
  const dialog = page.getByRole("dialog", { name: "Custom colour" });
  const hex = dialog.getByLabel("Hex colour");
  const apply = dialog.getByRole("button", { name: "Apply" });
  for (const [tool, height, color] of [["Fill", 700, "#477ccd"], ["Border", 420, "#b6426a"]] as const) {
    await page.setViewportSize({ width: 1024, height });
    await chooseTool(page, tool);
    await trigger.click();
    await expect(dialog).toBeVisible();
    for (const control of [dialog, dialog.getByLabel("Saturation and brightness"), hex, apply]) {
      await expect(control).toBeInViewport({ ratio: 1 });
    }
    const original = await hex.inputValue();
    await dialog.getByLabel("Saturation and brightness").click({ position: { x: 75, y: 58 } });
    await dialog.getByLabel("Hue").press("ArrowRight");
    await expect(hex).not.toHaveValue(original);
    // The canvas and tool shortcuts must leave keyboard input to the dialog.
    await page.keyboard.press("t");
    await expect(dialog).toBeVisible();
    await expect(page.getByTestId("drawing-canvas")).toHaveAttribute("data-tool", tool.toLowerCase());
    await page.keyboard.press("Escape");
    await expect(dialog).toBeHidden();
    await trigger.click();
    await expect(hex).toHaveValue(original);
    await hex.fill("invalid");
    await expect(apply).toBeDisabled();
    await hex.fill(color);
    await apply.click();
    await expect(dialog).toBeHidden();
    const grid = await waitForStableGrid(page, 9, 9);
    if (tool === "Fill") {
      const point = at(grid, 0.5, 0.5);
      await page.mouse.click(point.x, point.y);
    } else {
      await drag(page, [at(grid, 0, 0), at(grid, 2, 0), at(grid, 1, 0)]);
    }
  }
  const path = info.outputPath("colours.json");
  const { design } = await save(page, path);
  expect(design.start.fills["0,0"]).toBe("#477ccd");
  expect(design.start.borders["h,0,0"]?.color).toBe("#b6426a");
  await page.reload();
  await open(page, path);
  await expect(stage(page).locator('[data-layer="fill"]')).toHaveAttribute("fill", "#477ccd");
  await expect(stage(page).locator('[data-layer="border"]')).toHaveAttribute("stroke", "#b6426a");
});
