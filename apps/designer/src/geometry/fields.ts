import type { ClueBlock, Grid, GridEntry } from "../document/design";
import { cellsOf } from "./cells";
import { clueBlocks, type ClueLattice } from "./clues";
import { spacingOf, withGaps } from "./gaps";
import { KINDS } from "./kinds";
import type { Lattice } from "./lattice";
import { gridOf, type Cell, type Place, type Point } from "./names";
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
}

export const toSheet = (field: Field, [x, y]: Point): Point => [field.at[0] + x * field.unit, field.at[1] + y * field.unit];
export const toField = (field: Field, [x, y]: Point): Point => [(x - field.at[0]) / field.unit, (y - field.at[1]) / field.unit];

/** How far from a grid, in sheet units, the pointer still belongs to it rather than to the one last used. */
const NEAR = 1;
/** How close, in sheet units, a point counts as on the rim of a grid. */
const RIM = 1e-9;

/** The grids and clue blocks of a design, in the order in which they are listed. */
export class Fields {
  readonly list: readonly Field[];
  private readonly byId: ReadonlyMap<string, Field>;

  constructor(grids: ReadonlyMap<string, GridEntry>) {
    const made = new Map<string, Field>();
    for (const [id, grid] of grids) {
      if (grid.kind === "clues") continue;
      const base = KINDS[grid.kind].lattice(`${id}/`);
      const cells = new Set(cellsOf(base, grid.cells));
      const lattice = withGaps(base, spacingOf(base, cells, grid.gaps));
      made.set(id, { id, lattice, at: grid.at, unit: grid.unit, cells, grid });
      const blocks = [...grids].filter((entry): entry is [string, ClueBlock] => isBlockOf(entry[1], id));
      const shapes = blocks.map(([blockId, block]) => ({ ...block, prefix: `${blockId}/` }));
      clueBlocks(base, lattice, cells, shapes).forEach((clues, i) => {
        const [blockId, block] = blocks[i]!;
        made.set(blockId, { id: blockId, lattice: clues, at: grid.at, unit: grid.unit, cells: slotsOf(clues, block), grid, block });
      });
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
    if (!own) return [];
    const grid = this.ownerOf(own);
    return [own, ...this.list.filter((field) => field !== own && field.block?.of === grid.id)];
  }

  /**
   * The grid or clue block for a point on the sheet: the last one drawn with a printed cell there, otherwise the
   * nearest within one unit, otherwise the grid used last, continued beyond its rim. On the rim between a grid and
   * one of its clue blocks the grid wins.
   */
  at(p: Point, last?: Field | null): Field | null {
    const prints = (field: Field) => {
      const cell = field.lattice.cellAt(toField(field, p));
      return cell !== null && field.cells.has(cell);
    };
    for (const field of this.list.toReversed()) {
      if (!prints(field)) continue;
      const owner = this.ownerOf(field);
      return owner !== field && this.distance(owner, p) < RIM ? owner : field;
    }
    let best: { field: Field; away: number } | null = null;
    for (const field of this.list) {
      const away = this.distance(field, p);
      if (away <= NEAR && (!best || away < best.away - 1e-9)) best = { field, away };
    }
    if (best) return best.field;
    const used = last && this.byId.get(last.id);
    return (used && this.ownerOf(used)) || this.list.find((field) => !field.block) || null;
  }

  /** The grid itself, or the grid that a clue block belongs to. */
  private ownerOf(field: Field): Field {
    return (field.block && this.byId.get(field.block.of)) || field;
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

const isBlockOf = (entry: GridEntry, id: string): entry is ClueBlock => entry.kind === "clues" && entry.of === id;

const slotsOf = (clues: ClueLattice, block: ClueBlock): Set<Cell> =>
  new Set(clues.lines.flatMap((line) => Array.from({ length: block.depth }, (_, at) => clues.cell(line, at))));
