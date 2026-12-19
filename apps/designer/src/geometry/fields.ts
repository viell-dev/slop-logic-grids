import type { ClueBlock, Grid, GridEntry } from "../document/design";
import { cellsOf } from "./cells";
import { clueBlocks, type ClueLattice } from "./clues";
import { spacingOf, withGaps } from "./gaps";
import { KINDS } from "./kinds";
import type { Lattice } from "./lattice";
import { gridOf, halfName, readPlace, type Cell, type Place, type Point } from "./names";
import { closest, distance, outlineOf } from "./shape";

/** A grid or a clue block where it lies on the sheet. Its own points are in cells, counted from its origin. */
export interface Field {
  id: string;
  lattice: Lattice;
  at: Point;
  unit: number;
  /** The printed cells of a grid, or the slots of a clue block. */
  cells: ReadonlySet<Cell>;
  /** The grid itself, or the one the clue block belongs to. */
  grid: Grid;
  block?: ClueBlock;
  /** The grid that a clue block belongs to, where it lies. */
  owner?: Field;
  /** The lattice of a clue block, with what only such a block can tell. */
  clues?: ClueLattice;
  /** The clue blocks of a grid, in the order in which they are listed. A clue block has none. */
  blocks: readonly Field[];
}

export const toSheet = (field: Field, [x, y]: Point): Point => [field.at[0] + x * field.unit, field.at[1] + y * field.unit];
export const toField = (field: Field, [x, y]: Point): Point => [(x - field.at[0]) / field.unit, (y - field.at[1]) / field.unit];

/** The grid itself, or the grid that a clue block belongs to. */
export const ownerOf = (field: Field): Field => field.owner ?? field;

/** How far from a grid, in sheet units, the pointer still belongs to it rather than to the one last used. */
const NEAR = 1;
/** How close, in sheet units, a point counts as on the rim of a grid. */
const RIM = 1e-9;

/** A grid with its clue blocks as the design has them, and where they all lie. */
interface Group { grid: Grid; entries: readonly (readonly [string, ClueBlock])[]; fields: readonly Field[] }

/** The grids and clue blocks of a design, in the order in which they are listed. */
export class Fields {
  readonly list: readonly Field[];
  private readonly byId: ReadonlyMap<string, Field>;
  private readonly groups = new Map<string, Group>();

  /** A grid that some `earlier` ones have with the same clue blocks is taken from them, as every step of a drag on another needs it. */
  constructor(grids: ReadonlyMap<string, GridEntry>, earlier: readonly Fields[] = []) {
    const made = new Map<string, Field>();
    const keep = (id: string, group: Group) => {
      this.groups.set(id, group);
      for (const field of group.fields) made.set(field.id, field);
    };
    for (const [id, grid] of grids) {
      if (grid.kind === "clues") continue;
      const entries = [...grids].filter((entry): entry is [string, ClueBlock] => isBlockOf(entry[1], id));
      const same = earlier.map((fields) => fields.groups.get(id)).find((group) =>
        group?.grid === grid && group.entries.length === entries.length && group.entries.every(([name, block], i) => name === entries[i]![0] && block === entries[i]![1]));
      if (same) {
        keep(id, same);
        continue;
      }
      const base = KINDS[grid.kind].lattice(`${id}/`);
      // While a clue block is pulled or the grid is moved, its cells stay as they are.
      const still = earlier.map((fields) => fields.groups.get(id)).find((group) => group && sameCells(group.grid, grid))?.fields[0];
      const cells = still?.cells ?? new Set(cellsOf(base, grid.cells));
      const lattice = still?.lattice ?? withGaps(base, spacingOf(base, cells, grid.gaps));
      const { at, unit } = grid;
      const shapes = entries.map(([blockId, block]) => ({ ...block, prefix: `${blockId}/` }));
      const blocks: Field[] = [];
      const owner: Field = { id, lattice, at, unit, cells, grid, blocks };
      for (const [i, clues] of clueBlocks(base, lattice, cells, shapes).entries()) {
        const [blockId, block] = entries[i]!;
        blocks.push({ id: blockId, lattice: clues, at, unit, cells: slotsOf(clues, block), grid, block, owner, clues, blocks: [] });
      }
      keep(id, { grid, entries, fields: [owner, ...blocks] });
    }
    this.list = [...grids.keys()].map((id) => made.get(id)!);
    this.byId = made;
  }

  get(id: string): Field | undefined {
    return this.byId.get(id);
  }

