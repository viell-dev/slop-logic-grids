import { reactive } from "vue";
import { kindOf, type AreaMark, type BorderLook, type Design, type GridLook, type Ink, type Key, type Mark, type MarkKind, type Play } from "../document/design";
import { sideWords } from "../document/clueBlocks";
import { copyOf, fitted, readCopy } from "../document/copying";
import { DesignDocument, type Draft, type Drawing, type Touched } from "../document/document";
import type { Edit } from "../document/fills";
import { inksOfLook, SHEET } from "../document/inks";
import { newDesign, type NewClues, type Size as GridSize } from "../document/newDesign";
import { besideOf, boundsOn, cornerOf, gridBeside, gridsOf, placedBy, type Beside } from "../document/placing";
import { keyNow } from "../document/placed";
import { hiddenClues } from "../document/reshape";
import { same } from "../document/same";
import { startSays } from "../document/says";
import { readDesign } from "../document/readFile";
import { FACING, SQUARE } from "../document/splits";
import { writeDesign } from "../document/writeFile";
import { isArrow, slantOf, stepped, wayOf, type Arrow, type Standing } from "../geometry/arrows";
import { toField, toSheet, type Field, type Fields } from "../geometry/fields";
import { lineWords, plural } from "../geometry/kinds";
import { freeName as freePlace, readPlace, type Place, type Point } from "../geometry/names";
import { boundsOf, type Bounds } from "../geometry/outline";
import { centreOf, distance, dot, outlineOf, pointOf } from "../geometry/shape";
import { followLooks } from "../meaning/follow";
import { caretBar, caretPicture, type NextText } from "../sheet/caret";
import { extentOf } from "../sheet/picture";
import { topAt } from "../sheet/hits";
import { aimShapes, caretShapes, choiceShapes, cursorShapes, gripShapes, nearbyDots, previewShapes, rimShapes, shapingShapes, stopShapes, tagShapes } from "../sheet/overlay";
import { markOutline, nearestText, placeOfMark } from "../sheet/markShapes";
import { sceneOf } from "../sheet/scene";
import { boxShapes, coveredBy, outlineShapes, type Covered } from "../sheet/selected";
import { Sheet } from "../sheet/sheet";
import type { Way } from "../sheet/stacking";
import type { Shape } from "../sheet/shapes";
import { UNIT } from "../sheet/units";
import { fromPixel, show, stepZoom, toPixel, wheelZoom, zoomAt, type Size, type View } from "../sheet/view";
import type { Stroke } from "../strokes/stroke";
import { stopWord } from "../strokes/stops";
import { LABEL, labelKey, labelPlace, labelSettings, type AreaSettings } from "../tools/area";
import { ERASES_ALL, Erasing, type ErasePress, type Erases } from "../tools/eraser";
import { turnedOn, type FillSettings } from "../tools/fill";
import { cluesAt, ClueStroke, ROOM } from "../tools/clues";
import { GapStroke, gridPanel, gripAt, gripsOf, GripStroke, gridTool, sameGrip, type Grip, type GridPanel } from "../tools/grid";
import type { LineSettings } from "../tools/line";
import { firstWay, headingOf, landsFree } from "../tools/places";
import { freeName, tidy, withTool } from "../tools/myTools";
import { MY_TOOLS, NUMBER_GRIDS, paintedWith, pictureColoursOf, sameSettings, toolsets, withColours, type ReadyMade, type Toolset } from "../tools/readyMade";
import { PICKER, Selecting, type SelectPress } from "../tools/select";
import type { SymbolSettings } from "../tools/symbol";
import { MoveStroke, onTag } from "../tools/tags";
import { turnedBacking, type TextSettings } from "../tools/text";
import { DRAWING, draws, toolbox, type DrawingToolId, type Settings, type ToolId, type Using } from "../tools/toolbox";
import { recolour, recoloured, usesOf, type Uses } from "../tools/recolour";
import { likeIt, lookOf } from "../tools/settingsOf";
import { NO_KEYS, type Ground, type Keys, type PointerTool } from "../tools/tool";
import { TextPress, Typing, type LeftOff } from "../tools/typing";
import { besideWords, slotWords, type GridEdit, type GridMix } from "./gridEdits";
import { fileName, openFile, saveFile, type FileHandle } from "./files";
import { Keeping } from "./keeping";
import type { DesignStore } from "./keptDesigns";
import { openedHere } from "./openTabs";
import { Shelf } from "./shelf";
import { EndAdds, type Added } from "./adds";
import { counted, hereOf, markWords, selectedOf, whereIs, type Here, type Selected } from "./selected";
import { contentWords, facingWords, paintWords, placeWords, toolWords, usesWords } from "./words";

/** Fields of the page that keep the keyboard while the pointer goes over the sheet. */
const TYPES_INTO = "textarea, select, input:not([type=checkbox], [type=radio], [type=range], [type=button])";

/** Under this many pixels of travel a press and release is a click. */
const CLICK = 4;

/** The room that End's tab takes at the top of the sheet. */
const END_TAB: Size = { width: 0, height: 44 };

/** What stands beside the pointer while the caret waits for the label of a new area. */
const ASKS = "Type a total, or go on drawing";
/** What the status bar says when a clue finds no slot, as its line cannot get another one. */
const FULL = "There is no room for another clue on this line";
/** What the status bar says when a place keeps its character and a key is ignored. */
const KEPT = "This place keeps its character. Backspace clears it, and a click goes on.";

const heldIn = (event: MouseEvent | KeyboardEvent): Keys =>
  ({ ...NO_KEYS, shift: event.shiftKey, alt: event.altKey, ctrl: event.ctrlKey || event.metaKey });

/** A drag of a drawing tool, or of the sheet itself. */
type Drag =
  | { kind: "pan"; pointer: number; at: Point }
  /** `ends`: the press ended the typing of a label, so that as a click it does nothing more. `hidden`: the clues hidden before Grid's. */
  | { kind: "draw"; pointer: number; from: Point; waiting: Point[] | null; ground: Ground; draft: Draft; stroke: Stroke; ends: boolean; hidden: number }
  /** A press of Text: a click that puts the caret down, or with Continue a drag out of a place that sets the way. */
  | { kind: "press"; pointer: number; from: Point; waiting: Point[] | null; ground: Ground; stroke: TextPress }
  /** A press of Select, which is a click until it has gone far enough to move marks or draw a box. */
  | { kind: "select"; pointer: number; from: Point; waiting: boolean; press: SelectPress }
  /** A press of the Eraser, which takes the top mark as a click, and what it passes over as a drag. */
  | { kind: "erase"; pointer: number; from: Point; waiting: boolean; press: ErasePress }
  /** A drag that Esc has dropped, or a press that only chose a grid. Nothing more happens until the button is let go. */
  | { kind: "done"; pointer: number };
/** Whether a drag is at work on marks. */
const changes = ({ kind }: Drag): boolean => ["draw", "select", "erase"].includes(kind);

/** How near the pointer has to come to something thin for Select to take it: in pixels, and at most in cells. */
const REACH = { pixels: 4, cells: 0.15 };

/** Changes some settings. One that is set to nothing goes, as the look of a mark has it only when it is on. */
function change(settings: object, look: Partial<Settings[DrawingToolId]>): void {
  Object.assign(settings, look);
  for (const [name, value] of Object.entries(look)) if (value === undefined) delete (settings as Record<string, unknown>)[name];
}

/** Puts a colour in the place of another in a list, unless it is in the list already. */
const inPlace = (colours: readonly Ink[], from: Ink, to: Ink): Ink[] => (colours.includes(to) ? [...colours] : colours.map((ink) => (ink === from ? to : ink)));

/**
 * A colour that is being changed in the whole design: what it was at first and what it is now, what was selected, and the
 * settings that had it, as they were. They are those of tools, and of what the panel shows.
 */
interface Turning { draft: Draft; from: Ink; to: Ink; before: readonly Key[]; had: { settings: Settings[DrawingToolId]; look: object }[] }

/** Such a change that is a step of the design, with the colours that each tool had before it and after. */
interface Turned { from: Ink; to: Ink; tools: { tool: DrawingToolId; before: object; after: object }[] }

/** Ties the document, the sheet and the tools to the pointer and the keyboard. Vue sees only `state`. */
export class Studio {
  readonly state = reactive({
    /** The drawing that the tools draw on. In End, Start lies beneath it, unless only what End adds is shown. */
    drawing: "start" as Drawing,
    onlyEnd: false,
    tool: "fill" as ToolId,
    // One character per place belongs to the digit and letter tools of the toolsets.
    text: { ink: "auto", size: 0.6, weight: 400, face: "sans", lands: "auto", turn: 0, single: false, continues: false } as TextSettings,
    symbol: { shape: "dot", ink: "auto", size: 0.3, line: "cut", lands: "auto", turn: 0, aims: true } as SymbolSettings,
    fill: { paint: "#22335c", facing: FACING } as FillSettings,
    border: { ink: "auto", width: 0.1, dash: "solid" } as BorderLook,
    line: { ink: "auto", width: 0.15, dash: "solid", ends: ["none", "none"], through: "auto" } as LineSettings,
    area: { outline: "dashes", ink: "auto", width: 0.04, label: true } as AreaSettings,
    /** The kinds of marks that the Eraser takes. */
    eraser: { ...ERASES_ALL } as Erases,
    /** Whether Shift counts at the moment, and what a stroke with it is doing, where the pointer is in the window. */
    shift: false,
    doing: null as { words: string; at: Point } | null,
    title: "",
    rules: "",
    /** The design's own colours, for the colour lines. */
    colours: [] as Ink[],
    /** The toolset whose ready-made tools the column lists, and the colours that Picture clues has cells and clues for. */
    toolset: NUMBER_GRIDS.name,
    pictureColours: [] as Ink[],
    /** The tools of My tools, and the name of the one that was taken up last, while its rail tool is in use. */
    myTools: [] as ReadyMade[],
    myTool: null as string | null,
    /** The colour line that has the pipette, and what it would take where the pointer is in the window. */
    pipette: null as { line: string; ink: Ink | null; at: Point | null } | null,
    /** Copy a look while it is in hand: whether I is held for it, what a click would do, and where the pointer is in the window. */
    looking: null as { held: boolean; words: string; at: Point | null } | null,
    canUndo: false,
    canRedo: false,
    /** Goes up with every step that is kept, undone or redone, for what is counted in the design. */
    revision: 0,
    zoom: 1,
    /** Whether the design has changed since it was saved as a file, and the name of that file. */
    changed: false,
    file: "",
    /** Whether this browser has the design, or refuses to keep it, and whether the last steps are still on their way. */
    kept: "no" as "no" | "yes" | "refused",
    keeping: false,
    where: "",
    content: "",
    /** Whether the place in words is that of the keyboard's cursor, which is worth announcing. */
    byKeyboard: false,
    message: "",
    panning: false,
    /** Whether the caret goes from clue to clue, which the status bar then says the keys for. */
    cluesOn: false,
    /** Whether keys are text, so that the numbers of the ready-made tools need Alt. */
    typing: false,
    /** Where the caret of Text is in the window, for the hidden field that takes the keys, and how high a line is. */
    caret: null as { left: number; top: number; height: number } | null,
    /** The grid that Grid shapes, for the panel: its name, how many lines and cells it has, and its gaps. */
    grid: null as GridPanel | null,
    /** All the grids, to choose the one that Grid shapes, and where that one lies beside the one it is placed by. */
    grids: [] as { id: string; name: string }[],
    beside: null as (Beside & { name: string }) | null,
    /** The clue block that the panel sets, by its name in the design. Without one it is the first of the grid. */
    clues: null as string | null,
    /** Whether the pointer is on something that a drag pulls: a grip or a name tag of Grid, or a mark with Select. */
    gripped: false,
    /** Whether that drag takes a copy along and leaves the marks where they are. */
    copying: false,
    /** What Select has taken, or the text that is being edited, for the panel. And what lies where the last click of Select was. */
    selected: null as Selected | null,
    here: null as Here | null,
    /** What End adds to Start, while End is drawn on. */
    added: null as Added | null,
  });
  document!: DesignDocument;

