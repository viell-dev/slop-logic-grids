import { describe, expect, it } from "vitest";
import type { Key, Mark } from "../document/design";
import { DesignDocument } from "../document/document";
import { SHEET } from "../document/inks";
import { newDesign, type NewClues, type Size } from "../document/newDesign";
import type { MeasureRun } from "./flow";
import { drawnFor, layPage, type Page, type PageSettings } from "./page";
import type { Shape } from "./shapes";
import { UNIT } from "./units";

/** Every character is half an em wide. */
const half: MeasureRun = ({ text }) => [...text].length / 2;
const PLAIN: PageSettings = { drawing: "start", title: true, name: "", rules: "right", rulesTitle: "Rules", rulesSize: 1, background: "sheet" };
const square = (columns: number, rows: number) => ({ left: 0, top: 0, right: columns, bottom: rows });

/** The lines on a page with the place and size of each in units. */
const linesOf = ({ words }: Page) => words.map(({ attributes: { x, y, "font-size": size }, children }) => ({
  x: Number(x) / UNIT, y: Number(y) / UNIT, size: Number(size) / UNIT, text: children!.map(({ text }) => text).join(""),
}));
const lay = (bounds: ReturnType<typeof square>, words: Partial<{ title: string; rules: string }>, settings: Partial<PageSettings> = {}) =>
  layPage(bounds, { title: "", rules: "", ...words }, { ...PLAIN, ...settings }, half);
const lineOf = (page: Page, text: string) => linesOf(page).find((line) => line.text === text)!;

