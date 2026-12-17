import { reactive } from "vue";
import type { Design, Ink, Paint } from "../document/design";
import { DesignDocument, type Draft } from "../document/document";
import { newDesign, type Size as GridSize } from "../document/newDesign";
import { readDesign } from "../document/readFile";
import { writeDesign } from "../document/writeFile";
import { arrowFrom, isArrow, type Arrow } from "../geometry/arrows";
import { toField, toSheet, type Field } from "../geometry/fields";
import type { Cell, Place, Point } from "../geometry/names";
import { boundsOf, type Bounds } from "../geometry/outline";
import { centreOf, distance, outlineOf } from "../geometry/shape";
import { cursorShapes, nearbyDots, previewShapes } from "../sheet/overlay";
import { markOutline } from "../sheet/markShapes";
import type { Shape } from "../sheet/shapes";
import { Sheet } from "../sheet/sheet";
import { fromPixel, show, stepZoom, toPixel, wheelZoom, zoomAt, type Size, type View } from "../sheet/view";
import type { Stroke } from "../strokes/stroke";
import { fillTool } from "../tools/fill";
import { NO_KEYS, type DrawingTool, type Ground, type Keys, type ToolId } from "../tools/tool";
import { fileName, openFile, saveFile, type FileHandle } from "./files";
import { cellWords, contentWords } from "./words";

/** Under this many pixels of travel a press and release is a click. */
const CLICK = 4;

/** A drag of a drawing tool, or of the sheet itself. */
type Drag =
  | { kind: "pan"; pointer: number; at: Point }
  | { kind: "draw"; pointer: number; from: Point; waiting: Point[] | null; ground: Ground; draft: Draft; stroke: Stroke }
  /** A drag that Esc has dropped. Nothing more happens until the button is let go. */
  | { kind: "done"; pointer: number };

/** Ties the document, the sheet and the tools to the pointer and the keyboard. Vue sees only `state`. */
export class Studio {
  readonly state = reactive({
    tool: "fill" as ToolId,
    fill: { paint: "#22335c" as Paint },
    title: "",
    /** The design's own colours, for the colour lines. */
    colours: [] as Ink[],
    canUndo: false,
    canRedo: false,
    zoom: 1,
    changed: false,
    file: "",
    where: "",
    content: "",
    /** Whether the place in words is that of the keyboard's cursor, which is worth announcing. */
    byKeyboard: false,
    message: "",
    panning: false,
    /** Marks of the open design that this version keeps but does not draw. */
    unseen: 0,
  });
  document!: DesignDocument;

  private readonly tools: Record<Exclude<ToolId, "hand">, DrawingTool>;
  private host: HTMLElement | null = null;
  private sheet: Sheet | null = null;
  private view: View = { zoom: 1, x: 0, y: 0 };
  private window: Size = { width: 0, height: 0 };
  private handle: FileHandle | undefined;
  private savedRevision = 0;
  private last: Field | null = null;
  private drag: Drag | null = null;
  private pointer: Point | null = null;
  private keys: Keys = NO_KEYS;
  private space = false;
  /** The cell where the keyboard draws, the one it was on before, and the stroke that Enter has begun. */
  private cursor: { field: Field; cell: Cell; before: Cell | null } | null = null;
  private typed: { draft: Draft; stroke: Stroke } | null = null;
  /** The last save that was asked for. The next one starts when it has ended. */
  private saving: Promise<void> = Promise.resolve();

  constructor() {
    this.tools = { fill: fillTool(this.state.fill) };
    this.open(newDesign({ kind: "square", columns: 9, rows: 9 }));
  }

  // ---- The design ----------------------------------------------------------------------------------------------------

