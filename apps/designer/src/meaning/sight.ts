/** What a rule finds with some marks: the places that they stand on, or the cells that each of them is about. */
import type { About, AreaMark, Key, LineEnd, LineMark, Mark, SymbolMark, TextMark } from "../document/design";
import type { DesignDocument } from "../document/document";
import { shapeKind } from "../document/symbols";
import { fillsPlace, paintOf } from "../document/texts";
import { gridOf, readPlace, type Cell, type Place } from "../geometry/names";
import { across, centreOf, dot, sidesOf, slicesFrom, slicesOf, subtract } from "../geometry/shape";
import { placeOfMark } from "../sheet/markShapes";
import { POINTING, readText, type Drawn } from "./drawn";
import { cellsAt, type Entered } from "./entered";

/**
 * How a rule reads some marks:
 * - `place`: each stands on something
 * - `cells`: each covers some cells
 * - `parts`: they divide the grid
 * - `region`: each stands in one of the parts of the grid
 * - `points`: each points from one cell to the one beside it
 * - `along`: each stands beside a line of cells
 * - `after`: each is about the cells that follow, up to one that the player leaves alone
 */
export type Way = "place" | "cells" | "parts" | "region" | "points" | "along" | "after";
/** What a mark is about, with the whole `line` that it stands beside. */
export type Subject = About | "line";
/** A shape of square cells, by the column and the row of each. */
export type Block = readonly (readonly [x: number, y: number])[];
/** What one of them is about, with its numbers. One that is missing says as much as null. */
export interface Item { keys: Key[]; cells: Cell[]; numbers: Record<string, number | null> }
export interface Sight {
  way: Way;
  /** What each could be about, if the author can choose. The first one is usual. */
  subjects: readonly Subject[];
  /** The one of them that counts. */
  subject?: Subject;
  /** The places of marks with their numbers, where each stands on something. */
  places?: ReadonlyMap<Place, number | null>;
  on: "cell" | "side" | "corner";
  /** The cells of the shape that all of them show, if they lie on squares like its own. */
  shape?: Block;
  /** What each of the others is about. */
  items?: Item[];
  /** The lines without a clue, if the clues are runs. A player can't tell what holds there without a rule. */
  bare?: Cell[][];
  /** A clue with several numbers, which stand for as many clues. */
  joined?: string;
  /** What clues say that isn't a number, so that no rule reads it. */
  unread?: string[];
  /** Whether the cells of each have an order. */
  ordered: boolean;
  /** Whether both ends of a line look the same, so that nobody can see where it begins. */
  alike?: true;
  /** What tells where a line begins, or for an arrow where it ends. */
  told?: "bulb" | "ring" | "arrow";
  /** So many marks tell a rule nothing. */
  lost: number;
  /** Whether they only stand in cells that the player leaves alone, so that no rule has to speak about them. */
  idle: boolean;
}

type Found = Omit<Sight, "subjects" | "subject">;

/** The way that a mark points, in degrees clockwise from up. */
function facing(mark: Mark): number | undefined {
  const { turn = 0 } = mark as SymbolMark;
  const { look } = mark;
  const text = "text" in mark ? mark.text.trim() : "shape" in look && typeof look.shape === "object" && "character" in look.shape ? look.shape.character : undefined;
  const own = text !== undefined ? POINTING[text] : "shape" in look && shapeKind(look.shape)?.aims ? 0 : undefined;
  return own === undefined ? undefined : own + turn;
}

export class Sights {
  /** The cells that the player enters something into. Where they enter it elsewhere, that is all of them. */
  private readonly filled: ReadonlySet<Cell>;
  /** The region around each cell. The smallest one counts, such as a cage in a box. */
  private readonly regions = new Map<Cell, Cell[]>();
  /** The most cells that one line has. */
  private readonly longest: number;

  constructor(private readonly document: DesignDocument, private readonly entered: Entered, drawn: readonly Drawn[]) {
    const { grids, layers } = entered;
    const inCells = layers.filter(({ on }) => on === "cell");
    this.filled = new Set(inCells.length ? inCells.flatMap(({ places }) => places) : grids.flatMap(({ cells }) => [...cells]));
    const regions = drawn.flatMap(({ sort: { kind }, keys, parts = [] }) => (kind === "area" ? keys.map((key) => this.inOrder((this.mark(key) as AreaMark).cells)) : parts));
    for (const region of regions.sort((a, b) => b.length - a.length)) for (const cell of region) this.regions.set(cell, region);
    this.longest = Math.max(...grids.flatMap(({ cells, lattice }) => lattice.axes.flatMap((axis) => {
      const lines = Map.groupBy(cells, (cell) => lattice.lane(cell, axis));
      return [...lines.values()].map(({ length }) => length);
    })));
  }

