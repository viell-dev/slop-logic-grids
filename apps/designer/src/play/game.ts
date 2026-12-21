import { kindOf, placeOf, type AnswerKind, type Key, type TextLook } from "../document/design";
import { characters } from "../document/characters";
import { DesignDocument, type PlayHistory } from "../document/document";
import { eraseText, textOf, writeText } from "../document/texts";
import { cellTowards, stepped, wayOf, type Arrow, type Standing } from "../geometry/arrows";
import type { Field } from "../geometry/fields";
import type { Cell, Point } from "../geometry/names";
import { distance } from "../geometry/shape";
import { paintStroke } from "../strokes/paint";
import { answerText, fold, matches, sameText, type Proposal } from "./proposal";
import { KEYS, locked, type BrushName, type BrushPlace } from "./brushes";
import { clueAt, cluesAt, draw, targetAt } from "./draw";
import { pathStroke, sideAt } from "./trace";
import { Divider, WASHES } from "./divide";
import { Guides } from "./guides";
import { clearNote, COLOURS, WRITING, note, type Mode, type Writing } from "./notes";

export type Tool = AnswerKind;

export type Result = "match" | "different" | "nothing" | null;
export interface Progress {
  history: PlayHistory;
  selected: Cell[];
  standing: Standing | null;
  active?: Tool;
  picked: [Tool, number][];
  aims?: [BrushName, BrushPlace][];
  mode: Mode | null;
  several?: Writing;
  growing: boolean;
  hideNotes: boolean;
  divide: { mode: Divider["mode"]; next: number };
}
const INK: TextLook = { ink: "#2f6fbf", face: "sans", weight: 400, size: 0.6, backing: "halo" };

/** A game has its own sheet and history. Its upper drawing starts empty. The author's End never goes on it. */
export class Game {
  readonly sheet: DesignDocument;
  private readonly cells: Cell[] = [];
  private standing: Standing | null = null;
  private growing = false;
  selected: Cell[] = [];
  result: Result = null;
  auto = false;
  readonly tools: Tool[] = [];
  readonly divider = new Divider();
  readonly guides: Guides;
  private single: Mode = "Answer";
  private several: Writing = "Corner";
  hideNotes = false;
  get multipleMode(): Mode { return this.single === "Answer" ? this.several : this.single; }
  get mode(): Mode { return this.selected.length > 1 ? this.multipleMode : this.single; }
  get hidden(): boolean { return this.hideNotes || this.result === "match"; }
  active: Tool | undefined;
  private readonly picked = new Map<Tool, number>();
  private readonly aims = new Map<BrushName, BrushPlace>();

  constructor(design: DesignDocument, readonly proposal: Proposal, saved?: Progress) {
    this.sheet = new DesignDocument({
      id: design.id, title: design.title, rules: design.rules, colours: [], grids: new Map(design.grids),
      start: new Map(design.marks("start")), end: new Map(),
    }, saved?.history);
    this.guides = new Guides(this.sheet);
    const { write } = proposal;
    if (write) this.tools.push("Write");
    for (const brush of proposal.brushes) this.tools.push(brush.name);
    for (const pen of proposal.pens) this.tools.push(pen.name);
    if (proposal.division) this.tools.push("Divide");
    this.active = this.tools[0];
    if (write) for (const id of write.grids) {
      // Arrows can stop on a given. Tab continues from its position in reading order.
      for (const cell of this.sheet.fields.get(id)!.cells) this.cells.push(cell);
    }
    if (saved) {
      for (const [name, place] of saved.aims ?? []) {
        if (proposal.brushes.some((brush) => brush.name === name && brush.lands.has(place))) this.aims.set(name, place);
      }
      for (const [tool, choice] of saved.picked) {
        this.active = tool;
        this.pick(choice);
      }
      this.active = saved.active && this.tools.includes(saved.active) ? saved.active : this.tools[0];
      this.select(saved.selected, saved.standing ?? undefined);
      // Older games stored null for the automatic choice and one mode for every explicit choice.
      this.single = saved.mode ?? "Answer";
      this.several = saved.several ?? (saved.mode === "Answer" ? "Answer" : "Corner");
      this.growing = saved.growing;
      this.hideNotes = saved.hideNotes;
      this.divider.mode = saved.divide.mode;
      this.divider.next = saved.divide.next;
    }
  }

  progress(): Progress {
    return {
      history: this.sheet.playHistory(), selected: this.selected, standing: this.standing, active: this.active,
      picked: [...this.picked], mode: this.single, several: this.several, growing: this.growing, hideNotes: this.hideNotes,
      ...(this.aims.size && { aims: [...this.aims] }),
      divide: { mode: this.divider.mode, next: this.divider.next },
    };
  }