  private open(design: Design): void {
    const document = new DesignDocument(design);
    this.document = document;
    this.last = null;
    this.cursor = null;
    // What was being drawn belongs to the design that is gone.
    this.typed = null;
    if (this.drag) this.drag = { kind: "done", pointer: this.drag.pointer };
    this.handle = undefined;
    this.savedRevision = 0;
    this.state.file = "";
    this.state.colours = [...document.colours];
    const { start, end } = design;
    this.state.unseen = [...start.keys()].filter((key) => !key.startsWith("fill|")).length + end.size;
    document.onTouched(() => this.refresh());
    this.refresh();
    if (this.host) this.show(this.host);
  }

  create(size: GridSize): void {
    this.open(newDesign(size));
    this.say("New design");
  }

  async openFile(): Promise<void> {
    try {
      const file = await openFile();
      if (!file) return;
      const design = readDesign(file.text);
      if (!this.mayLeave()) return;
      this.open(design);
      this.handle = file.handle;
      this.state.file = file.name;
      this.say(`Opened ${file.name}`);
    } catch (error) {
      this.say(`That file was not opened. ${error instanceof Error ? error.message : ""}`);
    }
  }

  /**
   * Saves the design as it is now. A save waits for the one before it, so that the second of two quick saves goes to
   * the file the first one chose. One that ends after another design was opened leaves that design alone.
   */
  save(): Promise<void> {
    this.settle();
    const { document } = this;
    const { revision } = document;
    const text = writeDesign(document.toDesign());
    const suggested = fileName(document.title);
    const run = async () => {
      const own = () => this.document === document;
      try {
        const saved = await saveFile(text, suggested, own() ? this.handle : undefined);
        if (!saved) return;
        if (own()) {
          this.handle = saved.handle;
          this.savedRevision = revision;
          this.state.file = saved.name;
          this.refresh();
        }
        this.say(`Saved as ${saved.name}`);
      } catch (error) {
        this.say(`The file was not saved. ${error instanceof Error ? error.message : ""}`);
      }
    };
    this.saving = this.saving.then(run);
    return this.saving;
  }

  /** Asks before unsaved work would be lost. Designs are not kept in the browser yet. */
  mayLeave(): boolean {
    this.settle();
    return !this.state.changed || confirm("The changes to this design are not saved. Go on without them?");
  }

  /** Whether leaving now would lose something, a stroke in the making included. Changes nothing. */
  get unsaved(): boolean {
    return this.state.changed || this.typed !== null || this.drag?.kind === "draw";
  }

  setTitle(title: string): void {
    this.settle();
    if (title !== this.document.title) this.document.edit((draft) => draft.set("about", "title", title));
  }

  undo(): void { this.replay(() => this.document.undo(), "Undone", "Nothing to undo"); }
  redo(): void { this.replay(() => this.document.redo(), "Done again", "Nothing to do again"); }

  private replay(run: () => unknown, done: string, nothing: string): void {
    if (this.drag?.kind === "draw") return;
    this.finish();
    this.say(run() ? done : nothing);
    this.refreshOverlay();
  }

  private refresh(): void {
    const { state, document } = this;
    state.title = document.title;
    state.canUndo = document.canUndo;
    state.canRedo = document.canRedo;
    state.changed = document.revision !== this.savedRevision;
    // A design only ever gains colours.
    if (state.colours.length !== document.colours.length) state.colours = [...document.colours];
  }

  say(message: string): void {
    this.state.message = message;
  }

  // ---- The sheet -----------------------------------------------------------------------------------------------------

  /** Draws the design into an element of the page. */
  show(host: HTMLElement): void {
    this.sheet?.dispose();
    this.host = host;
    this.sheet = new Sheet(host, this.document);
    this.window = { width: host.clientWidth, height: host.clientHeight };
    this.home();
  }

  resize(): void {
    const { host } = this;
    if (!host) return;
    const next = { width: host.clientWidth, height: host.clientHeight };
    // What was in the middle stays there when the window or the panel changes.
    const [dx, dy] = [(next.width - this.window.width) / 2, (next.height - this.window.height) / 2];
    this.window = next;
    this.setView({ ...this.view, x: this.view.x + Math.round(dx), y: this.view.y + Math.round(dy) });
  }