  of(drawn: Drawn): Sight {
    const usual = this.subjectsOf(drawn);
    const { about: subject = usual[0] } = drawn.sort;
    // What was chosen stays, also where it makes no sense any more.
    const subjects = subject === undefined || usual.includes(subject) ? usual : [...usual, subject];
    return { ...this.read(drawn, subject), subjects, ...(subjects.length && { subject }) };
  }

  private read(drawn: Drawn, subject: Subject | undefined): Found {
    const way = this.wayOf(drawn, subject);
    const { sort: { kind, on }, keys } = drawn;
    if (way === "place") return this.placed(drawn);
    if (way === "along") return { way, on: "cell", ...this.beside(keys, typeof subject === "number" ? subject : undefined), ordered: true, idle: false };
    const items = way === "cells" ? this.covering(drawn)
      : way === "parts" ? drawn.parts!.filter(([cell]) => this.onGrid(cell!)).map((cells): Item => ({ keys: [], cells, numbers: {} }))
      : way === "points" ? keys.flatMap((key) => this.pointed(key))
      : way === "region" ? keys.flatMap((key) => this.around(key))
      : keys.flatMap((key) => this.following(key));
    const told = new Set(items.flatMap((item) => item.keys));
    const branches = kind === "line" && keys.some((key) => (this.mark(key) as LineMark).runs.length > 1);
    return {
      way, on: "cell", items, lost: way === "parts" ? 0 : keys.filter((key) => !told.has(key)).length,
      // The heavier lines mostly help to count, unless something is written into the boxes between them.
      idle: on === "free" || (on === "heavy" && !this.entered.layers.some(({ tool }) => tool === "Write")),
      // A line with branches has no first and last cell.
      ordered: way !== "parts" && way !== "region" && kind !== "area" && !branches,
      ...(kind === "line" && !branches && keys.length && endWords(this.mark(keys[0]!) as LineMark)),
    };
  }

  private mark(key: Key): Mark { return this.document.get("start", key)!; }

  /** A number in a cell can be about its region. If there is one in the first cell of each, that is what a player expects. */
  private subjectsOf({ sort: { kind, on, about }, keys, parts }: Drawn): Subject[] {
    if (kind === "border" && on !== "heavy") return parts || about === "self" ? ["region", "self"] : [];
    if (kind !== "text" || !keys.length) return [];
    if (on === "clue") return ["line", ...Array.from({ length: this.longest - 1 }, (_, i) => i + 1)];
    if (on !== "cell" && on !== "spot") return [];
    const cells = keys.map((key) => this.cellOf(key));
    const regions = cells.map((cell) => this.regions.get(cell));
    if (!regions.every((region) => region !== undefined)) return about === undefined ? [] : ["self"];
    const isEachs = keys.length > 1 && new Set(regions).size === keys.length && regions.every((region, i) => region[0] === cells[i]);
    return isEachs ? ["region", "self"] : ["self", "region"];
  }

  private wayOf({ sort: { kind, on }, keys, parts }: Drawn, subject: Subject | undefined): Way {
    if (kind === "area" || kind === "line") return "cells";
    if (parts) return "parts";
    if (kind === "text" && on === "clue") return "along";
    if (kind === "text" && subject === "region") return "region";
    if (on === "side" && keys.length && keys.every((key) => facing(this.mark(key)) !== undefined)) return "points";
    const isAlone = (key: Key) => !this.filled.has(this.cellOf(key));
    return kind === "text" && on === "part" && keys.length && keys.every(isAlone) ? "after" : "place";
  }

  /** Some cells as one reads them, line by line. */
  private inOrder(cells: readonly Cell[]): Cell[] {
    const at = new Map(cells.map((cell) => [cell, this.document.fields.of(cell)!.lattice.position(cell)]));
    return [...cells].sort((a, b) => at.get(a)!.line - at.get(b)!.line || at.get(a)!.at - at.get(b)!.at);
  }

  /** The cell that a mark stands in. */
  private cellOf(key: Key): Cell {
    const place = placeOfMark(key, this.mark(key));
    return groundIn(place) ?? place;
  }

  // ---- Marks on places ---------------------------------------------------------------------------------------------------

  private onGrid(place: Place): boolean { return cellsAt(this.entered.grids, place).length > 0; }

  private placed({ sort: { kind, on: ground }, keys }: Drawn): Found {
    const on = ground === "side" || ground === "half" ? "side" : ground === "corner" ? "corner" : "cell";
    const places = new Map<Place, number | null>();
    let lost = 0;
    for (const key of keys) {
      const mark = this.mark(key);
      const place = groundIn(placeOfMark(key, mark));
      if (place === null || !this.onGrid(place)) lost++;
      else if (!places.has(place)) places.set(place, "text" in mark ? readText(mark.text).number : null);
    }
    const isScenery = (kind === "fill" || ground === "spoke") && on === "cell" && [...places.keys()].every((cell) => !this.filled.has(cell));
    const shape = this.blockOn(keys);
    return { way: "place", on, places, ...(shape && { shape }), ordered: false, lost, idle: ground === "free" || isScenery };
  }

