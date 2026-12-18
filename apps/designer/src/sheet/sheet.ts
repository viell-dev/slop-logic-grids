import { kindOf, placeOf, type AreaMark, type Ink, type Key, type LineMark, type Mark } from "../document/design";
import type { DesignDocument, Drawing, Touched } from "../document/document";
import { readCode } from "../document/inks";
import { compareKeys } from "../document/writeFile";
import type { Field, Fields } from "../geometry/fields";
import { halfName, readPlace, spotName, type Cell, type Place, type Point, type Side } from "../geometry/names";
import { sidesAt } from "../geometry/shape";
import { bendsAnother, cellsChanged, liesOn, placesAt } from "./gridChanges";
import { blockAt, FRAME_BLOCK, printedGrid, type PrintedGrid } from "./gridShapes";
import { areaParts, cellOfFill, LAYERS, layerOf, marksOnCell, markShapes, stopsOnGrids, type Layer, type MarkShapes } from "./markShapes";
import { cellsUnder, openings, sceneOf, type Scene } from "./scene";
import { mergedLook, MergedPaths } from "./merged";
import { markElement, patch, toElement, type Shape } from "./shapes";
import type { View } from "./view";

const SVG = "http://www.w3.org/2000/svg";

/**
 * Draws a design into an element, one element for every mark, and keeps it up to date by key. Fills and borders that
 * look the same share one path in each block. Every layer is divided into blocks, so that a change repaints little.
 * Nothing outside this file touches what it draws.
 */
export class Sheet {
  private readonly world: HTMLElement;
  private readonly layers = new Map<Layer, HTMLElement>();
  private readonly blocks = new Map<string, SVGSVGElement>();
  /** The grid whose printed lines, frame or merged paths a block holds. Other blocks lie with those of the first one. */
  private readonly gridOfBlock = new WeakMap<Element, { grid: string; frame: boolean }>();
  private readonly overlay: SVGSVGElement;
  private readonly cover: HTMLElement;
  /** Each mark as it is drawn, and the shapes it was drawn from. */
  private readonly drawn = new Map<string, { element: SVGElement; shapes: readonly Shape[] }>();
  private readonly merged = new MergedPaths();
  private readonly waiting = new Map<string, Touched>();
  /** The grids and clue blocks as they are drawn. */
  private fields: Fields;
  private readonly grids = new Map<string, PrintedGrid>();
  /** The texts, symbols and lines drawn on each cell, its sides and its corners, which take their ink from it. */
  private readonly inked = new Map<Cell, Set<string>>();
  private readonly inkCells = new Map<string, Cell[]>();
  private readonly scene: Scene;
  private readonly stop: () => void;
  private frame = 0;
  private settled = 0;
  private shownOverlay = "[[],[]]";
  /** The marks that the overlay shows elsewhere for now. */
  private hidden = new Set<string>();