  get cursor(): Cell | undefined { return this.standing?.place; }
  get editing(): Cell[] | undefined { return this.growing ? this.selected : undefined; }
  setMultipleMode(mode: Writing): void {
    this.several = mode;
    this.growing = false;
  }

  /** With Answer for one cell, switching modes on several cells changes only their own choice. */
  setMode(mode: Mode): void {
    if (this.selected.length > 1 && mode !== "Colour" && (this.single === "Answer" || mode === "Answer")) {
      this.single = "Answer";
      this.setMultipleMode(mode);
      return;
    }
    this.single = mode;
    this.growing = false;
  }
  cycle(back = false): void {
    const mode = this.mode;
    if (mode === "Colour") return this.setMode(back ? "Centre" : "Answer");
    const i = WRITING.indexOf(mode);
    this.setMode(WRITING[(i + (back ? -1 : 1) + WRITING.length) % WRITING.length]!);
  }

  /** Look only at visible writing. A given can take the cursor without becoming writable. */
  matchingCells(): Cell[] {
    const { cursor, proposal: { write } } = this;
    if (!this.guides.helpers.matching || this.active !== "Write" || !cursor || !write || this.selected.length > 1) return [];
    const value = write.given.get(cursor) ?? this.text(cursor);
    if (!value) return [];
    const cells: Cell[] = [];
    const matchesValue = (text: string) => sameText(text, value, !!this.proposal.reading.answers?.Write?.ignoreCase);
    for (const [cell, given] of write.given) if (matchesValue(given)) cells.push(cell);
    for (const [key, mark] of this.marks) if ("text" in mark && matchesValue(mark.text)) cells.push(placeOf(key));
    if (!this.hidden) for (const [cell, notes] of this.sheet.notes) {
      if (!this.text(cell) && (notes.corner?.some(matchesValue) || notes.centre?.some(matchesValue))) cells.push(cell);
    }
    return cells;
  }

  /** Count what stands on the sheet, right or wrong. Never consult the author's answer. */
  usedUp(): Set<string> {
    const { write } = this.proposal;
    if (!write?.greyAfter || !this.guides.helpers.grey) return new Set();
    const count = new Map<string, number>();
    const compare = this.proposal.reading.answers?.Write?.ignoreCase ? fold : (key: string) => key;
    const add = (word: string) => {
      for (const key of characters(word).map(compare)) count.set(key, (count.get(key) ?? 0) + 1);
    };
    for (const word of write.given.values()) add(word);
    for (const mark of this.marks.values()) if ("text" in mark) add(mark.text);
    return new Set(write.choices.filter((key) => (count.get(compare(key)) ?? 0) >= write.greyAfter!));
  }
  get aim() {
    return this.active === "Place" || this.active === "Shade" ? this.aims.get(this.active) : undefined;
  }
  aimAt(place: string) {
    const brush = this.proposal.brushes.find((one) => one.name === this.active);
    if (!brush) return;
    const target = [...brush.lands].find((item) => item === place);
    if (target) this.aims.set(brush.name, target);
    else this.aims.delete(brush.name);
  }
  /** Auto goes to the piece under the pointer. A solver may also need the whole cell under that piece. */
  get brush() {
    const brush = this.proposal.brushes.find(({ name }) => name === this.active);
    return brush && this.aim ? { ...brush, lands: new Set([this.aim]) } : brush;
  }
  get pen() { return this.proposal.pens.find(({ name }) => name === this.active); }
  get choice(): number { return this.active && this.active !== "Write" ? this.picked.get(this.active) ?? 1 : 0; }
  use(tool: Tool): void {
    if (!this.tools.includes(tool)) return;
    this.active = tool;
    this.growing = false;
    if (tool === "Write" && !this.cursor) this.nextEmpty();
  }

  pick(index: number): void {
    if (this.active === "Divide" && index >= 0 && index <= WASHES.length + 1) this.picked.set("Divide", index);
    const tool = this.brush ?? this.pen;
    if (tool && index >= 0 && index <= tool.choices.length) this.picked.set(tool.name, index);
  }

  clue(field: Field, point: Point, shift = false): number {
    const brush = this.brush;
    return brush ? clueAt(this.sheet, field, point, brush, shift) : 0;
  }
  get marks() { return this.sheet.marks("end"); }
  text(cell: Cell): string { return textOf(this.sheet, "end", { place: cell }); }

  private canWrite(cell: Cell): boolean {
    const { write } = this.proposal;
    return !!write && !write.given.has(cell) && !write.skip.has(cell);
  }

  check(): void {
    this.result = !this.proposal.ready ? "nothing" : matches(this.proposal, this.marks, this.sheet.walls) ? "match" : "different";
  }

  tellWhenSolved(on: boolean): void {
    this.auto = on;
    if (on && matches(this.proposal, this.marks, this.sheet.walls)) this.result = "match";
  }

