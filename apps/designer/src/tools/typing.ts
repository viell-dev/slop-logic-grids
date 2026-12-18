/**
 * Typing where a click puts the caret. A click on another place moves it there, and Enter, Tab or Esc end the typing.
 * Without Continue the caret stays on its place, which keeps the one character written there until Backspace clears it.
 * With Continue each character moves the caret on, the way a drag out of the place set. With one character per place
 * each character is written at once; longer text waits at its place until a key or a click writes it. Every place
 * written is one step of the history, and nothing typed is ever thrown away.
 */
import type { Key, TextMark } from "../document/design";
import type { DesignDocument, Draft, Drawing } from "../document/document";
import { cutsIn } from "../document/pieces";
import { keyBeside, textOf, writeText, type Target } from "../document/texts";
import type { Field } from "../geometry/fields";
import { freeName, readPlace, type Place, type Point } from "../geometry/names";
import { distance, dot, subtract } from "../geometry/shape";
import { arrowPlace, firstWay, headingOf, nextLine, nextPlace, shiftedPlace, wayOfArrow, wayOfSlant, type Way } from "./places";
import { backingOutline, textMark, type TextSettings, type TextTool } from "./text";
import type { Ground, Keys } from "./tool";

/** Where the next character goes. */
export interface Caret {
  field: Field;
  target: Target;
  way: Way;
  /** Where this line of the run began, for Enter with one character per place. */
  run: Place;
  /** Whether the place keeps the character written there and further ones are ignored, as without Continue. */
  held?: boolean;
}

/** How far a press moves, in cells, before a drag out of its place sets the way. */
const SETS_WAY = 0.05;

const segmenter = new Intl.Segmenter(undefined, { granularity: "grapheme" });
/** The characters of a text as a reader counts them: an accent or a skin tone stays with its letter. */
export const characters = (text: string): string[] => [...segmenter.segment(text)].map(({ segment }) => segment);

export const ARROWS: Readonly<Record<string, Point>> = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };

export class Typing {
  caret: Caret | null = null;
  /** Longer text that is shown and not yet written. */
  private pending: { text: string; draft: Draft | null; editing: boolean } | null = null;
  /** What each character of this run was written on, for Backspace. */
  private written: Target[] = [];
  /** The last move of the arrows: where the caret went from, and which way, for a second arrow to make it slanted. */
  private arrowed: { caret: Caret; from: Place; arrow: Point } | null = null;

  constructor(
    private readonly document: DesignDocument,
    private readonly settings: TextSettings,
    private readonly drawing: Drawing = "start",
  ) {}

  /** Whether characters go one to a place: not while a text is edited, and never for a free text. */
  get single(): boolean {
    return this.settings.single && !this.pending?.editing && !(this.caret && isFree(this.caret.target.place));
  }

  /** Whether typing goes on to the next place, or the caret stays where it was put. */
  get continues(): boolean {
    return this.settings.continues;
  }

  /** What the hidden field holds: the text that waits to be written. */
  get text(): string {
    return this.pending?.text ?? "";
  }

  /**
   * A press, before it is known whether it is a click or a drag. Anywhere but on the caret it writes what was typed and
   * ends the typing, so that letting go puts the caret down there at once, or nowhere where nothing lands.
   */
  press(field: Field, place: Place | null): void {
    const { caret } = this;
    if (caret && (caret.field !== field || caret.target.place !== place)) this.end();
  }

  /**
   * A click puts the caret on a place, writing the way the interface reads, or the way a drag out of the place set. On
   * the caret a click leaves it as it is. With Alt it places a free text there, with Ctrl a second text beside those on
   * the place.
   */
  click(field: Field, place: Place, keys: { alt: boolean; ctrl: boolean }, way: Way | null = null): void {
    const { caret } = this;
    if (keys.alt || keys.ctrl) {
      this.end();
      const target: Target = isFree(place)
        ? { place, key: `text|#${this.document.nextNumber()}` }
        : { place, key: keyBeside(this.document, this.drawing, place) };
      this.caret = { field, target, way: way ?? firstWay(field.lattice), run: place };
      return;
    }
    if (caret?.field === field && caret.target.place === place && !way) return;
    this.start(field, place, way ?? firstWay(field.lattice));
  }

  /** The caret on a place, as a click or the keyboard puts it there. */
  start(field: Field, place: Place, way: Way = firstWay(field.lattice)): void {
    this.end();
    this.caret = { field, target: { place }, way, run: place };
  }