  constructor(
    private readonly host: HTMLElement,
    private readonly document: DesignDocument,
    private readonly shown: readonly Drawing[] = ["start"],
  ) {
    this.scene = sceneOf(document, shown);
    this.fields = document.fields;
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

  /**
   * What helps while drawing and is not part of the design. A preview that shows marks of Start where they would move to
   * hides them where they are.
   */
  setOverlay(shapes: readonly Shape[], hides: readonly Key[] = []): void {
    // A key that changes nothing, such as Ctrl on its way to Z, leaves the elements alone.
    const text = JSON.stringify([shapes, hides]);
    if (text === this.shownOverlay) return;
    this.shownOverlay = text;
    this.overlay.replaceChildren(...shapes.map(toElement));
    const hidden = new Set(hides.map((key) => `start ${key}`));
    for (const name of this.hidden) if (!hidden.has(name)) this.show(name, true);
    for (const name of hidden) this.show(name, false);
    this.hidden = hidden;
    this.merged.draw(hidden);
  }

  private show(name: string, shown: boolean): void {
    // The wash of an area goes and comes with it.
    for (const part of [name, `${name} wash`]) {
      const element = this.drawn.get(part)?.element;
      if (element) element.style.visibility = shown ? "" : "hidden";
    }
    this.merged.touch(name);
  }

  /**
   * The colour that lies on top at a point of the window, as the pipette takes it: the line of a shape where it is drawn
   * there, or else its fill, and the ink of a text anywhere on its characters. Null where nothing is drawn.
   */
  colourAt([x, y]: Point): Ink | null {
    for (const layer of LAYERS.filter((one) => one !== "guides").reverse()) {
      for (const block of [...this.layers.get(layer)!.children].reverse()) {
        for (const mark of [...block.children].reverse()) {
          if ((mark as SVGElement).style.visibility === "hidden") continue;
          const box = mark.getBoundingClientRect();
          if (x < box.left - 1 || x > box.right + 1 || y < box.top - 1 || y > box.bottom + 1) continue;
          const ink = colourIn(mark, new DOMPoint(x, y));
          if (ink) return ink;
        }
      }
    }
    return null;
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
    const marks = new Map<string, [Drawing, Key]>();
    const printed = new Map<PrintedGrid, Set<string>>();
    const before = this.fields;
    if (waiting.some((item) => item.map === "grids")) {
      const moved = this.changeGrids(marks, printed);
      // Another size, look or gap can change every mark.
      if (!moved) return this.drawAll();
      waiting.push(...moved);
    }
    // A mark makes room where it is, and where it was before its grid changed.
    const having = (place: Place) => [...new Set([...before.around(place), ...this.fields.around(place)])].map(({ lattice }) => lattice);
    const both = (key: Key) => { for (const drawing of this.shown) marks.set(`${drawing} ${key}`, [drawing, key]); };
    for (const { map, key } of waiting) {
      if (map === "about" || map === "grids" || !this.shown.includes(map)) continue;
      marks.set(`${map} ${key}`, [map, key]);
      const kind = kindOf(key);
      const read = readPlace(placeOf(key));
      // The symbols and texts on a side or a corner make room for each other and interrupt the lines of the sides there.
      let sides: Side[] = [];
      if ((kind === "text" || kind === "symbol") && (read?.kind === "side" || read?.kind === "corner")) {
        for (const drawing of this.shown) for (const other of this.scene.row(drawing, placeOf(key))) marks.set(`${drawing} ${other}`, [drawing, other]);
        const lattices = having(read.name);
        sides = read.kind === "side" ? [read.name] : lattices.flatMap((lattice) => sidesAt(lattice, read.name));
        for (const one of sides.flatMap((side) => [side, halfName(side, 0), halfName(side, 1)])) both(`border|${one}`);
        // They open the outlines of the areas there, and a text on a spot keeps clear of the marks on the corner it leans toward.
        for (const lattice of lattices) {
          for (const cell of read.kind === "side" ? lattice.beside(read.name) : lattice.cells(read.name)) {
            this.areasOver(cell, marks);
            const at = lattice.corners(cell).indexOf(read.name);
            if (at < 0) continue;
            for (const drawing of this.shown) for (const other of this.document.at(drawing, "text", spotName(cell, 2 * at))) marks.set(`${drawing} ${other}`, [drawing, other]);
          }
        }
      }
      // A text with a halo opens the outlines of the areas under it.
      if (kind === "text" && (read?.kind === "cell" || read?.kind === "spot")) this.areasOver(read.kind === "cell" ? placeOf(key) : read.cell, marks);
      const cell = cellOfFill(key);
      if (cell) this.inkOnCell(cell, marks);
      if (kind === "border") {
        sides = read?.kind === "side" ? [read.name] : read?.kind === "half" ? [read.side] : [];
        // A symbol joined into the line takes the look of the border.
        for (const drawing of this.shown) for (const other of sides.flatMap((side) => this.document.at(drawing, "symbol", side))) marks.set(`${drawing} ${other}`, [drawing, other]);
      }
      for (const side of sides) {
        // The rim of a grid is also the inner side of the clue boxes there, and two clue blocks can share a side.
        for (const field of this.document.fields.around(side)) {
          const own = this.grids.get(field.id)!;
          const blocks = printed.get(own) ?? new Set();
          printed.set(own, blocks);
          for (const block of own.blocksOf(side)) blocks.add(block);
        }
      }
    }
    for (const [drawing, key] of marks.values()) this.drawMark(drawing, key);
    this.merged.draw(this.hidden);
    for (const [id, grid] of this.grids) for (const block of printed.get(grid) ?? []) this.drawPrinted(id, grid, block);
  }

  /**
   * Takes over the grids and clue blocks as they are now, and draws their paper. Notes what else has to be drawn again:
   * the blocks of printed lines that have changed, and the marks that take their ink from a cell that has. Gives the marks
   * on slots of clue blocks that have moved, come or gone, and the symbols that bend another printed line, or null when a
   * change leaves nothing as it was.
   */
  private changeGrids(marks: Map<string, [Drawing, Key]>, printed: Map<PrintedGrid, Set<string>>): Touched[] | null {
    const [before, after] = [this.fields, this.document.fields];
    const changed = [...new Set([...before.list, ...after.list].map(({ id }) => id))]
      .flatMap((id) => (before.get(id) === after.get(id) ? [] : [{ id, old: before.get(id), now: after.get(id), cells: cellsChanged(before.get(id), after.get(id)) }]));
    if (changed.some(({ cells }) => !cells)) return null;
    this.fields = after;
    for (const { id, now, cells } of changed) this.changePrinted(id, now, cells!, printed);
    this.drawPaper();
    const slots = changed.filter(({ old, now }) => (now ?? old)!.clues);
    for (const { id, cells } of changed) {
      if (slots.some((one) => one.id === id)) continue;
      for (const cell of cells!) this.inkOnCell(cell, marks);
    }
    const places = placesAt(slots.flatMap(({ cells }) => cells!), slots.flatMap(({ old, now }) => [old, now]).filter((field) => field !== undefined));
    const blocks = new Set(places.size ? slots.map(({ id }) => id) : []);
    const touched: Touched[] = [];
    for (const map of this.shown) {
      for (const [key, mark] of this.document.marks(map)) {
        if ((places.size && liesOn(key, mark, places, blocks)) || changed.some(({ old, now }) => bendsAnother(key, mark, old, now))) touched.push({ map, key });
      }
    }
    return touched;
  }

  /** Notes the blocks where a grid prints something else now, and takes away those where it prints nothing any more. */
  private changePrinted(id: string, now: Field | undefined, cells: readonly Cell[], printed: Map<PrintedGrid, Set<string>>): void {
    const before = this.grids.get(id);
    const grid = now && printedGrid(now, before && { grid: before, cells });
    if (grid) this.grids.set(id, grid);
    else this.grids.delete(id);
    const blocks = new Set(grid?.blocks);
    for (const block of before?.blocks ?? []) {
      if (!blocks.has(block)) this.dropBlock("printed", `${id} ${block}`);
      else if (!grid!.differs(block, before!)) blocks.delete(block);
    }
    if (grid) printed.set(grid, blocks);
  }

  /** The marks that show on a cell, its sides and its corners in the ink that its colour asks for. */
  private inkOnCell(cell: Cell, marks: Map<string, [Drawing, Key]>): void {
    for (const other of marksOnCell(this.document.fields, cell)) this.waitForInk(other, marks);
    for (const name of this.inked.get(cell) ?? []) this.waitForInk(name.slice(name.indexOf(" ") + 1), marks);
  }

  /** The areas that cover a cell are drawn again. */
  private areasOver(cell: Cell, marks: Map<string, [Drawing, Key]>): void {
    for (const name of this.inked.get(cell) ?? []) {
      const at = name.indexOf(" ");
      const key = name.slice(at + 1);
      if (kindOf(key) === "area") marks.set(name, [name.slice(0, at) as Drawing, key]);
    }
  }

  /** Auto is another ink on another paint, and a halo has the colour of the paper. A symbol joined into a border takes the border's ink. */
  private waitForInk(key: Key, marks: Map<string, [Drawing, Key]>): void {
    for (const drawing of this.shown) {
      const mark = this.document.get(drawing, key);
      if (mark && "ink" in mark.look && (mark.look.ink === "auto" || kindOf(key) === "symbol" || ("backing" in mark.look && mark.look.backing === "halo"))) marks.set(`${drawing} ${key}`, [drawing, key]);
    }
  }

  private drawAll(): void {
    this.drawn.clear();
    this.merged.clear();
    this.blocks.clear();
    this.inked.clear();
    this.inkCells.clear();
    for (const layer of this.layers.values()) layer.replaceChildren();
    this.grids.clear();
    this.fields = this.document.fields;
    for (const field of this.fields.list) this.grids.set(field.id, printedGrid(field));
    this.drawPaper();
    for (const [id, grid] of this.grids) for (const block of grid.blocks) this.drawPrinted(id, grid, block);
    for (const drawing of this.shown) {
      for (const key of [...this.document.marks(drawing).keys()].sort(compareKeys)) this.drawMark(drawing, key);
    }
    this.merged.draw(this.hidden);
  }

  /** The paper of every grid, and the dots that show empty clue slots. */
  private drawPaper(): void {
    const grids = this.fields.list.map(({ id }) => this.grids.get(id)!);
    for (const layer of ["paper", "guides"] as const) {
      const shapes = grids.flatMap((grid) => grid[layer]);
      if (shapes.length) this.block(layer, "all").replaceChildren(...shapes.map(toElement));
      else this.dropBlock(layer, "all");
    }
  }

  private drawPrinted(id: string, grid: PrintedGrid, block: string): void {
    this.block("printed", `${id} ${block}`, id, block === FRAME_BLOCK).replaceChildren(...grid.draw(block, openings(this.scene)).map(toElement));
  }

  private drawMark(drawing: Drawing, key: Key): void {
    const mark = this.document.get(drawing, key);
    if (kindOf(key) !== "area") return this.drawShapes(drawing, key, layerOf(drawing, key), mark && markShapes(this.scene, key, mark, drawing));
    // The wash of an area lies under the fills, and its outline in a layer of its own above the printed lines.
    const parts = mark && areaParts(this.scene, mark as AreaMark);
    this.drawShapes(drawing, key, `${drawing} wash`, parts && { shapes: parts.wash, at: parts.at }, "wash");
    this.drawShapes(drawing, key, layerOf(drawing, key), parts && { shapes: parts.outline, at: parts.at });
  }

  /** Draws one part of a mark in a layer, or takes it away. Most marks have one part, and an area two. */
  private drawShapes(drawing: Drawing, key: Key, layer: Layer | null, shown: MarkShapes | null | undefined, part = ""): void {
    const name = `${drawing} ${key}${part && ` ${part}`}`;
    const mark = this.document.get(drawing, key);
    if (!part && ["text", "symbol", "line", "area"].includes(kindOf(key))) this.noteInk(name, shown ? key : null, mark);
    const old = this.drawn.get(name);
    const kind = kindOf(key);
    const look = shown && layer && !part ? mergedLook(key, shown.shapes) : null;
    if (look !== null && shown && layer) {
      old?.element.remove();
      this.drawn.delete(name);
      // Each grid has its own, so that where grids overlap the later one lies on top.
      const field = this.document.fields.of(placeOf(key));
      const where = `${blockAt(shown.at as Point)} ${field?.id ?? ""} merged`;
      return this.merged.put(name, key, `${layer} ${where}`, this.block(layer, where, field?.id), look, shown.shapes[0]!);
    }
    this.merged.take(name);
    // A line or an area can reach across many blocks, so it is not divided into them.
    const block = shown && layer && this.block(layer, kind === "line" || kind === "area" ? `${kind}s` : blockAt(shown.at as Point));
    // A mark that has only taken another ink, as Auto does on a new paint, keeps its elements.
    if (old && shown && old.element.parentNode === block && patch(old.element, old.shapes, shown.shapes)) {
      old.shapes = shown.shapes;
      return;
    }
    old?.element.remove();
    this.drawn.delete(name);
    if (!shown || !block) return;
    const element = markElement(shown.shapes);
    // Through dataset each element would keep an object of its own for its data attributes.
    element.setAttribute("data-key", key);
    this.drawn.set(name, { element, shapes: shown.shapes });
    if (this.hidden.has(`${drawing} ${key}`)) element.style.visibility = "hidden";
    place(block, element, key);
  }

  /** Keeps track of the cells that a text, a symbol, a line or the outline of an area takes its ink from. */
  private noteInk(name: string, key: Key | null, mark: Mark | undefined): void {
    for (const cell of this.inkCells.get(name) ?? []) this.inked.get(cell)?.delete(name);
    this.inkCells.delete(name);
    if (key === null) return;
    const { fields } = this.document;
    const field = fields.of(placeOf(key));
    const places = kindOf(key) === "line"
      ? stopsOnGrids(fields, mark as LineMark)
      : kindOf(key) === "area"
        ? (mark as AreaMark).cells.flatMap((cell) => (fields.of(cell) ? [[fields.of(cell)!, cell] as const] : []))
        : field ? [[field, placeOf(key)] as const] : [];
    const cells = [...new Set(places.flatMap(([own, place]) => cellsUnder(own, place)))];
    if (!cells.length) return;
    this.inkCells.set(name, cells);
    for (const cell of cells) {
      const names = this.inked.get(cell) ?? new Set();
      this.inked.set(cell, names.add(name));
    }
  }

  /** A block of a layer, made when it is first needed. They lie in the order of their grids, each frame last, and else as they were made. */
  private block(layer: Layer, name: string, grid?: string, frame = false): SVGSVGElement {
    const id = `${layer} ${name}`;
    let block = this.blocks.get(id);
    if (!block) {
      block = this.canvas();
      this.blocks.set(id, block);
      const parent = this.layers.get(layer)!;
      if (grid !== undefined) this.gridOfBlock.set(block, { grid, frame });
      const rank = (other: Element): number => {
        const of = this.gridOfBlock.get(other);
        return of ? this.fields.list.findIndex(({ id }) => id === of.grid) + (of.frame ? 0.5 : 0) : 0;
      };
      const own = rank(block);
      parent.insertBefore(block, [...parent.children].find((other) => rank(other) > own) ?? null);
    }
    return block;
  }

  private dropBlock(layer: Layer, name: string): void {
    const id = `${layer} ${name}`;
    this.blocks.get(id)?.remove();
    this.blocks.delete(id);
  }

  private canvas(): SVGSVGElement {
    const svg = this.host.ownerDocument.createElementNS(SVG, "svg");
    svg.setAttribute("aria-hidden", "true");
    return svg;
  }
}

/** The colour of the shape on top under a point of the window, among an element and what it holds. */
function colourIn(element: Element, client: DOMPoint): Ink | null {
  for (const child of [...element.children].reverse()) {
    const ink = colourIn(child, client);
    if (ink) return ink;
  }
  if (!(element instanceof SVGGeometryElement) && !(element instanceof SVGTextElement)) return null;
  const matrix = element.getScreenCTM();
  if (!matrix) return null;
  const point = client.matrixTransform(matrix.inverse());
  const fill = paintOf(element, "fill");
  if (element instanceof SVGTextElement) return element.getCharNumAtPosition(point) >= 0 ? fill : null;
  const stroke = paintOf(element, "stroke");
  if (stroke && element.isPointInStroke(point)) return stroke;
  return fill && element.isPointInFill(point) ? fill : null;
}

/** A paint of an element or what it is in, as a code. None, and what is not a code, give null. */
function paintOf(element: Element, name: "fill" | "stroke"): Ink | null {
  const value = element.closest(`[${name}]`)?.getAttribute(name);
  return value ? readCode(value) : null;
}

/** Puts a mark between its neighbours in the order of their keys. Most marks belong at the end. */
function place(block: SVGSVGElement, element: SVGElement, key: Key): void {
  let [low, high] = [0, block.children.length];
  while (low < high) {
    const middle = high === block.children.length ? high - 1 : (low + high) >> 1;
    if (compareKeys(block.children[middle]!.getAttribute("data-key")!, key) < 0) low = middle + 1;
    else high = middle;
  }
  block.insertBefore(element, block.children[low] ?? null);
}