describe("the page", () => {
  it("is the drawing with an even margin where there are no words", () => {
    expect(lay({ left: -1, top: -2, right: 4, bottom: 3 }, {})).toEqual({ width: 359, height: 359, at: [95, 151], words: [] });
  });

  it("puts the name behind the title, on the same base line and smaller", () => {
    const page = lay(square(8, 5), { title: "Tides" }, { name: " Alex " });
    const [title, name] = [lineOf(page, "Tides"), lineOf(page, "by Alex")];
    expect(name.y).toBe(title.y);
    expect(name.size).toBeLessThan(title.size);
    expect(name.x).toBeGreaterThan(title.x + (5 * title.size) / 2);
  });

  it("gives the name a line of its own below a title that leaves no room for it", () => {
    const page = lay(square(5, 5), { title: "A title that is rather long" }, { name: "Somebody" });
    const [title, name] = [linesOf(page)[0]!, lineOf(page, "by Somebody")];
    expect(name.y).toBeGreaterThan(title.y);
    expect(name.x).toBe(title.x);
    expect(page.at[1] / UNIT).toBeGreaterThan(name.y + 0.4);
  });

  it.each<[string, Partial<{ title: string; rules: string }>, Partial<PageSettings>]>([
    ["the title is switched off", { title: "Tides" }, { title: false }],
    ["the title is empty", { title: " " }, {}],
  ])("leaves the name out as well where %s", (_, words, settings) => {
    expect(lay(square(5, 5), words, { name: "Alex", ...settings }).words).toEqual([]);
  });

  it("stands rules on the right level with the drawing, and their title on the line of the puzzle's", () => {
    const page = lay(square(5, 5), { title: "Tides", rules: "One\n\nTwo" });
    expect(lineOf(page, "Rules").y).toBe(lineOf(page, "Tides").y);
    expect(lineOf(page, "Rules").x).toBe(lineOf(page, "One").x);
    expect(lineOf(page, "One").x).toBeGreaterThan(page.at[0] / UNIT + 5);
    expect(lineOf(page, "One").y - page.at[1] / UNIT).toBeCloseTo(0.2, 1);
    // Without a title of the puzzle it stands at the height where that would be.
    const bare = lay(square(5, 5), { rules: "One" });
    expect([lineOf(bare, "Rules").y, bare.at]).toEqual([lineOf(page, "Rules").y, page.at]);
    // Without either title nothing stands above the drawing.
    expect(lay(square(5, 5), { rules: "One" }, { rulesTitle: "" }).at).toEqual([39, 39]);
  });

  it("puts rules below under the drawing, with every left edge in one line", () => {
    const page = lay(square(5, 5), { title: "Tides", rules: "One\n\nTwo" }, { rules: "below" });
    const [title, over, one, two] = linesOf(page) as [never, never, never, never] as ReturnType<typeof linesOf>;
    expect([title, over, one, two].map((line) => line!.x)).toEqual(Array.from({ length: 4 }, () => title!.x));
    expect(page.at[0] / UNIT).toBeCloseTo(title!.x, 1);
    expect(over!.y).toBeGreaterThan(page.at[1] / UNIT + 5);
    expect(one!.y).toBeGreaterThan(over!.y);
  });

  it("wraps rules below to the width of the drawing, and to seven units below a narrow one", () => {
    const long = { rules: "word ".repeat(60) };
    const widest = (columns: number) => Math.max(...linesOf(lay(square(columns, 2), long, { rules: "below" })).map(({ text, size }) => (text.length * size) / 2));
    expect(widest(3)).toBeGreaterThan(6);
    expect(widest(3)).toBeLessThanOrEqual(7);
    expect(widest(14)).toBeGreaterThan(12.5);
    expect(widest(14)).toBeLessThanOrEqual(14);
  });

  it("sets larger rules in the same column, and their title larger as well until it is as large as the puzzle's", () => {
    const words = { title: "Tides", rules: "One\n\n" + "word ".repeat(20) };
    const sized = (rulesSize: number) => lay(square(9, 9), words, { rulesSize });
    const [usual, large, largest] = [sized(1), sized(1.4), sized(2)];
    const sizes = (page: Page) => [lineOf(page, "Tides").size, lineOf(page, "Rules").size, lineOf(page, "One").size].map((size) => Number(size.toFixed(2)));
    expect([usual, large, largest].map(sizes)).toEqual([[0.55, 0.36, 0.25], [0.55, 0.5, 0.35], [0.55, 0.55, 0.5]]);
    for (const page of [large, largest]) {
      expect(page.at).toEqual(usual.at);
      expect(page.width).toBeLessThanOrEqual(Math.ceil((0.7 + 9 + 0.9 + 7 + 0.7) * UNIT));
      expect(lineOf(page, "Rules").y).toBe(lineOf(page, "Tides").y);
      expect(linesOf(page).length).toBeGreaterThan(linesOf(usual).length);
    }
  });

  it("takes no room for rules that say nothing, or are to stay away", () => {
    const without = lay(square(5, 5), { title: "Tides" });
    expect(lay(square(5, 5), { title: "Tides", rules: " \n" })).toEqual(without);
    expect(lay(square(5, 5), { title: "Tides", rules: "One" }, { rules: "none" })).toEqual(without);
  });

  it("cuts nothing off, whatever is long, missing or wide", () => {
    const rules = ["", "One", "- **Long:** " + "words that go on and on ".repeat(40), "x".repeat(300), "- a\n  - b\n    - c\n      - deep inside of it"];
    const titles = ["", "T", "A very long title for a puzzle that says all that there is to say about it", "Unbreakablyextraordinarilylongword".repeat(3)];
    let count = 0;
    for (const bounds of [square(1, 1), square(40, 2), square(2, 40), { left: -3.2, top: -7.9, right: 2.4, bottom: 1.1 }]) {
      for (const title of titles) for (const text of rules) for (const name of ["", "Alex", "Somebody with a name of many words indeed"]) {
        for (const where of ["right", "below"] as const) for (const rulesTitle of ["Rules", "", "What you have to know before you begin with this one"]) {
          // The sizes take turns, as all of them with everything else would be too many.
          const rulesSize = [1, 0.8, 2][count++ % 3]!;
          const page = lay(bounds, { title, rules: text }, { name, rules: where, rulesTitle, rulesSize });
          const [width, height] = [page.width / UNIT, page.height / UNIT];
          const inside = linesOf(page).every(({ x, y, size, text: own }) => x >= 0.69 && x + (own.length * size) / 2 <= width - 0.69 && y - 0.72 * size >= 0.69 && y <= height - 0.69);
          const drawn = page.at.map((at, i) => at / UNIT + (i ? bounds.top : bounds.left));
          const fits = drawn[0]! >= 0.69 && drawn[1]! >= 0.69 && drawn[0]! + bounds.right - bounds.left <= width - 0.69 && drawn[1]! + bounds.bottom - bounds.top <= height - 0.69;
          if (!inside || !fits) expect.fail(JSON.stringify({ bounds, title, text, name, where, rulesTitle, rulesSize }));
          // Nothing runs into anything else: no two lines of words, and none of them into the drawing.
          const boxes = linesOf(page).map(({ x, y, size, text: own }) => [x, y - 0.7 * size, x + (own.length * size) / 2, y + 0.2 * size] as const);
          boxes.push([drawn[0]!, drawn[1]!, drawn[0]! + bounds.right - bounds.left, drawn[1]! + bounds.bottom - bounds.top]);
          const meet = boxes.some((a, i) => boxes.slice(i + 1).some((b) => a[0] < b[2] - 0.02 && b[0] < a[2] - 0.02 && a[1] < b[3] - 0.02 && b[1] < a[3] - 0.02));
          if (meet) expect.fail(`overlap ${JSON.stringify({ bounds, title, text, name, where, rulesTitle, rulesSize })}`);
        }
      }
    }
  });
});

