import { reactive } from "vue";
import type { BorderLook, Design, Ink, Paint } from "../document/design";
import { DesignDocument, type Draft } from "../document/document";
import { newDesign, type Size as GridSize } from "../document/newDesign";
import { readDesign } from "../document/readFile";
import { writeDesign } from "../document/writeFile";
import { isArrow, slantOf, stepped, wayOf, type Arrow, type Standing } from "../geometry/arrows";
import { toField, toSheet, type Field } from "../geometry/fields";
import type { Place, Point } from "../geometry/names";
import { boundsOf, type Bounds } from "../geometry/outline";
import { centreOf, distance, dot, outlineOf } from "../geometry/shape";
import { cursorShapes, nearbyDots, previewShapes, stopShapes } from "../sheet/overlay";
import { layerOf, markOutline } from "../sheet/markShapes";
import { sceneOf } from "../sheet/scene";
import { Sheet } from "../sheet/sheet";
import type { Shape } from "../sheet/shapes";
import { fromPixel, show, stepZoom, toPixel, wheelZoom, zoomAt, type Size, type View } from "../sheet/view";
import type { Stroke } from "../strokes/stroke";
import { stopWord } from "../strokes/stops";
import { toolbox, type DrawingToolId, type ToolId } from "../tools/toolbox";
import { NO_KEYS, type DrawingTool, type Ground, type Keys } from "../tools/tool";
import { fileName, openFile, saveFile, type FileHandle } from "./files";
import { contentWords, placeWords } from "./words";

/** Under this many pixels of travel a press and release is a click. */
const CLICK = 4;

