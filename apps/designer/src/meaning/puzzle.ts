/** Turns a drawing into the file of a puzzle for the engine, and what the engine says back into marks and cells. */
import type { AreaMark, Key, LineMark, MeantRule, TextMark, Tree } from "../document/design";
import type { DesignDocument } from "../document/document";
import { gridOf, readPlace, type Cell, type Place } from "../geometry/names";
import { across, sidesOf } from "../geometry/shape";
import { placeOfMark } from "../sheet/markShapes";
import type { Drawn } from "./drawn";
import { cellsAt, type Entered, type Layer, type Value } from "./entered";

/** Some marks with the word for one of them, as it stands in the sentence of a rule. */
export interface Named extends Drawn { word: string }
export interface Spot { cells: Cell[]; keys: Key[] }

/** The number of an item in its set. */
const NUMBER = "number";
/** Words of the engine that no marks can be called by, so that a word in a rule stands for one thing. */
const TAKEN = [NUMBER, "any", "cell", "side", "corner", "inner side", "inner corner", "row", "column", "puzzle", "where", "line", "area"];

type Mark = { on: string; at: Place[] | Record<Place, number> };
type Item = { cells: Place[]; number?: number | null };

/** What each layer holds, in the order of what is entered. */
export type Values = ReadonlyMap<Place, Value>[];

/** The lines of the engine by the word it has for them, and the axis of ours. */
const LINES: Record<string, Record<string, string>> = {
  square: { row: "x", column: "y" },
  triangle: { row: "r", "falling strip": "q", "rising strip": "s" },
};

export class Puzzle {
  /** Everything but the rules. */
  private readonly board: Record<string, unknown>;
  /** The names in the file by those in the design, and the other way round. */
  private readonly names = new Map<string, string>();
  private readonly refs = new Map<string, string>();
  private readonly items = new Map<string, Spot>();
  /** Marks that rules can't speak about, by their sort: those that lie elsewhere than on the grid. */
  readonly outside = new Map<string, number>();
  /** Sorts whose cells have an order. */
  private readonly ordered = new Set<string>();
  /** What the engine calls the layers, in the order of what is entered. */
  private readonly layers: string[] = [];

  constructor(private readonly document: DesignDocument, readonly entered: Entered, drawn: readonly Named[]) {
    const { grid } = entered;
    const marks: Record<string, Mark> = {};
    const sets: Record<string, Item[]> = {};
    const layers: Record<string, unknown> = {};
    const areas: Record<string, { walls: string }> = {};
    for (const { tool, word, on, places, numbers, names, empty, area } of entered.layers) {
      // Rules speak about the areas of the player, and never about their walls.
      const name = this.name(`@${tool}${area === undefined ? "" : " walls"}`, word);
      if (area !== undefined) areas[this.name(`@${tool}`, area)] = { walls: name };
      const some = on === "cell" && places.length < grid.cells.size ? this.name(`@${tool} cells`, `${word} cell`) : null;
      if (some) marks[some] = { on, at: places.map(short) };
      layers[name] = { on: some ? { given: some } : on, ...(names ? { names } : numbers && { values: numbers }), ...(empty && { empty }) };
      this.layers.push(name);
    }
    for (const one of drawn) {
      const name = this.name(`@${one.id}`, one.word);
      const { kind } = one.sort;
      if (kind === "area" || kind === "line") sets[name] = this.itemsOf(one, name);
      else marks[name] = this.markOf(one);
    }
    this.board = {
      version: 1,
      grid: { kind: grid.grid.kind, cells: grid.grid.cells },
      layers,
      marks,
      sets,
      areas,
      known: this.answer(entered.layers.map(({ printed }) => printed)),
    };
  }

  private name(ref: string, word: string): string {
    let name = word;
    const isMark = ref.startsWith("@m");
    for (let n = 2; this.refs.has(name) || (isMark && TAKEN.includes(name)); n++) name = `${word} (${n})`;
    this.names.set(ref, name);
    this.refs.set(name, ref);
    return name;
  }

