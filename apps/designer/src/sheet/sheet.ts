import { kindOf, placeOf, type AreaMark, type Ink, type Key, type LineMark, type Mark, type TextMark } from "../document/design";
import type { DesignDocument, Drawing, Touched } from "../document/document";
import { readCode } from "../document/inks";
import { compareKeys } from "../document/writeFile";
import type { Field } from "../geometry/fields";
import { gridOf, halfName, readPlace, spotName, type Cell, type Place, type Point, type Side } from "../geometry/names";
import { sidesAt } from "../geometry/shape";
import { bendsAnother, cellsChanged, liesOn, placesAt, reaches } from "./gridChanges";
import { blockAt, FRAME_BLOCK, printedGrid, type PrintedGrid } from "./gridShapes";
import { homeOf, wayFromHome, type Home } from "./home";
import { heightOf, LAYERS, layerOf, layerUnder, type Layer } from "./layers";
import { cellOfFill, markParts, marksOnCell, stopsOnGrids, type MarkShapes } from "./markShapes";
import { cellsUnder, openings, sceneOf, type Scene } from "./scene";
import { mergedLook, MergedPaths } from "./merged";
import { markElement, patch, toElement, type Shape } from "./shapes";
import type { View } from "./view";

const SVG = "http://www.w3.org/2000/svg";

/**
 * An outline around marks in more paths than this, of fifty marks each, is put away while the view moves. A browser takes
 * many times as long for each step with it as without, and it is there again as soon as the view rests.
 */
const MANY = 40;

/**
 * Draws a design into an element, one element for every mark, and keeps it up to date by key. Fills and borders that
 * look the same share one path in each block. Every layer is divided into blocks, so that a change repaints little. What
 * lies on a grid or clue block is drawn at home, in an element for that grid that takes it to its place. Only what can reach
 * from one grid to another, or lies on none, is drawn where it is: lines, areas and free marks.
 * Nothing outside this file touches what it draws.
 */
export class Sheet {
  private readonly world: HTMLElement;
  private readonly layers = new Map<Layer, HTMLElement>();
  private readonly blocks = new Map<string, SVGSVGElement>();
  /** In each layer, the element that takes what is drawn on a grid or clue block to its place. */
  private readonly places = new Map<string, { element: HTMLElement; layer: Layer; grid: string }>();
  private readonly selection: SVGSVGElement;
  private readonly overlay: SVGSVGElement;
  private readonly cover: HTMLElement;
  /** Each mark as it is drawn, and the shapes it was drawn from. */
  private readonly drawn = new Map<string, { element: SVGElement; shapes: readonly Shape[]; layer: Layer }>();
  private readonly merged = new MergedPaths();
  private readonly waiting = new Map<string, Touched>();
  /** The grids and clue blocks as they are drawn, and where they lie. */
  private home: Home;
  private at: readonly Field[];
  private readonly grids = new Map<string, PrintedGrid>();
  /** The texts, symbols and lines drawn on each cell, its sides and its corners, which take their ink from it. */
  private readonly inked = new Map<Cell, Set<string>>();
  private readonly inkCells = new Map<string, Cell[]>();
  /** The drawings that show, from the bottom up, and what is on the sheet with them: where it lies, and at home. */
  private shown: readonly Drawing[] = [];
  private scene!: Scene;
  private homeScene!: Scene;
  private readonly stop: () => void;
  private frame = 0;
  private settled = 0;
  private shownOverlay = "[[],[]]";
  private shownSelection: readonly Shape[] = [];
  private manySelected = false;
  /** The marks that the overlay shows elsewhere for now. */
  private hidden = new Set<string>();

  constructor(
    private readonly host: HTMLElement,
    private readonly document: DesignDocument,
    shown: readonly Drawing[] = ["start"],
    private readonly sharedRows = false,
  ) {
    this.home = homeOf(document);
    this.at = document.fields.list;
    this.look(shown);
    this.world = host.ownerDocument.createElement("div");
    this.world.className = "world";
    this.selection = this.canvas();
    this.selection.dataset.layer = "selection";
    this.world.append(this.selection);
    this.overlay = this.canvas();
    this.overlay.dataset.layer = "overlay";
    this.world.append(this.overlay);
    for (const layer of LAYERS) this.elementOf(layer);
    // It is drawn before it goes on the page, so a design that cannot be drawn leaves the page as it was.
    this.drawAll();
    host.prepend(this.world);
    // After every change the browser looks for what lies under the pointer. Above the marks it finds this at once.
    this.cover = host.ownerDocument.createElement("div");
    this.cover.className = "cover";
    host.append(this.cover);
    this.stop = document.onTouched((touched) => this.apply(touched));
  }

