import type { Key } from "../document/design";
import type { DesignDocument, Drawing, Touched } from "../document/document";
import { compareKeys } from "../document/writeFile";
import type { Point } from "../geometry/names";
import { blockAt, gridShapes } from "./gridShapes";
import { LAYERS, layerOf, markShapes, type Layer } from "./markShapes";
import { toElement, type Shape } from "./shapes";
import type { View } from "./view";

const SVG = "http://www.w3.org/2000/svg";

/**
 * Draws a design into an element, one group for every mark, and keeps it up to date by key. Every layer is divided into
 * blocks, so that a change repaints little. Nothing outside this file touches what it draws.
 */
export class Sheet {
  private readonly world: HTMLElement;
  private readonly layers = new Map<Layer, HTMLElement>();
  private readonly blocks = new Map<string, SVGSVGElement>();
  private readonly overlay: SVGSVGElement;
  private readonly drawn = new Map<string, SVGGElement>();
  private readonly waiting = new Map<string, Touched>();
  private readonly stop: () => void;
  private frame = 0;
  private settled = 0;

  constructor(
    private readonly host: HTMLElement,
    private readonly document: DesignDocument,
    private readonly shown: readonly Drawing[] = ["start"],
  ) {
    this.world = host.ownerDocument.createElement("div");
    this.world.className = "world";
    for (const layer of LAYERS) {
      const element = host.ownerDocument.createElement("div");
      element.dataset.layer = layer;
      this.layers.set(layer, element);
      this.world.append(element);
    }
    this.overlay = this.canvas();
    this.overlay.dataset.layer = "overlay";
    this.world.append(this.overlay);
    host.prepend(this.world);
    this.drawAll();
    this.stop = document.onTouched((touched) => this.apply(touched));
  }

  /** Redraws what has changed, together with everything else that changes before the next frame. */
  apply(touched: readonly Touched[]): void {
    if (!touched.length) return;
    for (const item of touched) this.waiting.set(`${item.map} ${item.key}`, item);
    this.frame ||= requestAnimationFrame(() => this.flush());
  }

  setView({ zoom, x, y }: View): void {
    // While it is moving the sheet is kept as a picture. Afterwards it is drawn sharp at its new size.
    this.world.style.willChange = "transform";
    clearTimeout(this.settled);
    this.settled = window.setTimeout(() => { this.world.style.willChange = ""; }, 160);
    this.world.style.transform = `translate(${x}px, ${y}px) scale(${zoom})`;
  }

  /** What helps while drawing and is not part of the design. */
  setOverlay(shapes: readonly Shape[]): void {
    this.overlay.replaceChildren(...shapes.map(toElement));
  }

  dispose(): void {
    this.stop();
    cancelAnimationFrame(this.frame);
    clearTimeout(this.settled);
    this.world.remove();
  }

  private flush(): void {
    this.frame = 0;
    const waiting = [...this.waiting.values()];
    this.waiting.clear();
    // A change to a grid can move every mark on it. It is rare and need not be clever.
    if (waiting.some((item) => item.map === "grids")) return this.drawAll();
    for (const { map, key } of waiting) if (map !== "about" && map !== "grids" && this.shown.includes(map)) this.drawMark(map, key);
  }

  private drawAll(): void {
    this.drawn.clear();
    this.blocks.clear();
    for (const layer of this.layers.values()) layer.replaceChildren();
    for (const field of this.document.fields.list) {
      const { paper, printed } = gridShapes(field);
      if (paper.length) this.block("paper", "all").append(...paper.map(toElement));
      for (const [block, shapes] of printed) this.block("printed", `${field.id} ${block}`).append(...shapes.map(toElement));
    }
    for (const drawing of this.shown) {
      for (const key of [...this.document.marks(drawing).keys()].sort(compareKeys)) this.drawMark(drawing, key);
    }
  }

  private drawMark(drawing: Drawing, key: Key): void {
    const name = `${drawing} ${key}`;
    this.drawn.get(name)?.remove();
    this.drawn.delete(name);
    const mark = this.document.get(drawing, key);
    const layer = layerOf(drawing, key);
    const shown = mark && layer && markShapes(this.document.fields, key, mark);
    if (!shown) return;
    const element = this.host.ownerDocument.createElementNS(SVG, "g");
    element.dataset.key = key;
    element.append(...shown.shapes.map(toElement));
    this.drawn.set(name, element);
    place(this.block(layer, blockAt(shown.at as Point)), element, key);
  }

  private block(layer: Layer, name: string): SVGSVGElement {
    const id = `${layer} ${name}`;
    let block = this.blocks.get(id);
    if (!block) {
      block = this.canvas();
      this.blocks.set(id, block);
      this.layers.get(layer)!.append(block);
    }
    return block;
  }

  private canvas(): SVGSVGElement {
    const svg = this.host.ownerDocument.createElementNS(SVG, "svg");
    svg.setAttribute("aria-hidden", "true");
    return svg;
  }
}

/** Puts a mark between its neighbours in the order of their keys. Most marks belong at the end. */
function place(block: SVGSVGElement, element: SVGGElement, key: Key): void {
  let [low, high] = [0, block.children.length];
  while (low < high) {
    const middle = high === block.children.length ? high - 1 : (low + high) >> 1;
    if (compareKeys((block.children[middle] as SVGGElement).dataset.key!, key) < 0) low = middle + 1;
    else high = middle;
  }
  block.insertBefore(element, block.children[low] ?? null);
}
