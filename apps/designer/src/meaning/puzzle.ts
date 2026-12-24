/** Turns a drawing into the file of a puzzle for the engine, and what the engine says back into marks and cells. */
import type { Answer, Draft } from "@logic-grids/engine";
import type { Key, MeantRule, Tree } from "../document/design";
import type { DesignDocument } from "../document/document";
import { gridOf, type Cell, type Place } from "../geometry/names";
import { patchesOf } from "../geometry/patches";
import type { Drawn } from "./drawn";
import { cellsAt, type Entered, type Layer, type Value } from "./entered";
import { Plane } from "./plane";
import { Sights, type Sight } from "./sight";

/** Some marks with the word for one of them, as it stands in the sentence of a rule. */
export interface Named extends Drawn { word: string }
export interface Spot { cells: Cell[]; keys: Key[] }

/** Words of the engine that no marks can be called by, so that a word in a rule stands for one thing. */
const TAKEN = ["number", "nth", "of", "kind", "any", "cell", "side", "corner", "inner side", "inner corner", "row", "column", "puzzle", "where", "line", "area"];

type Mark = { on: string; at: Place[] | Record<Place, number> };
type Item = { cells: Place[] } & Record<string, unknown>;

/** What each layer holds, in the order of what is entered. */
export type Values = ReadonlyMap<Place, Value>[];

/** The lines of the engine by the word it has for them, and the axis of ours. */
const LINES: Record<string, Record<string, string>> = {
  square: { row: "x", column: "y" },
  triangle: { row: "r", "falling strip": "q", "rising strip": "s" },
};

export class Puzzle {
  /** Where the grids lie for the engine. */
  private readonly plane: Plane;
  /** Everything but the rules. */
  private readonly board: Record<string, unknown>;
  /** The names in the file by those in the design, and the other way round. */
  private readonly names = new Map<string, string>();
  private readonly refs = new Map<string, string>();
  private readonly items = new Map<string, Spot>();
  /** How rules read the marks of each sort. */
  readonly sights = new Map<string, Sight>();
  /** What the engine calls the layers, in the order of what is entered. */
  private readonly layers: string[] = [];

