/**
 * The tool that takes marks to look at, restyle, move, copy and delete them. A click takes the mark on top, Alt-click the
 * one below, and a drag moves what it starts on, or with Ctrl a copy of it, or draws a box. What is selected stays so while
 * other things change, and an undo selects again what the step it takes back had changed.
 */
import { asCopies } from "../document/copying";
import { kindOf, type Key, type Mark, type MarkKind, type TextMark } from "../document/design";
import type { DesignDocument, Draft, Drawing } from "../document/document";
import { allFree, beside, firstCell, middleOf, movedTo, nudged, placesOf, slid, stepsFrom } from "../document/moving";
import { placedOf, putDown, restyled, takeAway, type Placed } from "../document/placed";
import { same } from "../document/same";
import { allOn, sharedAs, sharing, type SharedMark } from "../document/together";
import { compareKeys } from "../document/writeFile";
import { toSheet } from "../geometry/fields";
import { readPlace, type Cell, type Place, type Point } from "../geometry/names";
import { add, centreOf, pointOf, scale, subtract } from "../geometry/shape";
import { followLooks } from "../meaning/follow";
import { bodiesOf, boxAround } from "../sheet/bodies";
import { marksAt, marksIn, type Hits } from "../sheet/hits";
import { borderLines } from "../sheet/borderShapes";
import { onSheet, placeOfMark } from "../sheet/markShapes";
import { sceneOf } from "../sheet/scene";
import { pastNext, type Way } from "../sheet/stacking";
import { labelPlaces, labelSettings, type AreaSettings } from "./area";
import { lineTool } from "./line";
import { settingsOf, turned, withSettings, wouldHide } from "./settingsOf";
import type { TextSettings } from "./text";
import type { DrawingToolId, Settings, Using } from "./toolbox";
import type { PointerTool } from "./tool";
import { Typing } from "./typing";

/** What the words of a text are edited with. Its look is its own. */
const WORDS: TextSettings = { ink: "auto", size: 0.6, weight: 400, face: "sans", lands: "auto", turn: 0, single: false, continues: false };

/** How far an arrow key moves marks that stand off the grid, on the sheet, and how far with Shift. */
const NUDGE = { fine: 0.1, whole: 1 };
/** How far from marks off the grid a copy of them lies, on the sheet. */
const APART = 0.2;

/** Where the keyboard's cursor goes with Select: from cell to cell, and with Shift to the corners and the sides, as that of Line does. */
export const PICKER: PointerTool = lineTool({ ink: "auto", width: 0.1, dash: "solid", ends: ["none", "none"], through: "auto" });

/** What was held when the button went down. */
export interface Held { shift: boolean; alt: boolean }

/** A new look in the making for what is selected. Every change is made to the marks as they were at first. */
interface Change { draft: Draft; before: readonly Key[]; marks: readonly Placed[]; patch: Partial<Settings[DrawingToolId]> }

export class Selecting {
  private own: readonly Key[] = [];
  /** Where the last click was, which the list of what is there follows. */
  private spot: { at: Point; reach: number } | null = null;
  private change: Change | null = null;
  /** What was selected before and after each step that Select made. */
  private readonly steps = new WeakMap<object, { before: readonly Key[]; after: readonly Key[] }>();

  constructor(private readonly document: DesignDocument, private readonly drawing: Drawing = "start") {}

  /** What is selected, in the order in which it was taken. */
  get keys(): readonly Key[] {
    return this.own;
  }

  /** Where the last click was, on the sheet. It goes along with what is moved. */
  get where(): Point | null {
    return this.spot?.at ?? null;
  }

  /** Whether a new look shows that `settle` has not kept yet. */
  get changing(): boolean {
    return this.change !== null;
  }

  /** The kinds among what is selected, and how many there are of each. */
  get kinds(): Map<MarkKind, number> {
    const kinds = new Map<MarkKind, number>();
    for (const key of this.own) kinds.set(kindOf(key), (kinds.get(kindOf(key)) ?? 0) + 1);
    return kinds;
  }

  /** The marks at a point of the sheet, the top one first. */
  at(at: Point, reach: number): Hits {
    return marksAt(this.document, sceneOf(this.document, [this.drawing]), this.drawing, at, reach);
  }

