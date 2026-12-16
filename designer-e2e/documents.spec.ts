import { expect, test } from "@playwright/test";
import {
  DESKTOP_SIZES,
  at,
  chooseTool,
  freshPage,
  newDesign,
  notice,
  open,
  openDesigner,
  save,
  saveState,
  setTitle,
  showSide,
  stage,
  typeRules,
  waitForStableGrid,
  writeText,
} from "./helpers";

const COLS = 7;
const ROWS = 4;
const TITLE = "Ξ 数独 ✓ Café — 🧩";
const RULES = "Shade cells so each row has one ✓.\nNumbers outside the grid count shaded cells — “à la ½”.";
const IN_GRID = "数 7";
const OFF_GRID = "Σ←🙂";
const END_ONLY = "Ende ✔";

/** Places a label with the Text tool by clicking at cell coordinates and typing. */
async function placeLabel(page: import("@playwright/test").Page, x: number, y: number, text: string): Promise<void> {
  const grid = await waitForStableGrid(page, COLS, ROWS);
  const point = at(grid, x, y);
  await page.mouse.click(point.x, point.y);
  await page.keyboard.type(text);
  await page.keyboard.press("Enter");
  await expect(stage(page).getByText(text, { exact: true })).toBeVisible();
}

for (const size of DESKTOP_SIZES) {
  test.describe(`at ${size.width}×${size.height}`, () => {
    test.use({ viewport: size });

    test("Unicode labels, rules and an independent End survive save and reopen", async ({ page, browser }, info) => {
      await openDesigner(page);
      // The designer uses the window, uncapped, at every desktop size.
      const shell = await page.locator(".studio").boundingBox();
      expect(shell?.width).toBeGreaterThan(size.width - 2);
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(size.width);

      await newDesign(page, COLS, ROWS);
      await setTitle(page, TITLE);
      await typeRules(page, RULES);

      await chooseTool(page, "Text");
      await placeLabel(page, 2.5, 1.5, IN_GRID);
      // Off the grid: to the left of the first column, as a row clue would sit.
      await placeLabel(page, -0.6, 2.5, OFF_GRID);

      // Copy Start to End, then edit End only.
      await page.getByRole("complementary", { name: "Inspector" }).getByRole("button", { name: "Copy Start to End" }).click();
      await expect(page.getByRole("radio", { name: "End" })).toHaveAttribute("aria-checked", "true");
      await expect(stage(page)).toHaveAccessibleName("End drawing");
      await expect(stage(page).getByText(IN_GRID, { exact: true })).toBeVisible();
      await placeLabel(page, 5.5, 0.5, END_ONLY);

      await showSide(page, "Start");
      await expect(stage(page).getByText(END_ONLY, { exact: true })).toHaveCount(0);
      await expect(stage(page).getByText(OFF_GRID, { exact: true })).toBeVisible();
      await expect(saveState(page)).toHaveText("Unsaved changes");

      const path = info.outputPath("design.json");
      const { design, name } = await save(page, path);
      expect(name).toBe("ξ-数独-café.json");
      expect(Object.keys(design).sort()).toEqual(["end", "format", "grid", "rules", "start", "title", "version"]);
      expect(design).toMatchObject({ format: "logic-grids-design", version: 3, title: TITLE, rules: RULES });
      expect(design.grid).toEqual({
        kind: "square",
        cols: COLS,
        rows: ROWS,
        layout: { gap: 0, added: [], removed: [] },
      });
      const startTexts = design.start.labels.map((label) => label.text).sort();
      expect(startTexts).toEqual([IN_GRID, OFF_GRID].sort());
      expect(design.end?.labels.map((label) => label.text).sort()).toEqual([END_ONLY, IN_GRID, OFF_GRID].sort());
      expect(design.start.labels.map((label) => label.color)).toEqual(["auto", "auto"]);
      const offGrid = design.start.labels.find((label) => label.text === OFF_GRID)!;
      expect(offGrid.x).toBeLessThan(0);
      const inGrid = design.start.labels.find((label) => label.text === IN_GRID)!;
      expect(inGrid.x).toBeCloseTo(2.5, 0);
      expect(inGrid.y).toBeCloseTo(1.5, 0);

      // Reopen in a context that shares nothing with the one that saved.
      const fresh = await freshPage(browser, size, new URL("./", page.url()).href);
      try {
        const other = fresh.page;
        await openDesigner(other);
        await open(other, path);
        await expect(notice(other)).toContainText("Opened");
        await expect(other.getByRole("textbox", { name: "Design title" })).toHaveValue(TITLE);
        await expect(other.getByRole("textbox", { name: "Rules" })).toHaveValue(RULES);
        await expect(stage(other)).toHaveAccessibleName("Start drawing");
        await expect(stage(other).getByText(OFF_GRID, { exact: true })).toBeVisible();
        await expect(stage(other).getByText(END_ONLY, { exact: true })).toHaveCount(0);
        await showSide(other, "End");
        await expect(stage(other).getByText(END_ONLY, { exact: true })).toBeVisible();
        await expect(stage(other).getByText(IN_GRID, { exact: true })).toBeVisible();
        await expect(saveState(other)).toHaveText(/^Saved · /);
        // Saving the reopened design writes the same document.
        const again = await save(other, info.outputPath("again.json"));
        expect(again.design).toEqual(design);
      } finally {
        await fresh.context.close();
      }
    });
  });
}

