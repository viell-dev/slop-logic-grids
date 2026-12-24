/** What a rule finds with some marks: the places that they stand on, or the cells that each of them is about. */
import type { AreaMark, Key, LineMark, Mark, SymbolMark, TextMark } from "../document/design";
import type { DesignDocument } from "../document/document";
import { shapeKind } from "../document/symbols";
import { fillsPlace, paintOf } from "../document/texts";
import { gridOf, readPlace, type Cell, type Place } from "../geometry/names";
import { across, centreOf, dot, sidesOf, slicesFrom, slicesOf, subtract } from "../geometry/shape";
import { placeOfMark } from "../sheet/markShapes";
import { readText, type Drawn } from "./drawn";
import type { Entered } from "./entered";

/**
 * How a rule reads some marks:
 * - `place`: each stands on something
 * - `cells`: each covers some cells
 * - `parts`: they divide the grid
 * - `points`: each points from one cell to the one beside it
 * - `along`: each stands beside a line of cells
 * - `after`: each is about the cells that follow, up to one that the player leaves alone
 */
export type Way = "place" | "cells" | "parts" | "points" | "along" | "after";
/** What one of them is about, with its numbers. One that is missing says as much as null. */
export interface Item { keys: Key[]; cells: Cell[]; numbers: Record<string, number | null> }
export interface Sight {
  way: Way;
  /** The places of marks with their numbers, where each stands on something. */
  places?: ReadonlyMap<Place, number | null>;
  on: "cell" | "side" | "corner";
  /** What each of the others is about. */
  items?: Item[];
  /** Whether the cells of each have an order. */
  ordered: boolean;
  /** So many marks tell a rule nothing. */
  lost: number;
  /** Whether they only stand in cells that the player leaves alone, so that no rule has to speak about them. */
  idle: boolean;
}