  /** What there is now where the last click was. */
  get here(): Hits | null {
    return this.spot && this.at(this.spot.at, this.spot.reach);
  }

  /** Selects some marks and nothing else. */
  take(keys: readonly Key[]): void {
    this.settle();
    const { fields } = this.document;
    this.own = [...new Set(keys)].filter((key) => {
      const mark = this.document.get(this.drawing, key);
      // Clues whose line has gone still belong to the document but have no position to copy or move from.
      return mark && placesOf({ key, mark }).every((place) => {
        const field = fields.of(place);
        return !field?.clues || onSheet(field, place);
      });
    });
  }

  /** Selects nothing, and looks nowhere. */
  clear(): void {
    this.take([]);
    this.spot = null;
  }

  /** Adds a mark to what is selected, or takes it out. */
  toggle(key: Key): void {
    this.take(this.own.includes(key) ? this.own.filter((other) => other !== key) : [...this.own, key]);
  }

  /** A click, which takes the top mark, with Alt the one below the one that is selected there, and with Shift one more. */
  click(at: Point, reach: number, { shift, alt }: Held): void {
    const hits = this.at(at, reach);
    this.spot = { at, reach };
    const key = alt ? this.below(hits) : hits.under[0];
    if (key === undefined) {
      if (!shift) this.take([]);
    } else if (shift) this.toggle(key);
    else this.take([key]);
  }

  /** The mark below the selected one in the list of a place, and after the last one the first again. */
  private below({ under, here }: Hits): Key | undefined {
    const at = this.own.length === 1 ? here.indexOf(this.own[0]!) : -1;
    return at < 0 ? under[1] ?? under[0] ?? here[0] : here[(at + 1) % here.length];
  }

  /** A press, before it is known whether it is a click or a drag. */
  press(at: Point, reach: number, held: Held): SelectPress {
    this.settle();
    return new SelectPress(this, this.document, this.drawing, at, reach, held);
  }

  /**
   * Whether a drag moves what lies at a point, and does not draw a box: where something is selected, or where the top mark
   * covers less than its cell. Paint and areas cover so much that a box could otherwise start nowhere.
   */
  moves(under: readonly Key[]): boolean {
    return under.some((key) => this.own.includes(key)) || (under[0] !== undefined && this.isSmall(under[0]));
  }

  private isSmall(key: Key): boolean {
    const bodies = bodiesOf(sceneOf(this.document, [this.drawing]), this.drawing, key, this.document.get(this.drawing, key)!);
    return kindOf(key) !== "fill" && kindOf(key) !== "area" && !bodies[0]!.layer.endsWith("backing");
  }

  /** Everything showing in the drawing. */
  all(): void {
    this.take([...this.document.marks(this.drawing).keys()].sort(compareKeys));
  }

  /** Every mark that looks like one that is selected, wherever it is and whichever way it is turned. */
  sameLook(): void {
    const marks = this.document.marks(this.drawing);
    const looks = this.own.map((key) => ({ kind: kindOf(key), look: marks.get(key)!.look }));
    const alike = ([key, mark]: [Key, Mark]) => looks.some(({ kind, look }) => kind === kindOf(key) && same(look, mark.look));
    this.take([...marks].filter(alike).map(([key]) => key).sort(compareKeys));
  }

  /** Only the marks of one kind among what is selected. */
  only(kind: MarkKind): void {
    this.take(this.own.filter((key) => kindOf(key) === kind));
  }

  /** The run that a border is part of: all that look the same and join it end to end. */
  run(key: Key): void {
    const marks = this.document.marks(this.drawing);
    const { fields } = this.document;
    const { look } = marks.get(key)!;
    const ends = new Map<string, Key[]>();
    const endsOf = new Map<Key, string[]>();
    for (const [other, mark] of marks) {
      if (kindOf(other) !== "border" || !same(mark.look, look)) continue;
      const place = placeOfMark(other);
      const names = borderLines(fields.of(place)!, place).flat().map(([x, y]) => `${x.toFixed(4)} ${y.toFixed(4)}`);
      endsOf.set(other, names);
      for (const name of names) ends.set(name, [...(ends.get(name) ?? []), other]);
    }
    const run = new Set([key]);
    for (const one of run) for (const name of endsOf.get(one) ?? []) for (const other of ends.get(name)!) run.add(other);
    this.take([...run]);
  }