  /** The shape that some marks show. Marks that are turned in different ways show no single one. */
  private blockOn(keys: readonly Key[]): Block | undefined {
    const marks = keys.map((key) => this.mark(key) as SymbolMark);
    const [first] = marks;
    const look = first?.look.shape;
    const turn = (first?.turn ?? 0) / 90;
    const isSquare = this.entered.grids.every(({ grid }) => grid.kind === "square");
    if (typeof look !== "object" || !("cells" in look) || !isSquare || turn % 1 || !marks.every((mark) => mark.turn === first!.turn)) return undefined;
    return Array.from({ length: turn }).reduce<Block>((cells) => cells.map(([x, y]) => [-y, x]), look.cells);
  }

  // ---- Marks about some cells --------------------------------------------------------------------------------------------

  /**
   * An area with its number, or the cells of a line in order. Where the ring or the bulb of a line covers several cells,
   * each line of the sort says how many it begins with, so that a rule can read the number in them.
   */
  private covering({ keys, labels }: Drawn): Item[] {
    const overOf = (key: Key) => (this.mark(key) as LineMark).over;
    const tellsStart = keys.some(overOf);
    return keys.flatMap((key): Item[] => {
      const mark = this.mark(key) as AreaMark | LineMark;
      const cells = [...new Set("cells" in mark ? mark.cells : stopsOf(mark))];
      if (!cells.length || !cells.every((cell) => readPlace(cell)?.kind === "cell" && this.onGrid(cell))) return [];
      const label = labels.get(key);
      const number = label === undefined ? null : readText((this.mark(label) as TextMark).text).number;
      const numbers = { number, ...(tellsStart && { "number of start cells": Math.min(overOf(key) ?? 1, cells.length) }) };
      return [{ keys: label === undefined ? [key] : [key, label], cells, numbers }];
    });
  }

  private around(key: Key): Item[] {
    const cells = this.regions.get(this.cellOf(key));
    return cells ? [{ keys: [key], cells, numbers: { number: readText((this.mark(key) as TextMark).text).number } }] : [];
  }

  /** The two cells at a sign, the one that it points to last. */
  private pointed(key: Key): Item[] {
    const mark = this.mark(key);
    const beside = cellsAt(this.entered.grids, placeOfMark(key, mark));
    if (beside.length !== 2) return [];
    const [a, b] = beside as [Cell, Cell];
    const { lattice } = this.document.fields.of(a)!;
    const [x, y] = subtract(centreOf(lattice, b), centreOf(lattice, a));
    const angle = (facing(mark)! * Math.PI) / 180;
    const ahead = dot([Math.sin(angle), -Math.cos(angle)], [x, y]) / Math.hypot(x, y);
    // One that is turned along its side points to neither of them.
    return Math.abs(ahead) < 0.5 ? [] : [{ keys: [key], cells: ahead > 0 ? [a, b] : [b, a], numbers: {} }];
  }

