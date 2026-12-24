/**
 * The tool that takes marks of every kind away. A click takes the whole mark on top. A drag rubs out what the pointer runs
 * over, of every mark there: the sides of a border, the stretches of a line and the cells of an area one after the other.
 * Backing up brings back what the last step took. Kinds that are switched off are left alone.
 */
import { kindOf, type AreaMark, type Key, type MarkKind } from "../document/design";
import type { DesignDocument, Draft, Drawing } from "../document/document";
import { setFill, writePaint } from "../document/fills";
import { stretchName, writeWithout } from "../document/lines";
import { takeAway } from "../document/placed";
import { toField, type Field } from "../geometry/fields";
import type { Place, Point } from "../geometry/names";
import { depths, distance, outlineOf, sidesOf, widthOf } from "../geometry/shape";
import { Along, type Run } from "../sheet/along";
import { marksAt, type Hits } from "../sheet/hits";
import { sceneOf } from "../sheet/scene";
import { Steps } from "../strokes/steps";

/** The kinds of marks that the Eraser takes, each switched on or off. */
export type Erases = Record<MarkKind, boolean>;
export const ERASES_ALL: Erases = { text: true, symbol: true, fill: true, border: true, line: true, area: true };

/** Every kind with its name on the rail's panel. */
export const KINDS: readonly { kind: MarkKind; name: string }[] = [
  { kind: "text", name: "Texts" },
  { kind: "symbol", name: "Symbols" },
  { kind: "fill", name: "Fills" },
  { kind: "border", name: "Borders" },
  { kind: "line", name: "Lines" },
  { kind: "area", name: "Areas" },
];

/** How long the pieces are that the way of the pointer is looked at in, in cells. */
const STEP = 0.1;
/** How near a side the pointer is on it and not in the cell, as a part of the cell's width. */
const SIDE = 0.2;

export class Erasing {
  constructor(private readonly document: DesignDocument, private readonly erases: Readonly<Erases>, private readonly drawing: Drawing = "start") {}

  /** Whether a mark is of a kind that is switched on. */
  readonly takes = (key: Key): boolean => this.erases[kindOf(key)];

  /** The marks at a point of the sheet that a click could take, the top one first. */
  at(at: Point, reach: number): Hits {
    const { cell, under, here } = marksAt(this.document, sceneOf(this.document, [this.drawing]), this.drawing, at, reach);
    return { cell, under: under.filter(this.takes), here: here.filter(this.takes) };
  }

  /** A press, before it is known whether it is a click or a drag. Until then nothing goes. */
  press(at: Point, reach: number): ErasePress {
    return new ErasePress(this, this.document, this.drawing, at, reach);
  }
}

/** A press of the Eraser, as the sheet and help both take it. Points are on the sheet. */
export class ErasePress {
  private readonly draft: Draft;
  private readonly steps: Steps;
  private readonly along: Along;
  private moved = false;
  /** The grid that the pointer was last over. */
  private field: Field | null = null;
  /** What has come back while the pointer was still on it. It stays until the pointer has left it. */
  private spared: ReadonlySet<string> = new Set();

  constructor(
    private readonly erasing: Erasing,
    private readonly document: DesignDocument,
    private readonly drawing: Drawing,
    private at: Point,
    private readonly reach: number,
  ) {
    this.draft = document.begin(drawing);
    this.steps = new Steps(this.draft);
    this.along = new Along(document, drawing, reach, erasing.takes);
  }

  /** Whether it has become a drag, which rubs out. */
  get drags(): boolean {
    return this.moved;
  }

  /** The marks there that a click could take, the top one first. */
  get under(): readonly Key[] {
    return this.erasing.at(this.at, this.reach).under;
  }

  /** The pointer moves on, which makes the press a drag. */
  move(to: Point): void {
    this.moved = true;
    const { at: from } = this;
    const least = Math.min(1, ...this.document.fields.list.map(({ unit }) => unit));
    const count = Math.ceil(distance(from, to) / (STEP * least));
    const point = (i: number): Point => [from[0] + ((to[0] - from[0]) * i) / count, from[1] + ((to[1] - from[1]) * i) / count];
    for (let i = 1; i <= count; i++) this.rub(point(i - 1), point(i));
    this.at = to;
  }

  /** Lets go. Without a drag before, it is a click, which takes the top mark away. */
  release(): void {
    const { document, drawing, draft } = this;
    const [top] = this.moved ? [] : this.under;
    if (top !== undefined) takeAway(document, draft, drawing, [top]);
    draft.commit();
  }

  /** Drops what the press has done. */
  drop(): void {
    this.draft.drop();
  }

  private rub(from: Point, to: Point): void {
    const { along, steps, spared } = this;
    const position = this.position([(from[0] + to[0]) / 2, (from[1] + to[1]) / 2]);
    const back = position !== null && position === steps.before;
    if (position !== null) steps.arrive(position, () => {});
    if (back) along.changed();
    const runs = along.over(from, to);
    const names = runs.map((run) => nameOf(run));
    this.spared = new Set(back ? names : names.filter((name) => spared.has(name)));
    runs.forEach((run, i) => { if (!this.spared.has(names[i]!)) this.take(run); });
  }

  /** Where a point is, for backing up: in a cell, or on the side that is nearest to it. */
  private position(at: Point): Place | null {
    const field = this.document.fields.at(at, this.field);
    this.field = field;
    const own = field && toField(field, at);
    const cell = own && field.lattice.nearest(own);
    if (!cell) return null;
    const deep = depths(outlineOf(field.lattice, cell), own);
    const least = Math.min(...deep);
    return least > SIDE * widthOf(field.lattice, cell) ? cell : sidesOf(field.lattice, cell)[deep.indexOf(least)]!;
  }

  private take({ key, place, cell, stretch }: Run): void {
    const { document, drawing, draft } = this;
    // A line that is cut has another name after that, and a paint of which a piece is left.
    if (stretch || place !== undefined || !["fill", "area"].includes(kindOf(key))) this.along.changed();
    if (stretch) {
      writeWithout(draft, drawing, key, ...stretch, () => document.nextNumber());
      return;
    }
    if (place !== undefined) {
      const { lattice } = document.fields.of(place)!;
      writePaint(draft, drawing, lattice, setFill((one) => draft.get(drawing, one), lattice, place, undefined));
      return;
    }
    if (cell === undefined) return takeAway(document, draft, drawing, [key]);
    const area = draft.get(drawing, key) as AreaMark;
    const cells = area.cells.filter((one) => one !== cell);
    draft.set(drawing, key, cells.length ? { ...area, cells } : undefined);
  }
}

/** A part of a mark that has the same name after the mark was cut in two, as a line gets a new number then. */
const nameOf = ({ key, place, cell, stretch }: Run): string => (stretch ? `line ${stretchName(...stretch)}` : `${key} ${place ?? cell ?? ""}`);
