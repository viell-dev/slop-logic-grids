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
import { hasGiven } from "../document/says";
import {
  closeSlot, deepen, firstClue, hasClue, nextSlot, openSlot, shifts, slotAt, within, type Opened, type Outward, type Slot,
} from "../document/stacks";
import { keyBeside, textOf, writeText, type Target } from "../document/texts";
import type { Field } from "../geometry/fields";
import { freeName, readPlace, type Cell, type Place, type Point } from "../geometry/names";
import { distance, dot, subtract } from "../geometry/shape";
import { arrowPlace, firstWay, headingOf, nextLine, nextPlace, shiftedPlace, wayOfArrow, wayOfSlant, type Way } from "./places";
import { backingOutline, textMark, type TextSettings, type TextTool } from "./text";
import type { Ground, Keys } from "./tool";

/** Where the next character goes. */
export interface Caret {
  field: Field;
  target: Target;
  way: Way;
  /** Where this line of the run began, which says where Enter begins the next one. */
  run: Place;
  /** Whether the place keeps the character written there and further ones are ignored, as without Continue. */
  held?: boolean;
  /** Whether the caret stands behind the clue there, so that what is typed next is the clue after it. */
  after?: boolean;
}

/** Typing that was left off: the caret as it stood, and what Backspace goes back over. */
export interface LeftOff { caret: Caret; written: Pick<Caret, "target" | "run">[]; revision: number }

/** A text that is being edited, and what it was when it last had words. All but its words stays as it is. */
interface Edited { key: Key; mark: TextMark }

/** A change that shows and is not kept yet. */
interface Making {
  draft: Draft;
  /** How much of it makes room for the text. What comes behind is the text, which changes with every key. */
  room: number;
  /** The slot that is open for a new clue, and the caret as it is once the slot closes again with nothing in it. */
  opened?: Opened & { back: Caret | null };
}

/** How far a press moves, in cells, before a drag out of its place sets the way. */
const SETS_WAY = 0.05;

const segmenter = new Intl.Segmenter(undefined, { granularity: "grapheme" });
/** The characters of a text as a reader counts them: an accent or a skin tone stays with its letter. */
export const characters = (text: string): string[] => [...segmenter.segment(text)].map(({ segment }) => segment);

export const ARROWS: Readonly<Record<string, Point>> = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };

/** The lines of a pasted text. The break behind the last one begins no other. */
function linesOf(text: string): string[] {
  const lines = text.replace(/\r\n?/g, "\n").split("\n");
  return lines.length > 1 && lines.at(-1) === "" ? lines.slice(0, -1) : lines;
}

export class Typing {
  caret: Caret | null = null;
  /** Whether the last key asked for a slot that there is no room for. */
  full = false;
  /** Longer text that is shown and not yet written. */
  private pending: { text: string; edited?: Edited | undefined } | null = null;
  private making: Making | null = null;
  /** What each character of this run was written on, and where its line began, for Backspace. */
  private written: Pick<Caret, "target" | "run">[] = [];
  /** The last move of the arrows: where the caret went from, and which way, for a second arrow to make it slanted. */
  private arrowed: { caret: Caret; from: Place; arrow: Point } | null = null;

  constructor(
    private readonly document: DesignDocument,
    private readonly settings: TextSettings,
    private readonly drawing: Drawing = "start",
  ) {}

  /** Whether characters go one to a place: not while a text is edited, and never for a free text. */
  get single(): boolean {
    return this.settings.single && !this.edited && !(this.caret && isFree(this.caret.target.place));
  }

  /** Whether typing goes on to the next place, or the caret stays where it was put. */
  get continues(): boolean {
    return this.settings.continues;
  }

  /** What the hidden field holds: the text that waits to be written. */
  get text(): string {
    return this.pending?.text ?? "";
  }

  /** The text whose words are being edited, if it is one that was there before. */
  get edited(): Key | null {
    return this.pending?.edited?.key ?? null;
  }

  /** Whether something shows that is typed and not yet written. */
  get unwritten(): boolean {
    return this.pending !== null && this.making !== null;
  }

  /** Whether the caret stands behind a text: the one that waits, or a clue that is written. */
  get behind(): boolean {
    return this.text !== "" || this.caret?.after === true;
  }

