/**
 * As much of a browser's page as the sheet needs to draw on, so that a test can compare what it drew. Frames come when
 * the test asks for one.
 */
import { vi } from "vitest";

class FakeElement {
  readonly style: Record<string, string> = {};
  readonly dataset: Record<string, string> = {};
  className = "";
  textContent = "";
  parentNode: FakeElement | null = null;
  readonly children: FakeElement[] = [];
  readonly attributes = new Map<string, string>();

  constructor(readonly ownerDocument: object, readonly tag: string) {}

  setAttribute = (name: string, value: string): void => void this.attributes.set(name, String(value));
  getAttribute = (name: string): string | null => this.attributes.get(name) ?? null;
  removeAttribute = (name: string): void => void this.attributes.delete(name);

  /** There is no canvas to measure texts with, so their widths are estimated. */
  getContext = (): null => null;

  insertBefore(child: FakeElement, next: FakeElement | null): void {
    child.remove();
    const at = next ? this.children.indexOf(next) : this.children.length;
    if (at < 0) throw new Error("The element to insert before is not here.");
    this.children.splice(at, 0, child);
    child.parentNode = this;
  }
  append = (...children: FakeElement[]): void => children.forEach((child) => this.insertBefore(child, null));
  prepend = (child: FakeElement): void => this.insertBefore(child, this.children[0] ?? null);
  remove(): void {
    const siblings = this.parentNode?.children;
    siblings?.splice(siblings.indexOf(this), 1);
    this.parentNode = null;
  }
  replaceChildren(...children: FakeElement[]): void {
    for (const child of [...this.children]) child.remove();
    this.append(...children);
  }

  /** The element with all it holds, as text. */
  get text(): string {
    const attributes = [...this.attributes].sort(([a], [b]) => (a < b ? -1 : 1)).map(([name, value]) => ` ${name}="${value}"`).join("");
    return `<${this.tag}${attributes}${this.style.visibility ? ` ${this.style.visibility}` : ""}>${this.textContent}${this.children.map((child) => child.text).join("")}</${this.tag}>`;
  }
}

/** Stands in for the page of a browser until the test ends. `host` makes an element to draw in, and `frame` draws what waits for one. */
export function fakePage(): { host: () => HTMLElement; frame: () => void } {
  const page = {
    createElement: (tag: string) => new FakeElement(page, tag),
    createElementNS: (_: string, tag: string) => new FakeElement(page, tag),
  };
  const waiting: (() => void)[] = [];
  vi.stubGlobal("document", page);
  vi.stubGlobal("requestAnimationFrame", (work: () => void) => waiting.push(work));
  vi.stubGlobal("cancelAnimationFrame", () => {});
  return {
    host: () => page.createElement("div") as unknown as HTMLElement,
    frame: () => waiting.splice(0).forEach((work) => work()),
  };
}

/**
 * What a sheet has drawn in an element: every block of each layer that holds something, in the order in which they lie. A
 * block of a grid says first where the grid is.
 */
export function drawnIn(host: HTMLElement): Record<string, string[]> {
  const world = (host as unknown as FakeElement).children[0]!;
  const layers = world.children.filter(({ dataset }) => dataset.layer !== "overlay" && dataset.layer !== "selection")
    .map(({ dataset, children }): [string, string[]] => [dataset.layer!, children.flatMap((child): [FakeElement, string][] =>
      (child.tag === "div" ? child.children.map((block) => [block, `${child.style.transform} `]) : [[child, ""]])).filter(([block]) => block.children.length).map(([block, place]) => place + block.text)]);
  // A layer for marks that were brought forward or sent back stays when the last of them has gone.
  return Object.fromEntries(layers.filter(([layer, blocks]) => blocks.length || !/\d$/.test(layer)));
}
