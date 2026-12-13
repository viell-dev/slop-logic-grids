import { expect, test } from "@playwright/test";
import { answerModeButton, cell, expectSide, openApp, side } from "./helpers";

for (const editor of ["difference", "shape", "runs", "count", "mode change"] as const) {
  test(`Undo works immediately after canceling a ${editor} dialog`, async ({ page }) => {
    await openApp(page);
    if (editor === "runs") await page.getByTestId("runs-switch").check();
    const edge = side(page, "A1", "B1");
    await edge.press("b");
    await expectSide(page, "A1", "B1", "fixed border");

    switch (editor) {
      case "difference":
        await edge.press("g");
        break;
      case "shape":
        await cell(page, "A1").press("s");
        break;
      case "runs":
        await page.getByTestId("edit-runs").click();
        break;
      case "count":
        await page.getByTestId("add-count").click();
        break;
      case "mode change":
        await answerModeButton(page, "Colors").click();
        break;
    }

    // Escape requests cancellation. Dispatch Undo in the same turn, after focus returns but
    // before the browser delivers the queued close event. Separate key presses can miss this gap.
    const dialog = page.getByRole("dialog");
    await expect(dialog).toBeVisible();
    const handled = await dialog.evaluate((element) => {
      if (!(element instanceof HTMLDialogElement)) throw new Error("Expected a native dialog");
      element.requestClose();
      const undo = new KeyboardEvent("keydown", { key: "z", ctrlKey: true, cancelable: true, bubbles: true });
      document.activeElement?.dispatchEvent(undo);
      return undo.defaultPrevented;
    });
    expect(handled).toBe(true);
    await expect(dialog).toHaveCount(0);
    await expectSide(page, "A1", "B1", "no clue");
  });
}
