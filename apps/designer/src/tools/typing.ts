/**
 * Typing where the pointer is. The caret follows the pointer from place to place until something is typed. With one
 * character per place each character is written at once and the caret moves on; longer text waits at its place until a
 * key or a click writes it. Every place written is one step of the history, and nothing typed is ever thrown away.
 */
import type { Key, TextMark } from "../document/design";
import type { DesignDocument, Draft, Drawing } from "../document/document";
import { cutsIn } from "../document/pieces";
import { keyBeside, textOf, writeText, type Target } from "../document/texts";
import type { Field } from "../geometry/fields";
import { freeName, readPlace, type Place, type Point } from "../geometry/names";
import { dot } from "../geometry/shape";
import type { Stroke } from "../strokes/stroke";
import { arrowPlace, firstWay, headingOf, nextLine, nextPlace, shiftedPlace, turned, wayOfArrow, wayOfSlant, type Way } from "./places";
import { textMark, type TextSettings, type TextTool } from "./text";
import type { Ground, Keys } from "./tool";

/** Where the next character goes. */
export interface Caret {
  field: Field;
  /** One place, or several that a drag picked. */
  targets: Target[];
  way: Way;
  /** Where this line of the run began, for Enter with one character per place. */
  run: Place;
}

/** How soon a second click counts as the other half of a double click, in milliseconds. */
const DOUBLE = 500;

const segmenter = new Intl.Segmenter(undefined, { granularity: "grapheme" });
/** The characters of a text as a reader counts them: an accent or a skin tone stays with its letter. */
export const characters = (text: string): string[] => [...segmenter.segment(text)].map(({ segment }) => segment);

export const ARROWS: Readonly<Record<string, Point>> = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };

export class Typing {
  caret: Caret | null = null;
  /** After Esc the caret is away until the next click or T. */
  away = false;
  /** The place the pointer is in, so that a small movement inside it changes nothing. */
  private pointed: { field: Field; place: Place } | null = null;
  /** Longer text that is shown and not yet written. */
  private pending: { text: string; draft: Draft | null; editing: boolean } | null = null;
  /** Whether the caret stays where it is while the pointer moves: after Alt, Ctrl, a double click or a drag. */
  private pinned = false;
  /** What each character of this run was written on, for Backspace. */
  private written: Target[][] = [];
  /** The last move of the arrows: where the caret went from, and which way, for a second arrow to make it slanted. */
  private arrowed: { caret: Caret; from: Place; arrow: Point } | null = null;
  /** The way before a click on the caret turned it, for a double click to put back. */
  private turnedFrom: { way: Way; time: number; place: Place } | null = null;

  constructor(
    private readonly document: DesignDocument,
    private readonly settings: TextSettings,
    private readonly drawing: Drawing = "start",
  ) {}

  /** Whether characters go one to a place: not while a text is edited, and never for a free text. */
  get single(): boolean {
    return this.settings.single && !this.pending?.editing && !this.caret?.targets.some(({ place }) => isFree(place));
  }

  /** What the hidden field holds: the text that waits to be written. */
  get text(): string {
    return this.pending?.text ?? "";
  }

  /** Whether something has been typed that a click elsewhere ends. */
  get typing(): boolean {
    return this.pending !== null || this.written.length > 0 || this.pinned;
  }

  /** The pointer is in a place, or has left the sheet. The caret follows it into another place unless text waits. */
  point(field: Field | null, place: Place | null): void {
    if (field && place && this.pointed?.field === field && this.pointed.place === place) return;
    this.pointed = field && place ? { field, place } : null;
    if (this.away || this.pending || this.pinned) return;
    if (this.pointed) this.follow(this.pointed.field, this.pointed.place);
    else if (!this.written.length) this.caret = null;
  }

  /**
   * A press, before it is known whether it is a click or a drag. Anywhere but on the caret, while something is typed, it
   * writes that and ends the typing. Tells whether a click there then does nothing more, which it does unless Alt or Ctrl
   * ask for a text of their own.
   */
  press(field: Field, place: Place | null, keys: { alt: boolean; ctrl: boolean } = { alt: false, ctrl: false }): boolean {
    const { caret } = this;
    const onCaret = caret?.field === field && caret.targets.length === 1 && caret.targets[0]!.place === place;
    if (onCaret || this.away || !this.typing) return false;
    this.end();
    return !keys.alt && !keys.ctrl;
  }

