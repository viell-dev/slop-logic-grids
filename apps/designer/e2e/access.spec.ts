/**
 * What holds in every part of the window: text has enough contrast, controls have a name, and with letters twice as large
 * none is out of reach.
 */
import { readFileSync } from "node:fs";
import type { Page } from "@playwright/test";
import type { TextMark } from "../src/document/design";
import { readDesign } from "../src/document/readFile";
import { newDesign } from "../src/document/newDesign";
import { writeDesign } from "../src/document/writeFile";
import { expect, test, type Designer } from "./designer";
import { panel, start, STACK } from "./marks";
import { show } from "./rulesView";

const pressing = (...keys: string[]) => async (page: Page) => { for (const key of keys) await page.keyboard.press(key); };

async function landmarks(page: Page, title: string) {
  await expect(page.getByRole("main")).toHaveCount(1);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(title);
  const levels = await page.getByRole("heading").evaluateAll((headings) => headings.map((h) => Number(h.tagName.slice(1))));
  for (const [i, level] of levels.entries()) expect(level).toBeLessThanOrEqual((levels[i - 1] ?? 0) + 1);
}

test("the puzzle list, Player, Designer and its trial each have one main landmark and ordered headings", async ({ designer, page }) => {
  const puzzle = newDesign({ kind: "square", columns: 4, rows: 4 });
  puzzle.title = "Count the squares";
  const file = writeDesign(puzzle);
  const main = page.getByRole("main");
  const sheet = main.getByRole("application", { name: "Sheet" });
  await landmarks(page, "Untitled puzzle");
  await designer.load(file);
  await landmarks(page, puzzle.title);
  await designer.button("End").click();
  await expect(main.getByText("Show only what End adds")).toBeVisible();
  await expect(sheet).toBeVisible();
  await landmarks(page, puzzle.title);
  await designer.button("Help").click();
  await expect(main.getByRole("region", { name: "Help" })).toBeVisible();
  await landmarks(page, puzzle.title);
  await designer.button("Help").click();
  await designer.button("Play").click();
  await expect(designer.button("Check")).toBeVisible();
  await landmarks(page, puzzle.title);
  await designer.button("Start").click();
  await designer.button("Export").click();
  await expect(main.getByRole("region", { name: "Page" })).toBeVisible();
  await landmarks(page, puzzle.title);
  await designer.button("Export").click();
  await designer.button("Rules").click();
  await expect(main.getByRole("region", { name: "Puzzle" })).toBeVisible();
  await landmarks(page, puzzle.title);
  await designer.button("Player").click();
  await landmarks(page, "Open a puzzle");
  await designer.chooseFile(file);
  await expect(sheet).toBeVisible();
  await landmarks(page, puzzle.title);
});