  /** A double click: the text there is edited, and keys add to it. Of several texts on the place, the one given. */
  edit(field: Field, place: Place, chosen?: Key): void {
    const { caret } = this;
    const way = caret?.field === field && caret.target.place === place ? caret.way : firstWay(field.lattice);
    this.end();
    const keys = this.document.at(this.drawing, "text", place);
    const key = chosen && keys.includes(chosen) ? chosen : keys[0];
    this.caret = { field, target: { place, ...(key ? { key } : {}) }, way, run: place };
    if (key) this.pending = { text: textOf(this.document, this.drawing, { place, key }), draft: null, editing: true };
  }

  /**
   * Characters that were typed or put together by an input method, with one character per place. Tells whether the place
   * kept its character and some were ignored.
   */
  type(text: string): boolean {
    this.drop();
    let ignored = false;
    for (const character of characters(text)) ignored = !this.one(character) || ignored;
    return ignored;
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
    writeText(this.document, draft, this.drawing, caret.target, text ? this.mark(caret.target, text) : undefined);
  }

  /**
   * A key that typing uses. Tells whether it did; otherwise the hidden field takes it. The slant is the way of two arrows
   * held together, if they are.
   */
  key(name: string, shift: boolean, slant: Point | null = null): boolean {
    const { caret } = this;
    if (!caret) return false;
    const { single, continues } = this;
    switch (name) {
      case "Enter":
        if (shift && !single) return false;
        if (!continues) {
          this.end();
          return true;
        }
        this.write();
        // On a piece of a cut cell Enter goes to the next piece, then to the next cut cell.
        if (single && readPlace(caret.target.place)?.kind !== "part") this.newLine();
        else this.moveOn(true);
        return true;
      case "Tab":
        if (shift) return false;
        if (!continues) {
          this.end();
          return true;
        }
        this.write();
        this.moveOn();
        return true;
      case " ":
        // With one character per place a space leaves the place as it is, and with Continue goes on to the next.
        if (single) {
          if (continues) this.moveOn();
          return true;
        }
        // In longer text it is a character, except in a clue block with Continue, where it goes to the next clue.
        if (!continues || !caret.field.block || this.pending?.editing) return false;
        this.write();
        this.moveOn();
        return true;
      case "Escape":
        this.end();
        return true;
      case "Backspace": case "Delete": {
        if (this.pending?.text) return false;
        if (this.pending?.editing) {
          // Everything of the edited text has gone, so it goes.
          this.write();
          return true;
        }
        const back = name === "Backspace" && single && continues ? this.written.pop() : undefined;
        // The place takes a character again.
        this.caret = { ...caret, ...(back ? { target: back } : {}), held: false };
        this.document.edit((draft) => writeText(this.document, draft, this.drawing, this.caret!.target, undefined), this.drawing);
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
    const from = slanted && last && Math.abs(dot(last.arrow, slant!) - Math.SQRT1_2) < 1e-9 ? last.from : caret.target.place;
    const way = slanted ?? arrow;
    const place = (shift ? shiftedPlace : arrowPlace)(field, this.divides(), from, way);
    if (place === null) return true;
    this.caret = { field, target: { place }, way: single ? wayOfArrow(field.lattice, way) : caret.way, run: place };
    this.arrowed = { caret: this.caret, from, arrow: slanted ? slant! : arrow };
    this.written = [];
    return true;
  }

  /**
   * Pasted text, as one step. Lines go below each other and tabs separate places. With one character per place each
   * character takes a place as well. A space or an empty column leaves its place as it is, and a hole takes a place too,
   * so that every character keeps its column. What falls on a hole is left out, as what lies past the end of a line is.
   * With Continue the caret goes on to where the paste ends; otherwise it stays.
   */
  paste(text: string): void {
    const { caret } = this;
    if (!caret) return;
    this.write();
    const lines = text.replace(/\r\n?/g, "\n").split("\n");
    if (lines.length > 1 && lines.at(-1) === "") lines.pop();
    const single = this.single;
    const first = caret.target;
    let start: Place | null = first.place;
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
          const target: Target = place === first.place ? first : { place };
          if (part.trim() && !hole) writeText(this.document, draft, this.drawing, target, this.mark(target, part));
          if (!hole) last = place;
          const next = nextPlace(caret.field, this.divides(), place, way, { columns: true });
          [place, way, hole] = next ? [next.place, next.way, next.hole ?? false] : [null, way, false];
        }
        start = nextLine(caret.field, this.divides(), start, way);
      }
    }, this.drawing);
    // Without Continue the caret's place keeps what was pasted there, as it keeps a character typed.
    if (!this.continues) {
      if (single && this.caret) this.caret = { ...this.caret, held: true };
      return;
    }
    const after = start ?? last ?? caret.run;
    this.caret = { field: caret.field, target: { place: after }, way, run: after };
  }

  /** Takes the caret to another place with the text that waits at it, which shows there instead. */
  carry(place: Place): void {
    const { caret, pending } = this;
    if (!caret || pending?.editing) return;
    const text = pending?.text ?? "";
    this.drop();
    this.arrowed = null;
    this.caret = { ...caret, target: { place }, run: place, held: false };
    if (text) this.show(text);
  }

  /** Writes what waits at the caret. */
  write(): void {
    const pending = this.pending;
    this.pending = null;
    pending?.draft?.commit();
  }

  /** Ends the typing: writes what waits, and the caret goes until a click or a key puts it down again. */
  end(): void {
    this.write();
    this.written = [];
    this.arrowed = null;
    this.caret = null;
  }

  private divides() {
    return cutsIn(this.drawing === "end" ? [this.document.marks("start"), this.document.marks("end")] : [this.document.marks("start")]);
  }

  private mark(target: Target, text: string): TextMark {
    // An edited text keeps its look and all else it has. Only its words change.
    const edited = this.pending?.editing && target.key ? this.document.get(this.drawing, target.key) : undefined;
    if (edited) return { ...(edited as TextMark), text };
    const field = this.document.fields.of(target.place);
    const mark = textMark(this.settings, text, field && backingOutline(field.lattice, target.place));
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

  /**
   * One character with one character per place: written at once, after which the caret moves on with Continue. Without
   * it the place keeps the character, and the next ones are ignored. Tells whether the character was taken.
   */
  private one(character: string): boolean {
    const { caret, continues } = this;
    if (!caret) return true;
    if (character === " " || character === "\t") {
      if (continues) this.moveOn();
      return true;
    }
    if (character === "\n" || character === "\r") {
      if (continues) this.newLine();
      else this.end();
      return true;
    }
    if (caret.held) return false;
    const { target } = caret;
    this.document.edit((draft) => writeText(this.document, draft, this.drawing, target, this.mark(target, character)), this.drawing);
    if (!continues) {
      this.caret = { ...caret, held: true };
      return true;
    }
    this.written.push(target);
    this.moveOn();
    return true;
  }

  /**
   * The caret goes on to the next place, or to the start of the next line where its line ends. With `totals`, as Enter
   * on a piece of a cut cell, it goes past the cells that are not cut.
   */
  private moveOn(totals = false): void {
    const { caret } = this;
    if (!caret) return;
    const next = isFree(caret.target.place) ? null : nextPlace(caret.field, this.divides(), caret.target.place, caret.way, { totals });
    if (!next) return this.newLine();
    this.caret = { ...caret, target: { place: next.place }, way: next.way };
  }

  private newLine(): void {
    const { caret } = this;
    if (!caret) return;
    if (isFree(caret.run)) {
      // A free text goes on one line further down, as a text of its own.
      const read = readPlace(caret.run);
      if (read?.kind !== "free") return;
      const below = freeName([read.at[0], read.at[1] + 1.25 * this.settings.size * caret.field.unit]);
      this.caret = { ...caret, target: { place: below, key: `text|#${this.document.nextNumber()}` }, run: below };
      return;
    }
    const line = nextLine(caret.field, this.divides(), caret.run, caret.way);
    if (line === null) return;
    this.caret = { ...caret, target: { place: line }, run: line };
  }
}