  /**
   * A click. On the caret it turns the writing direction. Anywhere else it writes what was typed, ends the typing and
   * does nothing more. With Alt it places a free text there, with Ctrl a second text beside those on the place.
   */
  click(field: Field, place: Place, keys: { alt: boolean; ctrl: boolean }, time: number): void {
    const { caret } = this;
    if (this.away) {
      // The click brings the caret back, and Alt and Ctrl mean what they always do.
      this.away = false;
      if (!keys.alt && !keys.ctrl) return this.follow(field, place);
    }
    if (keys.alt || keys.ctrl) {
      this.end();
      const target: Target = isFree(place)
        ? { place, key: `text|#${this.document.nextNumber()}` }
        : { place, key: keyBeside(this.document, this.drawing, place) };
      this.caret = { field, targets: [target], way: this.wayOn(field), run: place };
      this.pinned = true;
      return;
    }
    const there = caret?.field === field && caret.targets.length === 1 && caret.targets[0]!.place === place;
    if (!caret || !there) {
      this.end();
      return this.follow(field, place);
    }
    // The second click of a double click turns nothing more. The double click itself puts the first turn back.
    const recent = this.turnedFrom?.place === place && time - this.turnedFrom.time < DOUBLE;
    this.turnedFrom = { way: recent ? this.turnedFrom!.way : caret.way, time, place };
    if (!recent) caret.way = turned(field.lattice, caret.way);
  }

  /** A double click: the text there is edited, and keys add to it. Of several texts on the place, the one given. */
  edit(field: Field, place: Place, chosen?: Key): void {
    const way = this.turnedFrom?.place === place ? this.turnedFrom.way : this.wayOn(field);
    this.end();
    const keys = this.document.at(this.drawing, "text", place);
    const key = chosen && keys.includes(chosen) ? chosen : keys[0];
    this.caret = { field, targets: [{ place, ...(key ? { key } : {}) }], way, run: place };
    this.pinned = true;
    if (key) this.pending = { text: textOf(this.document, this.drawing, { place, key }), draft: null, editing: true };
  }

  /** A drag picked these places. Typing writes in all of them. */
  pick(field: Field, places: readonly Place[]): void {
    // A drag after Esc brings the caret back as a click does.
    this.away = false;
    this.end();
    if (!places.length) return;
    this.caret = { field, targets: places.map((place) => ({ place })), way: this.wayOn(field), run: places[0]! };
    this.pinned = true;
  }

  /** Characters that were typed or put together by an input method, with one character per place. */
  type(text: string): void {
    this.drop();
    for (const character of characters(text)) this.one(character);
  }

  /** The text that waits at the caret, as the hidden field holds it. Longer text, or what an input method is composing. */
  show(text: string): void {
    const { caret } = this;
    if (!caret) return;
    const editing = this.pending?.editing ?? false;
    if (!text && !editing) return this.drop();
    this.pending ??= { text, draft: null, editing };
    this.pending.text = text;
    const draft = (this.pending.draft ??= this.document.begin(this.drawing));
    draft.rewind(0);
    for (const target of caret.targets) writeText(this.document, draft, this.drawing, target, text ? this.mark(target, text) : undefined);
  }

