/**
 * Draws from New with ideal aim and counts what that takes. An action is a click, a drag or a key press; holding Shift or
 * Alt during one is not another. Nothing here only points, as no tool that these drawings use aims without a click.
 */
import { readFile } from "node:fs/promises";
import type { Locator } from "@playwright/test";
import type { Design } from "../src/document/design";
import { readDesign } from "../src/document/readFile";
import { writeDesign } from "../src/document/writeFile";
import type { Point } from "../src/geometry/names";
import { expect, test, type Designer } from "./designer";

export class Hand {
  actions = 0;
  readonly panel: Locator;
  constructor(private readonly designer: Designer) {
    this.panel = designer.page.getByRole("complementary", { name: "Settings" });
  }

  async act(run: () => Promise<unknown>): Promise<void> {
    this.actions += 1;
    await run();
  }

  key = (name: string): Promise<void> => this.act(() => this.designer.page.keyboard.press(name));
  /** Keys one after the other: characters, and others by their names between spaces, as in `3 Enter 12`. */
  async type(keys: string): Promise<void> {
    for (const word of keys.split(" ")) {
      if (/^[A-Z][a-z]|\+/.test(word)) await this.key(word);
      else for (const character of word) await this.key(character);
    }
  }
  /** Ctrl+V with some text on the clipboard. The caret's field takes it as the browser would give it. */
  paste = (text: string): Promise<void> => this.act(() => this.designer.page.evaluate((words) => {
    const clipboardData = new DataTransfer();
    clipboardData.setData("text/plain", words);
    document.activeElement!.dispatchEvent(new ClipboardEvent("paste", { clipboardData, bubbles: true, cancelable: true }));
  }, text));
  press = (control: Locator): Promise<void> => this.act(() => control.click());
  click = (point: Point): Promise<void> => this.act(() => this.designer.drag([point]));
  /** A click or a drag with Shift held, which lands on the finer stops too. */
  finer = (...points: Point[]): Promise<void> => this.act(async () => {
    await this.designer.page.keyboard.down("Shift");
    await this.designer.drag(points);
    await this.designer.page.keyboard.up("Shift");
  });
  drag = (...points: Point[]): Promise<void> => this.act(() => this.designer.drag(points));
  /** A drag with Alt held. */
  pull = (...points: Point[]): Promise<void> => this.act(async () => {
    await this.designer.page.keyboard.down("Alt");
    await this.designer.drag(points);
    await this.designer.page.keyboard.up("Alt");
  });

  /** A standard colour on the line for the ink. */
  ink = (name: string): Locator => this.designer.page.locator("fieldset", { hasText: "Ink" }).getByRole("button", { name, exact: true });

  ready = (name: string): Promise<void> =>
    this.press(this.designer.page.getByRole("navigation", { name: "Toolset" }).getByRole("button", { name }));

  /** One click opens the list of toolsets and another chooses. */
  async toolset(name: string): Promise<void> {
    this.actions += 2;
    await this.designer.page.getByRole("combobox", { name: "Toolset" }).selectOption(name);
  }

  /** New, with what its window asks for. */
  async create(choose: (dialog: Locator) => Promise<void>): Promise<void> {
    await this.press(this.designer.button("New"));
    const dialog = this.designer.page.getByRole("dialog", { name: "New design" });
    await choose(dialog);
    await this.press(dialog.getByRole("button", { name: "Create" }));
    await expect(dialog).toBeHidden();
  }

  /** Types a number over the one in a field. */
  async fill(field: Locator, value: string): Promise<void> {
    await this.press(field);
    await this.key("Control+a");
    await this.type(value);
  }

  /** Drags a size over the picture in the window of New, from the first cell of a square grid to the last. */
  async size(dialog: Locator, columns: number, rows: number): Promise<void> {
    const { page } = this.designer;
    const picture = dialog.locator(".picture svg");
    const place = (p: Point) => picture.evaluate((svg: SVGSVGElement, [x, y]) => {
      const at = new DOMPoint(x * 56, y * 56).matrixTransform(svg.getScreenCTM()!);
      return [at.x, at.y] as Point;
    }, p);
    const [from, to] = [await place([0.5, 0.5]), await place([columns - 0.5, rows - 0.5])];
    await this.act(async () => {
      await page.mouse.move(...from);
      await page.mouse.down();
      await page.mouse.move(...to);
      await page.mouse.up();
    });
  }

  /** Goes to End and types what each row holds, cell by cell. A dot stands for a cell that Start has filled. */
  async answer(rows: readonly string[], { tool = "Answer digit", at = (column: number, row: number): Point => [column + 0.5, row + 0.5] } = {}): Promise<void> {
    await this.key("x");
    await this.ready(tool);
    await this.press(this.panel.getByLabel("Continue in the next place"));
    for (const [y, row] of rows.entries()) {
      for (const { 0: some, index } of row.matchAll(/[^.]+/g)) {
        await this.click(at(index, y));
        await this.type(some);
      }
    }
    await this.key("Escape");
  }

  /**
   * The finished drawing is the example of that name, which opens and saves with the same bytes. The file of the example
   * has a title and rules, which are not drawn.
   */
  async finishes(example: string, limit = Infinity): Promise<void> {
    const { designer } = this;
    const text = await readFile(new URL(`../examples/${example}.json`, import.meta.url), "utf8");
    const [saved, kept] = [(await designer.save()).text, text].map((file) => readDesign(file)) as [Design, Design];
    // The rules for the engine, and what they need of Play, aren't drawn. What the hand has chosen for Play is the same.
    const drawing = ({ meaning: _, play: __, ...design }: Design): string => writeDesign({ ...design, id: kept.id, title: kept.title, rules: kept.rules });
    expect(drawing(saved)).toBe(drawing(kept));
    expect({ ...kept.play }).toMatchObject({ ...saved.play });
    expect(this.actions).toBeLessThanOrEqual(limit);
    test.info().annotations.push({ type: "actions", description: `${this.actions} actions, no pointing` });
    await designer.load(text);
    await expect(designer.message()).toContainText("Opened");
    expect((await designer.save()).text).toBe(text);
  }
}