const heldIn = (event: MouseEvent | KeyboardEvent): Keys =>
  ({ ...NO_KEYS, shift: event.shiftKey, alt: event.altKey, ctrl: event.ctrlKey || event.metaKey });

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
    border: { ink: "auto", width: 0.1, dash: "solid" } as BorderLook,
    /** Whether Shift counts at the moment, and what a stroke with it is doing, where the pointer is in the window. */
    shift: false,
    doing: null as { words: string; at: Point } | null,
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

  private readonly tools: Record<DrawingToolId, DrawingTool>;
  private host: HTMLElement | null = null;
  private sheet: Sheet | null = null;
  private view: View = { zoom: 1, x: 0, y: 0 };
  private window: Size = { width: 0, height: 0 };
  private handle: FileHandle | undefined;
  private savedRevision = 0;
  private last: Field | null = null;
  private drag: Drag | null = null;
  private pointer: Point | null = null;
  /** The dots near the pointer, which change only when it moves or the grid does. */
  private dots: { field: Field; at: Point; shapes: Shape[] } | null = null;
  private keys: Keys = NO_KEYS;
  private space = false;
  /** Where the keyboard draws, the arrows that are held, and the stroke that Enter has begun. */
  private cursor: { field: Field; standing: Standing } | null = null;
  private readonly arrows = new Set<Arrow>();
  private typed: { draft: Draft; stroke: Stroke } | null = null;
  /** The last save that was asked for. The next one starts when it has ended. */
  private saving: Promise<void> = Promise.resolve();

  constructor() {
    this.tools = toolbox(this.state);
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
    this.state.unseen = [...start.keys()].filter((key) => !layerOf("start", key)).length + end.size;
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
    return field && this.groundOf(field);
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
    const keys: Keys = { ...heldIn(event), erase: event.button === 2 };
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
      for (const one of merged.length ? merged : [event]) this.draw(drag, this.pixel(one), event.shiftKey);
      this.pointer = pixel;
      this.refreshOverlay();
    }
  }

  private draw(drag: Drag & { kind: "draw" }, pixel: Point, shift: boolean): void {
    const { field } = drag.ground;
    const at = toField(field, fromPixel(this.view, pixel));
    if (!drag.waiting) return drag.stroke.move(at, shift);
    // Until it is a drag, the way is kept and nothing follows it.
    drag.waiting.push(at);
    if (distance(pixel, drag.from) < CLICK) return;
    for (const point of drag.waiting) drag.stroke.move(point, shift);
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
    if (event) this.keys = heldIn(event);
    if (!this.drag) this.refreshOverlay();
  }

  /** Shift, Alt and Ctrl change what a click would do, also while the pointer rests. */
  hold(event: KeyboardEvent): void {
    this.keys = heldIn(event);
    this.refreshOverlay();
  }

  letGo(): void {
    this.arrows.clear();
    this.keys = NO_KEYS;
    this.refreshOverlay();
  }

  private describe(ground: Ground, at: Point): void {
    const { state, tool } = this;
    const { field } = ground;
    const aimed = tool?.aim(ground, at, this.keys);
    const place = aimed ?? field.lattice.nearest(at);
    const traces = aimed ? tool!.traces : false;
    state.where = place ? placeWords(field, place, traces) : "";
    state.content = place ? contentWords(this.document, "start", field, place, traces) : "";
  }

  /** Shows what a click or Enter would do where the pointer or the cursor is. */
  private refreshOverlay(): void {
    const { sheet, cursor, pointer, state, tool, drag } = this;
    if (!sheet) return;
    state.byKeyboard = cursor !== null;
    state.doing = null;
    const trail = drag?.kind === "draw" ? drag.stroke.trail : null;
    state.shift = this.keys.shift || trail?.fine === true;
    if (cursor && tool) {
      const { field, standing: { place } } = cursor;
      const ground = this.groundOf(field);
      state.where = placeWords(field, place, tool.traces);
      state.content = contentWords(this.document, "start", field, place, tool.traces);
      return sheet.setOverlay(cursorShapes(field, place, tool.traces ? tool.cursor.point(ground, place) : null, this.typed !== null));
    }
    const at = pointer && fromPixel(this.view, pointer);
    const ground = drag?.kind === "draw" ? drag.ground : at && this.ground(at);
    if (!at || !ground || (drag && drag.kind !== "draw")) {
      if (!drag) [state.where, state.content] = ["", ""];
      return sheet.setOverlay([]);
    }
    const { field } = ground;
    const own = toField(field, at);
    this.describe(ground, own);
    if (!tool || this.space) return sheet.setOverlay([]);
    const stops = state.shift && tool.stops ? stopShapes(field, tool.stops(ground, own)) : [];
    if (trail) {
      if (stops.length && trail.from && trail.at) {
        state.doing = { words: `${stopWord(trail.from)} → ${stopWord(trail.at)}`, at: pointer };
      }
      return sheet.setOverlay(stops);
    }
    const place = tool.aim(ground, own, this.keys);
    const preview = place ? previewShapes(sceneOf(this.document), tool.click(ground, place, this.keys)) : [];
    const { dots } = this;
    if (!dots || dots.field !== field || dots.at[0] !== at[0] || dots.at[1] !== at[1]) this.dots = { field, at, shapes: nearbyDots(field, at) };
    sheet.setOverlay([...preview, ...this.dots!.shapes, ...stops]);
  }

  private groundOf = (field: Field): Ground => ({ document: this.document, drawing: "start", field });

  // ---- The keyboard --------------------------------------------------------------------------------------------------

  choose(tool: ToolId): void {
    this.finish();
    const { cursor, tool: before } = this;
    this.state.tool = tool;
    // The cursor stays about where it is, on a place that this tool knows.
    if (cursor && before && this.tool) {
      const ground = this.groundOf(cursor.field);
      const place = this.tool.cursor.near(ground, before.cursor.point(ground, cursor.standing.place));
      this.cursor = place === null ? null : { field: cursor.field, standing: { place } };
    } else this.cursor = null;
    this.refreshOverlay();
  }

  setPaint(paint: Paint): void {
    this.state.fill.paint = paint;
    this.refreshOverlay();
  }

  setBorder(look: Partial<BorderLook>): void {
    Object.assign(this.state.border, look);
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
  sheetKey(key: string, shift: boolean): boolean {
    if (this.drag) return false;
    if (isArrow(key)) {
      this.arrows.add(key);
      if (this.tool) this.moveCursor(this.tool, key, shift);
      else this.nudge(key);
      return true;
    }
    if (key !== "Enter" || !this.tool) return false;
    if (this.typed) this.finish();
    else {
      this.cursor ??= this.firstCursor(this.tool);
      if (!this.cursor) return false;
      const { field, standing } = this.cursor;
      const ground = this.groundOf(field);
      const draft = this.document.begin(ground.drawing);
      // The cursor lands on the finer stops only when it is asked to, so its strokes can always use them.
      const keys = { ...NO_KEYS, shift: this.tool.traces };
      this.typed = { draft, stroke: this.tool.start(ground, draft, this.tool.cursor.point(ground, standing.place), keys) };
    }
    this.refreshOverlay();
    return true;
  }

  releaseKey(key: string): void {
    if (isArrow(key)) this.arrows.delete(key);
  }

  private moveCursor(tool: DrawingTool, arrow: Arrow, shift: boolean): void {
    if (!this.cursor) {
      this.cursor = this.firstCursor(tool);
      return this.refreshOverlay();
    }
    const { field, standing } = this.cursor;
    const ground = this.groundOf(field);
    const go = (to: Standing) => {
      this.cursor = { field, standing: to };
      const point = tool.cursor.point(ground, to.place);
      this.typed?.stroke.move(point);
      this.reveal(toSheet(field, point));
    };
    const next = (place: Place, way: Point) => tool.cursor.next(ground, place, way, shift);
    const slant = slantOf(this.arrows);
    if (slant) {
      // Two arrows go slantwise. The first of them has already moved the cursor, so that step is taken back.
      const moved = standing.before !== undefined && standing.way && Math.abs(dot(standing.way, slant) - Math.SQRT1_2) < 1e-9;
      const from = moved ? { place: standing.before! } : standing;
      const to = stepped(from, slant, next);
      if (to) {
        if (moved) go(from);
        go(to);
        return this.refreshOverlay();
      }
    }
    const to = stepped(standing, wayOf(arrow), next);
    if (to) go(to);
    this.refreshOverlay();
  }

  /** Where the pointer is, or the first cell of the grid. */
  private firstCursor(tool: DrawingTool): { field: Field; standing: Standing } | null {
    const at = this.pointer && fromPixel(this.view, this.pointer);
    const field = (at && this.document.fields.at(at, this.last)) ?? this.document.fields.list[0];
    if (!field) return null;
    const [first] = field.cells;
    const place = (at && tool.cursor.near(this.groundOf(field), toField(field, at)))
      ?? (first ? tool.cursor.near(this.groundOf(field), centreOf(field.lattice, first)) : null);
    return place === null ? null : { field, standing: { place } };
  }

  /** Scrolls the sheet so that a point of it stays in the window. */
  private reveal(point: Point): void {
    const [x, y] = toPixel(this.view, point);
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
