/** Opens the designer and works in it the way a person does, with a real pointer and real keys. */
import { test as base, expect, type Locator, type Page } from "@playwright/test";
import { readFile } from "node:fs/promises";
import type { Point } from "../src/geometry/names";

export class Designer {
  readonly sheet: Locator;
  constructor(readonly page: Page) {
    this.sheet = page.getByRole("application", { name: "Sheet" });
  }

  async open(): Promise<void> {
    await this.goTo("./?design");
    await expect(this.sheet).toBeVisible();
  }
  async goTo(address: string): Promise<void> {
    // Without the browser's own file windows Save gives a download and Open an upload, which a test can handle.
    await this.page.addInitScript(() => {
      for (const name of ["showOpenFilePicker", "showSaveFilePicker"]) Object.defineProperty(window, name, { value: undefined });
    });
    await this.page.goto(address);
  }

  button = (name: string): Locator => this.page.getByRole("button", { name, exact: true });
  tool = (name: string): Locator => this.page.getByRole("navigation", { name: "Tools" }).getByRole("button", { name });

  async create(kind: "Squares" | "Triangles", size: Record<string, number>): Promise<void> {
    await this.button("New").click();
    const dialog = this.page.getByRole("dialog", { name: "New design" });
    await dialog.getByText(kind).click();
    for (const [label, value] of Object.entries(size)) await dialog.getByLabel(label, { exact: true }).fill(String(value));
    await dialog.getByRole("button", { name: "Create" }).click();
    await expect(dialog).toBeHidden();
  }

  /** Where a point of the sheet is in the window. */
  async at([x, y]: Point): Promise<Point> {
    const { left, top, zoom } = await this.view();
    return [left + x * 56 * zoom, top + y * 56 * zoom];
  }

  async view(): Promise<{ left: number; top: number; zoom: number }> {
    return this.sheet.evaluate((sheet) => {
      const { a, e, f } = new DOMMatrix(getComputedStyle(sheet.querySelector(".world")!).transform);
      const { left, top } = sheet.getBoundingClientRect();
      return { left: left + e, top: top + f, zoom: a };
    });
  }

  async press(point: Point, button: "left" | "right" | "middle" = "left"): Promise<void> {
    await this.page.mouse.move(...(await this.at(point)));
    await this.page.mouse.down({ button });
  }

  /** Moves in one jump to each point, as a fast hand does. */
  async move(...points: Point[]): Promise<void> {
    for (const point of points) await this.page.mouse.move(...(await this.at(point)));
  }

  async drag(points: readonly Point[], button: "left" | "right" | "middle" = "left"): Promise<void> {
    const places = await Promise.all(points.map((point) => this.at(point)));
    await this.page.mouse.move(...places[0]!);
    await this.page.mouse.down({ button });
    for (const place of places.slice(1)) await this.page.mouse.move(...place);
    await this.page.mouse.up({ button });
  }

  /** The keys of the marks that are drawn, in the order of the file. Fills and borders that look the same share a path. */
  marks = (): Promise<string[]> =>
    this.sheet.locator("[data-key], [data-keys]").evaluateAll((marks) =>
      marks.flatMap((mark) => mark.getAttribute("data-key") ?? mark.getAttribute("data-keys")!.split(" ")).sort());

  async expectMarks(keys: readonly string[]): Promise<void> {
    await expect.poll(this.marks).toEqual([...keys].sort());
  }

  async save(): Promise<{ name: string; text: string }> {
    const download = this.page.waitForEvent("download");
    await this.page.keyboard.press("Control+s");
    const file = await download;
    return { name: file.suggestedFilename(), text: await readFile(await file.path(), "utf8") };
  }

  async load(text: string, name = "puzzle.json"): Promise<void> {
    await this.page.keyboard.press("Control+o");
    await this.chooseFile(text, name);
  }

  async chooseFile(text: string, name = "puzzle.json"): Promise<void> {
    // Playwright's Firefox sends cancel as soon as it intercepts a file chooser, before setFiles.
    // Supply the File directly on the next file input, keeping the normal reader and download path.
    if (this.page.context().browser()?.browserType().name() === "firefox") {
      await this.page.evaluate(({ text, name }) => {
        const click = HTMLInputElement.prototype.click;
        HTMLInputElement.prototype.click = function () {
          if (this.type !== "file") return click.call(this);
          HTMLInputElement.prototype.click = click;
          const transfer = new DataTransfer();
          transfer.items.add(new File([text], name, { type: "application/json" }));
          this.files = transfer.files;
          this.dispatchEvent(new Event("change", { bubbles: true }));
        };
      }, { text, name });
      await this.button("Choose a file…").click();
      return;
    }
    const chooser = this.page.waitForEvent("filechooser");
    await this.button("Choose a file…").click();
    await (await chooser).setFiles({ name, mimeType: "application/json", buffer: Buffer.from(text) });
  }

  message = (): Locator => this.page.locator("footer").getByRole("status");
  where = (): Locator => this.page.locator("#where");
}

/** Every test starts with the designer open, and fails when the page reports an error. */
export const test = base.extend<{ designer: Designer }>({
  designer: async ({ page }, use) => {
    const errors: string[] = [];
    page.on("pageerror", (error) => errors.push(String(error)));
    page.on("console", (message) => {
      if (message.type() === "error") errors.push(message.text());
    });
    const designer = new Designer(page);
    await designer.open();
    await use(designer);
    expect(errors).toEqual([]);
  },
});
export { expect };