  private readonly tools: ReturnType<typeof toolbox>;
  private readonly shaper = gridTool();
  /** What is selected in each drawing. Each remembers it for the steps made there, which undo can take back from the other. */
  private picks!: Record<Drawing, Selecting>;
  private endAdds!: EndAdds;
  private erasing!: Erasing;
  /**
   * Typing where a click put the caret, and the label of an area that Area has just drawn. The hidden field takes the keys
   * and what input methods put together.
   */
  private texts!: Typing;
  private labels!: Typing;
  /** With Select: the words of a text that was double-clicked, or the label of an area. */
  private words!: Typing;
  /** The area whose label the caret waits for. */
  private labelled: Key | null = null;
  private field: HTMLTextAreaElement | null = null;
  private composing = false;
  /**
   * Where the typing was when another tool or the pipette was taken up. Text goes on there when it is taken up again, as
   * long as nothing was pressed or changed in between, so that a wrong key loses nothing.
   */
  private leftOff: LeftOff | null = null;
  /** Whether keys moved the caret last, and not a click. Where it is then is worth announcing. */
  private caretByKeys = false;
  private host: HTMLElement | null = null;
  private sheet: Sheet | null = null;
  private view: View = { zoom: 1, x: 0, y: 0 };
  private window: Size = { width: 0, height: 0 };
  /** Play opens at the same scale, looking at the same point on the sheet. */
  get viewport() { return { view: this.view, size: this.window }; }
  private handle: FileHandle | undefined;
  private savedRevision = 0;
  /** The step of the writing of the rules that is going on. */
  private wrote: object | null = null;
  /** What keeps the design in this browser. */
  private keeping: Keeping | null = null;
  private last: Field | null = null;
  /**
   * The Grid panel of each grid as it is. A change to any grid or clue block makes new fields, so a panel never outlives
   * what it shows, and a mark drawn on a large grid does not count its cells again.
   */
  private readonly panels = new WeakMap<Field, GridPanel>();
  private panel: GridPanel | null = null;
  /** The grids as the panel lists them. */
  private listed: Fields | null = null;
  /** How often the design has changed, and what the selection, the design and the zoom were when the selection was last shown. */
  private touches = 0;
  private readonly shown = new Map<string, readonly unknown[]>();
  /** What the selected marks cover, which the outline goes around at every zoom. */
  private covered: readonly Covered[] = [];
  /** What was selected when the panel last took its settings from it. */
  private settingsFrom: readonly Key[] | null = null;
  private readonly shelf = new Shelf();
  private drag: Drag | null = null;
  private pointer: Point | null = null;
  /** The dots near the pointer, which change only when it moves or the grid does. */
  private dots: { field: Field; at: Point; shapes: Shape[] } | null = null;
  private keys: Keys = NO_KEYS;
  private space = false;
  /** Where the pipette puts the colour it takes. */
  private taking: ((ink: Ink) => void) | null = null;
  /** Where the keyboard draws, the arrows that are held, and the stroke that Enter has begun. */
  private cursor: { field: Field; standing: Standing } | null = null;
  private readonly arrows = new Set<Arrow>();
  private typed: { draft: Draft; stroke: Stroke } | null = null;
  /** What a colour line is mixing in the design itself, as the paper of a grid. It shows, and is one change once it is settled. */
  private mixing: Draft | null = null;
  /** What **Change it everywhere** is doing until the hand lets go, and each step that it made. */
  private turning: Turning | null = null;
  private readonly turns = new WeakMap<object, Turned>();
  /** The fills that have changed since the last step, each behind its drawing, whose colours join Picture clues with the next one. */
  private readonly painted = new Set<string>();
  /** The last save that was asked for. The next one starts when it has ended. */
  private saving: Promise<void> = Promise.resolve();

  /** `store` is where designs are kept, and `first` the one to go on with, as it was when the designer was last left. */
  constructor(private readonly store: DesignStore | null = null, first: { design: Design; stamp: string } | null = null) {
    this.tools = toolbox(this.state);
    this.open(first?.design ?? newDesign({ kind: "square", columns: 9, rows: 9 }), first?.stamp);
    this.readMyTools();
    if (first) this.say(`${first.design.title ? `“${first.design.title}”` : "Your last design"}, as you left it`);
  }

  /** The typing of the tool in use: Text's, Select's, or Area's for a label. */
  private get typing(): Typing {
    const { tool } = this.state;
    return tool === "area" ? this.labels : tool === "select" ? this.words : this.texts;
  }

  private get selecting(): Selecting {
    return this.picks[this.state.drawing];
  }

  /** The drawings that the sheet shows, from the bottom up. */
  private get shownDrawings(): readonly Drawing[] {
    const { drawing, onlyEnd } = this.state;
    return drawing === "start" ? ["start"] : onlyEnd ? ["end"] : ["start", "end"];
  }

  private mark(key: Key, drawing = this.state.drawing): Mark | undefined {
    return this.document.get(drawing, key);
  }

  /** What the text at the caret looks like. */
  private get nextText(): NextText {
    if (this.labelled !== null) return LABEL;
    const using = this.state.selected?.using;
    return using?.tool === "text" ? using.settings : this.state.text;
  }

  // ---- The design ----------------------------------------------------------------------------------------------------

  /** Puts another design in place of the open one. `stamp` is the one that the browser keeps it with, if it does. */
  private open(design: Design, stamp: string | null = null): void {
    const document = new DesignDocument(design);
    // The new design is drawn before anything of the old one goes, so one that cannot be drawn changes nothing.
    const sheet = this.host ? new Sheet(this.host, document) : null;
    this.document = document;
    this.state.drawing = "start";
    this.state.onlyEnd = false;
    this.last = null;
    this.state.clues = null;
    this.cursor = null;
    // What was being drawn belongs to the design that is gone.
    this.typed = null;
    this.mixing = null;
    this.turning = null;
    this.painted.clear();
    this.picks = { start: new Selecting(document, "start"), end: new Selecting(document, "end") };
    this.endAdds = new EndAdds(document);
    this.takeUpDrawing();
    if (this.drag) this.drag = { kind: "done", pointer: this.drag.pointer };
    this.handle = undefined;
    this.savedRevision = 0;
    this.state.file = "";
    void this.keeping?.now();
    this.state.kept = stamp === null ? "no" : "yes";
    this.keeping = this.store && this.keepingOf(this.store, document, stamp);
    this.state.colours = [...document.colours];
    this.state.pictureColours = pictureColoursOf([...document.marks("start"), ...document.marks("end")]);
    document.onLeftOut = (marks) => this.say(marks === 1 ? "Start has this already, so End adds nothing" : `${counted(marks, "mark")} left out, as Start has the same`);
    document.onTouched((touched) => {
      this.touches++;
      this.notePainted(touched);
      if (touched.some(({ map }) => map === "grids")) this.followGrids();
      this.refresh();
    });
    this.refresh();
    if (sheet) this.adopt(sheet);
  }

  /** Keeps a design while it is open. What comes of it after another one was opened concerns nobody any more. */
  private keepingOf(store: DesignStore, document: DesignDocument, stamp: string | null): Keeping {
    const { state } = this;
    const own = () => this.document === document;
    openedHere(stamp === null ? null : document.id);
    const keeping = new Keeping(store, document, stamp, {
      kept: () => {
        if (!own()) return;
        if (state.kept !== "yes") openedHere(document.id);
        state.kept = "yes";
        state.keeping = keeping.behind;
      },
      copied: () => {
        if (!own()) return;
        openedHere(document.id);
        // The file belongs to the design that the other tab goes on with.
        this.handle = undefined;
        this.savedRevision = -1;
        state.file = "";
        this.refresh();
        this.say("Another tab has changed this design since, so this one goes on as a copy");
      },
      refused: (error) => {
        // The bar at the top goes on saying so, and once is enough for the reason.
        if (!own() || state.kept === "refused") return;
        state.kept = "refused";
        this.say(`This browser does not keep the design, so save it as a file. ${error instanceof Error ? error.message : ""}`);
      },
    });
    return keeping;
  }

  /** Gives the browser what it does not have yet. */
  async keepNow(): Promise<void> {
    await this.keeping?.now();
  }

  /** The same for a page that may be gone before the browser answers. */
  handOver(): void {
    if (!this.keeping?.behind) return;
    this.keeping.leave();
    // A new design is in none of the browser's lists yet, and the tab has to find it when it is loaded again.
    if (this.state.kept !== "yes") openedHere(this.document.id);
  }

  /** Text, labels and the Eraser work on the drawing on top from now on. */
  private takeUpDrawing(): void {
    const { document, state } = this;
    this.leftOff = null;
    this.labelled = null;
    this.texts = new Typing(document, state.text, state.drawing);
    this.labels = new Typing(document, labelSettings(state.area), state.drawing);
    this.words = new Typing(document, state.text, state.drawing);
    this.erasing = new Erasing(document, state.eraser, state.drawing);
  }

  // ---- Start and End -------------------------------------------------------------------------------------------------

  /** Draws on Start or on End from now on. End shows Start beneath it, which nothing there changes. */
  setDrawing(drawing: Drawing): void {
    if (this.state.drawing === drawing || (this.drag && changes(this.drag))) return;
    this.putPipetteAway(false);
    this.state.looking = null;
    this.settle();
    this.typing.end();
    this.selecting.clear();
    this.state.drawing = drawing;
    this.state.onlyEnd = false;
    this.takeUpDrawing();
    this.syncField();
    this.redraw();
    this.say(drawing === "end" ? "End, the solved puzzle. Start is locked beneath it" : "Start, the puzzle as given");
    this.refreshOverlay();
    this.typingEnded();
  }

  /** Hides Start for a moment, so that only what End adds shows, or shows it again. */
  showOnlyEnd(only: boolean): void {
    if (this.state.drawing !== "end") return;
    this.state.onlyEnd = only;
    this.redraw();
    this.refreshOverlay();
  }

  /** Shows the drawings on the sheet that are to show now. */
  private redraw(): void {
    this.sheet?.show(this.shownDrawings);
    this.shown.clear();
  }

  /** Says why a click on a mark of Start has done nothing, if that is what it was. */
  private sayLocked(at: Point): boolean {
    const locked = this.lockedAt(at);
    if (locked) this.say(`${locked} is in Start. X goes there`);
    return locked !== null;
  }

  /** The mark of Start on top at a point in words, while End is drawn on and shows it. Nothing there takes or changes it. */
  private lockedAt(at: Point): string | null {
    const top = this.shownDrawings.length > 1 ? topAt(this.document, ["start"], at, this.reach) : null;
    return top && markWords(top.key, this.mark(top.key, "start")!);
  }

  /** Keeps what is being drawn or typed, before the page is shown for export. */
  rest(): void {
    this.putPipetteAway(false);
    this.state.looking = null;
    this.settle();
    this.typing.end();
    this.syncField();
    this.refreshOverlay();
    this.typingEnded();
  }

  create(size: GridSize, clues?: NewClues, look?: GridLook): void {
    this.open(newDesign(size, look, clues));
    this.say("New design");
  }

  async openFile(): Promise<void> {
    try {
      const file = await openFile();
      if (!file) return;
      const design = readDesign(file.text);
      if (!(await this.mayLeave())) return;
      const ids = { stamp: crypto.randomUUID(), copyId: crypto.randomUUID() };
      // Where the browser refuses, the first change of the design tells.
      const kept = await this.store?.keepFile({ design, ...ids }).catch(() => null);
      this.open(design, kept?.stamp);
      this.handle = file.handle;
      this.state.file = file.name;
      this.say(`Opened ${file.name}${kept?.split ? ". The other version of it that was here stays under Open, as a copy" : ""}`);
    } catch (error) {
      this.say(`That file was not opened. ${error instanceof Error ? error.message : ""}`);
    }
  }