  /** Takes the selected marks away. */
  remove(): void {
    this.settle();
    const before = this.own;
    const draft = this.document.begin(this.drawing);
    takeAway(this.document, draft, this.drawing, before);
    this.own = [];
    this.keep(draft, before);
  }

  /** Moves what is selected by one step, or off the grid by a little. Tells whether it could. */
  nudge(way: Point, whole: boolean): boolean {
    this.settle();
    const before = this.own;
    const { fields } = this.document;
    const marks = placedOf(this.document, this.drawing, before);
    if (!marks.length) return false;
    const by = scale(way, whole ? NUDGE.whole : NUDGE.fine);
    const moved = allFree(marks) ? slid(fields, marks, by, () => 0) : nudged(fields, marks, way);
    if (!moved) return false;
    const draft = this.document.begin(this.drawing);
    takeAway(this.document, draft, this.drawing, before);
    this.own = putDown(this.document, draft, this.drawing, moved, marks);
    this.follow(marks, moved);
    this.keep(draft, before);
    return true;
  }

  /**
   * Takes what is selected to the other drawing, in place of what is the same sort there, and selects it in that one. It is
   * one step, and undo selects the marks here again.
   */
  moveTo(there: Selecting): void {
    this.settle();
    const { document, drawing, own } = this;
    const { revision } = document;
    const draft = document.begin(drawing, there.drawing);
    const marks = placedOf(document, drawing, own);
    takeAway(document, draft, drawing, own);
    there.own = putDown(document, draft, there.drawing, marks);
    there.spot = this.spot;
    this.own = [];
    there.keep(draft, []);
    if (document.revision !== revision) this.steps.set(document.lastStep!, { before: own, after: [] });
  }

  // ---- Copies --------------------------------------------------------------------------------------------------------

  /** Puts a copy of what is selected beside it, and selects that. Tells whether there was a place for it. */
  duplicate(): boolean {
    this.settle();
    return this.putBeside(placedOf(this.document, this.drawing, this.own));
  }

  /**
   * Puts copies of marks down and selects them: the first cell of theirs goes to a point of the sheet, as near as a step
   * takes it that works for all of them. Without a point they go beside where they came from. Tells whether anything has
   * changed, which it has not where the same marks are already.
   */
  paste(marks: readonly Placed[], at: Point | null, reach: number): boolean {
    this.settle();
    if (!marks.length) return false;
    if (!at) return this.putBeside(marks);
    const { document } = this;
    const { fields } = document;
    const from = firstCell(fields, marks);
    const moved = from ? movedTo(fields, marks, from, at).marks : slid(fields, marks, subtract(at, this.firstFree(marks)), () => 0)!;
    this.spot = { at, reach };
    return this.putCopies(moved);
  }

  private putBeside(marks: readonly Placed[]): boolean {
    const { document, drawing } = this;
    const { fields } = document;
    if (!marks.length) return false;
    if (!allFree(marks)) {
      const taken = this.taken(new Set(marks.map(({ key }) => kindOf(key))));
      const there = beside(fields, marks, (copies) => !copies.some(({ key, mark }) => placesOf({ key, mark }).some((place) => taken.has(`${kindOf(key)} ${place}`))));
      return there !== null && this.putCopies(there, marks);
    }
    const boxes = marks.flatMap(({ key, mark }) => bodiesOf(sceneOf(document, [drawing]), drawing, key, mark).map(boxAround));
    const width = boxes.reduce((most, box) => Math.max(most, box[2]), -Infinity) - boxes.reduce((least, box) => Math.min(least, box[0]), Infinity);
    return this.putCopies(slid(fields, marks, [width + APART, 0], () => 0)!, marks);
  }

  /** The places that have marks of some kinds, each behind its kind. */
  private taken(kinds: ReadonlySet<string>): Set<string> {
    const marks = [...this.document.marks(this.drawing)].filter(([key]) => kinds.has(kindOf(key)));
    return new Set(marks.flatMap(([key, mark]) => placesOf({ key, mark }).map((place) => `${kindOf(key)} ${place}`)));
  }