const isFree = (place: Place): boolean => place.startsWith("@");

/**
 * A press of Text with the left button, as the sheet and help both take it. Anywhere but on the caret it ends the
 * typing at once. Let go as a click it then puts the caret there. With Continue a drag out of the place puts the caret
 * there too, writing the way the drag went.
 */
export class TextPress {
  readonly place: Place | null;
  private at: Point;

  constructor(private readonly typing: Typing, tool: TextTool, private readonly ground: Ground, private readonly from: Point, private readonly keys: Keys) {
    this.place = tool.aim(ground, from, keys);
    this.at = from;
    typing.press(ground.field, this.place);
  }

  move(to: Point): void {
    this.at = to;
  }

  /** The way a drag has set so far, with Continue, or null while it sets none. */
  get way(): Way | null {
    const { place, at, from } = this;
    if (!this.typing.continues || place === null || isFree(place) || distance(at, from) < SETS_WAY) return null;
    return wayOfArrow(this.ground.field.lattice, subtract(at, from));
  }

  /** Where a release now would put the caret down, and which way, if anywhere. */
  get lands(): { place: Place; way: Way | null } | null {
    return this.place === null ? null : { place: this.place, way: this.way };
  }

  /** Lets go. */
  release(): void {
    const lands = this.lands;
    if (lands) this.typing.click(this.ground.field, lands.place, this.keys, lands.way);
  }
}