  /** Opens a design that this browser keeps. */
  async openKept(id: string): Promise<void> {
    if (!this.store || id === this.document.id) return;
    try {
      if (!(await this.mayLeave())) return;
      const { design, stamp } = await this.store.open(id);
      this.open(design, stamp);
      this.say(`Opened ${design.title ? `“${design.title}”` : "a design without a title"}`);
    } catch (error) {
      this.say(`That design was not opened. ${error instanceof Error ? error.message : ""}`);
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

  /** Whether another design may take the place of this one. It asks only where the browser refuses to keep designs. */
  async mayLeave(): Promise<boolean> {
    this.settle();
    await this.keeping?.now();
    return !this.unkept || confirm("This browser does not keep the changes to this design, and they are not saved. Go on without them?");
  }

  /** Whether changes are neither in a file nor in the browser. */
  private get unkept(): boolean {
    return this.state.changed && (this.keeping?.behind ?? true);
  }

  /** Whether closing the page now would lose something, a stroke in the making included. Steps are handed over. Changes nothing. */
  get unsaved(): boolean {
    const refused = this.state.kept === "refused" || !this.store?.ready;
    return (this.unkept && refused) || this.typed !== null || this.mixing !== null || this.turning !== null || this.selecting.changing || this.typing.unwritten
      || this.drag?.kind === "draw" || (this.drag?.kind === "select" && this.drag.press.moves) || (this.drag?.kind === "erase" && this.drag.press.drags);
  }

  setTitle(title: string): void {
    this.settle();
    if (title !== this.document.title) this.document.edit((draft) => draft.set("about", "title", title), null);
  }

  setReading(kind: "fills" | "borders", divide: boolean): void {
    const reading = divide ? "divide" : kind === "fills" ? "shade" : "trace";
    this.setPlay({ ...this.document.play, [kind]: reading });
  }

  setPlay(play: Play): void {
    this.settle();
    this.document.edit((draft) => draft.set("play", "settings", Object.keys(play).length ? play : undefined), null);
  }

  finishAreas(remaining: Map<string, string[]>): void {
    this.settle();
    this.document.edit((draft) => {
      for (const cells of remaining.values()) {
        draft.set("end", "area|#" + this.document.nextNumber(), {
          cells, look: { outline: "sides", ink: "#2f6fbf", width: 0.04 },
        });
      }
    }, "end");
  }

  /** Takes the rules as they are while somebody writes them. Until the writing ends it is one step. */
  writeRules(rules: string): void {
    const { document } = this;
    if (rules === document.rules) return;
    this.settle();
    if (this.wrote && document.lastStep === this.wrote) document.undo();
    const before = document.lastStep;
    document.edit((draft) => draft.set("about", "rules", rules), null);
    this.wrote = document.lastStep === before ? null : document.lastStep!;
  }
  rulesWritten(): void {
    this.wrote = null;
  }

  undo(): void { this.replay("before"); }
  redo(): void { this.replay("after"); }

  /** Takes back the last step, or does it again. With Select what the step had changed is then selected. */
  private replay(way: "before" | "after"): void {
    if (this.drag && changes(this.drag)) return;
    this.finish();
    // The typing ends, and a click or a key puts the caret down again.
    this.typing.end();
    this.leftOff = null;
    this.syncField();
    this.typingEnded();
    const { document } = this;
    const undone = document.lastStep;
    const { pictureColours, drawing } = this.state;
    const done = way === "before" ? document.canUndo : document.canRedo;
    const of = way === "before" ? document.undo() : document.redo();
    const step = way === "before" ? undone : document.lastStep;
    // A change in the other drawing would not show, or could not be gone on with. One of the grid belongs to both.
    const elsewhere = of !== null && of !== drawing;
    if (elsewhere) this.setDrawing(of);
    if (done) this.selecting.replayed(step, way);
    const turn = done && step && this.turns.get(step);
    if (turn) {
      this.state.pictureColours = pictureColours;
      this.turnBack(turn, way);
    }
    this.settingsFrom = null;
    const where = elsewhere ? ` in ${of === "end" ? "End" : "Start"}, where you are now` : "";
    if (way === "before") this.say(done ? `Undone${where}` : "Nothing to undo");
    else this.say(done ? `Done again${where}` : "Nothing to do again");
    const { cursor, tool } = this;
    const kept = cursor && tool?.cursor.kept?.(this.groundOf(cursor.field), cursor.standing.place);
    if (cursor && kept && kept !== cursor.standing.place) this.cursor = { field: cursor.field, standing: { place: kept } };
    this.refreshOverlay();
  }

  private refresh(): void {
    const { state, document } = this;
    state.title = document.title;
    state.rules = document.rules;
    state.canUndo = document.canUndo;
    state.canRedo = document.canRedo;
    if (state.revision !== document.revision && !same(state.colours, document.colours)) state.colours = [...document.colours];
    state.revision = document.revision;
    state.changed = document.revision !== this.savedRevision;
    state.keeping = this.keeping?.behind ?? false;
    this.keeping?.soon();
    const field = this.shapedGrid();
    const grid = field && (this.panels.get(field) ?? this.panelOf(field));
    if (grid === this.panel && document.fields === this.listed) return;
    this.panel = grid;
    this.listed = document.fields;
    const by = field && placedBy(document, field);
    const set = <Name extends "grid" | "grids" | "beside">(name: Name, value: (typeof state)[Name]) => {
      if (JSON.stringify(value) !== JSON.stringify(state[name])) state[name] = value;
    };
    set("grid", grid);
    set("grids", gridsOf(document).map(({ id, grid: { name } }) => ({ id, name })));
    set("beside", by ? { ...besideOf(by, cornerOf(field)), name: by.grid.name } : null);
  }

  /** The Grid panel of a grid, worked out once for each field. */
  private panelOf(field: Field): GridPanel {
    const panel = gridPanel(field);
    this.panels.set(field, panel);
    return panel;
  }

  /** A grid that changes shape is a new field. What pointed at the old one points at the new one. */
  private followGrids(): void {
    const { fields } = this.document;
    // The grid stays the one that Grid shapes when a clue block of it is taken away.
    if (this.last) this.last = fields.get(this.last.id) ?? fields.get(this.last.block?.of ?? "") ?? null;
    const { cursor } = this;
    const field = cursor && fields.get(cursor.field.id);
    this.cursor = cursor && field ? { ...cursor, field } : null;
  }

  /** The grid last drawn on, or the one a clue block last drawn in belongs to, or else the first grid. */
  private shapedGrid(): Field | null {
    const { fields } = this.document;
    const id = this.last?.block?.of ?? this.last?.id;
    return (id !== undefined ? fields.get(id) : undefined) ?? fields.list.find((field) => !field.block) ?? null;
  }

  /**
   * A colour that cells are painted with joins Picture clues and stays while the design is open. What only shows while a
   * colour is mixed does not.
   */
  private notePainted(touched: readonly Touched[]): void {
    for (const { map, key } of touched) if ((map === "start" || map === "end") && /^(fill|text)\|/.test(key)) this.painted.add(`${map} ${key}`);
    if (!this.painted.size || this.document.revision === this.state.revision) return;
    const marks = [...this.painted].flatMap((name): [Key, Mark][] => {
      const [drawing, key] = [name.slice(0, name.indexOf(" ")) as Drawing, name.slice(name.indexOf(" ") + 1)];
      const mark = this.mark(key, drawing);
      return mark ? [[key, mark]] : [];
    });
    this.painted.clear();
    const known = this.state.pictureColours as Ink[];
    const more = paintedWith(marks).filter((ink) => !known.includes(ink));
    if (more.length) this.state.pictureColours = withColours(known, more, paintedWith([...this.document.marks("start"), ...this.document.marks("end")]));
  }

  say(message: string): void {
    this.state.message = message;
  }

  // ---- The sheet -----------------------------------------------------------------------------------------------------

  /** Draws the design into an element of the page. */
  show(host: HTMLElement): void {
    this.host = host;
    this.adopt(new Sheet(host, this.document));
  }

  private adopt(sheet: Sheet): void {
    const { host } = this;
    this.sheet?.dispose();
    this.sheet = sheet;
    this.window = { width: host!.clientWidth, height: host!.clientHeight };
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
    const zooms = view.zoom !== this.view.zoom;
    this.view = view;
    this.state.zoom = view.zoom;
    this.sheet?.setView(view);
    if (zooms) this.showSelected();
  }

  /** The main grid with its clues at full size, or smaller when the window cannot hold it. */
  home(): void {
    const [main] = this.document.fields.list;
    this.setView(show((main && boundsOn([main, ...main.blocks])) ?? extentOf(this.document, []), this.window, 1, this.room));
  }

  /** What Home and Fit leave beside the grid: while Grid is chosen, enough for its tabs and grips, and in End for its tab. */
  private get room(): Size | undefined {
    return this.state.tool === "grid" ? ROOM : this.state.drawing === "end" ? END_TAB : undefined;
  }

  /** Everything on the sheet. */
  fit(): void {
    this.setView(show(extentOf(this.document, this.shownDrawings), this.window, undefined, this.room));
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

  private get tool(): PointerTool | null {
    const { tool } = this.state;
    if (draws(tool)) return this.tools[tool];
    return tool === "hand" ? null : tool === "grid" ? this.shaper : PICKER;
  }

  /** What the tool draws on at a point of the sheet. Grid shapes the chosen grid wherever the pointer is, also from one of its clue blocks. */
  private ground(at: Point): Ground | null {
    const field = this.state.tool === "grid" ? this.shapedGrid() : this.document.fields.at(at, this.last);
    return field ? this.groundOf(field) : null;
  }

  /**
   * What Grid finds at a point before it shapes the chosen grid there: the name tag of any grid, or the cells or clues of
   * another one, which a click chooses.
   */
  private otherGrid(at: Point): { field: Field; tag: boolean } | null {
    if (this.state.tool !== "grid") return null;
    const { document } = this;
    const { fields } = document;
    const chosen = this.shapedGrid();
    const tagged = [...(chosen ? [chosen] : []), ...gridsOf(document).toReversed()].find((field) => onTag(field, toField(field, at), this.groundOf(field).pixel!));
    if (tagged) return { field: tagged, tag: true };
    if (this.gripAt(at)) return null;
    const owners = fields.printedAt(at).map((field) => fields.get(field.block?.of ?? field.id)!);
    return owners[0] && !owners.includes(chosen!) ? { field: owners[0], tag: false } : null;
  }

  /** The grid that Grid shapes from now on. It is shown when none of it is in the window. */
  chooseGrid(id: string): void {
    this.settle();
    const field = this.document.fields.get(id);
    if (!field) return;
    this.last = field;
    if (this.cursor?.field.id !== id) this.cursor = null;
    this.refresh();
    this.bringInto(field);
    this.refreshOverlay();
  }

  /** Puts another grid beside the others, which Grid then shapes. It looks like the one that was shaped before. */
  addGrid(size: GridSize, clues: NewClues, unit: number): void {
    this.settle();
    const like = this.shapedGrid();
    if (!like) return;
    const { id, entries } = gridBeside(this.document, like, size, unit, clues);
    this.document.edit((draft) => { for (const [name, entry] of entries) draft.set("grids", name, entry); }, null);
    this.chooseGrid(id);
    this.say(`${this.document.fields.get(id)!.grid.name} added`);
  }

  /** Shows everything when a part of a grid is outside the window. */
  private bringInto(field: Field): void {
    const bounds = boundsOn([field, ...field.blocks]);
    if (!bounds) return;
    const [[left, top], [right, bottom]] = [toPixel(this.view, [bounds.left, bounds.top]), toPixel(this.view, [bounds.right, bounds.bottom])];
    if (left < 0 || top < 0 || right > this.window.width || bottom > this.window.height) this.fit();
  }

  press(event: PointerEvent): void {
    if (this.drag) return;
    // The pipette takes a colour and draws nothing. The right button only puts it away.
    if (this.state.pipette && !this.space && (event.button === 0 || event.button === 2)) {
      event.preventDefault();
      if (event.button === 0) this.takeColour(this.pixel(event));
      else this.putPipetteAway();
      return;
    }
    // Copy a look draws nothing either.
    if (this.state.looking && !this.space && (event.button === 0 || event.button === 2)) {
      event.preventDefault();
      this.cursor = null;
      if (event.button === 0) this.takeLook(fromPixel(this.view, this.pixel(event)));
      else this.putLookAway();
      return;
    }
    this.finish();
    this.cursor = null;
    const pixel = this.pixel(event);
    this.host!.setPointerCapture(event.pointerId);
    const pans = event.button === 1 || (event.button === 0 && (this.space || !this.tool));
    if (!pans) this.leftOff = null;
    if (pans) {
      event.preventDefault();
      this.drag = { kind: "pan", pointer: event.pointerId, at: pixel };
      this.state.panning = true;
      return this.refreshOverlay();
    }
    if (event.button !== 0 && event.button !== 2) return;
    if (this.state.tool === "select") return event.button === 0 ? this.pressSelect(event, pixel) : undefined;
    if (this.state.tool === "eraser") return this.pressEraser(event, pixel);
    const keys: Keys = { ...heldIn(event), erase: event.button === 2 };
    const at = fromPixel(this.view, pixel);
    const other = this.otherGrid(at);
    if (other) return this.pressOther(event, pixel, other, toField(other.field, at));
    const ground = this.ground(at);
    if (!ground || !this.tool) return;
    this.last = ground.field;
    if (this.state.tool === "text" && !keys.erase) return this.pressText(event, pixel, ground, toField(ground.field, at), keys);
    if (!keys.erase && this.pressClues(ground, toField(ground.field, at))) return;
    // A press while the caret waits for a label writes it. A drag goes on to draw the next area, and a click does no more.
    const ends = this.typing.caret !== null;
    this.typing.end();
    this.syncField();
    const hidden = this.state.tool === "grid" ? hiddenClues(this.document) : 0;
    const draft = this.begin();
    const stroke = this.tool.start(ground, draft, toField(ground.field, at), keys);
    this.drag = { kind: "draw", pointer: event.pointerId, from: pixel, waiting: [], ground, draft, stroke, ends, hidden };
    this.refreshOverlay();
  }

  /** Begins a stroke on the drawing on top. What Grid shapes belongs to both. */
  private begin(): Draft {
    return this.document.begin(this.state.tool === "grid" ? null : this.state.drawing);
  }

  /** A press of Grid on a name tag or on another grid chooses that grid and shapes nothing. A drag on the tag moves it. */
  private pressOther(event: PointerEvent, pixel: Point, { field, tag }: { field: Field; tag: boolean }, at: Point): void {
    this.last = field;
    this.refresh();
    this.drag = { kind: "done", pointer: event.pointerId };
    if (tag && event.button === 0) {
      const ground = this.groundOf(field);
      const draft = this.begin();
      const stroke = new MoveStroke(draft, ground, at);
      this.drag = { kind: "draw", pointer: event.pointerId, from: pixel, waiting: [], ground, draft, stroke, ends: false, hidden: hiddenClues(this.document) };
    }
    this.refreshOverlay();
  }

  /** A press of Grid on a clue block, beside its grips, chooses it for the panel. */
  private pressClues({ field, pixel }: Ground, at: Point): boolean {
    const clues = this.state.tool === "grid" && !gripAt(field, at, pixel!) ? cluesAt(field, at) : null;
    if (!clues) return false;
    this.chooseClues(clues.field.id);
    this.refreshOverlay();
    return true;
  }

  /**
   * A press of Text. It puts the caret on the place, and with Continue a drag out of the place sets the way. Anywhere but
   * on the caret, while the caret shows, it writes what was typed first.
   */
  private pressText(event: PointerEvent, pixel: Point, ground: Ground, at: Point, keys: Keys): void {
    // What an input method is still composing is finished first, at the caret, as a click elsewhere writes what was typed.
    if (this.composing) {
      this.field?.blur();
      this.field?.focus({ preventScroll: true });
    }
    const stroke = new TextPress(this.typing, this.tools.text, ground, at, keys);
    this.drag = { kind: "press", pointer: event.pointerId, from: pixel, waiting: [], ground, stroke };
    // The press asks for the keyboard, also from a field of the page.
    this.focusField(true);
    this.refreshOverlay();
  }

  /** How near the pointer has to come to something thin, on the sheet. */
  private get reach(): number {
    return Math.min(REACH.cells, REACH.pixels / (UNIT * this.view.zoom));
  }

  /** A press of Select. What was typed into a text is written first. */
  private pressSelect(event: PointerEvent, pixel: Point): void {
    this.typing.end();
    this.syncField();
    this.say("");
    const at = fromPixel(this.view, pixel);
    this.last = this.document.fields.printedAt(at)[0] ?? this.last;
    const press = this.selecting.press(at, this.reach, { shift: event.shiftKey, alt: event.altKey });
    this.drag = { kind: "select", pointer: event.pointerId, from: pixel, waiting: true, press };
    this.refresh();
    this.refreshOverlay();
  }

  /** A press of the Eraser, with either button. */
  private pressEraser(event: PointerEvent, pixel: Point): void {
    this.say("");
    const at = fromPixel(this.view, pixel);
    this.last = this.document.fields.printedAt(at)[0] ?? this.last;
    this.drag = { kind: "erase", pointer: event.pointerId, from: pixel, waiting: true, press: this.erasing.press(at, this.reach) };
    this.refreshOverlay();
  }

  /**
   * A double click edits the words of a text, which is then selected, so that its look can change as well. With Text it is
   * the text under the pointer, or else the one on the place nearest to it. With Select it also goes into other marks.
   */
  doubleClick(event: MouseEvent): void {
    const { tool } = this.state;
    const keys = heldIn(event);
    if (this.drag || (tool !== "text" && tool !== "select")) return;
    const at = fromPixel(this.view, this.pixel(event));
    if (tool === "select") {
      if (keys.shift || keys.alt || keys.ctrl) return;
      const opened = this.selecting.open(at, this.reach);
      if (opened) {
        this.words = opened.typing;
        this.labelled = opened.labels;
      }
    } else this.editText(at, keys);
    this.syncField();
    if (this.typing.caret) this.focusField(true);
    this.refreshOverlay();
  }

  private editText(at: Point, keys: Keys): void {
    const { document, texts, selecting } = this;
    const ground = this.ground(at);
    const aimed = ground && this.tools.text.aim(ground, toField(ground.field, at), keys);
    const under = selecting.at(at, 0).under.find((key) => kindOf(key) === "text");
    const place = under === undefined ? aimed : placeOfMark(under, this.mark(under)!);
    if (!ground || place === null) return;
    texts.edit(document.fields.of(place) ?? ground.field, place, under ?? nearestText(document, this.state.drawing, place, at));
    if (texts.edited !== null) selecting.take([texts.edited]);
  }

  move(event: PointerEvent): void {
    const pixel = this.pixel(event);
    const { drag } = this;
    if (!drag || drag.pointer !== event.pointerId) return this.hover(pixel, event);
    // A release outside the window may arrive only as a move with no mouse buttons down.
    if (event.pointerType === "mouse" && !event.buttons) return this.release(event);
    if (drag.kind === "pan") {
      this.setView({ ...this.view, x: this.view.x + pixel[0] - drag.at[0], y: this.view.y + pixel[1] - drag.at[1] });
      drag.at = pixel;
    } else if (drag.kind === "draw" || drag.kind === "press") {
      const merged = event.getCoalescedEvents?.() ?? [];
      for (const one of merged.length ? merged : [event]) this.draw(drag, this.pixel(one), event.shiftKey, event.altKey);
      this.pointer = pixel;
      this.refreshOverlay();
    } else if (drag.kind === "select") {
      this.pointer = pixel;
      if (drag.waiting && distance(pixel, drag.from) < CLICK) return;
      drag.waiting = false;
      drag.press.move(fromPixel(this.view, pixel), heldIn(event));
      this.refreshOverlay();
    } else if (drag.kind === "erase") {
      this.pointer = pixel;
      if (drag.waiting && distance(pixel, drag.from) < CLICK) return;
      drag.waiting = false;
      const merged = event.getCoalescedEvents?.() ?? [];
      for (const one of merged.length ? merged : [event]) drag.press.move(fromPixel(this.view, this.pixel(one)));
      this.refreshOverlay();
    }
  }

  private draw(drag: Drag & { kind: "draw" | "press" }, pixel: Point, shift: boolean, alt: boolean): void {
    const { field } = drag.ground;
    const at = toField(field, fromPixel(this.view, pixel));
    const move = (point: Point) => (drag.kind === "press" ? drag.stroke.move(point) : drag.stroke.move(point, shift, alt));
    if (!drag.waiting) return move(at);
    // Until it is a drag, the way is kept and nothing follows it.
    drag.waiting.push(at);
    if (distance(pixel, drag.from) < CLICK) return;
    for (const point of drag.waiting) move(point);
    drag.waiting = null;
  }

  release(event: PointerEvent): void {
    const { drag } = this;
    if (!drag || drag.pointer !== event.pointerId) return;
    this.drag = null;
    this.state.panning = false;
    if (drag.kind === "draw") {
      if (drag.ends && drag.waiting) drag.draft.drop();
      else {
        drag.draft.commit();
        this.labelArea();
        if (drag.stroke instanceof ClueStroke && drag.stroke.depth) this.chooseClues(drag.stroke.id);
        if (this.state.tool === "grid") this.sayHidden(drag.hidden);
      }
    }
    if (drag.kind === "press") {
      const before = this.typing.caret;
      drag.stroke.release();
      // A caret that a click put down is not announced as one that keys moved.
      if (this.typing.caret !== before) {
        this.caretByKeys = false;
        this.kept(false);
      }
      this.syncField();
    }
    if (drag.kind === "select") {
      drag.press.release();
      if (drag.waiting && !this.selecting.keys.length) this.sayLocked(fromPixel(this.view, drag.from));
    }
    if (drag.kind === "erase") this.releaseEraser(drag.press);
    this.typingEnded();
    this.refresh();
    this.hover(this.pixel(event), event);
  }

  leave(): void {
    if (this.drag) return;
    this.pointer = null;
    if (this.state.pipette) this.state.pipette.at = null;
    this.refreshOverlay();
  }

  private hover(pixel: Point, event?: PointerEvent): void {
    this.pointer = pixel;
    if (event) this.keys = heldIn(event);
    this.aimPipette(pixel);
    if (!this.drag) this.refreshOverlay();
    // The keys go to the caret while it shows. A change of the settings leaves the keyboard where it is.
    if (this.typingKeys) this.focusField();
  }

  /**
   * Shift, Alt and Ctrl change what a click would do, also while the pointer rests. During a drag Shift and Alt count
   * from the moment they change, so that pressing or letting go of Alt with the pointer still turns a line straight or
   * back to tracing. A drag of Select also follows Ctrl, with which it leaves the marks and takes a copy. Tells whether a
   * drag is drawing, so that Alt there is not also the browser's.
   */
  hold(event: KeyboardEvent): boolean {
    const keys = heldIn(event);
    const { drag, pointer } = this;
    const changed = keys.shift !== this.keys.shift || keys.alt !== this.keys.alt;
    this.keys = keys;
    if (changed && drag?.kind === "draw" && pointer) this.draw(drag, pointer, keys.shift, keys.alt);
    if (drag?.kind === "select" && !drag.waiting && pointer) drag.press.move(fromPixel(this.view, pointer), keys);
    this.refreshOverlay();
    return drag?.kind === "draw" || drag?.kind === "select";
  }

  letGo(): void {
    this.arrows.clear();
    this.keys = NO_KEYS;
    if (this.state.looking?.held) this.putLookAway();
    this.refreshOverlay();
  }

  /** Says where the pointer is and what is there. Gives the clue block that a click of Grid there would choose. */
  private describe(ground: Ground, at: Point): Field | null {
    const { state, tool } = this;
    const { field } = ground;
    const clues = this.describeClues(field, at);
    if (clues) return clues;
    const aimed = tool?.aim(ground, at, this.keys);
    const place = aimed ?? field.lattice.nearest(at);
    const traces = aimed ? tool!.traces : false;
    state.where = place ? this.whereWords(field, place, traces) : "";
    state.content = place ? this.contentAt(field, place, traces) : "";
    return null;
  }

  /** A place in words, with the name of its grid when there are several. */
  private whereWords(field: Field, place: Place, traces = false): string {
    const words = placeWords(field, place, traces);
    return words && gridsOf(this.document).length > 1 && readPlace(place)?.kind !== "free" ? `${field.grid.name} · ${words}` : words;
  }

  private describeClues(field: Field, at: Point): Field | null {
    const { state } = this;
    const clues = state.tool === "grid" ? cluesAt(field, at) : null;
    if (!clues) return null;
    state.where = this.whereWords(clues.field, clues.slot);
    state.content = sideWords(field.grid.kind, clues.field.block!);
    return clues.field;
  }

  /** What there is on a place for the tool in use: its kind of mark, or for Grid whether the cell is printed. */
  private contentAt(field: Field, place: Place, traces: boolean): string {
    const { tool } = this.state;
    if (tool === "grid") return field.cells.has(place) ? "printed" : "not printed";
    return !draws(tool) ? "" : contentWords(this.document, this.state.drawing, field, place, tool, traces);
  }

  /** Shows what a click or Enter would do where the pointer or the cursor is. */
  private refreshOverlay(): void {
    const { sheet: shown, cursor, pointer, state, tool, drag } = this;
    if (!shown) return;
    state.byKeyboard = cursor !== null;
    state.typing = this.typingKeys;
    state.doing = null;
    state.caret = null;
    state.gripped = false;
    this.showSelected();
    this.listAdded();
    // The pipette shows the colour it would take, beside the pointer, and nothing of the tool.
    if (state.pipette && !cursor) {
      [state.where, state.content] = ["", ""];
      return shown.setOverlay([]);
    }
    if (state.looking) return this.refreshLook(state.looking);
    // Grid shows the grips of every grid all the time.
    const grip = this.gripUnder();
    state.gripped = grip !== null;
    const grips = state.tool === "grid" ? this.gridGuides(grip) : [];
    const sheet = { setOverlay: (shapes: Shape[], hides?: Parameters<Sheet["setOverlay"]>[1]) => shown.setOverlay([...grips, ...shapes], hides) };
    if (state.tool === "text" || this.typing.caret) return this.refreshCaret();
    if (state.tool === "select") return this.refreshSelect();
    if (state.tool === "eraser") return this.refreshEraser();
    const trail = drag?.kind === "draw" ? drag.stroke.trail : null;
    state.shift = this.keys.shift || trail?.fine === true;
    if (cursor && tool) {
      const { field, standing: { place } } = cursor;
      const ground = this.groundOf(field);
      const point = tool.cursor.point(ground, place);
      const clues = this.describeClues(field, point);
      if (!clues) {
        state.where = this.whereWords(field, place, tool.traces);
        state.content = this.contentAt(field, place, tool.traces);
      }
      return sheet.setOverlay([...(clues ? choiceShapes(clues) : []), ...cursorShapes(field, place, tool.traces ? point : null, this.typed !== null)]);
    }
    const at = pointer && fromPixel(this.view, pointer);
    const ground = drag?.kind === "draw" ? drag.ground : at && this.ground(at);
    if (!at || !ground || (drag && drag.kind !== "draw")) {
      if (!drag) [state.where, state.content] = ["", ""];
      return sheet.setOverlay([]);
    }
    const { field } = ground;
    const own = toField(field, at);
    const other = drag || this.space ? null : this.otherGrid(at);
    if (other) {
      state.gripped = other.tag;
      [state.where, state.content] = [other.field.grid.name, ""];
      return sheet.setOverlay(other.tag ? [] : choiceShapes(other.field));
    }
    const clues = this.describe(ground, own);
    if (!tool || this.space) return sheet.setOverlay([]);
    const stops = state.shift && tool.stops ? stopShapes(field, tool.stops(ground, own)) : [];
    if (drag?.kind === "draw" && drag.stroke instanceof MoveStroke) {
      const { place, by, beside } = drag.stroke;
      const words = besideWords(place, beside ? by : undefined) || "Not moved";
      state.doing = { words, at: pointer };
      [state.where, state.content] = [field.grid.name, words];
      return sheet.setOverlay([]);
    }
    if (drag?.kind === "draw" && drag.stroke instanceof GapStroke) {
      const { size } = drag.stroke;
      state.doing = { words: size ? `Gap ${size.toFixed(2)} cell` : "No gap", at: pointer };
      return sheet.setOverlay([]);
    }
    if (drag?.kind === "draw" && drag.stroke instanceof ClueStroke) {
      const { grip, depth, least } = drag.stroke;
      const held = depth > 0 && depth === least ? ", all in use" : "";
      state.doing = { words: `${sideWords(field.grid.kind, grip)}: ${slotWords(depth).toLowerCase()}${held}`, at: pointer };
      return sheet.setOverlay([]);
    }
    if (drag?.kind === "draw" && drag.stroke instanceof GripStroke) {
      const { grip: { axis }, lines } = drag.stroke;
      const name = lineWords(field.grid.kind, axis, Math.abs(lines));
      state.doing = { words: lines ? `${lines > 0 ? "+" : "−"}${Math.abs(lines)} ${name}` : "Pull out or push in", at: pointer };
      return sheet.setOverlay([]);
    }
    if (trail) {
      if (stops.length && trail.from && trail.at) {
        state.doing = { words: `${stopWord(trail.from)} → ${stopWord(trail.at)}`, at: pointer };
      }
      return sheet.setOverlay(stops);
    }
    if (grip) return sheet.setOverlay([]);
    if (clues) return sheet.setOverlay(choiceShapes(clues));
    const place = tool.aim(ground, own, this.keys);
    const preview = place && state.tool === "grid"
      ? { shapes: shapingShapes(field, place, field.cells.has(place)), hides: [] }
      : place ? previewShapes(sceneOf(this.document, this.shownDrawings), this.adds(tool.click(ground, place, this.keys, own)), place, state.drawing) : { shapes: [], hides: [] };
    const { dots } = this;
    if (!dots || dots.field !== field || dots.at[0] !== at[0] || dots.at[1] !== at[1]) this.dots = { field, at, shapes: nearbyDots(field, at) };
    sheet.setOverlay([...preview.shapes, ...this.dots!.shapes, ...stops], preview.hides);
  }

  /** What a click writes, without what End would leave out, as Start says it already. */
  private adds(edits: Edit[]): Edit[] {
    return this.state.drawing === "start" ? edits : edits.filter(({ key, value }) => !value || !startSays(this.document, key, value));
  }

  /**
   * Outlines what is selected and tells the panel about it, once the selection, the design or the zoom has changed. With
   * Text it is the text that is being edited, as long as it is. While marks are dragged the panel waits for the drop.
   */
  private showSelected(): void {
    const { sheet, state, selecting, document, view, typing, drag } = this;
    const { edited } = typing;
    const { drawing } = state;
    if (state.tool !== "select" && edited === null && selecting.keys.length) selecting.clear();
    // An edited text without any words is not there for now, and the panel waits for the next ones.
    if (edited !== null && !this.mark(edited)) return;
    const { keys } = selecting;
    const inspecting = drawing === "end" && !keys.length && !state.onlyEnd ? this.startKeys : null;
    const moved = this.changed("covered", keys, this.touches, edited, inspecting);
    // The caret goes round the text that is being edited.
    if (moved) this.covered = edited !== null ? [] : inspecting
      ? coveredBy(sceneOf(document, this.shownDrawings), "start", inspecting)
      : coveredBy(sceneOf(document, [drawing]), drawing, keys);
    if (this.changed("zoom", view.zoom) || moved) sheet?.setSelection(this.covered.flatMap((one) => outlineShapes(one, 1 / (UNIT * view.zoom))));
    if ((drag?.kind === "select" && drag.press.moves) || !this.changed("panel", keys, selecting.where, this.touches, edited, state.pictureColours, state.myTools, state.toolset)) return;
    // While a look is made up, its settings are what the panel has set, and not read back from the mark.
    if (this.settingsFrom !== keys || !state.selected) {
      this.settingsFrom = keys;
      state.selected = selectedOf(document, drawing, selecting, selecting.settings);
    } else state.selected = selectedOf(document, drawing, selecting, state.selected.using as Using | null);
    state.here = state.tool === "select" ? hereOf(document, drawing, selecting, this.toolsetsByUse) : null;
  }

  private startKeys: readonly Key[] | null = null;

  /** Outline marks under End without making them the designer's editable selection. */
  showStartKeys(keys: readonly Key[] | null): void {
    this.startKeys = keys;
    if (keys && this.state.onlyEnd) this.showOnlyEnd(false);
    this.showSelected();
  }

  /** Lists what End adds, anew after every step that is kept, undone or done again. */
  private listAdded(): void {
    const { document, state } = this;
    if (!this.changed("added", document.revision, state.drawing, state.pictureColours, state.myTools, state.toolset)) return;
    state.added = state.drawing === "end" ? this.endAdds.list(this.toolsetsByUse) : null;
  }

  /** Whether something that is shown has to be worked out again, as what it is worked out from is not what it was the last time. */
  private changed(what: string, ...now: readonly unknown[]): boolean {
    const before = this.shown.get(what);
    this.shown.set(what, now);
    return !before || now.some((value, i) => value !== before[i]);
  }

  /** What a click of Select would take where the pointer or the cursor is, faintly, or the box that a drag draws. */
  private refreshSelect(): void {
    const { sheet, state, drag, cursor, selecting, document, view } = this;
    if (!sheet) return;
    const pixel = 1 / (UNIT * view.zoom);
    const at = this.pointed;
    if (!at || this.space || drag) {
      if (!at || !drag) [state.where, state.content] = ["", ""];
      const box = drag?.kind === "select" ? drag.press.box : null;
      state.gripped = drag?.kind === "select" && drag.press.moves;
      state.copying = drag?.kind === "select" && drag.press.copies;
      return sheet.setOverlay(box ? boxShapes(box, pixel) : []);
    }
    const { under, here } = selecting.at(at, this.reach);
    state.where = cursor ? this.whereWords(cursor.field, cursor.standing.place, true) : whereIs(document, at);
    const locked = under.length ? null : this.lockedAt(at);
    state.content = locked ? `${locked} of Start, locked` : here.length ? `${counted(here.length, "mark")} here` : "";
    state.gripped = !cursor && !this.keys.shift && selecting.moves(under);
    state.copying = state.gripped && this.keys.ctrl;
    const [top] = under;
    sheet.setOverlay([...this.faint(top !== undefined && !selecting.keys.includes(top) ? top : undefined), ...this.pickerShapes()]);
  }

  /** What a click of the Eraser would take where the pointer or the cursor is. A drag shows itself. */
  private refreshEraser(): void {
    const { sheet, state, drag, cursor, document, erasing } = this;
    if (!sheet) return;
    const at = this.pointed;
    const rubs = drag?.kind === "erase" && drag.press.drags;
    if (!at || this.space || (drag && drag.kind !== "erase")) {
      if (!at || !drag) [state.where, state.content] = ["", ""];
      return sheet.setOverlay([]);
    }
    const [top] = erasing.at(at, this.reach).under;
    state.where = cursor ? this.whereWords(cursor.field, cursor.standing.place, true) : whereIs(document, at);
    const locked = top === undefined && !rubs ? this.lockedAt(at) : null;
    const none = !Object.values(state.eraser).some(Boolean) ? "every kind is switched off" : locked ? `${locked} of Start, locked` : "nothing to erase";
    state.content = rubs ? "" : top === undefined ? none : markWords(top, this.mark(top)!);
    sheet.setOverlay(rubs ? [] : [...this.faint(top), ...this.pickerShapes()]);
  }

  /** Which mark a click of Copy a look would take the look of, and what that does. */
  private refreshLook(looking: NonNullable<Studio["state"]["looking"]>): void {
    const { sheet, state, cursor, document } = this;
    const at = this.space ? null : this.pointed;
    // The look can come from a mark of Start as well, where End shows it.
    const found = at && topAt(document, this.shownDrawings, at, this.reach);
    const top = found?.key;
    const likes = found ? this.takers(found) : 0;
    looking.at = cursor ? null : this.pointer;
    looking.words = top === undefined ? "" : likes ? `Give ${likes === 1 ? "the" : likes} ${plural(kindOf(top), likes)} this look` : `Draw like this ${kindOf(top)}`;
    state.where = !at ? "" : cursor ? this.whereWords(cursor.field, cursor.standing.place, true) : whereIs(document, at);
    state.content = !at ? "" : found ? markWords(found.key, this.mark(found.key, found.drawing)!) : "no mark";
    sheet?.setOverlay([...this.faint(top, found?.drawing), ...this.pickerShapes()]);
  }

  /** The point of the sheet that Select and the Eraser are on: that of the keyboard's cursor, or else of the pointer. */
  private get pointed(): Point | null {
    const { cursor, pointer, view } = this;
    if (cursor) return toSheet(cursor.field, PICKER.cursor.point(this.groundOf(cursor.field), cursor.standing.place));
    return pointer && fromPixel(view, pointer);
  }

  /** A faint outline around a mark that a click would take. */
  private faint(key: Key | undefined, drawing = this.state.drawing): Shape[] {
    return key === undefined ? [] : coveredBy(sceneOf(this.document, [drawing]), drawing, [key]).flatMap((one) => outlineShapes(one, 1 / (UNIT * this.view.zoom), true));
  }

  private pickerShapes(): Shape[] {
    const { cursor } = this;
    if (!cursor) return [];
    const { field, standing: { place } } = cursor;
    return cursorShapes(field, place, PICKER.cursor.point(this.groundOf(field), place), false);
  }

  /**
   * The caret of Text where a click or a key put it. While the button is held, where letting go puts it and the way a drag
   * out of the place sets. Without a caret, a faint outline where a click would put it.
   */
  private refreshCaret(): void {
    const { sheet, pointer, state, drag, typing } = this;
    if (!sheet) return;
    const { caret } = typing;
    state.cluesOn = typing.continues && caret?.field.block !== undefined;
    const lands = drag?.kind === "press" ? drag.stroke.lands : null;
    if (drag?.kind === "press" && lands && (lands.way || caret?.target.place !== lands.place || caret.field.id !== drag.ground.field.id)) {
      const { field } = drag.ground;
      state.where = this.whereWords(field, lands.place);
      state.content = contentWords(this.document, state.drawing, field, lands.place, "text", false);
      return sheet.setOverlay(caretShapes(field, lands.place, headingOf(field.lattice, lands.way ?? firstWay(field.lattice)), null));
    }
    if (!caret) {
      const at = pointer && fromPixel(this.view, pointer);
      const ground = at && this.ground(at);
      if (!ground || this.space || drag) {
        if (!drag) [state.where, state.content] = ["", ""];
        return sheet.setOverlay([]);
      }
      const own = toField(ground.field, at);
      this.describe(ground, own);
      const place = this.tools.text.aim(ground, own, this.keys);
      return sheet.setOverlay(place === null ? [] : aimShapes(ground.field, place));
    }
    const { field, target, way, held } = caret;
    const heading = state.tool === "text" ? headingOf(field.lattice, way) : null;
    const { shapes, bar } = caretPicture(this.document, state.drawing, { field, target, held, heading, taken: this.tookText }, typing.behind, this.nextText);
    state.where = this.whereWords(field, target.place);
    state.content = contentWords(this.document, state.drawing, field, target.place, "text", false);
    // Where the caret is in words is worth announcing once keys have moved it.
    state.byKeyboard = this.caretByKeys;
    sheet.setOverlay(shapes);
    // The hidden field stands at the caret, so that an input method shows what it offers there.
    const { left, top } = this.host!.getBoundingClientRect();
    const [x, y] = toPixel(this.view, [bar.at[0], bar.at[1] - bar.height / 2]);
    const bottom = toPixel(this.view, [bar.at[0], bar.at[1] + bar.height / 2])[1];
    state.caret = { left: left + x, top: top + y, height: Math.max(8, bottom - y) };
    // The caret waits in the first cell of a new area, and the eyes are where the drag ended.
    if (state.tool === "area" && !typing.behind) state.doing = { words: ASKS, at: (this.cursor ? null : pointer) ?? [x, y] };
  }

  /** Once the typing has ended, the sheet takes the keys from the hidden field, so that the arrows and Enter reach it. */
  private typingEnded(): void {
    const { field } = this;
    if (this.typing.caret || !field || field.ownerDocument.activeElement !== field) return;
    this.caretByKeys = false;
    this.host?.focus({ preventScroll: true });
  }

  /** The caret goes where the keyboard's cursor is, or with Free to that point of the sheet. */
  private putCaret(field: Field, place: Place): void {
    const at = landsFree(this.state.text.lands, NO_KEYS) ? freePlace(toSheet(field, pointOf(field.lattice, place))) : place;
    this.typing.click(field, at, NO_KEYS);
  }

  /** Keys moved the caret: the sheet moves to show it, and where it is gets announced. */
  private keysMovedCaret(): void {
    this.caretByKeys = true;
    const { caret, behind } = this.typing;
    if (caret) this.reveal(caretBar(this.document, this.state.drawing, caret.field, caret.target, behind, this.nextText).at);
  }

  // ---- Typing ----------------------------------------------------------------------------------------------------------

  /** The hidden field that takes the keys of Text and what input methods and dead keys put together. */
  attachField(field: HTMLTextAreaElement | null): void {
    this.field = field;
  }

  /** Gives the hidden field the keyboard, unless a field of the page has it and the pointer did not ask. */
  private focusField(asked = false): void {
    const { field } = this;
    const active = window.document.activeElement;
    if (!field || active === field || active?.closest("dialog")) return;
    if (!asked && active instanceof HTMLElement && active.matches(TYPES_INTO)) return;
    field.focus({ preventScroll: true });
  }

  /** Gives the keys to the caret while a control that was clicked has them. Tells whether it got them. */
  keysToCaret(): boolean {
    this.focusField(true);
    return this.field !== null && window.document.activeElement === this.field;
  }

  /** Takes the whole text at the caret, so that the next key replaces it. */
  takeText(): void {
    this.field?.select();
    this.refreshOverlay();
  }

  /** Whether the next key replaces the whole text at the caret. */
  private get tookText(): boolean {
    const { field } = this;
    return !!field?.value && field.selectionStart === 0 && field.selectionEnd === field.value.length;
  }

  /** The hidden field holds the text that waits, and nothing while characters go one to a place. */
  private syncField(): void {
    const { field } = this;
    if (!field || this.composing) return;
    const text = this.typing.text;
    if (field.value !== text) field.value = text;
  }

  /** Something was typed into the hidden field, or an input method changed what it is composing. */
  caretInput(): void {
    const { field, typing } = this;
    if (!field) return;
    if (!typing.caret) field.value = "";
    else if (this.composing || !typing.single) {
      this.takeKeys(() => typing.show(field.value));
      // Where there is no room for a clue, its text does not wait either.
      if (typing.full) field.value = typing.text;
    } else {
      // A place keeps the character written there, so that a key pressed by mistake after it changes nothing.
      this.kept(this.takeKeys(() => typing.type(field.value)));
      field.value = "";
    }
    if (typing.caret) this.keysMovedCaret();
    this.refresh();
    this.refreshOverlay();
    this.typingEnded();
  }

  /** An input method begins or ends composing. What it ends with is typed. */
  compose(start: boolean): void {
    this.composing = start;
    if (!start) this.caretInput();
  }

  /** Pasted text with one character per place, or with several places in it, fills places. Otherwise it is text. */
  caretPaste(event: ClipboardEvent): void {
    if (this.pasteMarks(event)) return;
    const text = event.clipboardData?.getData("text/plain");
    const { typing } = this;
    if (!text || !typing.caret || !typing.spreads(text)) return;
    event.preventDefault();
    this.takeKeys(() => typing.paste(text));
    this.syncField();
    this.keysMovedCaret();
    this.refresh();
    this.refreshOverlay();
  }

  /** The keyboard went elsewhere. What was typed is written. */
  caretBlur(): void {
    if (this.composing) return;
    this.writeTyping();
    this.refreshOverlay();
  }

  /** Says that a key was ignored because the place keeps its character, and stops saying it once typing goes on. */
  private kept(ignored: boolean): void {
    if (ignored) this.say(KEPT);
    else if (this.state.message === KEPT) this.say("");
  }

  /** Lets typing take what was typed, and says when a clue found no room, or when clues that got deeper have hidden others. */
  private takeKeys<T>(take: () => T): T {
    // A look that is still being made up is kept before the words change.
    this.settleLook();
    const hidden = this.typing.caret?.field.block?.shifts ? hiddenClues(this.document) : Infinity;
    const taken = take();
    if (this.typing.full) this.say(FULL);
    else if (this.state.message === FULL) this.say("");
    this.sayHidden(hidden);
    return taken;
  }

  /** Writes the text that waits at the caret. One that is being edited goes on being edited. */
  private writeTyping(): void {
    this.typing.pause();
    this.syncField();
  }

  /** Whether the caret shows, so that keys are text and not shortcuts. While the pipette or Copy a look is out they are not. */
  get typingKeys(): boolean {
    return this.state.pipette === null && this.state.looking === null && this.typing.caret !== null;
  }

  /** A key in the hidden field. Tells whether typing used it; otherwise the field takes it. */
  caretKey(key: string, shift: boolean): boolean {
    // Esc during a drag drops it, as with every tool.
    if (this.drag) return key === "Escape" && this.escape();
    if (isArrow(key)) this.arrows.add(key);
    if (!this.typingKeys) return false;
    const { tool } = this.state;
    // With Select there is nowhere to go from a text. Its caret stays.
    if (tool === "select" && isArrow(key)) return true;
    const moved = tool !== "text" && this.labelled !== null && labelKey(this.typing, this.document, this.labelled, key, shift, this.state.drawing);
    if (!moved && !this.takeKeys(() => this.typing.key(key, shift, slantOf(this.arrows)))) return false;
    this.kept(false);
    // Once the text that Select edits is gone, or its words are done, nothing more is typed there.
    if (tool === "select" && this.labelled === null && this.typing.edited === null) this.typing.end();
    this.syncField();
    if (this.typing.caret) this.keysMovedCaret();
    this.refresh();
    this.refreshOverlay();
    this.typingEnded();
    return true;
  }

  private groundOf = (field: Field): Ground => ({ document: this.document, drawing: this.state.drawing, field, pixel: 1 / (UNIT * this.view.zoom * field.unit) });

  /** The grip of Grid under the pointer, while no drag is under way. */
  private gripUnder(): { field: Field; grip: Grip } | null {
    const { pointer, drag, state } = this;
    if (state.tool !== "grid" || !pointer || drag || this.cursor || this.space) return null;
    const at = fromPixel(this.view, pointer);
    return this.otherGrid(at) ? null : this.gripAt(at);
  }

  /** The grip of the chosen grid at a point of the sheet. */
  private gripAt(at: Point): { field: Field; grip: Grip } | null {
    const field = this.shapedGrid();
    const grip = field && gripAt(field, toField(field, at), this.groundOf(field).pixel!);
    return grip ? { field, grip } : null;
  }

  /**
   * The rim and the name of every grid with its clue blocks, and the grips of the chosen one, with the one under the pointer
   * or being pulled brighter. While a grid is moved only the rims and names show.
   */
  private gridGuides(under: { field: Field; grip: Grip } | null): Shape[] {
    const { drag, document } = this;
    const moves = drag?.kind === "draw" && drag.stroke instanceof MoveStroke;
    const chosen = this.shapedGrid();
    const at = this.pointer && !this.cursor && !drag && !this.space ? fromPixel(this.view, this.pointer) : null;
    const other = at && this.otherGrid(at);
    const tagged = moves ? chosen : other?.tag ? other.field : null;
    const pulled = drag?.kind === "draw" && (drag.stroke instanceof GripStroke || drag.stroke instanceof GapStroke || drag.stroke instanceof ClueStroke)
      ? { field: drag.ground.field, grip: drag.stroke.grip }
      : under;
    const grids = gridsOf(document);
    const pixel = (field: Field) => this.groundOf(field).pixel!;
    const rims = grids.flatMap((field) => [field, ...field.blocks].flatMap((one) => rimShapes(one, pixel(one))));
    const grips = chosen && !moves ? gripsOf(chosen) : [];
    const active = pulled && grips.find((grip) => sameGrip(grip, pulled.grip));
    return [
      ...rims,
      ...(chosen ? gripShapes(chosen, grips, pixel(chosen), active ?? null, pulled !== under) : []),
      ...grids.flatMap((field) => tagShapes(field, pixel(field), field === chosen, field === tagged)),
    ];
  }

  // ---- The keyboard --------------------------------------------------------------------------------------------------

  /** Ends the typing of the tool in use, and keeps where Text's was for when it is taken up again. */
  private leaveTyping(): void {
    if (this.state.tool === "text") this.leftOff = this.texts.leaveOff() ?? this.leftOff;
    else this.typing.end();
    this.labelled = null;
    this.syncField();
  }

  /** Goes on with the typing that was left off, where the tool is Text and nothing has changed since. */
  private resumeTyping(): void {
    const { leftOff } = this;
    if (this.state.tool !== "text" || !leftOff) return;
    this.leftOff = null;
    this.texts.resume(leftOff);
  }

  /**
   * Writes what was typed and puts the caret away while a click does something else than type. A text that is being edited
   * goes on being edited.
   */
  private layTypingAside(): void {
    this.finish();
    if (this.typing.edited !== null) this.writeTyping();
    else this.leaveTyping();
    this.typingEnded();
  }

  /** Text goes on with what was typed before such a click. */
  private goOnTyping(): void {
    this.resumeTyping();
    this.refreshOverlay();
    if (this.typingKeys) this.focusField(true);
  }

  choose(tool: ToolId): void {
    this.putPipetteAway(false);
    this.state.looking = null;
    this.finish();
    this.leaveTyping();
    this.say("");
    if (this.state.tool !== tool || tool !== "select") this.selecting.clear();
    const { cursor, tool: before } = this;
    this.state.tool = tool;
    this.state.myTool = null;
    // The cursor stays about where it is, on a place that this tool knows.
    if (cursor && before && this.tool) {
      const point = before.cursor.point(this.groundOf(cursor.field), cursor.standing.place);
      // Grid shapes the grid itself, also from one of its clue blocks, which lies in the same cells.
      const field = (tool === "grid" && this.document.fields.get(cursor.field.block?.of ?? "")) || cursor.field;
      if (tool === "grid") this.last = field;
      const place = this.tool.cursor.near(this.groundOf(field), point);
      this.cursor = place === null ? null : { field, standing: { place } };
    } else this.cursor = null;
    // The keyboard's cursor of another tool becomes the caret.
    if (tool === "text" && this.cursor) {
      this.putCaret(this.cursor.field, this.cursor.standing.place);
      this.cursor = null;
      this.leftOff = null;
    } else this.resumeTyping();
    this.refreshOverlay();
    if (this.typingKeys) this.focusField();
    else this.typingEnded();
  }

  /**
   * Takes up a ready-made tool: its rail tool, with every setting as the ready-made tool has it. From one text tool to
   * another the caret stays where it is, so that a clue in another colour can follow the one just typed.
   */
  use(ready: ReadyMade): void {
    if (ready.tool === "text" && this.state.tool === "text" && this.typing.caret) {
      this.finish();
      this.typing.write();
      this.syncField();
    } else this.choose(ready.tool);
    this.setAll(ready);
    this.state.myTool = this.state.toolset === MY_TOOLS ? ready.name : null;
    this.say(ready.name);
    this.refreshOverlay();
  }

  /** Gives a rail tool these settings and no others. The tools hold on to them, so they change in place. */
  private setAll(using: Using): void {
    const settings = this.state[using.tool] as unknown as Record<string, unknown>;
    for (const key of Object.keys(settings)) delete settings[key];
    Object.assign(settings, JSON.parse(JSON.stringify(using.settings)));
  }

  /** Takes up the ready-made tool at a place in the list of the toolset, from 0. */
  pick(index: number): void {
    const toolset = this.toolsets.find(({ name }) => name === this.state.toolset);
    const ready = toolset?.tools[index];
    if (ready) this.use(ready);
  }

  private get toolsets(): readonly Toolset[] {
    return toolsets(this.state.pictureColours as Ink[], this.state.myTools as ReadyMade[]);
  }
  /** The one that the column lists comes first, as marks go by its names where several have a tool that draws them. */
  private get toolsetsByUse(): readonly Toolset[] {
    const { toolset } = this.state;
    return this.toolsets.toSorted((a, b) => Number(b.name === toolset) - Number(a.name === toolset));
  }

  /** Lists the tools of another toolset in the column. */
  showToolset(name: string): void {
    this.state.toolset = name;
    this.refreshOverlay();
  }

  // ---- My tools ------------------------------------------------------------------------------------------------------

  /** Shows the tools that the browser keeps now, also those that another window has just kept. */
  readMyTools(): void {
    this.state.myTools = this.shelf.read();
    this.state.myTool = this.state.myTools.some(({ name }) => name === this.state.myTool) ? this.state.myTool : null;
    this.refreshOverlay();
  }

  /** A name for the tool in use to begin with, which no other tool of My tools has. */
  nameForTool(): string {
    const { tool } = this.state;
    if (!draws(tool)) return "";
    const using = { tool, settings: this.state[tool] } as Using;
    const ready = this.toolsetsByUse.flatMap(({ tools }) => tools).find((one) => one.tool === tool && sameSettings(one.settings, using.settings));
    return freeName(this.state.myTools as ReadyMade[], tidy(ready?.name ?? toolWords(using)));
  }

  /** Keeps the tool in use with its settings as a tool of My tools. One that has this name gives its place to it. */
  keepTool(name: string): void {
    const { tool } = this.state;
    if (!draws(tool) || !tidy(name)) return;
    const ready = { name: tidy(name), tool, settings: JSON.parse(JSON.stringify(this.state[tool])) } as ReadyMade;
    this.changeMyTools((tools) => withTool(tools, ready), ready.name, `Saved “${ready.name}” in ${MY_TOOLS}`);
    this.state.toolset = MY_TOOLS;
  }

  /** Gives the tool of My tools that is in use another name. */
  renameTool(to: string): void {
    const [from, name] = [this.state.myTool, tidy(to)];
    if (!from || !name || from === name) return;
    this.changeMyTools((tools) => {
      const ready = tools.find((one) => one.name === from);
      return ready ? withTool(tools, { ...ready, name }, from) : [...tools];
    }, name, `“${from}” is “${name}” now`);
  }

  /** Takes the tool that is in use out of My tools. Its settings stay in the hand. */
  removeTool(): void {
    const { myTool } = this.state;
    this.changeMyTools((tools) => tools.filter(({ name }) => name !== myTool), null, `Took “${myTool}” out of ${MY_TOOLS}`);
  }

  private changeMyTools(next: (tools: readonly ReadyMade[]) => ReadyMade[], inHand: string | null, words: string): void {
    const kept = this.shelf.change(next);
    this.state.myTool = inHand;
    this.readMyTools();
    this.say(kept ? words : `${words}, but only until the page closes: this browser keeps nothing for it`);
  }

  // ---- The pipette ---------------------------------------------------------------------------------------------------

  /**
   * Picks up the pipette for a colour line, or puts it away when that line has it. The next click on the sheet takes the
   * colour on top there for the line and draws nothing. What was typed is written first.
   */
  pipette(line: string, take: (ink: Ink) => void): void {
    if (this.state.pipette?.line === line) return this.putPipetteAway();
    this.state.looking = null;
    // A text that is being edited takes the colour itself.
    this.layTypingAside();
    this.taking = take;
    this.state.pipette = { line, ink: null, at: null };
    this.say("Click a colour on the sheet. Esc puts the pipette away");
    if (this.pointer) this.aimPipette(this.pointer);
    this.refreshOverlay();
  }

  /** Text then goes on with what was typed before, unless another tool is taken up. */
  private putPipetteAway(resumes = true): void {
    if (!this.state.pipette) return;
    this.taking = null;
    this.state.pipette = null;
    if (resumes) this.goOnTyping();
    else this.refreshOverlay();
  }

  /** What the pipette would take at a point of the sheet: what lies on top, or the sheet itself. */
  private aimPipette(pixel: Point): void {
    const { state: { pipette }, sheet, host } = this;
    if (!pipette || !sheet || !host) return;
    const { left, top } = host.getBoundingClientRect();
    pipette.ink = sheet.colourAt([left + pixel[0], top + pixel[1]]) ?? SHEET;
    pipette.at = pixel;
  }

  private takeColour(pixel: Point): void {
    this.aimPipette(pixel);
    const { taking } = this;
    const ink = this.state.pipette?.ink;
    this.putPipetteAway();
    if (!ink || !taking) return;
    taking(ink);
    // The click that took it was on the sheet, not in the panel.
    this.settleLook();
    const name = paintWords(ink);
    this.say(name === ink ? `Took ${ink}` : `Took ${name}, ${ink}`);
  }

  // ---- Copy a look ---------------------------------------------------------------------------------------------------

  /**
   * Picks up Copy a look: while I is held, or after its button until the next click, which takes the look of the mark on
   * top and draws nothing. The button puts it away as well. What was typed is written first.
   */
  copyLook(held = false): void {
    if (this.state.looking) return held ? undefined : this.putLookAway();
    if (this.drag) return;
    this.putPipetteAway(false);
    this.layTypingAside();
    this.state.looking = { held, words: "", at: null };
    this.say("Click a mark to copy its look");
    this.refreshOverlay();
  }

  private putLookAway(): void {
    if (!this.state.looking) return;
    this.state.looking = null;
    // Its cursor can stand on places that the tool does not know.
    if (this.tool !== PICKER) this.cursor = null;
    this.say("");
    this.goOnTyping();
  }

  /** How many of the marks that are selected take the look of another one: those of its kind, unless it is one of them. */
  private takers({ drawing, key }: { drawing: Drawing; key: Key }): number {
    const { keys, kinds } = this.selecting;
    return drawing === this.state.drawing && keys.includes(key) ? 0 : kinds.get(kindOf(key)) ?? 0;
  }

  /** Gives the look of the mark on top to what is selected, or else to the tool that draws such marks, which is taken up. */
  private takeLook(at: Point): void {
    const { document, state } = this;
    const found = topAt(document, this.shownDrawings, at, this.reach);
    if (!found) return this.say("There is no mark there");
    const top = found.key;
    const mark = this.mark(top, found.drawing)!;
    const [words, kind, likes] = [markWords(top, mark), kindOf(top), this.takers(found)];
    const { looking } = state;
    if (likes) {
      this.restyle(lookOf(document.fields, top, mark), kind);
      this.settingsFrom = null;
      this.settleLook();
      if (!looking?.held) this.putLookAway();
      this.say(`${counted(likes, kind)} ${likes === 1 ? "looks" : "look"} like ${words}`);
      return this.refreshOverlay();
    }
    const using = likeIt(document.fields, top, mark, state as unknown as Settings);
    this.choose(using.tool);
    this.setAll(using);
    if (looking?.held) state.looking = looking;
    this.say(`The next ${kind} looks like ${words}`);
    this.refreshOverlay();
  }

  /** Changes settings of the tool in use, for its next mark. */
  setLook(look: Partial<Settings[DrawingToolId]>): void {
    const { tool } = this.state;
    if (!draws(tool)) return;
    change(this.state[tool], look);
    this.refreshOverlay();
  }

  /**
   * R turns two colours to the next split of the cell under the pointer, clockwise, and Shift turns them back. Fill's
   * paint turns, and Text's backing. While the caret takes the keys it is Alt and R, and the cell is that of the caret.
   */
  turnSplit(back: boolean): void {
    if (this.state.selected) return this.turnSelected(back);
    const at = this.pointer && fromPixel(this.view, this.pointer);
    const [main] = this.document.fields.list;
    const caret = this.state.tool === "text" ? this.texts.caret : null;
    const ground = caret ? this.groundOf(caret.field) : (at && this.ground(at)) ?? (main ? this.groundOf(main) : null);
    const aimed = (tool: PointerTool) => (caret ? caret.target.place : ground && at ? tool.aim(ground, toField(ground.field, at), this.keys) : null);
    const settings = this.state.tool === "text" ? this.state.text : this.state.fill;
    const paint = this.state.tool === "text" ? this.state.text.backingPaint : this.state.fill.paint;
    if (typeof paint !== "object" || !("split" in paint)) return this.say("R turns a paint of two colours");
    if (this.state.tool === "text") {
      const place = aimed(this.tools.text);
      settings.facing = ground ? turnedBacking(this.state.text, ground.field.lattice, place, back) : FACING;
      this.texts.restyle();
    } else {
      const place = aimed(this.tools.fill);
      const cell = place ?? (ground && [...ground.field.cells][0]);
      settings.facing = turnedOn(this.state.fill, ground && cell ? this.tools.fill.outline(ground, cell) : SQUARE, back);
    }
    this.say(`The first colour faces ${facingWords(settings.facing ?? FACING)}`);
    this.refreshOverlay();
  }

  /** Carries out what the Grid panel asks for on the grid that Grid shapes. A clue block that this adds is the one the panel sets. */
  editGrid(edit: GridEdit): void {
    this.settle();
    const field = this.shapedGrid();
    if (!field) return;
    const [before, hidden] = [new Set(field.blocks.map(({ id }) => id)), hiddenClues(this.document)];
    const said = edit(this.document, field);
    const added = this.shapedGrid()?.blocks.find(({ id }) => !before.has(id));
    if (added) this.chooseClues(added.id);
    if (!this.sayHidden(hidden) && said) this.say(said);
    this.refreshOverlay();
  }

  /** Shows a change to the grid that Grid shapes while it is made up, in place of what it was a moment ago. */
  mixGrid(mix: GridMix): void {
    if (!this.mixing) {
      this.settle();
      this.mixing = this.document.begin(null);
    }
    this.mixing.rewind(0);
    const field = this.shapedGrid();
    if (field) mix(this.document, field, this.mixing);
  }

  /** Keeps what a colour line has mixed as one change. */
  settleMix(): void {
    const { mixing } = this;
    this.mixing = null;
    mixing?.commit();
  }

  /** The clue block that the Grid panel sets. */
  chooseClues(id: string): void {
    this.state.clues = id;
  }

  /** Says when a change to a grid has hidden clues, and how many there are now. */
  private sayHidden(before: number): boolean {
    const now = hiddenClues(this.document);
    if (now <= before) return false;
    this.say(now === 1 ? "1 clue hidden. It comes back when its line has room again" : `${now} clues hidden. They come back when their lines have room again`);
    return true;
  }

  // ---- The selection -------------------------------------------------------------------------------------------------

  /** Takes one of the marks that the panel lists, or adds it to what is selected or takes it out. */
  take(key: Key, more: boolean): void {
    if (more) this.selecting.toggle(key);
    else this.selecting.take([key]);
    this.refreshOverlay();
  }

  /** Keeps only the marks of one kind selected. */
  takeOnly(kind: MarkKind): void {
    this.selecting.only(kind);
    this.refreshOverlay();
  }

  takeAll(): void {
    this.finish();
    this.selecting.all();
    const { length } = this.selecting.keys;
    this.say(length ? `${counted(length, "mark")} selected` : "There is nothing to select");
    this.refreshOverlay();
  }

  takeSameLook(): void {
    this.finish();
    this.selecting.sameLook();
    this.say(`${counted(this.selecting.keys.length, "mark")} selected`);
    this.refreshOverlay();
  }

  /** Selects some marks of End that the list of what it adds counts. */
  takeAdded(keys: readonly Key[]): void {
    this.finish();
    this.choose("select");
    this.selecting.take(keys);
    this.say(`${counted(keys.length, "mark")} selected`);
    this.revealMarks(keys);
    this.refreshOverlay();
  }

  /** Takes what is selected to the other drawing, which shows from then on. */
  moveToOther(): void {
    const { length } = this.selecting.keys;
    if (this.state.tool !== "select" || this.drag || !length) return;
    this.finish();
    const to = this.state.drawing === "start" ? "end" : "start";
    this.selecting.moveTo(this.picks[to]);
    const { keys } = this.picks[to];
    this.setDrawing(to);
    const left = length - keys.length;
    this.say(`${counted(keys.length, "mark")} moved to ${to === "end" ? "End" : "Start"}${left ? `. ${left} left out, as Start has the same` : ""}`);
  }

  /** Deletes what is selected. */
  deleteSelected(): void {
    const { length } = this.selecting.keys;
    if (this.state.tool !== "select" || this.drag || !length) return;
    this.finish();
    this.typing.end();
    this.syncField();
    this.selecting.remove();
    this.say(`${counted(length, "mark")} deleted`);
    this.refreshOverlay();
  }

  /** Ctrl+C and Ctrl+X put what is selected on the clipboard as a design of its own, from which it can be pasted in any window. */
  copySelected(event: ClipboardEvent, cuts: boolean): void {
    const { keys } = this.selecting;
    if (this.drag || !keys.length) return;
    this.finish();
    event.preventDefault();
    event.clipboardData?.setData("text/plain", copyOf(this.document, this.state.drawing, keys));
    if (cuts) this.deleteSelected();
    this.say(`${counted(keys.length, "mark")} ${cuts ? "cut" : "copied"}`);
  }

  /** Ctrl+V with any tool. Words are for the caret, and nothing else has a use for them. */
  pasteCopied(event: ClipboardEvent): void {
    if (this.drag) return;
    if (this.pasteMarks(event)) return;
    if (this.state.tool === "select" && !this.typingKeys) this.say("There are no marks on the clipboard");
  }

  /**
   * Puts copied marks down where the pointer or the cursor is, or else beside where they came from, and takes up Select
   * with them selected. Tells whether the clipboard holds any.
   */
  private pasteMarks(event: ClipboardEvent): boolean {
    const copy = readCopy(event.clipboardData?.getData("text/plain") ?? "");
    if (!copy) return false;
    event.preventDefault();
    const { cursor, pointer } = this;
    const at = cursor ? toSheet(cursor.field, (this.tool ?? PICKER).cursor.point(this.groundOf(cursor.field), cursor.standing.place)) : pointer && fromPixel(this.view, pointer);
    if (this.state.tool === "select") this.finish();
    else this.choose("select");
    const { fields } = this.document;
    const { marks, left } = fitted(copy, fields, at && fields.at(at));
    const changed = this.selecting.paste(marks, at, this.reach);
    const out = left ? `. ${left} left out, as there ${left === 1 ? "is no place for it" : "are no places for them"} here` : "";
    if (!marks.length) this.say("There is no grid here that these marks fit on");
    else this.say((changed ? `${counted(marks.length, "mark")} pasted` : "The same marks are here already") + out);
    this.refreshOverlay();
    return true;
  }

  /** Ctrl+D puts a copy of what is selected beside it. Again and again, it makes a row. */
  duplicate(): void {
    const { length } = this.selecting.keys;
    if (this.state.tool !== "select" || this.drag || !length) return;
    this.finish();
    const done = this.selecting.duplicate();
    this.say(done ? `${counted(length, "mark")} copied beside` : "There is no room beside");
    const { where } = this.selecting;
    if (done && where) this.reveal(where);
    this.refreshOverlay();
  }

  /** Brings what is selected in front of the next thing that lies over it, or sends it behind the next one under it. */
  arrange(way: Way): void {
    const { length } = this.selecting.keys;
    if (this.state.tool !== "select" || this.drag || !length) return;
    this.finish();
    const done = this.selecting.arrange(way);
    this.say(done ? "" : `Nothing lies ${way > 0 ? "over" : "under"} ${length === 1 ? "it" : "them"}`);
    this.refreshOverlay();
  }

  /** Puts the texts and symbols on the places of what is selected side by side, or over each other. */
  share(how: "beside" | "over"): void {
    this.finish();
    this.selecting.share(how);
    this.refreshOverlay();
  }

  /** Switches kinds of marks on or off for the Eraser. */
  setErases(erases: Partial<Erases>): void {
    Object.assign(this.state.eraser, erases);
    this.refreshOverlay();
  }

  /** Lets go of the Eraser, and says which mark a click has taken. */
  private releaseEraser(press: ErasePress): void {
    const [top] = press.drags ? [] : press.under;
    const words = top === undefined ? null : markWords(top, this.mark(top)!);
    press.release();
    if (press.drags) return;
    if (words !== null) return this.say(`${words} erased`);
    const at = this.pointed;
    if (!at || !this.sayLocked(at)) this.say("There is nothing to erase there");
  }

  /** Gives what is selected other settings. They show at once, and are one change once the hand lets go. */
  restyle(look: Partial<Settings[DrawingToolId]>, only?: MarkKind): void {
    this.writeTyping();
    const left = this.selecting.restyle(look, only);
    const { selected } = this.state;
    if (selected?.using) change(selected.using.settings, look);
    this.settingsFrom = this.selecting.keys;
    if (left) this.say(`${counted(left, "clue")} without a number left as ${left === 1 ? "it was" : "they were"}, as nothing else shows ${left === 1 ? "it" : "them"}`);
    this.refreshOverlay();
  }

  /** Keeps the look that was made up for what is selected as one change. */
  settleLook(): void {
    this.settleTurning();
    if (!this.selecting.changing) return;
    this.selecting.settle();
    this.refresh();
    this.refreshOverlay();
  }

  // ---- Change it everywhere ------------------------------------------------------------------------------------------

  /** How many marks and papers have a colour. */
  usesOf(ink: Ink): Uses {
    return usesOf(this.document, ink);
  }

  /**
   * Shows the whole design with another colour in the place of one, and gives it to the tools that have it. Until it is
   * settled it is always the first colour that changes, so one of the design that is only passed on the way stays.
   */
  changeEverywhere(from: Ink, to: Ink): void {
    const { state, document, selecting } = this;
    if (!this.turning) {
      this.settle();
      const using = [...DRAWING.map((tool) => state[tool]), ...(state.selected?.using ? [state.selected.using.settings] : [])] as Settings[DrawingToolId][];
      const had = using.filter((settings) => inksOfLook(settings).includes(from)).map((settings) => ({ settings, look: JSON.parse(JSON.stringify(settings)) as object }));
      this.turning = { draft: document.begin(null), from, to, before: selecting.keys, had };
      followLooks(document, this.turning.draft);
    }
    const { turning } = this;
    turning.to = to;
    turning.draft.rewind(0);
    const uses = recolour(document, turning.draft, turning.from, to);
    for (const { settings, look } of turning.had) change(settings, recoloured(look, turning.from, to));
    selecting.hold([...new Set(turning.before.flatMap((key) => keyNow(document, state.drawing, key) ?? []))]);
    this.settingsFrom = selecting.keys;
    this.say(`Changed in ${usesWords(uses)}`);
    this.refreshOverlay();
  }

  /** Keeps the colour that the design has now as one change. */
  private settleTurning(): void {
    const { turning, document, state } = this;
    if (!turning) return;
    this.turning = null;
    const { draft, from, to, before, had } = turning;
    const { revision } = document;
    document.turnColour(from, to);
    state.pictureColours = inPlace(state.pictureColours, from, to);
    this.selecting.keep(draft, before);
    if (document.revision !== revision) {
      const tools = DRAWING.flatMap((tool) => {
        const look = had.find(({ settings }) => settings === state[tool])?.look;
        if (!look) return [];
        const after = recoloured(look, from, to);
        // A backing that was white without saying so is that again.
        return [{ tool, before: Object.fromEntries(Object.keys(after).map((name) => [name, look[name as keyof typeof look]])), after }];
      });
      this.turns.set(document.lastStep!, { from, to, tools });
    }
    this.refreshOverlay();
  }

  /**
   * After such a step was undone or done again, its colours change in the lists as well, and in the tools that still have
   * those it left them with.
   */
  private turnBack({ from, to, tools }: Turned, way: "before" | "after"): void {
    const { state, document } = this;
    const back = way === "before";
    const [old, next] = back ? [to, from] : [from, to];
    document.turnColour(old, next);
    state.pictureColours = inPlace(state.pictureColours, old, next);
    for (const { tool, before, after } of tools) {
      const settings = state[tool];
      if (Object.entries(back ? after : before).every(([name, value]) => same(settings[name as keyof typeof settings], value))) change(settings, back ? before : after);
    }
    state.colours = [...document.colours];
  }

  /** R turns the symbols that are selected, and the paints of two colours. */
  turnSelected(back: boolean): void {
    this.writeTyping();
    this.settingsFrom = null;
    if (!this.selecting.turn(back)) this.say("R turns symbols, and paints of two colours");
    this.refreshOverlay();
  }

  /** An arrow key moves what is selected, and the cursor goes along with it. */
  private nudgeSelected(arrow: Arrow, shift: boolean): void {
    const { selecting, cursor } = this;
    if (!selecting.nudge(wayOf(arrow), shift)) return this.say("There is no room that way");
    this.say("");
    const at = selecting.where;
    if (!at) return;
    const place = cursor && PICKER.cursor.near(this.groundOf(cursor.field), toField(cursor.field, at));
    if (place) this.cursor = { field: cursor.field, standing: { place } };
    this.reveal(at);
  }

  /**
   * R turns the next symbol one step: to the next corner or middle of a side of the cell under the pointer, and round on
   * a side. Shift turns it back. While aiming, the turn is added to the way the pointer aims.
   */
  turnSymbol(back: boolean): void {
    const at = this.pointer && fromPixel(this.view, this.pointer);
    const [main] = this.document.fields.list;
    const ground = (at && this.ground(at)) ?? (main ? this.groundOf(main) : null);
    if (!ground) return;
    const place = at ? this.tools.symbol.aim(ground, toField(ground.field, at), this.keys) : null;
    const step = this.tools.symbol.step(ground, place);
    const turn = this.state.symbol.turn + (back ? -step : step);
    this.state.symbol.turn = ((((turn + 180) % 360) + 360) % 360) - 180;
    this.say(`Turned to ${this.state.symbol.turn}°`);
    this.refreshOverlay();
  }

  holdSpace(held: boolean): void {
    if (this.space === held) return;
    this.space = held;
    this.state.panning = held || this.drag?.kind === "pan";
    this.refreshOverlay();
  }

  /** Ends a stroke of the keyboard, or a look or a colour that is being made up, and keeps it. */
  private finish(): void {
    this.settleTurning();
    this.settleMix();
    this.selecting.settle();
    const { typed } = this;
    this.typed = null;
    if (!typed) return;
    typed.draft.commit();
    this.caretByKeys = true;
    this.labelArea();
  }

  /** With Label on, the caret waits in the corner of the first cell of the area that Area has just begun, for its total. */
  private labelArea(): void {
    const { state, tools } = this;
    const key = tools.area.begun;
    if (state.tool !== "area" || !state.area.label || key === null) return;
    const area = this.mark(key) as AreaMark | undefined;
    const field = area && this.document.fields.of(area.cells[0]!);
    const place = field && labelPlace(field.lattice, area);
    if (!field || !place) return;
    this.labels = new Typing(this.document, labelSettings(state.area), state.drawing);
    this.labels.start(field, place);
    this.labelled = key;
    this.syncField();
    this.focusField(true);
  }

  /**
   * Keeps every stroke in the making, of the keyboard and of the pointer, before the design is saved, left or changed
   * in another way. A drag that is cut short this way draws nothing more until the button is let go.
   */
  private settle(): void {
    const { typed, drag } = this;
    this.finish();
    this.writeTyping();
    if (drag?.kind === "draw") {
      this.drag = { kind: "done", pointer: drag.pointer };
      drag.draft.commit();
    }
    if (drag?.kind === "select") {
      this.drag = { kind: "done", pointer: drag.pointer };
      if (drag.press.moves) drag.press.release();
    }
    if (drag?.kind === "erase") {
      this.drag = { kind: "done", pointer: drag.pointer };
      if (drag.press.drags) drag.press.release();
      else drag.press.drop();
    }
    if (typed || (drag && changes(drag))) this.refreshOverlay();
  }

  /** Drops the stroke in the making. Tells whether there was one, or a cursor or the pipette to put away. */
  escape(): boolean {
    if (this.state.pipette) {
      this.putPipetteAway();
      this.say("Pipette put away");
      return true;
    }
    if (this.state.looking) {
      this.putLookAway();
      return true;
    }
    if (this.drag?.kind === "draw") {
      this.drag.draft.drop();
      this.drag = { kind: "done", pointer: this.drag.pointer };
      this.say("Stroke dropped");
    } else if (this.drag?.kind === "press") {
      // Letting go puts no caret down.
      this.drag = { kind: "done", pointer: this.drag.pointer };
      this.say("Drag dropped");
    } else if (this.drag?.kind === "select" || this.drag?.kind === "erase") {
      this.drag.press.drop();
      this.drag = { kind: "done", pointer: this.drag.pointer };
      this.say("Drag dropped");
    } else if (this.typed) {
      this.typed.draft.drop();
      this.typed = null;
      this.say("Stroke dropped");
    } else if (this.selecting.keys.length || this.selecting.where) {
      this.finish();
      this.selecting.clear();
      this.say("");
    } else if (this.cursor) this.cursor = null;
    else return false;
    this.refreshOverlay();
    return true;
  }

  /** Arrow keys and Enter while the sheet has the keyboard. Tells whether the key was used. */
  sheetKey(key: string, shift: boolean): boolean {
    if (this.drag) return false;
    // Enter takes the colour at the keyboard's cursor, or at the pointer. Text's arrows would put a caret down.
    if (this.state.pipette && key === "Enter") {
      const { cursor, tool } = this;
      const pixel = cursor && tool
        ? toPixel(this.view, toSheet(cursor.field, tool.cursor.point(this.groundOf(cursor.field), cursor.standing.place)))
        : this.pointer;
      if (pixel) this.takeColour(pixel);
      return pixel !== null;
    }
    if (this.state.pipette && this.state.tool === "text") return false;
    // Copy a look has the cursor of Select with every tool. It finds marks, and moves none.
    if (this.state.looking) {
      if (isArrow(key)) {
        this.arrows.add(key);
        this.moveCursor(PICKER, key, shift);
        return true;
      }
      const at = key === "Enter" ? this.pointed : null;
      if (at) this.takeLook(at);
      return at !== null;
    }
    // With Text the caret is the cursor. The arrows and Enter put it down where the pointer or the grid is.
    if (this.state.tool === "text") {
      if (!isArrow(key) && key !== "Enter") return false;
      const first = this.firstCursor(this.tools.text);
      if (!this.typing.caret && first) this.putCaret(first.field, first.standing.place);
      this.focusField(true);
      this.caretByKeys = true;
      this.refreshOverlay();
      return true;
    }
    if (isArrow(key)) {
      this.arrows.add(key);
      if (this.state.tool === "select" && this.selecting.keys.length) {
        this.nudgeSelected(key, shift);
        this.refreshOverlay();
      } else if (this.tool) this.moveCursor(this.tool, key, shift);
      else this.nudge(key);
      return true;
    }
    if (key !== "Enter" || !this.tool) return false;
    if (this.state.tool === "select") return this.takeAtCursor(shift);
    if (this.state.tool === "eraser") return this.eraseAtCursor();
    if (this.typed) this.finish();
    else {
      this.cursor ??= this.firstCursor(this.tool);
      if (!this.cursor) return false;
      const { field, standing } = this.cursor;
      const ground = this.groundOf(field);
      // A stroke by the keyboard walks the plain stops, as a drag does, unless it starts on a finer one. Shift and an
      // arrow make it finer from there on, as Shift does during a drag.
      const point = this.tool.cursor.point(ground, standing.place);
      if (this.pressClues(ground, point)) return true;
      this.last = field;
      const plain = this.tool.cursor.near(ground, point);
      const keys = { ...NO_KEYS, shift: this.tool.traces && plain !== null && readPlace(plain)?.kind !== readPlace(standing.place)?.kind };
      const draft = this.begin();
      this.typed = { draft, stroke: this.tool.start(ground, draft, point, keys) };
      if (this.tool.traces) this.typed.stroke.go(standing.place);
    }
    this.refreshOverlay();
    return true;
  }

  /** Enter takes the top mark where the keyboard's cursor is, and again the one below it. Shift adds one, or takes it out. */
  private takeAtCursor(shift: boolean): boolean {
    this.cursor ??= this.firstCursor(PICKER);
    if (!this.cursor) return false;
    const { field, standing: { place } } = this.cursor;
    const at = toSheet(field, PICKER.cursor.point(this.groundOf(field), place));
    const { selecting } = this;
    const below = !shift && selecting.keys.length === 1 && selecting.at(at, this.reach).here.includes(selecting.keys[0]!);
    selecting.click(at, this.reach, { shift, alt: below });
    this.refreshOverlay();
    return true;
  }

  /** Enter erases the top mark where the keyboard's cursor is, and again the one below it. */
  private eraseAtCursor(): boolean {
    this.cursor ??= this.firstCursor(PICKER);
    const at = this.cursor && this.pointed;
    if (!at) return false;
    this.releaseEraser(this.erasing.press(at, this.reach));
    this.refresh();
    this.refreshOverlay();
    return true;
  }

  releaseKey(key: string): void {
    if (isArrow(key)) this.arrows.delete(key);
    if (key.toLowerCase() === "i" && this.state.looking?.held) this.putLookAway();
  }

  private moveCursor(tool: PointerTool, arrow: Arrow, shift: boolean): void {
    if (!this.cursor) {
      this.cursor = this.firstCursor(tool);
      return this.refreshOverlay();
    }
    const { field, standing } = this.cursor;
    const ground = this.groundOf(field);
    const go = (to: Standing) => {
      this.cursor = { field, standing: to };
      const point = tool.cursor.point(ground, to.place);
      if (tool.traces) this.typed?.stroke.go(to.place, shift);
      else this.typed?.stroke.move(point, shift);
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
  private firstCursor(tool: PointerTool): { field: Field; standing: Standing } | null {
    const at = this.pointer && fromPixel(this.view, this.pointer);
    const field = (at && this.ground(at)?.field) ?? this.shapedGrid();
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

  /** Scrolls the sheet to the first of some marks when none of them shows. */
  private revealMarks(keys: readonly Key[]): void {
    const { width, height } = this.window;
    const points = keys.flatMap((key) => markOutline(this.document.fields, key, this.mark(key)));
    const shows = (point: Point) => {
      const [x, y] = toPixel(this.view, point);
      return x >= 0 && y >= 0 && x <= width && y <= height;
    };
    if (points.length && !points.some(shows)) this.reveal(points[0]!);
  }

  private nudge(arrow: Arrow): void {
    const [x, y] = { ArrowLeft: [1, 0], ArrowRight: [-1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1] }[arrow] as [number, number];
    this.setView({ ...this.view, x: this.view.x + x * 56, y: this.view.y + y * 56 });
  }
}
