import type { TextLook } from "../document/design";
import { DesignDocument } from "../document/document";
import { eraseText, textOf, writeText } from "../document/texts";
import { cellTowards, stepped, wayOf, type Arrow, type Standing } from "../geometry/arrows";
import type { Field } from "../geometry/fields";
import type { Cell, Point } from "../geometry/names";
import { paintStroke } from "../strokes/paint";
import { characters } from "../tools/typing";
import { answerText, matches, type Proposal } from "./proposal";
import { KEYS, type BrushName } from "./brushes";
import { clueAt, draw, targetAt } from "./draw";
import type { Pen } from "./paths";
import { pathStroke } from "./trace";
import { Divider, WASHES } from "./divide";

export type Tool = "Write" | BrushName | Pen["name"] | "Divide";

export type Result = "match" | "different" | "nothing" | null;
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
  active: Tool | undefined;
  private readonly picked = new Map<Tool, number>();

  constructor(design: DesignDocument, readonly proposal: Proposal) {
    this.sheet = new DesignDocument({
      id: design.id, title: design.title, rules: design.rules, colours: [], grids: new Map(design.grids),
      start: new Map(design.marks("start")), end: new Map(),
    });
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
  }

  get cursor(): Cell | undefined { return this.standing?.place; }
  get brush() { return this.proposal.brushes.find(({ name }) => name === this.active); }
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

  /** Selection and erasing walk the same path. Backing up takes back one visit in either case. */
  drag(field: Field, point: Point, right: boolean, extend: boolean) {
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
      const draft = this.sheet.begin("end");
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
    const revision = this.sheet.revision;
    const draft = right ? this.sheet.begin("end") : null;
    const before = this.selected;
    const cursor = this.standing;
    const path: Cell[] = [];
    const selectPath = () => {
      if (right) return;
      const cells = new Set(extend ? before : []);
      for (const cell of path) {
        cells.delete(cell);
        cells.add(cell);
      }
      this.select([...cells]);
    };
    const stroke = paintStroke(draft ?? {
      get length() { return path.length; },
      rewind(length) { path.length = length; },
    }, field.lattice, point, false, () => false, (cell) => {
      if (!field.cells.has(cell) || !this.canWrite(cell)) return;
      if (draft) eraseText(this.sheet, draft, "end", cell);
      else path.push(cell);
    }, false);
    selectPath();
    return {
      move: (to: Point) => {
        stroke.move(to);
        selectPath();
      },
      finish: (cancel = false) => {
        if (cancel) {
          draft?.drop();
          this.select(before, cursor ?? undefined);
        } else if (draft) {
          draft.commit();
          this.growing = false;
          this.changed(revision);
        }
      },
    };
  }

  /** One character goes to the whole selection. In a long answer the first replaces, later ones append. */
  type(input: string): void {
    if (this.active !== "Write") {
      if (input.length === 1) this.pick(KEYS.indexOf(input.toLowerCase()));
      return;
    }
    const { write } = this.proposal;
    if (!write || !this.selected.length) return;
    const text = input === " " ? input : answerText(input);
    const parts = characters(text);
    if (!parts.length || (!write.long && parts.length > 1)) return;
    const taken = parts.map((part) => write.choices.includes(part) ? part : part.toUpperCase());
    if (!taken.every((c) => write.choices.includes(c))) return;
    const value = taken.join("");
    const clear = !write.long && this.selected.every((cell) => this.text(cell) === value);
    this.replace((old) => clear ? "" : write.long && this.growing ? old + value : value);
    this.growing = write.long;
  }

  clear(backspace = false): void {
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
    }, "end");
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
      }, "end");
      this.select([]);
      this.nextEmpty();
    } else this.sheet[action]();
    this.changed(revision);
  }
}