  /** The grid or clue block that a place belongs to. */
  of(place: Place): Field | undefined {
    const id = gridOf(place);
    return id === null ? undefined : this.byId.get(id);
  }

  /** Those that can have a place in common with the one a place is named by: itself, and the clue blocks of its grid. */
  around(place: Place): Field[] {
    const own = this.of(place);
    return own ? [own, ...ownerOf(own).blocks.filter((field) => field !== own)] : [];
  }

  /**
   * The name that a place has now, given the one it had before its grid changed. The sides and corners of a clue block
   * go by another name once they lie on those of the grid or of another stack, or no longer do. Any other place keeps
   * its name. Null where its grid or clue block is gone.
   */
  nameNow(place: Place, before: Fields): Place | null {
    const own = before.of(place);
    if (!own) return place;
    const there = this.byId.has(own.id);
    const keeps = there ? place : null;
    // Most marks lie in cells, so those are not read any further.
    if (!/[evh]/.test(place.charAt(own.id.length + 1))) return keeps;
    const read = readPlace(place);
    if (!read) return place;
    if (read.kind === "half") {
      const side = this.nameNow(read.side, before);
      if (side === null || side === read.side) return side && place;
      // A side of a line that had no stack before had no ends there.
      const end = own.lattice.beside(read.side).length
        ? this.nameNow(own.lattice.ends(read.side)[read.end], before)
        : this.byId.get(own.id)!.lattice.ends(side)[read.end];
      return halfName(side, end === this.of(side)!.lattice.ends(side)[1] ? 1 : 0);
    }
    if (read.kind !== "side" && read.kind !== "corner") return keeps;
    if (!own.clues) return there ? this.byId.get(own.id)!.blocks[0]?.clues!.counts(place) ?? place : null;
    // Its line may have no stack now, while the one beside it still has that side.
    const names = [place, ...ownerOf(own).blocks.flatMap((block) => block.clues!.others(place))];
    for (const name of names) {
      const now = this.of(name)?.clues?.counts(name);
      if (now) return now;
    }
    return keeps;
  }

  /** The grids and clue blocks that print a cell at a point on the sheet, the one on top first. */
  printedAt(p: Point): Field[] {
    return this.list.toReversed().filter((field) => {
      const cell = field.lattice.cellAt(toField(field, p));
      return cell !== null && field.cells.has(cell);
    });
  }

  /**
   * The grid or clue block for a point on the sheet: the last one drawn with a printed cell there, otherwise the
   * nearest within one unit, otherwise the grid used last, continued beyond its rim. On the rim between a grid and
   * one of its clue blocks the grid wins.
   */
  at(p: Point, last?: Field | null): Field | null {
    const [field] = this.printedAt(p);
    if (field) {
      const owner = ownerOf(field);
      return owner !== field && this.distance(owner, p) < RIM ? owner : field;
    }
    let best: { field: Field; away: number } | null = null;
    for (const field of this.list) {
      const away = this.distance(field, p);
      if (away <= NEAR && (!best || away < best.away - 1e-9)) best = { field, away };
    }
    if (best) return best.field;
    const used = last && this.byId.get(last.id);
    return (used && ownerOf(used)) || this.list.find((field) => !field.block) || null;
  }

  /** How far a point is from the nearest printed cell, up to where it no longer matters. */
  private distance(field: Field, p: Point): number {
    const own = toField(field, p);
    const reach = NEAR / field.unit;
    let least = Infinity;
    // Every cell in reach touches a cell that the pointer would meet on a small net of points around it.
    for (const [dx, dy] of NET) {
      const cell = field.lattice.nearest([own[0] + dx * reach, own[1] + dy * reach]);
      if (!cell || !field.cells.has(cell)) continue;
      least = Math.min(least, distance(closest(outlineOf(field.lattice, cell), own), own));
    }
    return least * field.unit;
  }
}

const NET: Point[] = [-1, -0.5, 0, 0.5, 1].flatMap((x) => [-1, -0.5, 0, 0.5, 1].map((y): Point => [x, y]));

const sameCells = (a: Grid, b: Grid): boolean => a.kind === b.kind && a.cells === b.cells && a.gaps === b.gaps;

const isBlockOf = (entry: GridEntry, id: string): entry is ClueBlock => entry.kind === "clues" && entry.of === id;

const slotsOf = (clues: ClueLattice, block: ClueBlock): Set<Cell> =>
  new Set(clues.lines.flatMap((line) => Array.from({ length: block.depth }, (_, at) => clues.cell(line, at))));