  private putCopies(copies: readonly Placed[], from?: readonly Placed[]): boolean {
    const { document, drawing } = this;
    const { revision } = document;
    const before = this.own;
    const draft = document.begin(drawing);
    this.own = putDown(document, draft, drawing, asCopies(copies, () => document.nextNumber()));
    if (from) this.follow(from, copies);
    this.keep(draft, before);
    return document.revision !== revision;
  }

  /** The point of the first from the top left of some marks off the grid. */
  private firstFree(marks: readonly Placed[]): Point {
    return marks.map((one) => whereOf(this.document, one)).reduce((a, b) => (b[0] + b[1] < a[0] + a[1] ? b : a));
  }

  // ---- What lies over what --------------------------------------------------------------------------------------------

  /** Brings what is selected forward past the next thing that lies over it, or sends it back. Tells whether there was any. */
  arrange(way: Way): boolean {
    this.settle();
    const { document, drawing, own } = this;
    // In End it also goes past what Start has there.
    const orders = pastNext(document, drawing === "end" ? ["start", "end"] : [drawing], drawing, own, way);
    if (!orders.size) return false;
    const draft = document.begin(drawing);
    for (const [key, z] of orders) {
      const { z: _, ...mark } = document.get(drawing, key)!;
      draft.set(drawing, key, (z ? { ...mark, z } : mark) as Mark);
    }
    this.keep(draft, own);
    return true;
  }

  /** The places of the texts and symbols that are selected where there are others, which make room for each other or do not. */
  private get shared(): Place[] {
    const { document, drawing } = this;
    const places = this.own.filter((key) => ["text", "symbol"].includes(kindOf(key))).map((key) => placeOfMark(key, document.get(drawing, key)));
    return [...new Set(places)].filter((place) => allOn(document, drawing, place).length > 1);
  }

  /** How the marks on the first such place share it, or null when there is none. */
  get sharing(): "beside" | "over" | null {
    const [place] = this.shared;
    if (place === undefined) return null;
    return sharing(place, this.document.get(this.drawing, allOn(this.document, this.drawing, place)[0]!) as SharedMark);
  }

  /** Puts all marks on the places of what is selected side by side, or over each other. */
  share(how: "beside" | "over"): void {
    this.settle();
    const { document, drawing, own } = this;
    const draft = document.begin(drawing);
    for (const place of this.shared) for (const key of allOn(document, drawing, place)) draft.set(drawing, key, sharedAs(place, document.get(drawing, key)!, how));
    this.keep(draft, own);
  }

  /** The list of what is there goes along with a mark that moves. */
  follow(before: readonly Placed[], after: readonly Placed[]): void {
    if (!this.spot || !before.length) return;
    const by = subtract(whereOf(this.document, after[0]!), whereOf(this.document, before[0]!));
    // One whose place is not on the sheet at the moment has gone nowhere that shows.
    if (by.every(Number.isFinite)) this.spot = { ...this.spot, at: add(this.spot.at, by) };
  }

  // ---- The look ------------------------------------------------------------------------------------------------------

  /** The settings of the first mark that is selected, when all are of one kind. The panel shows them. */
  get settings(): Using | null {
    const [key] = this.own;
    const mark = key && this.kinds.size === 1 ? this.document.get(this.drawing, key) : undefined;
    return mark ? settingsOf(this.document.fields, key!, mark) : null;
  }

  /**
   * Gives what is selected other settings, which show at once and are one change when `settle` keeps them. What is set is
   * the same for all, and in everything else each mark stays as it is. Tells how many the change left out, as it would
   * have hidden them.
   */
  restyle(patch: Partial<Settings[DrawingToolId]>, only?: MarkKind): number {
    const { document, drawing } = this;
    if (!this.change) {
      this.change = { draft: document.begin(drawing), before: this.own, marks: placedOf(document, drawing, this.own), patch: {} };
      followLooks(document, this.change.draft);
    }
    const { draft, marks } = this.change;
    this.change.patch = { ...this.change.patch, ...patch };
    const all = this.change.patch;
    const takes = (key: Key) => only === undefined || kindOf(key) === only;
    draft.rewind(0);
    const { fields } = document;
    this.own = restyled(document, draft, drawing, marks.map(({ key, mark }) => ({ key, mark: takes(key) ? withSettings(fields, key, mark, all) : mark })));
    return marks.filter(({ key, mark }) => takes(key) && wouldHide(mark, all)).length;
  }