  private changed(revision: number): void {
    if (revision === this.sheet.revision) return;
    this.result = this.auto && matches(this.proposal, this.marks, this.sheet.walls) ? "match" : null;
  }

  private select(cells: Cell[], standing?: Standing): void {
    this.growing = false;
    this.selected = cells;
    const last = cells.at(-1);
    this.standing = standing ?? (last ? { place: last } : null);
  }

  deselect(): void { this.select([]); }

  /** Travel over givens and stops with the arrows. They take no input, even in a larger selection. */
  arrow(arrow: Arrow, extend: boolean): void {
    if (!this.standing) return this.nextEmpty();
    const field = this.sheet.fields.of(this.standing.place)!;
    const next = stepped(this.standing, wayOf(arrow), (from, way) => cellTowards(field.lattice, from, way));
    if (!next || !field.cells.has(next.place)) return;
    const cells = extend ? this.selected.filter((cell) => cell !== next.place) : [];
    if (this.canWrite(next.place)) cells.push(next.place);
    this.select(cells, next);
  }

  nextEmpty(back = false): void {
    const { cells, cursor } = this;
    const index = cursor ? cells.indexOf(cursor) : -1;
    const start = index < 0 && back ? 0 : index;
    for (let step = 1; step <= cells.length; step++) {
      const cell = cells[(start + cells.length + (back ? -step : step)) % cells.length]!;
      if (this.canWrite(cell) && !this.text(cell)) return this.select([cell]);
    }
    if (!cursor) {
      const first = cells.find((cell) => this.canWrite(cell));
      if (first) this.select([first]);
    }
  }

  private printedClue(field: Field, point: Point, shift: boolean): Key | undefined {
    const { write, division } = this.proposal;
    const cell = field.lattice.cellAt(point);
    if (this.active === "Write" && write?.grids.includes(field.id) && cell && this.canWrite(cell)) return;
    if (this.active === "Divide" && division?.grids.includes(field.id) && cell && field.cells.has(cell)) return;
    if (this.pen?.grids.includes(field.id) && sideAt(field, point)) return;
    if (this.brush) {
      const target = targetAt(this.sheet, field, point, this.brush, shift);
      if (target && !locked(this.brush, target)) return;
    }
    const items = cluesAt(this.sheet, field, point, !!this.pen);
    return (items.find(({ key }) => kindOf(key) !== "fill") ?? items[0])?.key;
  }

  drag(field: Field, point: Point, right: boolean, extend: boolean) {
    const clue = right && this.printedClue(field, point, extend);
    const stroke = this.stroke(field, point, right, extend);
    if (!clue) return stroke;
    let moved = false;
    return {
      move: (to: Point, shift = false) => {
        moved ||= distance(point, to) > 0.1;
        stroke?.move(to, shift);
      },
      finish: (cancel = false) => {
        stroke?.finish(cancel || !moved);
        if (cancel || moved) return;
        const revision = this.sheet.revision;
        this.sheet.edit((draft) => draft.set("crossed", clue, this.sheet.crossed.has(clue) ? undefined : true), "end");
        this.changed(revision);
      },
    };
  }

  /** Selection and erasing walk the same path. Shift keeps every cell visited, even on the way back. */
  private stroke(field: Field, point: Point, right: boolean, extend: boolean) {
    const { brush, pen } = this;
    const division = this.active === "Divide" && this.proposal.division;
    if (brush || pen || division) {
      const pick = brush && !right && this.clue(field, point, extend);
      if (pick) {
        this.pick(pick);
        return null;
      }
      if (brush ? !targetAt(this.sheet, field, point, brush, extend) : !(division || pen!).grids.includes(field.id)) return null;
      const revision = this.sheet.revision;
      // These are solver moves. End's automatic removal of repeats would discard an answer over identical scenery.
      const draft = this.sheet.begin(null);
      const stroke = division
        ? this.divider.start(this.sheet, draft, field, point, division, this.choice, right, extend)
        : brush
        ? draw(this.sheet, draft, field, point, brush, brush.choices[this.choice - 1], right, extend)
        : pathStroke(this.sheet, draft, field, point, pen!, this.choice, right, extend);
      return {
        move: (to: Point, shift = false) => stroke.move(to, !brush && shift),
        finish: (cancel = false) => {
          if (cancel) draft.drop();
          else {
            draft.commit();
            this.changed(revision);
          }
        },
      };
    }
    const first = field.lattice.cellAt(point);
    if (!first || !field.cells.has(first) || !this.proposal.write?.grids.includes(field.id)) return null;
    if (!right) return this.selectStroke(field, point, first, extend);
    const revision = this.sheet.revision;
    const draft = this.sheet.begin(null);
    const stroke = paintStroke(draft, field.lattice, point, false, () => false, (cell) => {
      if (!field.cells.has(cell) || !this.canWrite(cell)) return;
      if (this.mode !== "Answer") clearNote(draft, cell, this.mode);
      else eraseText(this.sheet, draft, "end", cell);
    }, false);
    return {
      move: (to: Point) => stroke.move(to),
      finish: (cancel = false) => {
        if (cancel) return draft.drop();
        draft.commit();
        this.growing = false;
        this.changed(revision);
      },
    };
  }