  close(): void {
    this.sheet?.dispose();
    this.sheet = null;
    this.host = null;
  }

  private setView(view: View): void {
    this.view = view;
    this.state.zoom = view.zoom;
    this.sheet?.setView(view);
  }

  private bounds(fields: readonly Field[]): Bounds {
    const points = fields.flatMap((field) => [...field.cells].flatMap((cell) =>
      outlineOf(field.lattice, cell).map((p) => toSheet(field, p))));
    return boundsOf(points) ?? { left: 0, top: 0, right: 1, bottom: 1 };
  }

  /** The main grid at full size, or smaller when the window cannot hold it. */
  home(): void {
    const [main] = this.document.fields.list;
    this.setView(show(this.bounds(main ? [main] : []), this.window, 1));
  }

  /** Everything on the sheet. */
  fit(): void {
    const { left, top, right, bottom } = this.bounds(this.document.fields.list);
    const marked = [...this.document.marks("start").keys()].flatMap((key) => markOutline(this.document.fields, key));
    this.setView(show(boundsOf([[left, top], [right, bottom], ...marked])!, this.window));
  }

  zoom(direction: 1 | -1): void {
    this.setView(zoomAt(this.view, [this.window.width / 2, this.window.height / 2], stepZoom(this.view.zoom, direction)));
  }

  wheel(event: WheelEvent): void {
    event.preventDefault();
    const size = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? this.window.height : 1;
    const [dx, dy] = [event.deltaX * size, event.deltaY * size];
    const at = this.pixel(event);
    if (event.ctrlKey || event.metaKey) {
      // A pinch arrives as a wheel with Ctrl held and turns that a mouse does not make.
      const pinch = event.deltaMode === 0 && Math.abs(dy) < 50;
      this.setView(zoomAt(this.view, at, wheelZoom(this.view.zoom, dy, pinch)));
    } else if (event.shiftKey && dx === 0) this.setView({ ...this.view, x: this.view.x - dy });
    else this.setView({ ...this.view, x: this.view.x - dx, y: this.view.y - dy });
    this.hover(at);
  }

  // ---- The pointer ---------------------------------------------------------------------------------------------------

  private pixel(event: { clientX: number; clientY: number }): Point {
    const { left, top } = this.host!.getBoundingClientRect();
    return [event.clientX - left, event.clientY - top];
  }

  private get tool(): DrawingTool | null {
    return this.state.tool === "hand" ? null : this.tools[this.state.tool];
  }

  private ground(at: Point): Ground | null {
    const field = this.document.fields.at(at, this.last);
    return field && { document: this.document, drawing: "start", field };
  }

  press(event: PointerEvent): void {
    if (this.drag) return;
    this.finish();
    this.cursor = null;
    const pixel = this.pixel(event);
    this.host!.setPointerCapture(event.pointerId);
    const pans = event.button === 1 || (event.button === 0 && (this.space || !this.tool));
    if (pans) {
      event.preventDefault();
      this.drag = { kind: "pan", pointer: event.pointerId, at: pixel };
      this.state.panning = true;
      return this.refreshOverlay();
    }
    if (event.button !== 0 && event.button !== 2) return;
    const keys: Keys = { erase: event.button === 2, shift: event.shiftKey, alt: event.altKey, ctrl: event.ctrlKey || event.metaKey };
    const at = fromPixel(this.view, pixel);
    const ground = this.ground(at);
    if (!ground || !this.tool) return;
    this.last = ground.field;
    const draft = this.document.begin(ground.drawing);
    const stroke = this.tool.start(ground, draft, toField(ground.field, at), keys);
    this.drag = { kind: "draw", pointer: event.pointerId, from: pixel, waiting: [], ground, draft, stroke };
    this.refreshOverlay();
  }