  /**
   * A key that typing uses. Tells whether it did; otherwise the hidden field takes it. The slant is the way of two arrows
   * held together, if they are.
   */
  key(name: string, shift: boolean, slant: Point | null = null): boolean {
    const { caret } = this;
    if (!caret) return false;
    const single = this.single;
    switch (name) {
      case "Enter":
        if (shift && !single) return false;
        this.write();
        // On a piece of a cut cell Enter goes to the next piece, then to the next cut cell.
        if (single && readPlace(caret.targets[0]!.place)?.kind !== "part") this.newLine();
        else this.moveOn();
        return true;
      case "Tab":
        if (shift) return false;
        this.write();
        this.moveOn();
        return true;
      case " ":
        // A space is a character of longer text, except in a clue block, where it goes to the next clue.
        if (!single && !(caret.field.block && !this.pending?.editing)) return false;
        this.write();
        this.moveOn();
        return true;
      case "Escape":
        this.write();
        this.away = true;
        this.end();
        this.caret = null;
        return true;
      case "Backspace": case "Delete": {
        if (this.pending?.text) return false;
        if (this.pending?.editing) {
          // Everything of the edited text has gone, so it goes.
          this.write();
          return true;
        }
        const back = name === "Backspace" && single ? this.written.pop() : undefined;
        if (back) this.caret = { ...caret, targets: back };
        this.document.edit((draft) => {
          for (const target of this.caret!.targets) writeText(this.document, draft, this.drawing, target, undefined);
        }, this.drawing);
        return true;
      }
    }
    const arrow = ARROWS[name];
    if (!arrow) return false;
    this.write();
    const { field } = caret;
    // Two arrows held together go slantwise: with Shift to any place that way, without it along a line of cells that
    // runs that way, where one does. The first of them has already moved the caret, so that step is taken back.
    const line = slant && !shift ? wayOfSlant(field.lattice, slant) : null;
    const slanted = shift ? slant : line && headingOf(field.lattice, line);
    const last = this.arrowed?.caret === caret ? this.arrowed : null;
    const from = slanted && last && Math.abs(dot(last.arrow, slant!) - Math.SQRT1_2) < 1e-9 ? last.from : caret.targets[0]!.place;
    const way = slanted ?? arrow;
    const place = (shift ? shiftedPlace : arrowPlace)(field, this.divides(), from, way);
    if (place === null) return true;
    this.caret = { field, targets: [{ place }], way: single ? wayOfArrow(field.lattice, way) : caret.way, run: place };
    this.arrowed = { caret: this.caret, from, arrow: slanted ? slant! : arrow };
    this.written = [];
    this.pinned = false;
    return true;
  }

  /**
   * Pasted text, as one step. Lines go below each other and tabs separate places. With one character per place each
   * character takes a place as well. A space or an empty column leaves its place as it is, and a hole takes a place too,
   * so that every character keeps its column. What falls on a hole is left out, as what lies past the end of a line is.
   */
  paste(text: string): void {
    const { caret } = this;
    if (!caret) return;
    this.write();
    const lines = text.replace(/\r\n?/g, "\n").split("\n");
    if (lines.length > 1 && lines.at(-1) === "") lines.pop();
    const single = this.single;
    const [first] = caret.targets;
    let start: Place | null = first!.place;
    let way = caret.way;
    let last: Place | null = start;
    let hole = false;
    this.document.edit((draft) => {
      for (const line of lines) {
        if (start === null) break;
        let place: Place | null = start;
        hole = false;
        const parts = line.split("\t").flatMap((part) => (single && part ? characters(part) : [part]));
        for (const part of parts) {
          if (place === null) break;
          // The caret's own place keeps its key, so that a paste after Ctrl-click adds a text as typing does.
          const target: Target = place === first!.place ? first! : { place };
          if (part.trim() && !hole) writeText(this.document, draft, this.drawing, target, this.mark(target, part));
          if (!hole) last = place;
          const next = nextPlace(caret.field, this.divides(), place, way, true);
          [place, way, hole] = next ? [next.place, next.way, next.hole ?? false] : [null, way, false];
        }
        start = nextLine(caret.field, this.divides(), start, way);
      }
    }, this.drawing);
    const after = start ?? last ?? caret.run;
    this.caret = { field: caret.field, targets: [{ place: after }], way, run: after };
  }

  /** Writes what waits at the caret. */
  write(): void {
    const pending = this.pending;
    this.pending = null;
    pending?.draft?.commit();
    if (pending) this.pinned = false;
  }

  /** Ends the typing: writes what waits, and the caret goes back to the pointer. */
  end(): void {
    this.write();
    this.written = [];
    this.pinned = false;
    this.turnedFrom = null;
    if (this.pointed && !this.away) this.follow(this.pointed.field, this.pointed.place);
  }

  /** Brings the caret back after Esc, to the pointer, or where the keyboard asks when the pointer is not on the sheet. */
  back(field?: Field, place?: Place | null): void {
    this.away = false;
    if (this.pointed) this.follow(this.pointed.field, this.pointed.place);
    else if (field && place) this.follow(field, place);
  }

  private follow(field: Field, place: Place): void {
    this.caret = { field, targets: [{ place }], way: this.wayOn(field), run: place };
    this.written = [];
  }

  /**
   * Where the pointer puts the caret, it writes the way the interface reads. Only the keys and a click on the caret turn
   * it, so a way chosen for one run does not follow the pointer to the next.
   */
  private wayOn(field: Field): Way {
    return firstWay(field.lattice);
  }