  /**
   * The line of cells at each clue, seen from there. The `run number` counts the clues of a line from the outermost one.
   * Without `first`, each is about all cells of its line.
   */
  private beside(keys: readonly Key[], first?: number): Pick<Sight, "items" | "bare" | "joined" | "unread" | "lost"> {
    const { document, entered: { grids, layers } } = this;
    const wanted = new Set(keys);
    const colours = layers.find(({ numberOf }) => numberOf);
    const items: Item[] = [];
    const unread = new Set<string>();
    /** The lines in every direction that has clues, and those that have one at either end. */
    const lines = new Map<string, Cell[]>();
    const told = new Set<string>();
    let runs = false;
    let joined: string | undefined;
    for (const { block, cells, lattice } of grids.flatMap((grid) => grid.blocks.map((block) => ({ ...grid, block })))) {
      const { axis, end } = block.block!;
      const clues = [...document.marks("start")].filter((entry): entry is [Key, TextMark] => "text" in entry[1] && gridOf(placeOfMark(...entry)) === block.id);
      const isWanted = clues.some(([key]) => wanted.has(key));
      for (const [lane, line] of [...Map.groupBy(cells, (cell) => lattice.lane(cell, axis))].sort(([a], [b]) => a - b)) {
        const name = `${gridOf(line[0]!)} ${axis} ${lane}`;
        if (isWanted) lines.set(name, line);
        const along = (cell: Cell) => dot(centreOf(lattice, cell), lattice.heading(axis)) * (end === "start" ? 1 : -1);
        const seen = line.sort((a, b) => along(a) - along(b)).slice(0, first);
        const slot = ([key, mark]: [Key, TextMark]) => block.lattice.position(placeOfMark(key, mark)).at;
        const all = clues.filter((clue) => block.lattice.position(placeOfMark(...clue)).line === lane).sort((a, b) => slot(b) - slot(a)).flatMap(([key, mark]) => {
          const numbers = numbersIn(mark.text);
          if (!numbers) return [{ key, mark, number: readText(mark.text).number }];
          if (wanted.has(key)) joined ??= mark.text.trim();
          // They are read to the right or down, and at the end of a line that is the way out.
          return (end === "start" ? numbers : numbers.reverse()).map((number) => ({ key, mark, number }));
        });
        const none = all.length === 1 && all[0]!.number === 0;
        if (all.length) told.add(name);
        runs ||= isWanted && all.length > 1;
        for (const [i, { key, mark, number: written }] of all.entries()) {
          if (!wanted.has(key)) continue;
          const isPainted = fillsPlace(key, mark);
          const colour = isPainted && colours ? colours.numberOf!(block, placeOfMark(key, mark), paintOf(mark)) : null;
          runs ||= isPainted;
          // A painted clue without a number stands for a single cell.
          const number = isPainted && !mark.text ? 1 : written;
          if (number === null) unread.add(mark.text.trim());
          items.push({ keys: [key], cells: seen, numbers: { number, "run number": none ? 0 : i + 1, "number of runs": none ? 0 : all.length, "clue colour": colour } });
        }
      }
    }
    const bare = runs ? [...lines].flatMap(([name, line]) => (told.has(name) ? [] : [line])) : [];
    const lost = keys.length - new Set(items.flatMap((item) => item.keys)).size;
    return { items, lost, ...(bare.length && { bare }), ...(joined !== undefined && { joined }), ...(unread.size && { unread: [...unread] }) };
  }

  /** The cells that follow a number in half a cell. It looks to the right or down if it can, as one reads. */
  private following(key: Key): Item[] {
    const mark = this.mark(key) as TextMark;
    const read = readPlace(placeOfMark(key, mark));
    if (read?.kind !== "part" || !this.onGrid(read.cell)) return [];
    const { lattice } = this.document.fields.of(read.cell)!;
    const slices = new Set(slicesFrom(read.first, read.last, slicesOf(lattice, read.cell)));
    const sides = sidesOf(lattice, read.cell).filter((_, i) => slices.has(2 * i) && slices.has(2 * i + 1));
    const next = new Set(sides.map((side) => across(lattice, read.cell, side)));
    const steps = lattice.axes.flatMap((axis) => ([1, -1] as const).map((dir) => lattice.step(read.cell, axis, dir)))
      .filter((step) => step !== null && next.has(step.cell));
    const forward = steps.filter((step) => step!.dir === 1);
    const [first, more] = (forward.length ? forward : steps).filter((step) => this.filled.has(step!.cell));
    if (!first || more) return [];
    const found: Cell[] = [];
    for (let step: typeof first | null = first; step && this.filled.has(step.cell) && !found.includes(step.cell); step = lattice.step(step.cell, step.axis, step.dir)) found.push(step.cell);
    return [{ keys: [key], cells: found, numbers: { number: readText(mark.text).number } }];
  }
}

/** A mark inside of a cell counts for the cell, and one on half of a side for the side. */
function groundIn(place: Place): Place | null {
  const read = readPlace(place);
  if (!read || read.kind === "free") return null;
  return "cell" in read ? read.cell : read.kind === "half" ? read.side : place;
}

/** The numbers in a text that has nothing else but what stands between them, such as `3·1` or `3 1`. Nothing if it is only one. */
const numbersIn = (text: string): number[] | null => (/^\d{1,3}([^\p{L}\d]{1,3}\d{1,3})+$/u.test(text.trim()) ? text.match(/\d+/g)!.map(Number) : null);

/** What a line rather begins with comes first. */
const END_ORDER: Record<LineEnd, number> = { bulb: 0, ring: 0, none: 1, bar: 1, arrow: 2 };
/** The stops of a line from its first one, which its ends tell. If they don't, it is the one that it was drawn from. */
function stopsOf({ runs, look: { ends: [first, last] } }: LineMark): Place[] {
  const stops = runs.flat();
  return runs.length === 1 && END_ORDER[last] < END_ORDER[first] ? stops.reverse() : stops;
}
/** All lines of a sort have the same ends. */
function endWords({ look: { ends } }: LineMark): Pick<Sight, "alike" | "told"> {
  const [first, last] = [...ends].sort((a, b) => END_ORDER[a] - END_ORDER[b]) as [LineEnd, LineEnd];
  if (END_ORDER[first] === END_ORDER[last]) return { alike: true };
  return { told: first === "bulb" || first === "ring" ? first : "arrow" };
}
