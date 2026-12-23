import type { Page } from "@playwright/test";
import { newDesign } from "../src/document/newDesign";
import { writeDesign } from "../src/document/writeFile";
import { expect, test, type Designer } from "./designer";
import { fill, saved, text } from "./marks";

/** Send the layout's character and the physical position together. Synthetic presses have no default text input. */
type Modifiers = Pick<KeyboardEventInit, "altKey" | "shiftKey" | "ctrlKey" | "modifierAltGraph">;
async function press(page: Page, code: string, key: string, modifiers: Modifiers = {}) {
  return page.evaluate((init) => {
    const event = new KeyboardEvent("keydown", { ...init, bubbles: true, cancelable: true });
    document.activeElement!.dispatchEvent(event);
    return event.defaultPrevented;
  }, { code, key, ...modifiers });
}

async function open(designer: Designer, answer = "5") {
  const design = newDesign({ kind: "square", columns: 4, rows: 1 });
  design.end.set("text|g1/f:0,0", text(answer));
  design.end.set("fill|g1/f:1,0", fill("#ffcc44"));
  await designer.button("Player").click();
  await designer.chooseFile(writeDesign(design));
  await expect(designer.button("Write")).toHaveAttribute("aria-pressed", "true");
}

for (const [layout, five, shifted, two, shiftedTwo] of [
  ["AZERTY", "(", "5", "é", "2"],
  ["QWERTY", "5", "%", "2", "@"],
  ["QWERTZ", "5", "%", "2", '"'],
] as const) {
  test(`${layout} uses the number row for answers, both notes and switching tools`, async ({ designer, page }) => {
    await open(designer);
    await page.keyboard.press("Tab");
    await press(page, "Digit5", five);
    await expect(designer.sheet).toHaveText("5");
    await page.keyboard.press("Tab");
    await press(page, "Digit5", shifted, { shiftKey: true });
    await expect(designer.sheet.locator('[data-note="corner"]')).toHaveText("5");
    await press(page, "Digit5", five, { ctrlKey: true });
    await expect(designer.sheet.locator('[data-note="centre"]')).toHaveText("5");
    await press(page, "Digit2", shiftedTwo, { shiftKey: true });
    await expect(designer.sheet.locator('[data-note="corner"]')).toHaveText("25");
    await press(page, "Digit2", two, { altKey: true });
    await expect(designer.button("Shade")).toHaveAttribute("aria-pressed", "true");
  });
}

test("the number row keeps an offered letter, and a symbol can use a spare digit", async ({ designer, page }) => {
  await open(designer, "é★");
  await page.keyboard.press("Tab");
  await press(page, "Digit2", "é");
  await press(page, "Digit1", "&");
  await expect(designer.sheet).toHaveText("é★");
});

test("a capital from Caps Lock can use a lowercase key, and Help shows a safe way to write a centre note", async ({ designer, page }) => {
  await open(designer, "w");
  await page.keyboard.press("Tab");
  await page.keyboard.insertText("W");
  await expect(designer.sheet).toHaveText("w");
  await page.keyboard.press("Tab");
  const hints = page.getByRole("contentinfo");
  await expect(hints).toContainText("Shift+Space");
  await expect(hints).not.toContainText("Ctrl");
  await page.keyboard.press("Shift+Space");
  await page.keyboard.insertText("W");
  await expect(designer.sheet.locator('[data-note="centre"]')).toHaveText("w");
  await designer.button("Show me").click();
  const help = page.getByRole("region", { name: "Help" });
  await expect(help).toContainText("Space cycles modes");
  await expect(help).not.toContainText("Ctrl");
});

test("Back and Forward on the mouse make no mark or undo step", async ({ designer, page }) => {
  await open(designer);
  await designer.button("Shade").click();
  const [clientX, clientY] = await designer.at([1.5, 0.5]);
  for (const button of [3, 4]) {
    for (const type of ["pointerdown", "pointerup"]) {
      await designer.sheet.dispatchEvent(type, { button, clientX, clientY, pointerId: 1, pointerType: "mouse", isPrimary: true });
    }
    await expect(designer.button("Undo")).toBeDisabled();
    await designer.expectMarks([]);
  }
  await page.mouse.click(clientX, clientY);
  await designer.expectMarks(["fill|g1/f:1,0"]);
});

test("a mouse returning with no button down finishes Shade at the last pressed cell", async ({ designer, page }) => {
  await open(designer);
  await designer.button("Shade").click();
  await designer.sheet.evaluate((sheet) => {
    sheet.addEventListener("pointerdown", (event) => {
      sheet.setAttribute("data-pressed", String((event as PointerEvent).pointerId));
    }, { once: true });
  });
  await designer.press([0.5, 0.5]);
  await designer.move([1.5, 0.5]);
  const [clientX, clientY] = await designer.at([3.5, 0.5]);
  const pointerId = Number(await designer.sheet.getAttribute("data-pressed"));
  await designer.sheet.dispatchEvent("pointermove", { pointerId, pointerType: "mouse", buttons: 0, clientX, clientY });
  await page.mouse.move(clientX, clientY);
  await page.mouse.up();
  await designer.expectMarks(["fill|g1/f:0,0", "fill|g1/f:1,0"]);
  await designer.button("Undo").click();
  await designer.expectMarks([]);
});

test("Option shortcuts use the letter position, but Option and a number can type a bracket", async ({ designer, page }) => {
  await page.addInitScript(() => Object.defineProperty(navigator, "platform", { value: "MacIntel" }));
  await page.reload();
  const { button } = designer;
  const option = (code: string, key: string) => press(page, code, key, { altKey: true, modifierAltGraph: true });
  await expect(button("New")).toHaveAttribute("title", /⌥\+N/);
  await option("KeyN", "Dead");
  await expect(page.getByRole("dialog", { name: "New design" })).toBeVisible();
  await page.keyboard.press("Escape");
  // The browser hides it a moment before the page hears of it and takes keys again.
  await expect(page.locator("dialog")).toHaveCount(0);
  await option("KeyX", "≈");
  await expect(button("End")).toHaveAttribute("aria-pressed", "true");
  await option("KeyP", "π");
  await expect(button("Check")).toBeVisible();
  await button("Start").click();
  await page.keyboard.press("t");
  await designer.drag([[0.5, 0.5]]);
  await page.keyboard.type("a");
  expect(await option("Digit5", "[")).toBe(false);
  await page.keyboard.insertText("[");
  await page.keyboard.type("b");
  await page.keyboard.press("Enter");
  expect((await saved(designer)).get("text|g1/f:0,0")).toMatchObject({ text: "a[b" });
  await open(designer);
  await expect(button("Shade")).toContainText("⌥+2");
  await option("Digit2", "™");
  await expect(button("Shade")).toHaveAttribute("aria-pressed", "true");
});