describe("the drawing on it", () => {
  const made = (size: Size, marks: Record<Key, Mark> = {}, end: Record<Key, Mark> = {}, clues?: NewClues, bare = false) => {
    const design = newDesign(size, bare ? { dots: false, lines: "none", frame: "none" } : undefined, clues);
    design.start = new Map(Object.entries(marks) as [Key, Mark][]);
    design.end = new Map(Object.entries(end) as [Key, Mark][]);
    return new DesignDocument(design);
  };
  const four: Size = { kind: "square", columns: 4, rows: 4 };
  const red: Mark = { look: { paint: "#c8452f" } };
  const text = (look: object, more: object = {}): Mark => ({ text: "8", look: { ink: "auto", size: 1, weight: 400, face: "sans", ...look }, ...more }) as Mark;

  it("takes up what is printed and what is drawn, also beside the grid", () => {
    expect(drawnFor(made(four), PLAIN).bounds).toEqual(square(4, 4));
    expect(drawnFor(made(four, { "fill|g1/f:-2,5": red }), PLAIN).bounds).toEqual({ left: -2, top: 0, right: 4, bottom: 6 });
    // A disc around a number reaches further than the number.
    const { right } = drawnFor(made(four, { "text|#1": text({ backing: "disc" }, { at: "@6,2" }) }), PLAIN).bounds;
    expect(right).toBeGreaterThan(6.5);
  });

  it("is cut to the marks where the grid shows nothing, and leaves out empty clue slots", () => {
    expect(drawnFor(made(four, { "fill|g1/f:1,2": red }, {}, undefined, true), PLAIN).bounds).toEqual({ left: 1, top: 2, right: 2, bottom: 3 });
    const clues = made(four, {}, {}, { sides: [{ axis: "y", end: "start" }], slots: 3 });
    expect(drawnFor(clues, PLAIN).bounds).toEqual(square(4, 4));
    expect(drawnFor(made(four, {}, {}, undefined, true), PLAIN).bounds).toEqual(square(4, 4));
  });

  it("shows Start alone, or with what End adds", () => {
    const both = made(four, { "fill|g1/f:0,0": red }, { "fill|g1/f:9,0": red });
    expect(drawnFor(both, PLAIN).bounds.right).toBe(4);
    expect(drawnFor(both, { ...PLAIN, drawing: "end" }).bounds.right).toBe(10);
    expect(drawnFor(both, { ...PLAIN, drawing: "end" }).shapes.length).toBeGreaterThan(drawnFor(both, PLAIN).shapes.length);
  });

  it("has halos in the colour of a white page", () => {
    const document = made(four, { "text|g1/f:0,0": text({ backing: "halo" }), "text|g1/f:1,0": text({ backing: "halo" }, { turn: 30 }) });
    const inks = (shapes: readonly Shape[]): unknown[] => shapes.flatMap(({ attributes, children }) => [attributes.stroke, ...inks(children ?? [])]);
    expect(inks(drawnFor(document, PLAIN).shapes).filter((ink) => ink === SHEET)).toHaveLength(2);
    const white = inks(drawnFor(document, { ...PLAIN, background: "white" }).shapes);
    expect([white.filter((ink) => ink === SHEET).length, white.filter((ink) => ink === "#ffffff").length]).toEqual([0, 2]);
  });
});