test.describe("files that cannot be opened", () => {
  test.use({ viewport: { width: 1440, height: 900 } });

  test("leave the current work, history and unsaved state alone", async ({ page }, info) => {
    await openDesigner(page);
    await newDesign(page, COLS, ROWS);
    await setTitle(page, "Keep me ✓");
    await typeRules(page, "Unsaved rules ½");
    await chooseTool(page, "Text");
    await placeLabel(page, 1.5, 1.5, "留");
    const undo = page.getByRole("button", { name: "Undo" });
    await expect(undo).toBeEnabled();

    const drawing = { fills: {}, borders: {}, labels: [], regions: [], diagonals: {} };
    /** A valid version 3 file once its grid is square, so a refusal can only be about the grid's kind. */
    const ofKind = (kind: string) =>
      JSON.stringify({
        format: "logic-grids-design",
        version: 3,
        title: "Lantern rows",
        rules: "",
        grid: { kind, cols: 2, rows: 2, layout: { gap: 0, added: [], removed: [] } },
        start: drawing,
        end: null,
      });

    const bad = [
      ["broken.json", "{ not json"],
      ["other.json", JSON.stringify({ format: "something-else", version: 1 })],
      ["future.json", JSON.stringify({ format: "logic-grids-design", version: 99 })],
      ["unknown-grid.json", ofKind("woven")],
      [
        "bad-cell.json",
        JSON.stringify({
          format: "logic-grids-design",
          version: 1,
          title: "x",
          rules: "",
          cols: 2,
          rows: 2,
          start: { fills: { "5,5": "#ffffff" }, borders: {}, labels: [] },
          end: null,
        }),
      ],
    ] as const;
    for (const [name, text] of bad) {
      const path = await writeText(info.outputPath(name), text);
      await open(page, path, true);
      await expect(notice(page)).toContainText(`Could not open ${name}`);
      await expect(page.getByRole("textbox", { name: "Design title" })).toHaveValue("Keep me ✓");
      await expect(page.getByRole("textbox", { name: "Rules" })).toHaveValue("Unsaved rules ½");
      await expect(stage(page).getByText("留", { exact: true })).toBeVisible();
      await expect(saveState(page)).toHaveText("Unsaved changes");
      await expect(undo).toBeEnabled();
    }

    // Declining the discard prompt opens nothing.
    const good = await writeText(
      info.outputPath("good.json"),
      JSON.stringify({ format: "logic-grids-design", version: 1, title: "Other", rules: "", cols: 2, rows: 2, start: { fills: {}, borders: {}, labels: [] }, end: null }),
    );
    page.once("dialog", (dialog) => void dialog.dismiss());
    await page.getByRole("button", { name: "Open", exact: true }).click();
    await expect(page.getByRole("textbox", { name: "Design title" })).toHaveValue("Keep me ✓");

    // The work still undoes normally after the failed opens: the label goes first.
    await undo.click();
    await expect(stage(page).getByText("留", { exact: true })).toHaveCount(0);
    await page.getByRole("button", { name: "Redo" }).click();
    await expect(stage(page).getByText("留", { exact: true })).toBeVisible();

    // A valid file still opens afterwards.
    await open(page, good, true);
    await expect(page.getByRole("textbox", { name: "Design title" })).toHaveValue("Other");

    // So does the file refused above, once its grid is of a kind the designer knows.
    await open(page, await writeText(info.outputPath("square-grid.json"), ofKind("square")));
    await expect(page.getByRole("textbox", { name: "Design title" })).toHaveValue("Lantern rows");
  });
});