  private onGrid(place: Place): boolean {
    const { grid } = this.entered;
    if (gridOf(place) !== grid.id) return false;
    const read = readPlace(place);
    if (read?.kind === "cell") return grid.cells.has(place);
    const beside = read?.kind === "side" ? grid.lattice.beside(place) : read?.kind === "corner" ? grid.lattice.cells(place) : [];
    return beside.some((cell) => grid.cells.has(cell));
  }

  private markOf({ id, keys, sort }: Named): Mark {
    const on = sort.on === "side" || sort.on === "half" ? "side" : sort.on === "corner" ? "corner" : "cell";
    const found = new Map<Place, Key>();
    let outside = 0;
    for (const key of keys) {
      const place = placeFor(placeOfMark(key, this.mark(key)));
      if (place === null || !this.onGrid(place)) outside++;
      else if (!found.has(place)) found.set(place, key);
    }
    if (outside) this.outside.set(id, outside);
    const numbers = [...found].map(([place, key]) => [short(place), wholeOf(this.mark(key))] as const);
    const numbered = sort.kind === "text" && numbers.length > 0 && numbers.every(([, number]) => number !== null);
    return { on, at: numbered ? Object.fromEntries(numbers) as Record<Place, number> : numbers.map(([place]) => place) };
  }

  /** An area with its number, or the cells of a line in order. */
  private itemsOf({ id, keys, labels, sort }: Named, name: string): Item[] {
    const all: (Item & { key: Key })[] = [];
    let ordered = sort.kind === "line";
    for (const key of keys) {
      const mark = this.mark(key) as AreaMark | LineMark;
      const cells = "cells" in mark ? mark.cells : stopsOf(mark);
      if (!cells.length || !cells.every((cell) => readPlace(cell)?.kind === "cell" && this.onGrid(cell))) continue;
      // A line with branches has no first and last cell.
      if ("runs" in mark && mark.runs.length > 1) ordered = false;
      const label = labels.get(key);
      all.push({ key, cells: [...new Set(cells)].map(short), number: label === undefined ? null : wholeOf(this.mark(label)) });
    }
    if (ordered) this.ordered.add(id);
    if (all.length < keys.length) this.outside.set(id, keys.length - all.length);
    const numbered = all.some(({ number }) => number !== null);
    return all.map(({ key, cells, number }, i) => {
      const label = labels.get(key);
      this.items.set(`${name} ${i + 1}`, { cells: cells.map((cell) => this.long(cell)), keys: label === undefined ? [key] : [key, label] });
      return { cells, ...(numbered && { number }) };
    });
  }

  private mark(key: Key) { return this.document.get("start", key)!; }
  private long(place: Place): Place { return `${this.entered.grid.id}/${place}`; }

  /** An answer as the engine has it, by the names of the layers. Without values it is the one in End. */
  answer(values: Values = this.entered.layers.map(({ end }) => end)): Record<string, Record<Place, Value>> {
    const placed = (some: ReadonlyMap<Place, Value>) => Object.fromEntries([...some].map(([place, value]) => [short(place), value]));
    return Object.fromEntries(this.layers.map((name, i) => [name, placed(values[i]!)]));
  }
  /** What an answer from the engine holds. */
  values(answer: Record<string, Record<Place, Value>>): Values {
    return this.layers.map((name) => new Map(Object.entries(answer[name] ?? {}).map(([place, value]) => [this.long(place), value])));
  }
  /** What the player enters that a rule speaks about. */
  layersOf({ with: blanks }: MeantRule): Layer[] {
    const text = JSON.stringify(blanks);
    return this.entered.layers.filter(({ tool }) => text.includes(`"@${tool}"`));
  }