  private selectStroke(field: Field, point: Point, first: Cell, extend: boolean) {
    const before = this.selected;
    const cursor = this.standing;
    const remove = extend && before.includes(first);
    const toggle = !extend && (before.includes(first) || (!before.length && cursor?.place === first));
    const path: Cell[] = [];
    let moved = false;
    const selectPath = () => {
      const cells = new Set(extend ? before : []);
      for (const cell of path) {
        cells.delete(cell);
        if (!remove) cells.add(cell);
      }
      this.select([...cells], !extend && !path.length ? { place: first } : undefined);
    };
    const stroke = paintStroke({
      get length() { return path.length; },
      rewind(length) { if (!extend) path.length = length; },
    }, field.lattice, point, false, () => false, (cell) => {
      if (field.cells.has(cell) && this.canWrite(cell)) path.push(cell);
    }, false);
    selectPath();
    return {
      move: (to: Point) => {
        stroke.move(to);
        moved ||= stroke.moved;
        selectPath();
      },
      finish: (cancel = false) => {
        if (cancel) this.select(before, cursor ?? undefined);
        else if (toggle && !moved) this.deselect();
      },
    };
  }

  /** One character goes to the whole selection. In a long answer the first replaces, later ones append. */
  type(input: string, mode = this.mode): void {
    if (this.active !== "Write") {
      if (input.length === 1) this.pick(KEYS.indexOf(input.toLowerCase()));
      return;
    }
    const { write } = this.proposal;
    if (!write || !this.selected.length) return;
    if (mode === "Colour") {
      const colour = COLOURS[Number(input) - 1]?.[1];
      if (colour) this.writeNote(mode, colour);
      else if (input === "0") this.clear(false, mode);
      return;
    }
    const text = input === " " ? input : answerText(input);
    const parts = characters(text);
    if (!parts.length || ((!write.long || mode !== "Answer") && parts.length > 1)) return;
    const taken: string[] = [];
    for (const part of parts) {
      if (write.choices.includes(part)) taken.push(part);
      else if (this.proposal.reading.answers?.Write?.ignoreCase) {
        const key = write.choices.find((key) => fold(part) === fold(key));
        if (!key) return;
        taken.push(key);
      } else if (write.choices.includes(part.toUpperCase())) taken.push(part.toUpperCase());
      else return;
    }
    const value = taken.join("");
    if (mode !== "Answer") return this.writeNote(mode, value);
    const clear = !write.long && this.selected.every((cell) => this.text(cell) === value);
    this.replace((old) => clear ? "" : write.long && this.growing ? old + value : value);
    this.growing = write.long;
  }

  private writeNote(mode: Exclude<Mode, "Answer">, value: string): void {
    this.growing = false;
    const revision = this.sheet.revision;
    this.sheet.edit((draft) => note(draft, this.selected, mode, value, this.proposal.write!.choices), "end");
    this.changed(revision);
  }

  clear(backspace = false, mode = this.mode): void {
    if (mode !== "Answer") {
      const revision = this.sheet.revision;
      this.sheet.edit((draft) => {
        for (const cell of this.selected) clearNote(draft, cell, mode);
      }, "end");
      this.changed(revision);
      return;
    }
    const shorten = backspace && this.proposal.write?.long;
    this.replace((old) => shorten ? characters(old).slice(0, -1).join("") : "");
    this.growing = !!shorten;
  }

  private replace(value: (old: string) => string): void {
    const revision = this.sheet.revision;
    this.sheet.edit((draft) => {
      for (const place of this.selected) {
        const text = value(this.text(place));
        writeText(this.sheet, draft, "end", { place }, text ? { text, look: INK } : undefined);
      }
    }, null);
    this.changed(revision);
  }

  history(action: "undo" | "redo" | "restart"): void {
    const revision = this.sheet.revision;
    this.growing = false;
    if (action === "restart") {
      this.sheet.edit((draft) => {
        for (const key of this.marks.keys()) draft.set("end", key, undefined);
        for (const key of this.sheet.crosses.keys()) draft.set("crosses", key, undefined);
        for (const key of this.sheet.walls.keys()) draft.set("walls", key, undefined);
        for (const key of this.sheet.notes.keys()) draft.set("notes", key, undefined);
        for (const key of this.sheet.crossed.keys()) draft.set("crossed", key, undefined);
      }, "end");
      this.select([]);
      this.single = "Answer";
      this.several = "Corner";
      this.nextEmpty();
    } else this.sheet[action]();
    this.changed(revision);
  }
}