  move(event: PointerEvent): void {
    const pixel = this.pixel(event);
    const { drag } = this;
    if (!drag || drag.pointer !== event.pointerId) return this.hover(pixel, event);
    if (drag.kind === "pan") {
      this.setView({ ...this.view, x: this.view.x + pixel[0] - drag.at[0], y: this.view.y + pixel[1] - drag.at[1] });
      drag.at = pixel;
    } else if (drag.kind === "draw") {
      const merged = event.getCoalescedEvents?.() ?? [];
      for (const one of merged.length ? merged : [event]) this.draw(drag, this.pixel(one));
      this.pointer = pixel;
      this.describe(drag.ground.field, pixel);
    }
  }

  private draw(drag: Drag & { kind: "draw" }, pixel: Point): void {
    const { field } = drag.ground;
    const at = toField(field, fromPixel(this.view, pixel));
    if (!drag.waiting) return drag.stroke.move(at);
    // Until it is a drag, the way is kept and nothing follows it.
    drag.waiting.push(at);
    if (distance(pixel, drag.from) < CLICK) return;
    for (const point of drag.waiting) drag.stroke.move(point);
    drag.waiting = null;
  }

  release(event: PointerEvent): void {
    const { drag } = this;
    if (!drag || drag.pointer !== event.pointerId) return;
    this.drag = null;
    this.state.panning = false;
    if (drag.kind === "draw") drag.draft.commit();
    this.refresh();
    this.hover(this.pixel(event), event);
  }

  leave(): void {
    if (this.drag) return;
    this.pointer = null;
    this.refreshOverlay();
  }

  private hover(pixel: Point, event?: PointerEvent): void {
    this.pointer = pixel;
    if (event) this.keys = { ...NO_KEYS, shift: event.shiftKey, alt: event.altKey, ctrl: event.ctrlKey || event.metaKey };
    if (!this.drag) this.refreshOverlay();
  }

  private describe(field: Field, pixel: Point): void {
    const cell = field.lattice.nearest(toField(field, fromPixel(this.view, pixel)));
    this.state.where = cell ? cellWords(field, cell) : "";
    this.state.content = cell ? contentWords(this.document, "start", field, cell) : "";
  }

  /** Shows what a click or Enter would do where the pointer or the cursor is. */
  private refreshOverlay(): void {
    const { sheet, cursor, pointer } = this;
    if (!sheet) return;
    this.state.byKeyboard = cursor !== null;
    if (cursor) {
      this.state.where = cellWords(cursor.field, cursor.cell);
      this.state.content = contentWords(this.document, "start", cursor.field, cursor.cell);
      return sheet.setOverlay(cursorShapes(cursor.field, cursor.cell, this.typed !== null));
    }
    const at = pointer && fromPixel(this.view, pointer);
    const ground = at && this.ground(at);
    if (!at || !ground || this.drag) {
      if (!this.drag) [this.state.where, this.state.content] = ["", ""];
      return sheet.setOverlay([]);
    }
    this.describe(ground.field, pointer);
    if (!this.tool || this.space) return sheet.setOverlay([]);
    const place: Place | null = this.tool.aim(ground, toField(ground.field, at), this.keys);
    const shapes: Shape[] = nearbyDots(ground.field, at);
    if (place) shapes.unshift(...previewShapes(this.document.fields, this.tool.click(ground, place, this.keys)));
    sheet.setOverlay(shapes);
  }

  // ---- The keyboard --------------------------------------------------------------------------------------------------

  choose(tool: ToolId): void {
    this.finish();
    this.state.tool = tool;
    this.refreshOverlay();
  }

  setPaint(paint: Paint): void {
    this.state.fill.paint = paint;
    this.refreshOverlay();
  }

  holdSpace(held: boolean): void {
    if (this.space === held) return;
    this.space = held;
    this.state.panning = held || this.drag?.kind === "pan";
    this.refreshOverlay();
  }