  constructor(document: DesignDocument, readonly entered: Entered, drawn: readonly Named[]) {
    this.plane = new Plane(entered.grids);
    const short = (place: Place) => this.plane.name(place);
    const cells = entered.grids.reduce((sum, grid) => sum + grid.cells.size, 0);
    const marks: Record<string, Mark> = {};
    const sets: Record<string, Item[]> = {};
    const layers: Record<string, unknown> = {};
    const areas: Record<string, { walls: string }> = {};
    for (const { tool, word, on, places, numbers, names, empty, area } of entered.layers) {
      // Rules speak about the areas of the player, and never about their walls.
      const name = this.name(`@${tool}${area === undefined ? "" : " walls"}`, word);
      if (area !== undefined) areas[this.name(`@${tool}`, area)] = { walls: name };
      const some = on === "cell" && places.length < cells ? this.name(`@${tool} cells`, `${word} cell`) : null;
      if (some) marks[some] = { on, at: places.map(short) };
      layers[name] = { on: some ? { given: some } : on, ...(names ? { names } : numbers && { values: numbers }), ...(empty && { empty }) };
      this.layers.push(name);
    }
    const sights = new Sights(document, entered, drawn);
    for (const one of drawn) {
      const name = this.name(`@${one.id}`, one.word);
      const sight = sights.of(one);
      this.sights.set(one.id, sight);
      if (sight.items) sets[name] = this.itemsOf(sight.items, name);
      else marks[name] = this.markOf(sight);
    }
    this.board = {
      version: 1,
      grid: { kind: entered.grids[0]!.grid.kind, cells: this.plane.cells },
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

  private itemsOf(items: NonNullable<Sight["items"]>, name: string): Item[] {
    // A number that no item has is none that a rule could ask for.
    const told = [...new Set(items.flatMap(({ numbers }) => Object.keys(numbers).filter((field) => numbers[field] !== null)))];
    return items.map(({ cells, keys, numbers }, i) => {
      this.items.set(`${name} ${i + 1}`, { cells, keys });
      return { cells: cells.map((cell) => this.plane.name(cell)), ...Object.fromEntries(told.map((field) => [field, numbers[field] ?? null])) };
    });
  }

  private markOf({ on, places }: Sight): Mark {
    const found = [...places!].map(([place, number]) => [this.plane.name(place), number] as const);
    const isNumbered = found.length > 0 && found.every(([, number]) => number !== null);
    return { on, at: isNumbered ? Object.fromEntries(found) as Record<Place, number> : found.map(([place]) => place) };
  }

  /**
   * An answer as the engine has it, by the names of the layers. Without values it is the one in End, where nothing is known
   * about places that miss something or hold what the player couldn't enter.
   */
  answer(values?: Values): Draft {
    const inEnd = ({ end, open, odd, misprinted }: Layer): Iterable<[Place, Value | null]> =>
      [...end, ...[...open, ...odd, ...misprinted].map((place): [Place, null] => [place, null])];
    return Object.fromEntries(this.layers.map((name, i) => {
      const placed = [...(values?.[i] ?? inEnd(this.entered.layers[i]!))];
      return [name, Object.fromEntries(placed.map(([place, value]) => [this.plane.name(place), value]))];
    }));
  }
  /** What an answer from the engine holds. */
  values(answer: Answer): Values {
    return this.layers.map((name) => new Map(Object.entries(answer[name] ?? {}).map(([place, value]) => [this.plane.place(place), value])));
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
  /** The marks or the layer that something in the file stands for, by its name there. */
  meant(name: string): { id: string } | { layer: Layer } | null {
    const ref = this.refs.get(name)?.slice(1);
    if (ref === undefined) return null;
    if (this.sights.has(ref)) return { id: ref };
    const layer = this.entered.layers.find(({ tool }) => tool === ref);
    return layer ? { layer } : null;
  }
  /** What the sentences call some marks. Of several sorts with one name, all but the first have a number. */
  word(id: string): string { return this.names.get(`@${id}`)!; }
  /** What to ask for rules about some marks, or without them about what the player enters. */
  about(id?: string): { about?: string; ordered?: boolean } {
    return id === undefined ? {} : { about: this.names.get(`@${id}`)!, ordered: this.sights.get(id)!.ordered };
  }

  /**
   * What the engine names as a place: a cell, a side, a corner, an item such as `cage 1`, a line such as `row 2`, or
   * `the area of f:0,0` for the one that a cell lies in as End has it.
   */
  spot(name: string): Spot {
    const item = this.items.get(name);
    if (item) return item;
    const { grids } = this.entered;
    const area = / of (f:\S+)$/.exec(name);
    if (area) return { cells: this.areaOf(this.plane.place(area[1]!)), keys: [] };
    const line = /^(.+) (\d+)$/.exec(name);
    const axis = line && LINES[grids[0]!.grid.kind]?.[line[1]!];
    return { cells: axis ? this.plane.line(axis, Number(line[2])) : cellsAt(grids, this.plane.place(name)), keys: [] };
  }

  /** The cells that no wall of Start or End divides from this one. */
  private areaOf(cell: Cell): Cell[] {
    const { grids, layers } = this.entered;
    const grid = grids.find(({ id }) => id === gridOf(cell))!;
    const walls = layers.find(({ area }) => area !== undefined);
    return patchesOf(grid, (side) => !!walls?.printed.get(side) || !!walls?.end.get(side)).find((cells) => cells.includes(cell)) ?? [];
  }
}

/** The rule with other names in its blanks. What a list begins with is the name of a piece, and stays. */
function translated({ use, with: blanks }: MeantRule, name: (word: string) => string | null, choices?: ReadonlySet<string>): MeantRule {
  const change = (tree: Tree): Tree => {
    if (typeof tree === "string") return name(tree);
    return Array.isArray(tree) ? tree.map((part, i) => (i || typeof part !== "string" ? change(part) : part)) : tree;
  };
  return { use, with: Object.fromEntries(Object.entries(blanks).map(([blank, tree]) => [blank, choices?.has(blank) ? tree : change(tree)])) };
}