/** The parts of the window that can be opened, each from a grid with a few marks and Fill in hand. */
const PARTS: Record<string, (page: Page, designer: Designer) => Promise<unknown>> = {
  ...Object.fromEntries(Object.entries({ Text: "t", Symbol: "s", Fill: "f", Border: "b", Line: "l", Area: "a", Eraser: "e", Grid: "g", Hand: "h", Select: "v" }).map(([tool, key]) => [tool, pressing(key)])),
  "a pattern": (page) => page.getByRole("radio", { name: "Pattern" }).check(),
  "two colours, one of which is mixed": async (page) => {
    await page.getByRole("radio", { name: "Split" }).check();
    await page.getByRole("button", { name: "Own colour" }).first().click();
  },
  "a block shape": async (page) => {
    await page.keyboard.press("s");
    await page.getByRole("button", { name: "Block shape" }).click();
  },
  "marks that are selected": pressing("v", "Control+a"),
  "a text that is being edited": async (page, designer) => {
    await page.keyboard.press("t");
    await designer.drag([[1.5, 1.5]]);
  },
  "End": pressing("x"),
  "Play": async (page, designer) => {
    await page.keyboard.press("x");
    await page.getByRole("button", { name: /^Answer digit/ }).click();
    await designer.drag([[0.5, 0.5]]);
    await page.keyboard.press("7");
    await designer.button("Play").click();
    await designer.button("Check").click();
  },
  "the rules being written": async (page, designer) => {
    await designer.button("Rules").click();
    await page.getByText("Write the rules…").click();
  },
  "the rules that a program checks": async (page, designer) => {
    const file = JSON.parse(readFileSync(new URL("../examples/dots-and-cages.json", import.meta.url), "utf8"));
    file.meaning.rules[2].with.times = 3;
    await designer.load(JSON.stringify(file));
    await designer.button("Rules").click();
    if (process.env.VITE_ENGINE === "off") return;
    await page.getByText("End breaks it").waitFor();
    await page.getByRole("button", { name: "Prove", exact: true }).click();
    await page.getByText("No answer").waitFor();
    await page.getByRole("complementary", { name: "What it means" }).getByRole("button", { name: /Cage/ }).click();
    await page.getByRole("list", { name: "Ready-made rules for Cage" }).waitFor();
  },
  "a rule that is being built": async (page, designer) => {
    await designer.load(readFileSync(new URL("../examples/dots-and-cages.json", import.meta.url), "utf8"));
    await show(designer);
    if (process.env.VITE_ENGINE === "off") return;
    await page.getByRole("button", { name: "Take this rule apart into blocks" }).nth(1).click();
    const built = page.getByRole("region", { name: "Build a rule" });
    await built.getByRole("button", { name: "is", exact: true }).click();
    await built.getByRole("option", { name: "is at least" }).waitFor();
  },
  "My tools with a name being typed": async (page) => {
    await page.getByRole("combobox", { name: "Toolset" }).selectOption("My tools");
    await page.getByRole("button", { name: "Save current as tool" }).click();
  },
  "New": async (page) => {
    await page.keyboard.press("Alt+n");
    await expect(page.getByRole("dialog", { name: "New design" })).toBeVisible();
  },
  "Open": async (page) => {
    await page.keyboard.press("Control+o");
    await expect(page.getByRole("button", { name: "Choose a file…" })).toBeVisible();
  },
  "Export": async (page) => {
    await page.keyboard.press("Control+e");
    await expect(page.locator("footer strong")).toContainText("Export");
  },
  "Help": async (page) => {
    await page.keyboard.press("F1");
    await expect(page.getByRole("region", { name: "Help" })).toBeVisible();
  },
};