  /**
   * A press, before it is known whether it is a click or a drag. Anywhere but on the caret it writes what was typed and
   * ends the typing, so that letting go puts the caret down there at once, or nowhere where nothing lands. Gives the name
   * that the place has then.
   */
  press(field: Field, place: Place | null): Place | null {
    const { caret } = this;
    if (!caret || (caret.field.id === field.id && caret.target.place === place)) return place;
    if (place !== null) return this.byOpen(place) ? place : this.leave(place);
    this.end();
    return null;
  }

  /**
   * A click puts the caret on a place, writing the way the interface reads, or the way a drag out of the place set. On
   * the caret a click leaves it as it is. With Alt it places a free text there, with Ctrl a second text beside those on
   * the place.
   */
  click(field: Field, place: Place, keys: { alt: boolean; ctrl: boolean }, way: Way | null = null): void {
    const { caret } = this;
    if (keys.alt || keys.ctrl) {
      const at = this.leave(place);
      const target: Target = isFree(at)
        ? { place: at, key: `text|#${this.document.nextNumber()}` }
        : { place: at, key: keyBeside(this.document, this.drawing, at) };
      this.caret = { field: this.now(field), target, way: way ?? firstWay(field.lattice), run: at };
      return;
    }
    if (caret?.field.id === field.id && caret.target.place === place && !way) return;
    this.start(field, place, way ?? firstWay(field.lattice));
  }

  /** The caret on a place, as a click or the keyboard puts it there. */
  start(field: Field, place: Place, way: Way = firstWay(field.lattice)): void {
    if (this.byOpen(place)) {
      this.written = [];
      this.arrowed = null;
      this.caret = { field: this.caret!.field, target: { place }, way, run: place };
      return;
    }
    const name = this.leave(place);
    const now = this.now(field);
    const at = within(now, name);
    this.caret = { field: now, target: { place: at }, way, run: at };
  }

  /** A double click: the text there is edited, and keys add to it. Of several texts on the place, the one given. */
  edit(field: Field, place: Place, chosen?: Key): void {
    const { caret } = this;
    const way = caret?.field.id === field.id && caret.target.place === place ? caret.way : firstWay(field.lattice);
    const at = this.leave(place);
    const named = chosen?.replace(place, () => at);
    // A free text has a number, and where it is does not tell which one it is.
    const keys = isFree(at) && named ? [named] : this.document.at(this.drawing, "text", at);
    const key = named && keys.includes(named) ? named : keys[0];
    this.caret = { field: this.now(field), target: { place: at, ...(key ? { key } : {}) }, way, run: at };
    if (!key) return;
    const mark = this.document.get(this.drawing, key) as TextMark;
    this.pending = { text: mark.text, edited: { key, mark } };
  }

  /**
   * Characters that were typed or put together by an input method, with one character per place. Tells whether the place
   * kept its character and some were ignored.
   */
  type(text: string): boolean {
    this.full = false;
    this.drop();
    let ignored = false;
    for (const character of characters(text)) ignored = !this.one(character) || ignored;
    return ignored;
  }

  /** The text that waits at the caret, as the hidden field holds it. Longer text, or what an input method is composing. */
  show(text: string): void {
    this.full = false;
    if (!this.caret) return;
    const edited = this.pending?.edited;
    if (!text && !edited) return this.drop();
    if (!this.takes()) return;
    // Its look may have changed since the last key. Once it has lost all its words it is there no more, and is remembered.
    if (edited) edited.mark = (this.document.get(this.drawing, edited.key) as TextMark | undefined) ?? edited.mark;
    this.pending ??= { text };
    this.pending.text = text;
    this.put(text || this.keepsPaint ? this.mark(this.caret.target, text) : undefined);
  }

  /** Whether an edited text is a clue that fills its slot, of which the paint stays when its number is taken out. */
  private get keepsPaint(): boolean {
    return this.caret?.field.block !== undefined && this.pending?.edited?.mark.look.backing === "place";
  }

  /** Shows the text that waits as the settings are now, once one of them has changed. An edited text keeps its look. */
  restyle(): void {
    if (this.pending?.text && !this.edited) this.show(this.pending.text);
  }

