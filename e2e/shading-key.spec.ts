import { expect, test, type Locator, type Page } from "@playwright/test";
import { openApp, setMode } from "./helpers";

// The number pad's side of shading and note selection: in Play the pad explains which digits shade
// their cell and marks those keys, independent shading points to the shade tool, plain grids and
// Design say nothing about shading, and with notes on a short row offers the note selection
// without moving Notes or Erase.

type Line = number[] | null;

function shadedPuzzle(size: 4 | 9, digits: number[] | null) {
  const lines = (): Line[] => Array.from({ length: size }, (_, index) => (index === 0 ? [1] : null));
  const puzzle = {
    version: 13,
    title: "Pad key",
    width: size,
    height: size,
    givens: [],
    rules: { boxes: size === 4 ? { width: 2, height: 2 } : { width: 3, height: 3 }, groups: [], shading: { rows: lines(), columns: lines(), digits } },
  };
  return { name: "pad-key.logic-grid.json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify(puzzle)) };
}

const legend = (page: Page): Locator => page.getByTestId("digit-shading-key");
const key = (page: Page, digit: number): Locator => page.getByTestId(`digit-key-${digit}`);
const pad = (page: Page): Locator => page.getByTestId("digit-pad");

async function start(page: Page, name: "even" | "prime"): Promise<void> {
  await openApp(page);
  await page.getByTestId("new-puzzle").click();
  await page.getByTestId(`starter-${name}`).check();
  await page.getByTestId("start-puzzle").click();
  await expect(page.getByTestId("starter-dialog")).toHaveCount(0);
  await setMode(page, "Play");
}

async function openFile(page: Page, file: ReturnType<typeof shadedPuzzle>): Promise<void> {
  await page.goto("./");
  await page.getByTestId("switch-to-digits").click();
  await page.getByTestId("file-input").setInputFiles(file);
  await expect(page.getByTestId("digit-run-row-0")).toBeAttached();
  await setMode(page, "Play");
}

/** Which keys carry the shading band, by the key's class and its drawn band. */
async function shadingKeys(page: Page, size: number): Promise<number[]> {
  const marked: number[] = [];
  for (let digit = 1; digit <= size; digit += 1) {
    const band = await key(page, digit).evaluate((element) => getComputedStyle(element, "::after").content);
    const classed = await key(page, digit).evaluate((element) => element.classList.contains("is-shading"));
    expect(classed, `key ${digit} class and band agree`).toBe(band !== "none" && band !== "normal");
    if (classed) marked.push(digit);
  }
  return marked;
}

async function expectKeyDescriptions(page: Page, size: number, shading: readonly number[]): Promise<void> {
  for (let digit = 1; digit <= size; digit += 1) {
    await expect(key(page, digit)).toHaveAccessibleName(String(digit));
    const description = shading.includes(digit)
      ? new RegExp(`^\\d+ of ${size} placed; entering it shades its cell$`)
      : new RegExp(`^\\d+ of ${size} placed$`);
    await expect(key(page, digit)).toHaveAccessibleDescription(description);
    await expect(key(page, digit)).toHaveAttribute("title", description);
  }
}

test("Prime time names its shading digits above the keys and marks those keys", async ({ page }) => {
  await start(page, "prime");
  await expect(legend(page)).toHaveText("Entering 2, 3, 5 or 7 shades its cell");
  await expect(pad(page)).toHaveAccessibleDescription("Entering 2, 3, 5 or 7 shades its cell");
  expect(await shadingKeys(page, 9)).toEqual([2, 3, 5, 7]);
  await expectKeyDescriptions(page, 9, [2, 3, 5, 7]);

  // The key sits directly above the digits, and the band stays clear of the numeral.
  const legendBox = (await legend(page).boundingBox())!;
  const digitsBox = (await pad(page).locator(".digit-pad__digits").boundingBox())!;
  expect(legendBox.y + legendBox.height).toBeLessThanOrEqual(digitsBox.y);
  expect(digitsBox.y - (legendBox.y + legendBox.height)).toBeLessThanOrEqual(12);
  for (const noting of [false, true]) {
    if (noting) await page.getByTestId("digit-notes").click();
    const clearance = await key(page, 2).evaluate((element) => {
      const glyph = element.querySelector(".digit-pad__glyph")!.getBoundingClientRect();
      const band = Number.parseFloat(getComputedStyle(element, "::after").height);
      return element.getBoundingClientRect().bottom - band - glyph.bottom;
    });
    expect(clearance, noting ? "note glyph clear of band" : "glyph clear of band").toBeGreaterThan(0);
  }
  await page.getByTestId("digit-notes").click();

  // Numerals keep the plain key's color; the band carries the cue.
  const ink = (digit: number) => key(page, digit).locator(".digit-pad__glyph").evaluate((element) => getComputedStyle(element).color);
  expect(await ink(2)).toBe(await ink(1));

  // Design shows the rule in its own panel, so the pad says nothing about shading there.
  await setMode(page, "Design");
  await expect(legend(page)).toHaveCount(0);
  expect(await shadingKeys(page, 9)).toEqual([]);
  await expect(key(page, 2)).not.toHaveAttribute("aria-description");
  await expect(pad(page)).not.toHaveAttribute("aria-describedby");
});

test("a full shading digit keeps its dimmed numeral beside the band", async ({ page }) => {
  await start(page, "even");
  await expect(legend(page)).toHaveText("Entering 2 or 4 shades its cell");
  expect(await shadingKeys(page, 4)).toEqual([2, 4]);
  await expectKeyDescriptions(page, 4, [2, 4]);
  const glyph = key(page, 4).locator(".digit-pad__glyph");
  const before = await glyph.evaluate((element) => getComputedStyle(element).color);
  // Even picture gives 4 once; three more fours fill the key.
  const board = page.locator("#digit-board-frame");
  for (const id of [4, 13, 11]) {
    await board.getByTestId(`digit-cell-${id}`).click();
    await key(page, 4).click();
  }
  await expect(key(page, 4)).toHaveAccessibleDescription("4 of 4 placed; entering it shades its cell");
  await expect(key(page, 4)).toHaveClass(/is-full/);
  await expect(glyph).not.toHaveCSS("color", before);
  expect(await shadingKeys(page, 4)).toEqual([2, 4]);
});

test("independent shading points to the shade tool and marks no key", async ({ page }) => {
  await openFile(page, shadedPuzzle(4, null));
  await expect(legend(page)).toHaveText("Shading is separate: use Shade to mark cells");
  await expect(legend(page)).toHaveAttribute("data-kind", "independent");
  await expect(page.getByTestId("digit-shade-tool")).toBeVisible();
  expect(await shadingKeys(page, 4)).toEqual([]);
  await expectKeyDescriptions(page, 4, []);
  await page.setViewportSize({ width: 360, height: 820 });
  for (const id of ["digit-notes", "digit-shade-tool"]) {
    const fits = await page.getByTestId(id).evaluate((button) => {
      const state = button.querySelector(".digit-pad__state")!;
      return state.getBoundingClientRect().right <= button.getBoundingClientRect().right && state.scrollWidth <= state.clientWidth;
    });
    expect(fits, id).toBe(true);
  }
});

test("the key follows the puzzle's own digit set, one digit and every digit", async ({ page }) => {
  await openFile(page, shadedPuzzle(9, [1, 6, 9]));
  await expect(legend(page)).toHaveText("Entering 1, 6 or 9 shades its cell");
  expect(await shadingKeys(page, 9)).toEqual([1, 6, 9]);

  await page.getByTestId("file-input").setInputFiles(shadedPuzzle(4, [3]));
  await expect(legend(page)).toHaveText("Entering 3 shades its cell");
  expect(await shadingKeys(page, 4)).toEqual([3]);

  await page.getByTestId("file-input").setInputFiles(shadedPuzzle(4, [1, 2, 3, 4]));
  await expect(legend(page)).toHaveText("Entering any digit shades its cell");
  expect(await shadingKeys(page, 4)).toEqual([1, 2, 3, 4]);
  await expectKeyDescriptions(page, 4, [1, 2, 3, 4]);
});

test("a plain digit grid has no shading key in Play or Design", async ({ page }) => {
  await page.goto("./");
  await page.getByTestId("switch-to-digits").click();
  await expect(pad(page)).toBeVisible();
  for (const mode of ["Play", "Design"] as const) {
    await setMode(page, mode);
    await expect(legend(page)).toHaveCount(0);
    expect(await shadingKeys(page, 9)).toEqual([]);
  }
  await setMode(page, "Play");
  await expect(key(page, 3)).toHaveAccessibleDescription(/^\d+ of 9 placed$/);
});

test("forced colors draw the key and bands in system colors", async ({ page }) => {
  await page.emulateMedia({ forcedColors: "active" });
  await start(page, "prime");
  const swatch = legend(page).locator(".digit-pad__swatch");
  await expect(swatch).toBeVisible();
  await expect(swatch).toHaveCSS("forced-color-adjust", "none");
  await expect(swatch).toHaveCSS("background-image", /repeating-linear-gradient/);
  const band = await key(page, 5).evaluate((element) => {
    const style = getComputedStyle(element, "::after");
    return { adjust: style.forcedColorAdjust, image: style.backgroundImage };
  });
  expect(band.adjust).toBe("none");
  expect(band.image).toMatch(/repeating-linear-gradient/);
  // Pressed toggles keep their own Highlight colors, so no Canvas backplate hides the label.
  await page.getByTestId("digit-notes").click();
  await page.getByTestId("digit-add-cells").click();
  for (const id of ["digit-notes", "digit-add-cells"]) {
    await expect(page.getByTestId(id)).toHaveAttribute("aria-pressed", "true");
    await expect(page.getByTestId(id)).toHaveCSS("forced-color-adjust", "none");
  }
});

test.describe("note selection row", () => {
  // Page coordinates, so a scroll caused by the click does not count as a move.
  const place = (control: Locator) =>
    control.evaluate((element) => {
      const box = element.getBoundingClientRect();
      return { x: box.x + window.scrollX, y: box.y + window.scrollY };
    });
  const boxes = async (page: Page) => ({
    notes: await place(page.getByTestId("digit-notes")),
    erase: await place(page.getByTestId("digit-erase")),
    first: await place(key(page, 1)),
  });

  for (const [width, height] of [[1280, 820], [360, 820], [320, 640], [800, 360]] as const) {
    test(`appears only in Play with notes on and keeps the digits, Notes and Erase still at ${width} × ${height}`, async ({ page }) => {
      await page.setViewportSize({ width, height });
      await start(page, "prime");
      const row = page.getByRole("group", { name: "Note selection" });
      await expect(row).toHaveCount(0);
      await page.getByTestId("digit-erase").scrollIntoViewIfNeeded();
      const before = await boxes(page);

      await page.getByTestId("digit-notes").click();
      await expect(row).toBeVisible();
      const add = page.getByTestId("digit-add-cells");
      const count = page.getByTestId("digit-note-count");
      const single = page.getByTestId("digit-single-note");
      await expect(add).toHaveAttribute("aria-pressed", /^(true|false)$/);
      await expect(count).toHaveText(/^\d+ selected$/);
      await expect(count).toHaveAttribute("aria-live", "polite");
      await expect(single).toBeVisible();
      await expect(single).toBeEnabled();
      const after = await boxes(page);
      expect((await row.boundingBox())!.height).toBeLessThan(80);
      for (const name of ["notes", "erase", "first"] as const) {
        expect(Math.abs(after[name].x - before[name].x), `${name} x`).toBeLessThan(1);
        expect(Math.abs(after[name].y - before[name].y), `${name} y`).toBeLessThan(1);
      }
      for (const control of [add, single]) {
        const box = (await control.boundingBox())!;
        expect(box.x + box.width).toBeLessThanOrEqual(width);
        expect(box.height).toBeGreaterThanOrEqual(36);
      }
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
      expect(overflow).toBeLessThanOrEqual(0);

      await page.getByTestId("digit-notes").click();
      await expect(row).toHaveCount(0);
      await page.getByTestId("digit-notes").click();
      await setMode(page, "Design");
      await expect(row).toHaveCount(0);
    });
  }

  test("Add cells toggles its pressed state from the pad", async ({ page }) => {
    await page.goto("./");
    await page.getByTestId("switch-to-digits").click();
    await page.getByTestId("digit-notes").click();
    const add = page.getByTestId("digit-add-cells");
    const pressed = await add.getAttribute("aria-pressed");
    await add.click();
    await expect(add).toHaveAttribute("aria-pressed", pressed === "true" ? "false" : "true");
    await add.click();
    await expect(add).toHaveAttribute("aria-pressed", pressed!);
  });
});
