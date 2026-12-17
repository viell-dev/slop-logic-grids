import { kindOf, placeOf, type Key } from "../document/design";
import type { DesignDocument, Drawing, Touched } from "../document/document";
import { compareKeys } from "../document/writeFile";
import { readPlace, type Cell, type Point } from "../geometry/names";
import { blockAt, printedGrid, type PrintedGrid } from "./gridShapes";
import { cellOfFill, LAYERS, layerOf, marksOnCell, markShapes, type Layer } from "./markShapes";
import { cellsUnder, isCovered, sceneOf, type Scene } from "./scene";
import { patch, toElement, type Shape } from "./shapes";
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
  private readonly cover: HTMLElement;
  /** Each mark as it is drawn, and the shapes it was drawn from. */
  private readonly drawn = new Map<string, { element: SVGGElement; shapes: readonly Shape[] }>();
  private readonly waiting = new Map<string, Touched>();
  private readonly grids = new Map<string, PrintedGrid>();
  /** The texts drawn on each cell, its sides and its corners, which take their ink from it. */
  private readonly texts = new Map<Cell, Set<string>>();
  private readonly textCells = new Map<string, Cell[]>();
  private readonly scene: Scene;
  private readonly stop: () => void;
  private frame = 0;
  private settled = 0;
  private shownOverlay = "[]";

  constructor(
    private readonly host: HTMLElement,
    private readonly document: DesignDocument,
    private readonly shown: readonly Drawing[] = ["start"],
  ) {
    this.scene = sceneOf(document, shown);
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
    // It is drawn before it goes on the page, so a design that cannot be drawn leaves the page as it was.
    this.drawAll();
    host.prepend(this.world);
    // After every change the browser looks for what lies under the pointer. Above the marks it finds this at once.
    this.cover = host.ownerDocument.createElement("div");
    this.cover.className = "cover";
    host.append(this.cover);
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
    // A key that changes nothing, such as Ctrl on its way to Z, leaves the elements alone.
    const text = JSON.stringify(shapes);
    if (text === this.shownOverlay) return;
    this.shownOverlay = text;
    this.overlay.replaceChildren(...shapes.map(toElement));
  }

  dispose(): void {
    this.stop();
    cancelAnimationFrame(this.frame);
    clearTimeout(this.settled);
    this.world.remove();
    this.cover.remove();
  }

  private flush(): void {
    this.frame = 0;
    const waiting = [...this.waiting.values()];
    this.waiting.clear();
    // A change to a grid can move every mark on it. It is rare and need not be clever.
    if (waiting.some((item) => item.map === "grids")) return this.drawAll();
    const marks = new Map<string, [Drawing, Key]>();
    const printed = new Map<PrintedGrid, Set<string>>();
    for (const { map, key } of waiting) {
      if (map === "about" || map === "grids" || !this.shown.includes(map)) continue;
      marks.set(`${map} ${key}`, [map, key]);
      // The texts on a side or a corner make room for each other.
      const kind = readPlace(placeOf(key))?.kind;
      if (kindOf(key) === "text" && (kind === "side" || kind === "corner")) {
        for (const other of this.document.at(map, "text", placeOf(key))) marks.set(`${map} ${other}`, [map, other]);
      }
      const cell = cellOfFill(key);
      if (cell) {
        for (const other of marksOnCell(this.document.fields, cell)) this.waitForInk(other, marks);
        for (const name of this.texts.get(cell) ?? []) this.waitForInk(name.slice(name.indexOf(" ") + 1), marks);
      }
      const grid = kindOf(key) === "border" && this.document.fields.of(placeOf(key));
      const read = grid ? readPlace(placeOf(key)) : null;
      const side = read?.kind === "side" ? read.name : read?.kind === "half" ? read.side : null;
      if (!grid || side === null) continue;
      const own = this.grids.get(grid.id)!;
      const blocks = printed.get(own) ?? new Set();
      printed.set(own, blocks);
      for (const block of own.blocksOf(side)) blocks.add(block);
    }
    for (const [drawing, key] of marks.values()) this.drawMark(drawing, key);
    for (const [id, grid] of this.grids) for (const block of printed.get(grid) ?? []) this.drawPrinted(id, grid, block);
  }

  /** Auto is another ink on another paint. */
  private waitForInk(key: Key, marks: Map<string, [Drawing, Key]>): void {
    for (const drawing of this.shown) {
      const mark = this.document.get(drawing, key);
      if (mark && "ink" in mark.look && mark.look.ink === "auto") marks.set(`${drawing} ${key}`, [drawing, key]);
    }
  }

  private drawAll(): void {
    this.drawn.clear();
    this.blocks.clear();
    this.texts.clear();
    this.textCells.clear();
    for (const layer of this.layers.values()) layer.replaceChildren();
    this.grids.clear();
    for (const field of this.document.fields.list) {
      const grid = printedGrid(field);
      this.grids.set(field.id, grid);
      if (grid.paper.length) this.block("paper", "all").append(...grid.paper.map(toElement));
      for (const block of grid.blocks) this.drawPrinted(field.id, grid, block);
    }
    for (const drawing of this.shown) {
      for (const key of [...this.document.marks(drawing).keys()].sort(compareKeys)) this.drawMark(drawing, key);
    }
  }

  private drawPrinted(id: string, grid: PrintedGrid, block: string): void {
    this.block("printed", `${id} ${block}`).replaceChildren(...grid.draw(block, isCovered(this.scene)).map(toElement));
  }

  private drawMark(drawing: Drawing, key: Key): void {
    const name = `${drawing} ${key}`;
    const mark = this.document.get(drawing, key);
    const layer = layerOf(drawing, key);
    const shown = mark && layer && markShapes(this.scene, key, mark, drawing);
    if (kindOf(key) === "text") this.noteText(name, shown ? key : null);
    const old = this.drawn.get(name);
    const block = shown && layer && this.block(layer, blockAt(shown.at as Point));
    // A mark that has only taken another ink, as Auto does on a new paint, keeps its elements.
    if (old && shown && old.element.parentNode === block && patch(old.element, old.shapes, shown.shapes)) {
      old.shapes = shown.shapes;
      return;
    }
    old?.element.remove();
    this.drawn.delete(name);
    if (!shown || !block) return;
    const element = this.host.ownerDocument.createElementNS(SVG, "g");
    element.dataset.key = key;
    element.append(...shown.shapes.map(toElement));
    this.drawn.set(name, { element, shapes: shown.shapes });
    place(block, element, key);
  }

  /** Keeps track of the cells that a text takes its ink from. */
  private noteText(name: string, key: Key | null): void {
    for (const cell of this.textCells.get(name) ?? []) this.texts.get(cell)?.delete(name);
    this.textCells.delete(name);
    const field = key === null ? undefined : this.document.fields.of(placeOf(key));
    if (!field || key === null) return;
    const cells = cellsUnder(field, placeOf(key));
    this.textCells.set(name, cells);
    for (const cell of cells) {
      const names = this.texts.get(cell) ?? new Set();
      this.texts.set(cell, names.add(name));
    }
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