/** Characters that point as an arrow does, by the degrees clockwise from up. */
const POINTING: Partial<Record<string, number>> = { "<": 270, ">": 90, "^": 0, "∧": 0, "∨": 180, "←": 270, "→": 90, "↑": 0, "↓": 180 };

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

  constructor(private readonly document: DesignDocument, private readonly entered: Entered) {
    const { grid, layers } = entered;
    const inCells = layers.filter(({ on }) => on === "cell");
    this.filled = inCells.length ? new Set(inCells.flatMap(({ places }) => places)) : grid.cells;
  }

  of(drawn: Drawn): Sight {
    const way = this.wayOf(drawn);
    const { sort: { kind, on }, keys } = drawn;
    if (way === "place") return this.placed(drawn);
    const items = way === "cells" ? this.covering(drawn)
      : way === "parts" ? drawn.parts!.filter(([cell]) => gridOf(cell!) === this.entered.grid.id).map((cells): Item => ({ keys: [], cells, numbers: {} }))
      : way === "points" ? keys.flatMap((key) => this.pointed(key))
      : way === "along" ? this.beside(keys)
      : keys.flatMap((key) => this.following(key));
    const told = new Set(items.flatMap((item) => item.keys));
    const branches = kind === "line" && keys.some((key) => (this.mark(key) as LineMark).runs.length > 1);
    return {
      way, on: "cell", items, lost: way === "parts" ? 0 : keys.filter((key) => !told.has(key)).length,
      // The heavier lines mostly help to count, unless something is written into the boxes between them.
      idle: on === "free" || (on === "heavy" && !this.entered.layers.some(({ tool }) => tool === "Write")),
      // A line with branches has no first and last cell.
      ordered: way !== "parts" && kind !== "area" && !branches,
    };
  }

  private mark(key: Key): Mark { return this.document.get("start", key)!; }

  private wayOf({ sort: { kind, on }, keys, parts }: Drawn): Way {
    if (kind === "area" || kind === "line") return "cells";
    if (parts) return "parts";
    if (kind === "text" && on === "clue") return "along";
    if (on === "side" && keys.length && keys.every((key) => facing(this.mark(key)) !== undefined)) return "points";
    const isAlone = (key: Key) => !this.filled.has((readPlace(placeOfMark(key, this.mark(key))) as { cell?: Cell }).cell ?? "");
    return kind === "text" && on === "part" && keys.length && keys.every(isAlone) ? "after" : "place";
  }

  // ---- Marks on places ---------------------------------------------------------------------------------------------------

  private onGrid(place: Place): boolean {
    const { grid } = this.entered;
    if (gridOf(place) !== grid.id) return false;
    const read = readPlace(place);
    if (read?.kind === "cell") return grid.cells.has(place);
    const beside = read?.kind === "side" ? grid.lattice.beside(place) : read?.kind === "corner" ? grid.lattice.cells(place) : [];
    return beside.some((cell) => grid.cells.has(cell));
  }

  private placed({ sort: { kind, on: ground }, keys }: Drawn): Sight {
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
    return { way: "place", on, places, ordered: false, lost, idle: ground === "free" || isScenery };
  }

  // ---- Marks about some cells --------------------------------------------------------------------------------------------

  /** An area with its number, or the cells of a line in order. */
  private covering({ keys, labels }: Drawn): Item[] {
    return keys.flatMap((key): Item[] => {
      const mark = this.mark(key) as AreaMark | LineMark;
      const cells = [...new Set("cells" in mark ? mark.cells : stopsOf(mark))];
      if (!cells.length || !cells.every((cell) => readPlace(cell)?.kind === "cell" && this.onGrid(cell))) return [];
      const label = labels.get(key);
      const number = label === undefined ? null : readText((this.mark(label) as TextMark).text).number;
      return [{ keys: label === undefined ? [key] : [key, label], cells, numbers: { number } }];
    });
  }

  /** The two cells at a sign, the one that it points to last. */
  private pointed(key: Key): Item[] {
    const { grid: { lattice, cells } } = this.entered;
    const mark = this.mark(key);
    const beside = this.onGrid(placeOfMark(key, mark)) ? lattice.beside(placeOfMark(key, mark)) : [];
    if (beside.length !== 2 || !beside.every((cell) => cells.has(cell))) return [];
    const [a, b] = beside as [Cell, Cell];
    const [x, y] = subtract(centreOf(lattice, b), centreOf(lattice, a));
    const angle = (facing(mark)! * Math.PI) / 180;
    const ahead = dot([Math.sin(angle), -Math.cos(angle)], [x, y]) / Math.hypot(x, y);
    // One that is turned along its side points to neither of them.
    return Math.abs(ahead) < 0.5 ? [] : [{ keys: [key], cells: ahead > 0 ? [a, b] : [b, a], numbers: {} }];
  }

  /**
   * The line of cells at each clue, seen from there. `nth` counts the clues of a line from the outermost one, and `of` is how
   * many there are. If the clues of a line are its runs, a line without any clue has no run.
   */
  private beside(keys: readonly Key[]): Item[] {
    const { document, entered: { grid, layers } } = this;
    const { cells, lattice } = grid;
    const wanted = new Set(keys);
    const colours = layers.find(({ numberOf }) => numberOf);
    const items: Item[] = [];
    let runs = false;
    for (const block of grid.blocks) {
      const { axis, end } = block.block!;
      const clues = [...document.marks("start")].filter((entry): entry is [Key, TextMark] => "text" in entry[1] && gridOf(placeOfMark(...entry)) === block.id);
      if (!clues.some(([key]) => wanted.has(key))) continue;
      const lines = new Map<number, Cell[]>();
      for (const cell of cells) {
        const lane = lattice.lane(cell, axis);
        if (!lines.has(lane)) lines.set(lane, []);
        lines.get(lane)!.push(cell);
      }
      for (const [lane, line] of [...lines].sort(([a], [b]) => a - b)) {
        const along = (cell: Cell) => dot(centreOf(lattice, cell), lattice.heading(axis)) * (end === "start" ? 1 : -1);
        const seen = line.sort((a, b) => along(a) - along(b));
        const slot = ([key, mark]: [Key, TextMark]) => block.lattice.position(placeOfMark(key, mark)).at;
        const all = clues.filter((clue) => block.lattice.position(placeOfMark(...clue)).line === lane).sort((a, b) => slot(b) - slot(a));
        const none = all.length === 1 && all[0]![1].text.trim() === "0";
        runs ||= all.length > 1;
        if (!all.length) items.push({ keys: [], cells: seen, numbers: { number: null, nth: 0, of: 0, kind: null } });
        for (const [i, [key, mark]] of all.entries()) {
          if (!wanted.has(key)) continue;
          const isPainted = fillsPlace(key, mark);
          const kind = isPainted && colours ? colours.numberOf!(block, placeOfMark(key, mark), paintOf(mark)) : null;
          runs ||= isPainted;
          // A painted clue without a number stands for a single cell.
          const { number } = isPainted && !mark.text ? { number: 1 } : readText(mark.text);
          items.push({ keys: [key], cells: seen, numbers: { number, nth: none ? 0 : i + 1, of: none ? 0 : all.length, kind } });
        }
      }
    }
    return items.filter((item) => runs || item.keys.length);
  }

  /** The cells that follow a number in half a cell. It looks to the right or down if it can, as one reads. */
  private following(key: Key): Item[] {
    const { grid: { cells, lattice } } = this.entered;
    const mark = this.mark(key) as TextMark;
    const read = readPlace(placeOfMark(key, mark));
    if (read?.kind !== "part" || !cells.has(read.cell)) return [];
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

/** The stops of a line from its first one, which is where a bulb or a ring is. */
function stopsOf({ runs, look: { ends } }: LineMark): Place[] {
  const stops = runs.flat();
  const begins = (end: string) => end === "bulb" || end === "ring";
  return runs.length === 1 && begins(ends[1]) && !begins(ends[0]) ? stops.reverse() : stops;
}
