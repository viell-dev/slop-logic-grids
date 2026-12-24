/** Turns a drawing into the file of a puzzle for the engine, and what the engine says back into marks and cells. */
import type { Answer, Draft, Offer } from "@logic-grids/engine";
import type { Key, MeantRule, OwnRule, ReadyRule, Tree } from "../document/design";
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

/** The words of the engine. Nothing can be called by them, so that a word in a rule stands for one thing. */
export const ENGINE_WORDS: ReadonlySet<string> = new Set([
  "number", "run number", "number of runs", "clue colour", "number of start cells",
  "cell", "side", "corner", "inner side", "inner corner", "direction",
  "any", "row", "column", "falling strip", "rising strip", "pillar",
  "right", "left", "up", "down", "up right", "up left", "down right", "down left", "above", "below",
  "by side", "by side or corner", "only by corner", "at a cell", "along a side", "at a corner", "moved", "turned", "turned or flipped",
]);
/** What marks can't be called either, as nobody could tell what a sentence means then. */
const OTHER_WORDS: ReadonlySet<string> = new Set(["puzzle", "where", "area"]);

type Mark = { on: string; at: Place[] | Record<Place, number>; shape?: [line: number, first: number, last: number][] };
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
      const bare = `@${one.id} bare`;
      if (!sight.bare && !JSON.stringify(document.meaning.rules).includes(`"${bare}"`)) continue;
      const lines = this.name(bare, `line without ${/^[aeiou]/.test(name) ? "an" : "a"} ${name}`);
      sets[lines] = this.itemsOf((sight.bare ?? []).map((cells) => ({ keys: [], cells, numbers: {} })), lines);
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
    // A cage has a number too.
    let name = word === "number" && !ref.startsWith("@m") ? "value" : word;
    const isTaken = () => this.refs.has(name) || ENGINE_WORDS.has(name) || (ref.startsWith("@m") && OTHER_WORDS.has(name));
    for (let n = 2; isTaken(); n++) name = `${word} (${n})`;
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

  private markOf({ on, places, shape }: Sight): Mark {
    const found = [...places!].map(([place, number]) => [this.plane.name(place), number] as const);
    const isNumbered = found.length > 0 && found.every(([, number]) => number !== null);
    return {
      on, at: isNumbered ? Object.fromEntries(found) as Record<Place, number> : found.map(([place]) => place),
      ...(shape && { shape: shape.map(([x, y]) => [y, x, x]) }),
    };
  }

  /**
   * An answer as the engine has it, by the names of the layers. Without values it is the one in End, where nothing is known
   * about places that miss something or hold what the player couldn't enter.
   */
  answer(values?: Values): Draft {
    const inEnd = ({ printed, end, open, odd, misprinted }: Layer): Iterable<[Place, Value | null]> =>
      [...end, ...[...open, ...odd, ...misprinted].filter((place) => !printed.has(place)).map((place): [Place, null] => [place, null])];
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
  layersOf(rule: MeantRule): Layer[] {
    const text = JSON.stringify(rule);
    return this.entered.layers.filter(({ tool }) => text.includes(`"@${tool}"`));
  }

  /** The text of the file with some rules, as they are in the design. */
  file(rules: readonly MeantRule[]): string {
    const change = translation((word) => (word.startsWith("@") ? this.names.get(word) ?? null : word));
    return JSON.stringify({ ...this.board, rules: rules.map((rule) => changed(rule, change)) });
  }
  /** What the engine says as the design keeps it. Marks can get another name later, and a rule still speaks about them. */
  private readonly kept = translation((word) => this.refs.get(word) ?? word);
  /** Keeps a ready-made rule. In some of its blanks there are `choices`, whose words stay. */
  keep(rule: ReadyRule, choices: ReadonlySet<string>): ReadyRule {
    return filled(rule, (tree, blank) => (choices.has(blank!) ? tree : this.kept(tree)));
  }
  keepOwn = (rule: OwnRule): OwnRule => own(rule, this.kept);
  keepPart = (tree: Tree): Tree => this.kept(tree);
  /** The marks or the layer that something in the file stands for, by its name there. */
  meant(name: string): { id: string } | { layer: Layer } | null {
    const ref = this.refs.get(name)?.slice(1);
    if (ref === undefined) return null;
    const id = ref.split(" ")[0]!;
    if (this.sights.has(id)) return { id };
    const layer = this.entered.layers.find(({ tool }) => tool === ref);
    return layer ? { layer } : null;
  }
  /** What the sentences call some marks. Of several sorts with one name, all but the first have a number. */
  word(id: string): string { return this.names.get(`@${id}`)!; }
  /** What to ask for rules about some marks, or without them about what the player enters. The second question is about the lines without a clue. */
  about(id?: string): { about?: string; ordered?: boolean }[] {
    if (id === undefined) return [{}];
    const bare = this.names.get(`@${id} bare`);
    return [{ about: this.names.get(`@${id}`)!, ordered: this.sights.get(id)!.ordered }, ...(bare === undefined ? [] : [{ about: bare }])];
  }
  /** The answers to these questions in one list. About the lines without a clue, it only matters whether they stay empty. */
  offered([all = [], bare = []]: Offer[][]): Offer[] {
    const stay = bare.filter(({ use }) => use === "none in it" || use === "nothing in it");
    return [...all.slice(0, 1), ...stay, ...all.slice(1)];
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

/** A part of a rule with other names. What a list begins with is the name of a piece or a new one, and stays. */
export function translation(name: (word: string) => string | null) {
  const change = (tree: Tree): Tree => {
    if (typeof tree === "string") return name(tree);
    return Array.isArray(tree) ? tree.map((part, i) => (i || typeof part !== "string" ? change(part) : part)) : tree;
  };
  return change;
}
const filled = ({ use, with: blanks }: ReadyRule, change: (tree: Tree, blank?: string) => Tree): ReadyRule =>
  ({ use, with: Object.fromEntries(Object.entries(blanks).map(([blank, tree]) => [blank, change(tree, blank)])) });
const own = ({ each, must }: OwnRule, change: (tree: Tree) => Tree): OwnRule =>
  ({ ...(each && { each: change(each) as OwnRule["each"] }), must: change(must) });
export const changed = (rule: MeantRule, change: (tree: Tree) => Tree): MeantRule => ("use" in rule ? filled(rule, change) : own(rule, change));