  /**
   * Shows other drawings from now on. Where End comes or goes, only its marks are drawn, and those of Start that look
   * different with them.
   */
  show(shown: readonly Drawing[]): void {
    const before = this.shown;
    // What the overlay hides belongs to the drawing that was on top.
    this.setOverlay([]);
    this.look(shown);
    cancelAnimationFrame(this.frame);
    if (before.includes("start") !== shown.includes("start")) {
      this.frame = 0;
      this.waiting.clear();
      return this.drawAll();
    }
    if (before.includes("end") !== shown.includes("end")) for (const key of this.document.marks("end").keys()) this.waiting.set(`end ${key}`, { map: "end", key });
    this.flush(before);
  }

  /** Show the solved sheet without its printing or clue blocks. Keep the paper and the marks on the grids. */
  pictureOnly(on: boolean): void {
    // The last stroke may have finished before the browser had a turn to draw it.
    if (this.frame) {
      cancelAnimationFrame(this.frame);
      this.flush();
    }
    this.elementOf("printed").hidden = on;
    this.elementOf("guides").hidden = on;
    const blocks = new Set(this.at.filter((field) => field.block).map((field) => field.id));
    if (!blocks.size) return;
    for (const { element, grid } of this.places.values()) if (blocks.has(grid)) element.hidden = on;
    // Lines and areas have no single home element. Take the whole mark, including an area's wash.
    for (const drawing of this.shown) for (const [key, mark] of this.document.marks(drawing)) {
      if (reaches(key, mark, blocks)) this.setVisible(`${drawing} ${key}`, !on);
    }
  }

  private look(shown: readonly Drawing[]): void {
    this.shown = shown;
    this.scene = sceneOf(this.document, shown, this.sharedRows);
    const { drawings, row } = this.scene;
    const fields = () => this.home.fields;
    this.homeScene = { get fields() { return fields(); }, shown, drawings, row, sharedRows: this.sharedRows };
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
    if (this.manySelected) this.selection.style.display = "none";
    clearTimeout(this.settled);
    this.settled = window.setTimeout(() => {
      this.world.style.willChange = "";
      this.selection.style.display = "";
    }, 160);
    this.world.style.transform = `translate(${x}px, ${y}px) scale(${zoom})`;
  }

  /** The outline of what is selected. The same list as before changes nothing. */
  setSelection(shapes: readonly Shape[]): void {
    if (shapes === this.shownSelection) return;
    this.shownSelection = shapes;
    this.manySelected = shapes.reduce((paths, { children = [] }) => paths + children.length, 0) > MANY;
    this.selection.replaceChildren(...shapes.map(toElement));
  }

  /**
   * What helps while drawing and is not part of the design. A preview that shows marks of the drawing on top where they would
   * move to hides them where they are.
   */
  setOverlay(shapes: readonly Shape[], hides: readonly Key[] = []): void {
    // A key that changes nothing, such as Ctrl on its way to Z, leaves the elements alone.
    const text = JSON.stringify([shapes, hides]);
    if (text === this.shownOverlay) return;
    this.shownOverlay = text;
    this.overlay.replaceChildren(...shapes.map(toElement));
    const hidden = new Set(hides.map((key) => `${this.shown.at(-1)} ${key}`));
    for (const name of this.hidden) if (!hidden.has(name)) this.setVisible(name, true);
    for (const name of hidden) this.setVisible(name, false);
    this.hidden = hidden;
    this.merged.draw(hidden);
  }

  private setVisible(name: string, visible: boolean): void {
    // What lies with the fills goes and comes with the mark.
    for (const part of [name, `${name} under`]) {
      const element = this.drawn.get(part)?.element;
      if (element) element.style.visibility = visible ? "" : "hidden";
    }
    this.merged.touch(name);
  }