/** What is wrong with the text and the controls that show. It runs in the page. */
function faults(): string[] {
  type Colour = [red: number, green: number, blue: number, alpha: number];
  const read = (colour: string): Colour => { const [r = 0, g = 0, b = 0, a = 1] = (colour.match(/[\d.]+/g) ?? []).map(Number); return [r, g, b, a]; };
  const over = ([r, g, b, a]: Colour, [x, y, z]: Colour): Colour => [r * a + x * (1 - a), g * a + y * (1 - a), b * a + z * (1 - a), 1];
  const light = (c: Colour) => {
    const [r, g, b] = c.slice(0, 3).map((part) => (part / 255 <= 0.04045 ? part / 255 / 12.92 : ((part / 255 + 0.055) / 1.055) ** 2.4)) as [number, number, number];
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  const behind = (element: Element | null): Colour => {
    if (!element) return [255, 255, 255, 1];
    const own = read(getComputedStyle(element).backgroundColor);
    return own[3] === 1 ? own : over(own, behind(element.parentElement));
  };
  const shows = (element: Element) => element.checkVisibility({ opacityProperty: true, visibilityProperty: true }) && !element.closest(".hidden, .sheet, .caret-field, svg, [inert]");
  const named = (element: Element) => (element.textContent?.trim() || element.getAttribute("aria-label") || element.getAttribute("title") || "a control without a name").replace(/\s+/g, " ");
  const found: string[] = [];
  const contrast = (element: Element, colour: string, words: string) => {
    const ground = behind(element);
    const [a, b] = [light(over(read(colour), ground)), light(ground)];
    const ratio = (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
    if (ratio < 4.5) found.push(`“${words}” has a contrast of ${ratio.toFixed(1)}`);
  };
  for (const element of document.body.querySelectorAll("*")) {
    // What cannot be used for now is faint on purpose.
    if (!shows(element) || element.closest(":disabled")) continue;
    const words = [...element.childNodes].filter((node) => node.nodeType === Node.TEXT_NODE).map((node) => node.textContent!.trim()).join(" ").trim();
    if (words) contrast(element, getComputedStyle(element).color, words.slice(0, 40));
    if (element.matches("[placeholder]")) contrast(element, getComputedStyle(element, "::placeholder").color, element.getAttribute("placeholder")!);
    if (element.matches("input, textarea, select") && !(element as HTMLInputElement).labels?.length && !element.getAttribute("aria-label") && !element.getAttribute("aria-labelledby")) found.push(`${element.outerHTML.slice(0, 80)} has no label`);
    if (element.matches("button") && named(element) === "a control without a name") found.push(`${element.outerHTML.slice(0, 80)} has no name`);
  }
  return found;
}

/** The controls that cannot be brought into view whole, or that something else covers there. It runs in the page. */
function outOfReach(): string[] {
  const found: string[] = [];
  const { innerWidth: width, innerHeight: height } = window;
  if (document.documentElement.scrollWidth > width) found.push("the page is wider than the window");
  for (const control of document.body.querySelectorAll<HTMLElement>("button, input, select, textarea, a[href]")) {
    const label = control.closest("label") ?? (control as HTMLInputElement).labels?.[0] ?? null;
    // A radio button that is not drawn itself has its label to click on.
    const shown = control.matches("input[type=radio], input[type=checkbox]") && label ? label : control;
    if (!shown.checkVisibility({ opacityProperty: true, visibilityProperty: true }) || control.closest(".caret-field, [inert]")) continue;
    if (document.querySelector("dialog:modal") && !control.closest("dialog:modal")) continue;
    shown.scrollIntoView({ block: "nearest", inline: "nearest" });
    // A script can scroll what is cut off, and a person cannot.
    for (let around = shown.parentElement; around; around = around.parentElement) if (getComputedStyle(around).overflow === "hidden") around.scrollTo(0, 0);
    const box = shown.getBoundingClientRect();
    const name = (control.getAttribute("aria-label") ?? shown.textContent!.trim().replace(/\s+/g, " ")) || control.outerHTML.slice(0, 60);
    if (box.left < -1 || box.top < -1 || box.right > width + 1 || box.bottom > height + 1) found.push(`${name} is ${Math.round(box.left)} to ${Math.round(box.right)} across and ${Math.round(box.top)} to ${Math.round(box.bottom)} down`);
    else {
      const top = document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2);
      if (!top || !(shown.contains(top) || top.contains(shown) && top.matches("label"))) found.push(`${name} is under ${top?.outerHTML.slice(0, 60)}`);
    }
  }
  return found;
}

for (const [part, show] of Object.entries(PARTS)) {
  test(`${part}: text can be read, controls have names, and large letters put none out of reach`, async ({ designer, page }) => {
    await page.setViewportSize({ width: 1280, height: 720 });
    await start(designer, STACK, "f");
    await show(page, designer);
    expect.soft(await page.evaluate(faults)).toEqual([]);
    expect.soft(await page.evaluate(outOfReach)).toEqual([]);
    // The size of letters that is set in the browser, which the widths in the style sheets go by as well.
    await (await page.context().newCDPSession(page)).send("Page.setFontSizes", { fontSizes: { standard: 32, fixed: 26 } });
    await expect.poll(() => page.evaluate(() => [getComputedStyle(document.documentElement).fontSize, matchMedia("(max-width: 45rem)").matches])).toEqual(["32px", true]);
    expect.soft(await page.evaluate(outOfReach)).toEqual([]);
  });
}

test("a small puzzle is drawn, solved and saved with the keyboard alone", async ({ designer, page }) => {
  const keys = async (...some: string[]) => { for (const key of some) await page.keyboard.press(key); };
  /** Tab until the control with this name has the keyboard. */
  const tabTo = async (name: string) => {
    for (let i = 0; i < 60; i++) {
      await page.keyboard.press("Tab");
      const here = await page.evaluate(() => { const at = document.activeElement as HTMLInputElement; return [at.getAttribute("aria-label"), at.labels?.[0]?.textContent, at.textContent].map((words) => words?.trim()); });
      if (here.includes(name)) return;
    }
    throw new Error(`Tab does not come to ${name}`);
  };
  await keys("Alt+n");
  await tabTo("Columns");
  await keys("Control+a", "4");
  await tabTo("Rows");
  await keys("Control+a", "4", "Enter");
  await expect(page.getByRole("dialog")).toBeHidden();
  // Nothing has the keyboard now, and the first arrow key shows the cursor in the first cell. Esc puts it away, then leaves
  // the sheet for the controls, and from those goes back to it.
  await keys("f", "ArrowRight");
  await expect(designer.where()).toHaveText("row 1 · column 1 · empty");
  await keys("Escape", "Escape");
  await tabTo("Sand");
  await keys("Enter", "Escape");
  await expect(designer.sheet).toBeFocused();
  await keys("ArrowRight", "Enter", "ArrowRight", "Enter", "Escape");
  // A wall two cells long, from corner to corner, and a line through three cells.
  await keys("b", "ArrowRight", "ArrowRight", "ArrowRight", "Enter", "ArrowDown", "ArrowDown", "Enter", "Escape");
  await keys("l", "ArrowRight", "ArrowDown", "ArrowDown", "ArrowDown", "Enter", "ArrowRight", "ArrowRight", "Enter", "Escape");
  // A cage of two cells, whose total is typed right after it, and a digit at the end of the first row.
  await keys("a", "ArrowRight", "ArrowDown", "ArrowDown", "ArrowRight", "ArrowRight", "Enter", "ArrowRight", "Enter", "7", "Enter", "Escape");
  await keys("1", "ArrowRight", "ArrowRight", "ArrowRight", "ArrowRight", "3", "Escape");

  // The answers in End go from cell to cell, once Continue is on, and pass the digit that is given.
  await keys("x", "2", "Escape");
  await tabTo("Continue in the next place");
  await keys("Space", "Escape", "ArrowRight", ..."124341221344321", "Escape");
  const { start: given, end } = readDesign((await designer.save()).text);
  expect([...given.keys()]).toEqual([
    "area|#1", "border|g1/e:2,0,W", "border|g1/e:2,1,W", "fill|g1/f:0,0", "fill|g1/f:1,0", "line|#2", "text|g1/f:2,2#0", "text|g1/f:3,0",
  ]);
  expect(given.get("fill|g1/f:0,0")).toEqual({ look: { paint: "#cdc7ba" } });
  expect(given.get("area|#1")).toMatchObject({ cells: ["g1/f:2,2", "g1/f:3,2"] });
  expect(given.get("line|#2")).toMatchObject({ runs: [["g1/f:0,3", "g1/f:1,3", "g1/f:2,3"]] });
  const answer = (row: number) => [0, 1, 2, 3].map((column) => (end.get(`text|g1/f:${column},${row}`) as TextMark | undefined)?.text ?? ".").join("");
  expect([0, 1, 2, 3].map(answer)).toEqual(["124.", "3412", "2134", "4321"]);
});

test("nothing moves by itself when the computer asks for less motion", async ({ designer, page }) => {
  await start(designer, STACK, "t");
  await designer.drag([[1.5, 1.5]]);
  const moving = () => page.evaluate(() => document.getAnimations().length);
  // The caret blinks, and then stands still.
  expect(await moving()).toBe(1);
  await page.emulateMedia({ reducedMotion: "reduce" });
  expect(await moving()).toBe(0);
  await expect(designer.sheet.locator(".blink")).toHaveCSS("opacity", "1");
  for (const key of ["Escape", "Control+0", "F1", "Alt+n"]) {
    await page.keyboard.press(key);
    expect(await moving()).toBe(0);
  }
});