  /** The text of the file with some rules, as they are in the design. */
  file(rules: readonly MeantRule[]): string {
    return JSON.stringify({ ...this.board, rules: rules.map((rule) => translated(rule, (word) => (word.startsWith("@") ? this.names.get(word) ?? null : word))) });
  }
  /** A rule from the engine as the design keeps it. Marks can get another name later, and it still speaks about them. */
  keep({ use, with: blanks }: MeantRule, choices: ReadonlySet<string>): MeantRule {
    return translated({ use, with: blanks }, (word) => this.refs.get(word) ?? word, choices);
  }
  /** What the sentences call some marks. Of several sorts with one name, all but the first have a number. */
  word(id: string): string { return this.names.get(`@${id}`)!; }
  /** What to ask for rules about some marks, or without them about what the player enters. */
  about(id?: string): { about?: string; ordered?: boolean } {
    return id === undefined ? {} : { about: this.names.get(`@${id}`)!, ordered: this.ordered.has(id) };
  }

  /**
   * What the engine names as a place: a cell, a side, a corner, an item such as `cage 1`, a line such as `row 2`, or
   * `the area of f:0,0` for the one that a cell lies in as End has it.
   */
  spot(name: string): Spot {
    const item = this.items.get(name);
    if (item) return item;
    const { lattice, cells, grid } = this.entered.grid;
    const area = / of (f:\S+)$/.exec(name);
    if (area) return { cells: this.areaOf(this.long(area[1]!)), keys: [] };
    const line = /^(.+) (\d+)$/.exec(name);
    const axis = line && LINES[grid.kind]?.[line[1]!];
    if (axis) {
      const lanes = [...new Set([...cells].map((cell) => lattice.lane(cell, axis)))].sort((a, b) => a - b);
      return { cells: [...cells].filter((cell) => lattice.lane(cell, axis) === lanes[Number(line[2]) - 1]), keys: [] };
    }
    return { cells: cellsAt(this.entered.grid, this.long(name)), keys: [] };
  }

  /** The cells that no wall of Start or End divides from this one. */
  private areaOf(from: Cell): Cell[] {
    const { grid: { lattice, cells }, layers } = this.entered;
    const walls = layers.find(({ area }) => area !== undefined);
    const found = new Set([from]);
    for (const cell of found) for (const side of sidesOf(lattice, cell)) {
      const other = across(lattice, cell, side);
      if (other && cells.has(other) && !walls?.printed.get(side) && !walls?.end.get(side)) found.add(other);
    }
    return [...found];
  }
}

/** Without the grid, as there is only one. */
const short = (place: Place): Place => place.slice(place.indexOf("/") + 1);

/** A mark inside of a cell counts for the cell, and one on half of a side for the side. */
function placeFor(place: Place): Place | null {
  const read = readPlace(place);
  if (!read || read.kind === "free") return null;
  return "cell" in read ? read.cell : read.kind === "half" ? read.side : place;
}

function wholeOf(mark: object): number | null {
  const text = "text" in mark ? (mark as TextMark).text.trim() : "";
  return /^-?\d{1,6}$/.test(text) ? Number(text) : null;
}

/** The stops of a line from its first one, which is where a bulb or a ring is. */
function stopsOf({ runs, look: { ends } }: LineMark): Place[] {
  const stops = runs.flat();
  const begins = (end: string) => end === "bulb" || end === "ring";
  return runs.length === 1 && begins(ends[1]) && !begins(ends[0]) ? stops.reverse() : stops;
}

/** The rule with other names in its blanks. What a list begins with is the name of a piece, and stays. */
function translated({ use, with: blanks }: MeantRule, name: (word: string) => string | null, choices?: ReadonlySet<string>): MeantRule {
  const change = (tree: Tree): Tree => {
    if (typeof tree === "string") return name(tree);
    return Array.isArray(tree) ? tree.map((part, i) => (i || typeof part !== "string" ? change(part) : part)) : tree;
  };
  return { use, with: Object.fromEntries(Object.entries(blanks).map(([blank, tree]) => [blank, choices?.has(blank) ? tree : change(tree)])) };
}