  /**
   * The colour that lies on top at a point of the window, as the pipette takes it: the line of a shape where it is drawn
   * there, or else its fill, and the ink of a text anywhere on its characters. Null where nothing is drawn.
   */
  colourAt([x, y]: Point): Ink | null {
    for (const layer of this.fromBelow().filter((one) => one !== "guides").reverse()) {
      for (const block of [...this.layers.get(layer)!.querySelectorAll(":scope > svg, :scope > div > svg")].reverse()) {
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

  /** Draws what waits. The marks of a drawing that has shown until now and does not any more are taken away. */
  private flush(before = this.shown): void {
    this.frame = 0;
    const waiting = [...this.waiting.values()];
    this.waiting.clear();
    const marks = new Map<string, [Drawing, Key]>();
    const printed = new Map<PrintedGrid, Set<string>>();
    const fields = this.home.fields;
    if (waiting.some((item) => item.map === "grids")) {
      const moved = this.changeGrids(marks, printed);
      // Another look or gap can change every mark.
      if (!moved) return this.drawAll();
      waiting.push(...moved);
    }
    // A mark makes room where it is, and where it was before its grid changed.
    const having = (place: Place) => [...new Set([...fields.around(place), ...this.home.fields.around(place)])].map(({ lattice }) => lattice);
    const both = (key: Key) => { for (const drawing of this.shown) marks.set(`${drawing} ${key}`, [drawing, key]); };
    for (const { map, key } of waiting) {
      if ((map !== "start" && map !== "end") || !(this.shown.includes(map) || before.includes(map))) continue;
      marks.set(`${map} ${key}`, [map, key]);
      const kind = kindOf(key);
      const read = readPlace(placeOf(key));
      // The symbols and texts on a place can make room for each other, and on a side or a corner they interrupt the lines there.
      let sides: Side[] = [];
      const others = kind === "text" || kind === "symbol" ? this.shown.flatMap((drawing) => this.scene.row(drawing, placeOf(key)).map((other) => [drawing, other] as [Drawing, Key])) : [];
      for (const [drawing, other] of others) marks.set(`${drawing} ${other}`, [drawing, other]);
      if ((kind === "text" || kind === "symbol") && (read?.kind === "side" || read?.kind === "corner")) {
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
      // A text with a halo opens the outlines of the areas under it, also one that makes room for a symbol.
      if ((kind === "text" || others.some(([, other]) => kindOf(other) === "text")) && (read?.kind === "cell" || read?.kind === "spot")) this.areasOver(read.kind === "cell" ? placeOf(key) : read.cell, marks);
      // What lies on a cell shows on its fill, and on the backing of a text that fills the cell or did until now.
      const cell = cellOfFill(key) ?? (this.fillsPlace(map, key) ? cellOf(key) : null);
      if (cell) this.inkOnCell(cell, marks);
      if (kind === "border") {
        sides = read?.kind === "side" ? [read.name] : read?.kind === "half" ? [read.side] : [];
        // A symbol joined into the line takes the look of the border.
        for (const drawing of this.shown) for (const other of sides.flatMap((side) => this.document.at(drawing, "symbol", side))) marks.set(`${drawing} ${other}`, [drawing, other]);
      }
      for (const side of sides) {
        // The rim of a grid is also the inner side of the clue slots there, and two clue blocks can share a side.
        for (const field of this.home.fields.around(side)) {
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
    this.dropPlaces();
  }

  /**
   * Takes over the grids and clue blocks as they are now, and draws their paper. Notes what else has to be drawn again:
   * the blocks of printed lines that have changed, and the marks that take their ink from a cell that has. Gives the marks
   * on slots of clue blocks that have moved, come or gone, the symbols that bend another printed line, and the lines and
   * areas on a grid that lies elsewhere, or null when a change leaves nothing as it was.
   */
  private changeGrids(marks: Map<string, [Drawing, Key]>, printed: Map<PrintedGrid, Set<string>>): Touched[] | null {
    const home = homeOf(this.document, this.home);
    const [before, after] = [this.home.fields, home.fields];
    const changed = [...new Set([...before.list, ...after.list].map(({ id }) => id))]
      .flatMap((id) => (before.get(id) === after.get(id) ? [] : [{ id, old: before.get(id), now: after.get(id), cells: cellsChanged(before.get(id), after.get(id)) }]));
    if (changed.some(({ cells }) => !cells)) return null;
    this.home = home;
    const moved = this.moveGrids();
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
        if ((moved.size && reaches(key, mark, moved)) || (places.size && liesOn(key, mark, places, blocks)) || changed.some(({ old, now }) => bendsAnother(key, mark, old, now))) touched.push({ map, key });
      }
    }
    return touched;
  }

  /** Takes what is drawn on each grid and clue block to where it lies now. Gives those that lay elsewhere before. */
  private moveGrids(): ReadonlySet<string> {
    const before = new Map(this.at.map((field) => [field.id, wayFromHome(field)]));
    this.at = this.document.fields.list;
    const moved = new Set(this.at.filter((field) => before.has(field.id) && before.get(field.id) !== wayFromHome(field)).map(({ id }) => id));
    for (const { element, grid } of this.places.values()) if (moved.has(grid)) element.style.transform = wayFromHome(this.document.fields.get(grid)!);
    return moved;
  }

  /** Notes the blocks where a grid prints something else now, and takes away those where it prints nothing any more. */
  private changePrinted(id: string, now: Field | undefined, cells: readonly Cell[], printed: Map<PrintedGrid, Set<string>>): void {
    const before = this.grids.get(id);
    const grid = now && printedGrid(now, before && { grid: before, cells });
    if (grid) this.grids.set(id, grid);
    else this.grids.delete(id);
    const blocks = new Set(grid?.blocks);
    for (const block of before?.blocks ?? []) {
      if (!blocks.has(block)) this.dropBlock("printed", block, id);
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
    this.places.clear();
    this.inked.clear();
    this.inkCells.clear();
    for (const layer of this.layers.values()) layer.replaceChildren();
    this.grids.clear();
    this.home = homeOf(this.document, this.home);
    this.at = this.document.fields.list;
    for (const field of this.home.fields.list) this.grids.set(field.id, printedGrid(field));
    this.drawPaper();
    for (const [id, grid] of this.grids) for (const block of grid.blocks) this.drawPrinted(id, grid, block);
    for (const drawing of this.shown) {
      for (const key of [...this.document.marks(drawing).keys()].sort(compareKeys)) this.drawMark(drawing, key);
    }
    this.merged.draw(this.hidden);
  }

  /** The paper of every grid, and the dots that show empty clue slots. */
  private drawPaper(): void {
    for (const { id } of this.home.fields.list) {
      for (const layer of ["paper", "guides"] as const) {
        const shapes = this.grids.get(id)![layer];
        if (shapes.length) this.block(layer, "all", id).replaceChildren(...shapes.map(toElement));
        else this.dropBlock(layer, "all", id);
      }
    }
  }

  private drawPrinted(id: string, grid: PrintedGrid, block: string): void {
    this.block("printed", block, id).replaceChildren(...grid.draw(block, openings(this.homeScene)).map(toElement));
  }

  private drawMark(drawing: Drawing, key: Key): void {
    const mark = this.shown.includes(drawing) ? this.document.get(drawing, key) : undefined;
    const scene = this.ownerOf(key) === undefined ? this.scene : this.homeScene;
    const parts = mark && markParts(scene, key, mark, drawing);
    const [layer, below] = mark ? [layerOf(drawing, key, mark), layerUnder(drawing, key, mark)] : [null, null];
    const apart = parts?.under.length && layer !== below ? { shapes: parts.under, at: parts.at } : null;
    if (apart || this.drawn.has(`${drawing} ${key} under`)) this.drawShapes(drawing, key, below, apart, "under");
    this.drawShapes(drawing, key, layer, parts && !apart ? { shapes: [...parts.under, ...parts.shapes], at: parts.at } : parts);
  }

  /** Whether a text fills its place with its backing, or did when it was last drawn. */
  private fillsPlace(drawing: Drawing, key: Key): boolean {
    if (kindOf(key) !== "text") return false;
    const mark = this.document.get(drawing, key) as TextMark | undefined;
    // One that was brought forward is drawn in one piece, whatever its backing is.
    return mark?.look.backing === "place" || this.drawn.has(`${drawing} ${key} under`) || heightOf(this.drawn.get(`${drawing} ${key}`)?.layer ?? "paper") > heightOf(`${drawing} text`);
  }

  /** The grid or clue block at whose home a mark is drawn. Lines, areas and free marks have none. */
  private ownerOf(key: Key): string | undefined {
    const kind = kindOf(key);
    return kind === "line" || kind === "area" ? undefined : gridOf(placeOf(key)) ?? undefined;
  }

  /** Draws one part of a mark in a layer, or takes it away. Most marks have one part. An area and a text can have two. */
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
      const [grid, where] = [this.ownerOf(key), `${blockAt(shown.at as Point)} merged`];
      return this.merged.put(name, key, `${layer} ${grid} ${where}`, this.block(layer, where, grid), look, shown.shapes[0]!);
    }
    this.merged.take(name);
    // A line or an area can reach across many blocks, so it is not divided into them.
    const block = shown && layer && this.block(layer, kind === "line" || kind === "area" ? `${kind}s` : blockAt(shown.at as Point), this.ownerOf(key));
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
    this.drawn.set(name, { element, shapes: shown.shapes, layer: layer! });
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

  /** The layers that there are, from the bottom up. */
  private fromBelow(): Layer[] {
    return [...this.layers.keys()].sort((a, b) => heightOf(a) - heightOf(b));
  }

  /** The element of a layer. Those for marks that were brought forward or sent back are made when they are first needed. */
  private elementOf(layer: Layer): HTMLElement {
    const known = this.layers.get(layer);
    if (known) return known;
    const element = this.host.ownerDocument.createElement("div");
    element.dataset.layer = layer;
    const above = this.fromBelow().find((other) => heightOf(other) > heightOf(layer));
    this.world.insertBefore(element, above === undefined ? this.selection : this.layers.get(above)!);
    this.layers.set(layer, element);
    return element;
  }

  /** A block of a layer, made when it is first needed. Those of a grid lie in its place there, the frame last, and those of none lie below all grids. */
  private block(layer: Layer, name: string, grid?: string): SVGSVGElement {
    const id = blockId(layer, name, grid);
    let block = this.blocks.get(id);
    if (!block) {
      block = this.canvas();
      this.blocks.set(id, block);
      const parent = grid === undefined ? this.elementOf(layer) : this.placeFor(layer, grid);
      const above = grid === undefined ? this.placesIn(layer)[0]?.element : name === FRAME_BLOCK ? null : this.blocks.get(blockId(layer, FRAME_BLOCK, grid));
      parent.insertBefore(block, above ?? null);
    }
    return block;
  }

  private dropBlock(layer: Layer, name: string, grid: string): void {
    const id = blockId(layer, name, grid);
    this.blocks.get(id)?.remove();
    this.blocks.delete(id);
  }

  /** The element of a layer that takes what is drawn on a grid to its place. They lie in the order of the grids, so that a later one is on top. */
  private placeFor(layer: Layer, grid: string): HTMLElement {
    const id = `${layer} ${grid}`;
    const known = this.places.get(id)?.element;
    if (known) return known;
    const element = this.host.ownerDocument.createElement("div");
    element.style.transform = wayFromHome(this.document.fields.get(grid)!);
    const order = this.at.map((field) => field.id);
    const above = this.placesIn(layer).find((other) => order.indexOf(other.grid) > order.indexOf(grid));
    this.elementOf(layer).insertBefore(element, above?.element ?? null);
    this.places.set(id, { element, layer, grid });
    return element;
  }

  /** The places of the grids in a layer, from the bottom up. */
  private placesIn(layer: Layer): { element: HTMLElement; grid: string }[] {
    const order = this.at.map((field) => field.id);
    return [...this.places.values()].filter((place) => place.layer === layer).sort((a, b) => order.indexOf(a.grid) - order.indexOf(b.grid));
  }

  /** Takes away what was the place of a grid or clue block that is gone. Its marks have gone already. */
  private dropPlaces(): void {
    for (const [id, { element, grid }] of this.places) {
      if (this.home.fields.get(grid)) continue;
      element.remove();
      this.places.delete(id);
      for (const [name, block] of this.blocks) if (block.parentNode === element) this.blocks.delete(name);
    }
  }

  private canvas(): SVGSVGElement {
    const svg = this.host.ownerDocument.createElementNS(SVG, "svg");
    svg.setAttribute("aria-hidden", "true");
    return svg;
  }
}

const blockId = (layer: Layer, name: string, grid = ""): string => `${layer} ${grid} ${name}`;

/** The cell that a mark is in: on it, on a piece of it or on one of its spots. */
function cellOf(key: Key): Cell | null {
  const read = readPlace(placeOf(key));
  return read && "cell" in read ? read.cell : null;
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