  /** R turns each symbol that is selected by a step of its own place, and each paint of two colours. Tells how many turned. */
  turn(back: boolean): number {
    this.settle();
    const { document, drawing } = this;
    const before = this.own;
    let count = 0;
    const marks = placedOf(document, drawing, before).map(({ key, mark }) => {
      const patch = turned(document.fields, key, mark, back);
      if (patch) count++;
      return patch ? { key, mark: withSettings(document.fields, key, mark, patch) } : { key, mark };
    });
    if (!count) return 0;
    const draft = document.begin(drawing);
    followLooks(document, draft);
    this.own = restyled(document, draft, drawing, marks);
    this.keep(draft, before);
    return count;
  }

  /** Keeps a look that is being made up as one change. */
  settle(): void {
    const { change } = this;
    this.change = null;
    if (change) this.keep(change.draft, change.before);
  }

  // ---- A double click ------------------------------------------------------------------------------------------------

  /**
   * A double click goes into the mark that its first click has taken: the words of a text are edited, and those of the
   * label in a corner of an area, or a new label is typed there. Of a border all that it runs on with is selected. Gives the
   * typing, with the area when its label is a new one.
   */
  open(at: Point, reach: number): { typing: Typing; labels: Key | null } | null {
    const { document, drawing } = this;
    const [key] = this.at(at, reach).under;
    const mark = key === undefined ? undefined : document.get(drawing, key);
    if (key === undefined || !mark) return null;
    if (kindOf(key) === "border") this.run(key);
    if ("text" in mark) return this.words(key, mark, at);
    if (!("cells" in mark)) return null;
    const field = document.fields.of(mark.cells[0]!)!;
    const corners = labelPlaces(field.lattice, mark);
    const label = corners.flatMap((place) => document.at(drawing, "text", place))[0];
    if (label !== undefined) return this.words(label, document.get(drawing, label) as TextMark, at);
    if (!corners.length) return null;
    const typing = new Typing(document, labelSettings(settingsOf(document.fields, key, mark).settings as AreaSettings), drawing);
    typing.start(field, corners[0]!);
    return { typing, labels: key };
  }

  /** Selects a text and edits its words. */
  private words(key: Key, mark: TextMark, at: Point): { typing: Typing; labels: null } {
    const { document, drawing } = this;
    const place = placeOfMark(key, mark);
    const typing = new Typing(document, WORDS, drawing);
    typing.edit(document.fields.of(place) ?? document.fields.at(at)!, place, key);
    this.take([key]);
    return { typing, labels: null };
  }

  // ---- The history ---------------------------------------------------------------------------------------------------

  /** Keeps a change, and remembers what was selected before it and after. */
  keep(draft: Draft, before: readonly Key[]): void {
    const { revision } = this.document;
    draft.commit();
    // What Start says already is not there after all.
    this.own = this.own.filter((key) => this.document.get(this.drawing, key));
    if (this.document.revision !== revision) this.steps.set(this.document.lastStep!, { before, after: this.own });
  }

  /** After a step was undone or done again: what it had changed is selected, or else what is still there of the selection. */
  replayed(step: object | undefined, way: "before" | "after"): void {
    this.change = null;
    this.take((step && this.steps.get(step)?.[way]) ?? this.own);
  }

  /** Shows marks in other places while they are dragged. */
  hold(keys: readonly Key[]): void {
    this.own = keys;
  }
}

/** Where a mark is on the sheet, to tell how far it has gone. */
const whereOf = ({ fields }: DesignDocument, one: Placed): Point => middleOf(fields, placesOf(one)[0]!);

/** What a drag of Select does: it moves what is selected, or draws a box around what will be. */
type Pull =
  | { kind: "box"; to: Point; adds: boolean }
  | { kind: "move"; draft: Draft; marks: readonly Placed[]; from: { cell: Cell; centre: Point } | null; to: string; moved: readonly Placed[]; copies: boolean };

/** A press of Select with the left button, as the sheet and help both take it. Points are on the sheet. */
export class SelectPress {
  private pull: Pull | null = null;
  private readonly before: readonly Key[];
  /** The numbers of marks that the drag takes off the grid, and of copies, the same at every move. */
  private readonly numbers = new Map<Key, number>();