  /** Ends a stroke of the keyboard and keeps it. */
  private finish(): void {
    const { typed } = this;
    this.typed = null;
    typed?.draft.commit();
  }

  /**
   * Keeps every stroke in the making, of the keyboard and of the pointer, before the design is saved, left or changed
   * in another way. A drag that is cut short this way draws nothing more until the button is let go.
   */
  private settle(): void {
    const { typed, drag } = this;
    this.finish();
    if (drag?.kind === "draw") {
      this.drag = { kind: "done", pointer: drag.pointer };
      drag.draft.commit();
    }
    if (typed || drag?.kind === "draw") this.refreshOverlay();
  }

  /** Drops the stroke in the making. Tells whether there was one, or a cursor to put away. */
  escape(): boolean {
    if (this.drag?.kind === "draw") {
      this.drag.draft.drop();
      this.drag = { kind: "done", pointer: this.drag.pointer };
      this.say("Stroke dropped");
    } else if (this.typed) {
      this.typed.draft.drop();
      this.typed = null;
      this.say("Stroke dropped");
    } else if (this.cursor) this.cursor = null;
    else return false;
    this.refreshOverlay();
    return true;
  }

  /** Arrow keys and Enter while the sheet has the keyboard. Tells whether the key was used. */
  sheetKey(key: string): boolean {
    if (this.drag) return false;
    if (isArrow(key)) {
      if (this.tool) this.moveCursor(key);
      else this.nudge(key);
      return true;
    }
    if (key !== "Enter" || !this.tool) return false;
    if (this.typed) this.finish();
    else {
      this.cursor ??= this.firstCursor();
      const { cursor } = this;
      if (!cursor) return false;
      const ground: Ground = { document: this.document, drawing: "start", field: cursor.field };
      const draft = this.document.begin("start");
      this.typed = { draft, stroke: this.tool.start(ground, draft, centreOf(cursor.field.lattice, cursor.cell), NO_KEYS) };
    }
    this.refreshOverlay();
    return true;
  }

  private moveCursor(arrow: Arrow): void {
    const { cursor } = this;
    if (!cursor) this.cursor = this.firstCursor();
    else {
      const next = arrowFrom(cursor.field.lattice, cursor.cell, arrow, cursor.before);
      if (!next) return;
      this.cursor = { field: cursor.field, cell: next, before: cursor.cell };
      this.typed?.stroke.move(centreOf(cursor.field.lattice, next));
    }
    if (this.cursor) this.reveal(this.cursor);
    this.refreshOverlay();
  }

  /** Where the pointer is, or the first cell of the grid. */
  private firstCursor() {
    const at = this.pointer && fromPixel(this.view, this.pointer);
    const field = (at && this.document.fields.at(at, this.last)) ?? this.document.fields.list[0];
    if (!field) return null;
    const cell = (at && field.lattice.cellAt(toField(field, at))) ?? [...field.cells][0];
    return cell ? { field, cell, before: null } : null;
  }

  /** Scrolls the sheet so that the cursor stays in the window. */
  private reveal({ field, cell }: { field: Field; cell: Cell }): void {
    const [x, y] = toPixel(this.view, toSheet(field, centreOf(field.lattice, cell)));
    const margin = 60;
    const into = (value: number, size: number) => Math.min(size - margin, Math.max(margin, value)) - value;
    const [dx, dy] = [into(x, this.window.width), into(y, this.window.height)];
    if (dx || dy) this.setView({ ...this.view, x: this.view.x + dx, y: this.view.y + dy });
  }

  private nudge(arrow: Arrow): void {
    const [x, y] = { ArrowLeft: [1, 0], ArrowRight: [-1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1] }[arrow] as [number, number];
    this.setView({ ...this.view, x: this.view.x + x * 56, y: this.view.y + y * 56 });
  }
}