  /**
   * A key that typing uses. Tells whether it did; otherwise the hidden field takes it. The slant is the way of two arrows
   * held together, if they are.
   */
  key(name: string, shift: boolean, slant: Point | null = null): boolean {
    this.full = false;
    this.settle();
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
        this.go(() => {
          // On a piece of a cut cell Enter goes to the next piece, then to the next cut cell. From a clue it goes to the
          // clues of the next line, also after longer text.
          const { kind } = readPlace(caret.target.place) ?? {};
          if (kind !== "part" && (single || (kind === "cell" && this.alongClues))) this.newLine();
          else this.moveOn(true);
        });
        return true;
      case "Tab":
        if (shift) return false;
        if (continues) this.goOn();
        else this.end();
        return true;
      case " ":
        // With one character per place a space leaves the place as it is, and with Continue goes on to the next.
        if (single) {
          if (continues) this.goOn();
          return true;
        }
        // In longer text it is a character, except in a clue block with Continue, where it goes to the next clue.
        if (!continues || !caret.field.block || this.edited) return false;
        this.goOn();
        return true;
      case "Escape":
        this.end();
        return true;
      case "Backspace": case "Delete":
        if (this.pending?.text) return false;
        this.clear(name === "Backspace");
        return true;
    }
    const arrow = ARROWS[name];
    if (!arrow) return false;
    const { field } = caret;
    // Two arrows held together go slantwise: with Shift to any place that way, without it along a line of cells that
    // runs that way, where one does. The first of them has already moved the caret, so that step is taken back.
    const line = slant && !shift ? wayOfSlant(field.lattice, slant) : null;
    const slanted = shift ? slant : line && headingOf(field.lattice, line);
    const last = this.arrowed?.caret === caret ? this.arrowed : null;
    const from = slanted && last && Math.abs(dot(last.arrow, slant!) - Math.SQRT1_2) < 1e-9 ? last.from : caret.target.place;
    const way = slanted ?? arrow;
    const moved = this.go(() => {
      const place = (shift ? shiftedPlace : arrowPlace)(field, this.divides(), from, way);
      if (place !== null) this.caret = { field, target: { place }, way: single ? wayOfArrow(field.lattice, way) : caret.way, run: place };
    });
    if (!moved) return true;
    this.arrowed = { caret: this.caret!, from, arrow: slanted ? slant! : arrow };
    this.written = [];
    return true;
  }

  /** Whether a pasted text goes to several places. Otherwise it is a part of the longer text at the caret. */
  spreads(text: string): boolean {
    return this.single || text.includes("\t") || (this.continues && this.slot !== null && this.alongClues && /\s/.test(text.trim()));
  }

  /**
   * Pasted text, as one step. Lines go below each other and tabs separate places. With one character per place each
   * character takes a place as well. A space or an empty column leaves its place as it is, and a hole takes a place too,
   * so that every character keeps its column. What falls on a hole is left out, as what lies past the end of a line is.
   * With Continue the caret goes on to where the paste ends; otherwise it stays.
   */
  paste(text: string): void {
    this.full = false;
    this.settle();
    if (!this.caret || !text.trim()) return;
    if (!this.open) this.write();
    const { caret, open, single } = this;
    const draft = this.making?.draft ?? this.document.begin(this.drawing);
    this.making = null;
    if (this.slot && this.alongClues) this.pasteClues(draft, linesOf(text));
    else this.pasteLines(draft, linesOf(text));
    // A slot that was open closes where the paste has left it empty.
    if (open) closeSlot(this.document, draft, this.now(caret.field), open.slot);
    draft.commit();
    this.caret = this.placed(this.caret);
    // Without Continue the caret's place keeps what was pasted there, as it keeps a character typed.
    if (!this.continues && single) this.caret = { ...this.caret, held: true };
  }

  private pasteLines(draft: Draft, lines: readonly string[]): void {
    const { single } = this;
    const caret = this.caret!;
    const first = caret.target;
    let start: Place | null = first.place;
    let way = caret.way;
    let last: Place | null = start;
    let hole = false;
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
    if (!this.continues) return;
    const after = start ?? last ?? caret.run;
    this.caret = { field: caret.field, target: { place: after }, way, run: after };
  }

  /** Takes the caret to another place with the text that waits at it, which shows there instead. */
  carry(place: Place): void {
    const { caret, pending } = this;
    if (!caret || this.edited) return;
    const text = pending?.text ?? "";
    this.drop();
    this.arrowed = null;
    this.caret = { ...caret, target: { place }, run: place, held: false };
    if (text) this.show(text);
  }

  /** Writes what waits at the caret. A slot that is open and still empty closes. */
  write(): void {
    const { pending, slot, keepsPaint } = this;
    if (!pending) return this.close();
    this.pending = null;
    if (!this.making) return;
    // An edited text with nothing left of it goes, and so does its slot.
    if (!pending.text && slot && !keepsPaint) closeSlot(this.document, this.making.draft, this.caret!.field, slot);
    this.keep();
    if (pending.text && slot && this.continues && this.alongClues) this.caret = { ...this.caret!, after: true };
  }

  /**
   * Keeps what was typed so far as one step of the history. An edited text stays the one that is edited, so that its look
   * can change before its words go on. One that has lost all its words goes.
   */
  pause(): void {
    if (this.edited && (this.text || this.keepsPaint)) this.keep();
    else this.write();
  }

  /** Ends the typing: writes what waits, and the caret goes until a click or a key puts it down again. */
  end(): void {
    this.write();
    this.written = [];
    this.arrowed = null;
    this.caret = null;
  }

  /** Ends the typing as `end` does, and tells where it was, for `resume`. */
  leaveOff(): LeftOff | null {
    this.write();
    const { caret, written } = this;
    this.end();
    return caret && { caret, written, revision: this.document.revision };
  }

  /** Goes on where the typing was left off, while the design is still the same. */
  resume({ caret, written, revision }: LeftOff): void {
    if (revision === this.document.revision) [this.caret, this.written] = [caret, written];
  }

  private divides() {
    return cutsIn(this.drawing === "end" ? [this.document.marks("start"), this.document.marks("end")] : [this.document.marks("start")]);
  }

  private mark(target: Target, text: string): TextMark {
    // An edited text keeps its look and all else it has. Only its words change.
    const { edited } = this.pending ?? {};
    if (edited && edited.key === target.key) return { ...edited.mark, text };
    const field = this.document.fields.of(target.place);
    const mark = textMark(this.settings, text, field && backingOutline(field.lattice, target.place));
    // A free text is measured on the sheet and keeps the size it had on the grid it was typed over.
    if (isFree(target.place) && this.caret) mark.look = { ...mark.look, size: mark.look.size * this.caret.field.unit };
    return mark;
  }

  /** Shows a text at the caret, or none. The slot just beyond a clue block becomes a part of it. */
  private put(mark: TextMark | undefined): void {
    if (!this.making) {
      const { slot } = this;
      const caret = this.caret!;
      const draft = this.document.begin(this.drawing);
      const beyond = mark !== undefined && slot !== null && slot.at >= caret.field.block!.depth;
      const deeper = beyond && deepen(this.document, draft, caret.field, slot.line, slot.at + 1);
      if (deeper) this.caret = { ...caret, field: deeper };
      this.making = { draft, room: draft.length };
    }
    const { draft, room } = this.making;
    draft.rewind(room);
    writeText(this.document, draft, this.drawing, this.caret!.target, mark);
  }

  /** Keeps what shows as one step of the history. */
  private keep(): void {
    const { making } = this;
    this.making = null;
    making?.draft.commit();
  }

  /** Takes back what is shown and not written, as when an input method has finished composing. An open slot stays open. */
  private drop(): void {
    const { pending, making } = this;
    if (!pending) return;
    if (making?.opened) making.draft.rewind(making.room);
    else this.dropAll();
    if (!pending.edited) this.pending = null;
  }

  private dropAll(): void {
    this.making?.draft.drop();
    this.making = null;
    if (this.caret) this.caret = this.placed(this.caret);
  }

  /** The grid or clue block as it is now. A clue block is worked out again with every slot it gets or loses. */
  private now(field: Field): Field {
    return (field.block && this.document.fields.get(field.id)) || field;
  }

  private placed(caret: Caret): Caret {
    const field = this.now(caret.field);
    return field === caret.field ? caret : { ...caret, field };
  }

  /**
   * Takes the caret elsewhere, and tells whether it went. What waits is written first. A slot that is open and still
   * empty closes once the caret has left it, and the place it went to gets the name that it has then.
   */
  private go(move: () => void): boolean {
    const { open } = this;
    if (!open) this.write();
    const from = this.caret;
    move();
    if (this.caret === from || !this.caret) return false;
    if (open) {
      this.followClue(open.closed);
      this.dropAll();
    }
    const { field, target } = this.caret;
    const place = within(field, target.place);
    if (place !== target.place) this.caret = { ...this.caret, target: { place }, run: place };
    return true;
  }

  /**
   * On to the next place, except from a slot that is open for a clue and still empty. Where a clue fills its whole slot
   * with a paint, it needs no number, so an empty slot gets one without.
   */
  private goOn(): void {
    if (this.isEmpty && this.settings.backing === "place") {
      const { target, run } = this.caret!;
      this.put(this.mark(target, ""));
      this.keep();
      if (this.single) this.written.push({ target, run });
    }
    if (!this.open) this.go(() => this.moveOn());
  }

  /**
   * One character with one character per place: written at once, after which the caret moves on with Continue. Without
   * it the place keeps the character, and the next ones are ignored. Tells whether the character was taken.
   */
  private one(character: string): boolean {
    const { caret, continues } = this;
    if (!caret) return true;
    if (character === " " || character === "\t") {
      if (continues) this.goOn();
      return true;
    }
    if (character === "\n" || character === "\r") {
      if (continues) this.go(() => this.newLine());
      else this.end();
      return true;
    }
    if (caret.held) return false;
    if (!this.takes()) return true;
    const { target, run } = this.caret!;
    this.put(this.mark(target, character));
    this.keep();
    if (!continues) {
      this.caret = { ...this.caret!, held: true };
      return true;
    }
    this.written.push({ target, run });
    // Behind a clue the caret waits. The next one gets its slot when it is typed, and not before.
    if (this.slot && this.alongClues) this.caret = { ...this.caret!, after: true };
    else this.go(() => this.moveOn());
    return true;
  }

  /**
   * The caret goes on to the next place, or to the start of the next line where its line ends. With `totals`, as Enter
   * on a piece of a cut cell, it goes past the cells that are not cut. In End it goes past what Start has a text on.
   */
  private moveOn(totals = false): void {
    const { caret } = this;
    if (!caret) return;
    if (this.slot && this.alongClues) return this.nextClue();
    const next = isFree(caret.target.place) ? null : this.past(nextPlace(caret.field, this.divides(), caret.target.place, caret.way, { totals }), totals);
    if (!next) return this.newLine();
    this.caret = { ...caret, target: { place: next.place }, way: next.way };
  }

  /** A place of the line that typing goes along, or the next one after it that has no text of Start, or null where the line ends. */
  private past(from: { place: Place; way: Way } | null, totals = false): { place: Place; way: Way } | null {
    const passed = new Set<Place>();
    let next = from;
    while (next && this.drawing === "end" && hasGiven(this.document, next.place)) {
      // A line of cells can come back to where it began.
      if (passed.has(next.place)) return null;
      passed.add(next.place);
      next = nextPlace(this.caret!.field, this.divides(), next.place, next.way, { totals });
    }
    return next;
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
    let line = nextLine(caret.field, this.divides(), caret.run, caret.way);
    let next = line === null ? null : this.past({ place: line, way: caret.way });
    // A line that Start has filled has nowhere to type.
    while (line !== null && !next) {
      line = nextLine(caret.field, this.divides(), line, caret.way);
      next = line === null ? null : this.past({ place: line, way: caret.way });
    }
    if (line === null || !next) return;
    // Where clues make room, a line that has some begins with its first. Any other begins as far out as the one before.
    const slot = this.slot && this.alongClues ? slotAt(caret.field, line) : null;
    const first = slot && firstClue(this.document, caret.field, slot.line, this.outward);
    this.caret = { ...caret, target: { place: first ? this.cell(first) : next.place }, way: next.way, run: line, after: false };
  }

  // ---- Clues that make room --------------------------------------------------------------------------------------------

  /** The slot of the caret in a clue block whose clues make room. In End none do, as the clues of Start stay where they are. */
  private get slot(): Slot | null {
    const { caret } = this;
    if (!caret || this.drawing === "end" || !shifts(caret.field) || readPlace(caret.target.place)?.kind !== "cell") return null;
    return slotAt(caret.field, caret.target.place);
  }

  /** Whether typing goes along the clues of a line, and not from line to line. */
  private get alongClues(): boolean {
    const { caret } = this;
    return caret !== null && caret.field.lattice.reads === caret.way.axis;
  }

  /** Whether typing goes out from the grid or toward it. From line to line it counts as the clues are read. */
  private get outward(): Outward {
    const { field, way } = this.caret!;
    const { dir } = this.alongClues ? way : firstWay(field.lattice);
    return field.block!.end === "start" ? (-dir as Outward) : dir;
  }

  private cell({ line, at }: Slot): Cell {
    return this.caret!.field.lattice.cell(line, at);
  }

  /** The slot that is open for a new clue, as long as nothing is typed in it. */
  private get open(): NonNullable<Making["opened"]> | null {
    return (!this.pending && this.making?.opened) || null;
  }

  /**
   * Whether a place is the open slot or another clue of its line. A click on one leaves the slot open until a key is
   * pressed, so that a clue does not move away between the two clicks of a double click.
   */
  private byOpen(place: Place): boolean {
    const { open, caret } = this;
    const slot = open && slotAt(caret!.field, place);
    if (!slot || slot.line !== open.slot.line) return false;
    return slot.at === open.slot.at || hasClue(this.document, caret!.field, slot);
  }

  /** Ends the typing, and tells the name that a place has then: clues that made room for another one go back. */
  private leave(place: Place): Place {
    const name = this.open?.closed(place) ?? place;
    this.end();
    return name;
  }

  /** Once a key is pressed on another clue, the slot that is open beside it closes. */
  private settle(): void {
    const { open, caret } = this;
    if (open && caret && caret.target.place !== this.cell(open.slot)) this.close();
  }

  /** Closes a slot that is open and still empty. The caret goes back to where it came from, or stays on its clue. */
  private close(): void {
    const { open, caret } = this;
    if (!open || !caret) return;
    if (caret.target.place === this.cell(open.slot)) this.caret = open.back;
    else this.followClue(open.closed);
    this.dropAll();
  }

  /** Keeps the caret on its clue when an open slot closes. Where its line began stays the same slot, unless it began with that clue. */
  private followClue(closed: Opened["closed"]): void {
    const { target, run } = this.caret!;
    const place = closed(target.place);
    this.caret = { ...this.caret!, target: { ...target, place }, run: run === target.place ? place : run };
  }

  /** Makes the caret ready for a text: behind a clue it goes on to the next one first. Tells whether there is room. */
  private takes(): boolean {
    this.settle();
    if (this.caret?.after) this.nextClue();
    return !this.caret?.after;
  }

  /** On to the next slot of the line. Behind the last clue one opens where none is left. From an empty slot none does. */
  private nextClue(): void {
    const { caret, slot } = this;
    if (!caret || !slot) return;
    if (!hasClue(this.document, caret.field, slot)) {
      const at = slot.at + this.outward;
      if (at >= 0 && at < caret.field.block!.depth) this.caret = { ...caret, target: { place: this.cell({ line: slot.line, at }) } };
      return;
    }
    const draft = this.document.begin(this.drawing);
    this.step(draft, nextSlot(this.document, draft, caret.field, slot, this.outward), { ...caret, after: true });
  }

  /** The caret goes to a slot, which may have been opened for it. Where there is no room for one, it goes back. */
  private step(draft: Draft, next: { field: Field; slot: Slot; opened?: Opened } | null, back: Caret | null): void {
    if (next?.opened) this.making = { draft, room: draft.length, opened: { ...next.opened, back } };
    else draft.drop();
    if (!next) {
      this.full = true;
      this.caret = back && this.placed(back);
      return;
    }
    const { way, run } = this.caret!;
    this.caret = { field: next.field, target: { place: next.field.lattice.cell(next.slot.line, next.slot.at) }, way, run };
  }

  /** Whether the caret is in a slot without a clue. */
  private get isEmpty(): boolean {
    return this.slot !== null && this.alongClues && !hasClue(this.document, this.caret!.field, this.slot);
  }

  /** Back from an empty slot to the last clue before it, where there is one. */
  private goBack(): boolean {
    const { open, slot } = this;
    if (open) {
      if (open.back) this.close();
      return open.back !== null;
    }
    const { field } = this.caret!;
    for (let at = slot!.at - this.outward; at >= 0 && at < field.block!.depth; at -= this.outward) {
      const before = { line: slot!.line, at };
      if (!hasClue(this.document, field, before)) continue;
      this.caret = { ...this.caret!, target: { place: this.cell(before) }, after: true };
      return true;
    }
    return false;
  }

  /**
   * Backspace and Delete where no text waits. With Continue, Backspace takes back the last character of the run, and from
   * a slot that is still empty it goes back to the clue before.
   */
  private clear(back: boolean): void {
    const run = back && this.single && this.continues;
    if (this.pending) this.pending = null;
    else {
      if (this.open || (back && this.isEmpty)) {
        if (!back || !this.goBack()) return;
        if (!run || !this.written.length) return;
      }
      // The place takes a character again.
      this.caret = { ...this.caret!, ...(run ? this.written.pop() : {}), held: false, after: false };
    }
    this.put(undefined);
    const { slot } = this;
    const caret = this.caret!;
    const gone = slot !== null && !hasClue(this.document, caret.field, slot);
    if (gone) closeSlot(this.document, this.making!.draft, caret.field, slot);
    this.keep();
    // The others have closed up. Another clue can be typed there as long as the caret stays.
    if (!gone || !hasClue(this.document, caret.field, slot)) return;
    const before = this.outward < 0 ? slot.at : slot.at - 1;
    const draft = this.document.begin(this.drawing);
    const made = openSlot(this.document, draft, caret.field, slot);
    this.step(draft, made && { ...made, slot }, before < 0 ? null : { ...caret, target: { place: this.cell({ line: slot.line, at: before }) }, after: true });
  }

  /**
   * Clues pasted where they make room: each line of the text is a stack, and tabs separate the clues. So do spaces with
   * Continue, where Space goes to the next clue, and with one character per place every character is a clue. One line
   * begins at the caret, as typing does. In a list of several each stack ends against the grid.
   */
  private pasteClues(draft: Draft, lines: readonly string[]): void {
    const { single, continues } = this;
    const caret = this.caret!;
    let { field } = caret;
    let slot = this.slot!;
    let target: Target | null = caret.after ? null : caret.target;
    let { run } = caret;
    const way = this.outward;
    const start = (line: number) => {
      slot = firstClue(this.document, field, line, way) ?? { line, at: 0 };
      run = field.lattice.cell(line, 0);
      target = { place: field.lattice.cell(line, slot.at) };
    };
    if (lines.length > 1 && !firstClue(this.document, field, slot.line, way)) start(slot.line);
    for (const [i, line] of lines.entries()) {
      if (i > 0) {
        const below = nextLine(field, this.divides(), field.lattice.cell(slot.line, slot.at), caret.way);
        if (below === null) break;
        start(slotAt(field, below)!.line);
      }
      const parts = single ? characters(line) : line.split(continues ? /\s+/ : "\t");
      for (const part of parts.filter((one) => one.trim())) {
        if (!target) {
          const next = nextSlot(this.document, draft, field, slot, way);
          if (!next) {
            this.full = true;
            break;
          }
          ({ field, slot } = next);
          target = { place: field.lattice.cell(slot.line, slot.at) };
        }
        if (slot.at >= field.block!.depth) field = deepen(this.document, draft, field, slot.line, slot.at + 1) ?? field;
        writeText(this.document, draft, this.drawing, target, this.mark(target, part));
        target = null;
      }
    }
    this.caret = { field, target: { place: field.lattice.cell(slot.line, slot.at) }, way: caret.way, run, after: continues && target === null };
    this.written = [];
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
    this.place = typing.press(ground.field, tool.aim(ground, from, keys));
    this.at = from;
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