  constructor(
    private readonly selecting: Selecting,
    private readonly document: DesignDocument,
    private readonly drawing: Drawing,
    private readonly from: Point,
    private readonly reach: number,
    private readonly held: Held,
  ) {
    this.before = selecting.keys;
  }

  /** The corners of the box that is being drawn. */
  get box(): [Point, Point] | null {
    return this.pull?.kind === "box" ? [this.from, this.pull.to] : null;
  }

  get moves(): boolean {
    return this.pull?.kind === "move";
  }

  /** Whether what it moves is a copy. */
  get copies(): boolean {
    return this.pull?.kind === "move" && this.pull.copies;
  }

  /** The pointer moves. The first move decides what the drag does. Shift counts from the press, and Alt and Ctrl as they are held. */
  move(to: Point, { alt, ctrl }: { alt: boolean; ctrl: boolean }): void {
    this.pull ??= this.begin(to);
    if (this.pull.kind === "box") this.pull.to = to;
    else this.carry(this.pull, subtract(to, this.from), alt, ctrl);
  }

  /** With Shift a drag always draws a box. Without it, it moves what is selected where it starts on it, or else the top mark there. */
  private begin(to: Point): Pull {
    const { selecting, document, drawing, from, held } = this;
    const { under } = selecting.at(from, this.reach);
    if (held.shift || !selecting.moves(under)) return { kind: "box", to, adds: held.shift };
    if (!under.some((key) => selecting.keys.includes(key))) selecting.take([under[0]!]);
    const marks = placedOf(document, drawing, selecting.keys);
    const grabbed = marks.filter(({ key }) => under.includes(key));
    const cell = stepsFrom(document.fields, [...grabbed, ...marks], from);
    const field = cell && document.fields.of(cell);
    return { kind: "move", draft: document.begin(drawing), marks, from: field ? { cell, centre: toSheet(field, centreOf(field.lattice, cell)) } : null, to: "", moved: marks, copies: false };
  }

  private carry(pull: Pull & { kind: "move" }, by: Point, alt: boolean, copies: boolean): void {
    const { document, drawing, selecting } = this;
    const { draft, marks, from } = pull;
    const { fields } = document;
    const number = (key: Key) => this.numbers.get(key) ?? this.numbers.set(key, document.nextNumber()).get(key)!;
    // Marks on a grid go by its steps. Alt takes them off it, and those off every grid have no steps.
    const free = (alt || !from) && slid(fields, marks, by, number);
    const step = free || !from ? null : movedTo(fields, marks, from.cell, add(from.centre, by));
    const to = `${step?.to ?? by} ${copies}`;
    if (to === pull.to) return;
    pull.to = to;
    pull.copies = copies;
    pull.moved = free || step?.marks || marks;
    draft.rewind(0);
    const keys = marks.map(({ key }) => key);
    if (step?.to === from?.cell && !free) return selecting.hold(keys);
    if (copies) {
      // A mark that has only gone off the grid has a number already.
      const taken = new Map(pull.moved.map((one, i) => [one.key, marks[i]!.key]));
      return selecting.hold(putDown(document, draft, drawing, asCopies(pull.moved, (key) => number(taken.get(key)!))));
    }
    takeAway(document, draft, drawing, keys);
    selecting.hold(putDown(document, draft, drawing, pull.moved, marks));
  }

  /** Lets go. Without a drag before, it is a click. */
  release(): void {
    const { selecting, pull, document, drawing, held } = this;
    if (!pull) return selecting.click(this.from, this.reach, held);
    if (pull.kind === "move") {
      selecting.keep(pull.draft, pull.marks.map(({ key }) => key));
      selecting.follow(pull.marks, pull.moved);
      return;
    }
    const keys = marksIn(document.fields, document.marks(drawing), this.from, pull.to);
    selecting.take(pull.adds ? [...selecting.keys, ...keys] : keys);
  }

  /** Drops the drag. What was selected before is selected again, where it was. */
  drop(): void {
    if (this.pull?.kind === "move") this.pull.draft.drop();
    this.selecting.hold(this.before);
  }
}