  private divides() {
    return cutsIn(this.drawing === "end" ? [this.document.marks("start"), this.document.marks("end")] : [this.document.marks("start")]);
  }

  private mark(target: Target, text: string): TextMark {
    // An edited text keeps its look and all else it has. Only its words change.
    const edited = this.pending?.editing && target.key ? this.document.get(this.drawing, target.key) : undefined;
    if (edited) return { ...(edited as TextMark), text };
    const mark = textMark(this.settings, text);
    // A free text is measured on the sheet and keeps the size it had on the grid it was typed over.
    if (isFree(target.place) && this.caret) mark.look = { ...mark.look, size: mark.look.size * this.caret.field.unit };
    return mark;
  }

  /** Takes back what is shown and not written, as when an input method has finished composing. */
  private drop(): void {
    if (!this.pending) return;
    this.pending.draft?.drop();
    this.pending.draft = null;
    if (!this.pending.editing) this.pending = null;
  }

  /** One character with one character per place: written at once, after which the caret moves on. */
  private one(character: string): void {
    const { caret } = this;
    if (!caret) return;
    if (character === " " || character === "\t") return this.moveOn();
    if (character === "\n" || character === "\r") return this.newLine();
    const targets = caret.targets;
    this.document.edit((draft) => {
      for (const target of targets) writeText(this.document, draft, this.drawing, target, this.mark(target, character));
    }, this.drawing);
    this.written.push(targets);
    this.moveOn();
  }

  /** The caret goes on to the next place, or to the start of the next line where its line ends. */
  private moveOn(): void {
    const { caret } = this;
    if (!caret) return;
    const divides = this.divides();
    const moved = caret.targets.flatMap((target): { target: Target; way: Way }[] => {
      if (isFree(target.place)) return [];
      const next = nextPlace(caret.field, divides, target.place, caret.way);
      return next ? [{ target: { place: next.place }, way: next.way }] : [];
    });
    if (caret.targets.length > 1 || !moved.length) {
      if (!moved.length) return this.newLine();
      // Once something is written in the places a drag picked, the caret follows the pointer again.
      this.caret = { ...caret, targets: moved.map(({ target }) => target) };
      this.pinned = false;
      return;
    }
    this.caret = { ...caret, targets: [moved[0]!.target], way: moved[0]!.way };
    this.pinned = false;
  }

  private newLine(): void {
    const { caret } = this;
    if (!caret) return;
    if (isFree(caret.run)) {
      // A free text goes on one line further down, as a text of its own.
      const read = readPlace(caret.run);
      if (read?.kind !== "free") return;
      const below = freeName([read.at[0], read.at[1] + 1.25 * this.settings.size * caret.field.unit]);
      this.caret = { ...caret, targets: [{ place: below, key: `text|#${this.document.nextNumber()}` }], run: below };
      return;
    }
    const line = nextLine(caret.field, this.divides(), caret.run, caret.way);
    if (line === null) return;
    this.caret = { ...caret, targets: [{ place: line }], run: line };
    this.pinned = false;
  }
}

const isFree = (place: Place): boolean => place.startsWith("@");

/**
 * A press of Text with the left button, as the sheet and help both take it. Anywhere but on the caret, while something
 * is typed, it writes that at once. Let go as a click it then turns the caret or puts it there, and as a drag it picks
 * the places it passed.
 */
export class TextPress {
  readonly place: Place | null;
  readonly picked: Place[];
  private readonly swallowed: boolean;
  private readonly stroke: Stroke;

  constructor(private readonly typing: Typing, tool: TextTool, private readonly ground: Ground, press: Point, private readonly keys: Keys) {
    this.place = tool.aim(ground, press, keys);
    this.swallowed = typing.press(ground.field, this.place, keys);
    ({ stroke: this.stroke, picked: this.picked } = tool.pick(ground, press, keys));
  }

  move(to: Point, shift = false): void {
    this.stroke.move(to, shift);
  }

  /** Lets go, as a drag or as a click, at a time in milliseconds that tells a double click. */
  release(dragged: boolean, time: number): void {
    const { field } = this.ground;
    if (dragged) this.typing.pick(field, this.picked);
    else if (!this.swallowed && this.place !== null) this.typing.click(field, this.place, this.keys, time);
  }
}
