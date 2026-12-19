/**
 * The part of Grid that has to do with clue blocks. On every side where lines end without one there is a tab that pulls a
 * block out, and a block has a grip on its outer edge that makes it deeper or shallower. Pushing it in stops at the
 * outermost slot in use, and takes away a block that nothing is written in.
 */
import { BARE, blockId, clueLookBeside, CLUES, newBlock } from "../document/clueBlocks";
import type { ClueBlock, ClueLook, GridEntry } from "../document/design";
import type { Draft } from "../document/document";
import { reshape, slotsInUse } from "../document/reshape";
import { edgeCells } from "../geometry/cells";
import { clueRoom, type ClueSide, type ClueStand } from "../geometry/clues";
import type { Field } from "../geometry/fields";
import { across as lineNormal, spanOf } from "../geometry/gaps";
import { KINDS } from "../geometry/kinds";
import type { Cell, Point } from "../geometry/names";
import { add, dot, mean, outlineOf, scale, subtract } from "../geometry/shape";
import { NOWHERE, Stroke } from "../strokes/stroke";
import type { Ground } from "./tool";

/** The tab on a side without a clue block, or the grip on the outer edge of one. */
export interface ClueGrip extends ClueSide {
  kind: "clues";
  /** The clue block that stands there, by its name in the design. */
  block: string | null;
  /** The middle of the outer edge of the block, or of the side of the grid, in cells, and the way out along the lines. */
  at: Point;
  out: Point;
  /** How many slots each line has now, how long one is, and the space between them and the grid. */
  depth: number;
  slot: number;
  gap: number;
  /** The lines that have a stack, or would, where it stands on the grid, and the lines without room for one. */
  stand: ClueStand;
}

/** How a tab looks, in pixels: its size, and how far its near edge is from the side, beyond the ticks between lines. */
export const TAB = { width: 62, height: 22, off: 22, beyondTicks: 36, reach: 3 } as const;

/** The room in pixels that the tabs need beside a grid, the ticks between lines included, and that its name tag does. */
export const ROOM = { width: TAB.beyondTicks + TAB.width + 18, height: TAB.beyondTicks + TAB.height + 6 } as const;

/**
 * The clue block on each side of a grid, and the sides where one could stand. A side is not offered when half of its lines
 * or more would find no room, as where the lines of another direction have their clues already. A field changes only with
 * its grid and clue blocks, so they are kept.
 */
export function clueGripsOf(field: Field): ClueGrip[] {
  let grips = known.get(field);
  if (!grips) known.set(field, (grips = findClueGrips(field)));
  return grips;
}
const known = new WeakMap<Field, ClueGrip[]>();

function findClueGrips(field: Field): ClueGrip[] {
  const { lattice, cells, grid, blocks } = field;
  if (field.block || !cells.size) return [];
  const { slot, gap } = newBlock(field.id, grid.kind, { axis: lattice.axes[0]!, end: "start" }, 1, BARE);
  const base = KINDS[grid.kind].lattice(`${field.id}/`);
  const free = clueRoom(base, lattice, cells, blocks.map((block) => block.block!), { slot, gap })
    .filter((side) => side.lines.length > side.leftOut.length)
    .map(({ axis, end, ...stand }): ClueGrip =>
      ({ kind: "clues", block: null, axis, end, ...edgeOf(field, axis, stand, 0), depth: 0, slot, gap, stand }));
  const there = blocks.filter(({ clues }) => clues!.lines.length).map(({ id, block, clues }): ClueGrip => {
    const { axis, end, depth, slot: length, gap: space } = block!;
    return { kind: "clues", block: id, axis, end, ...edgeOf(field, axis, clues!, space + depth * length), depth, slot: length, gap: space, stand: clues! };
  });
  return [...there, ...free];
}

/** The middle of the edge that the stacks reach, beyond the point of their rims that lies furthest out. */
function edgeOf({ lattice }: Field, axis: string, { rims, outward }: ClueStand, reach: number): { at: Point; out: Point } {
  const normal = lineNormal(lattice, axis);
  const points = rims.flat();
  const sideways = points.map((p) => dot(p, normal));
  const middle = (Math.min(...sideways) + Math.max(...sideways)) / 2;
  const furthest = Math.max(...points.map((p) => dot(p, outward)));
  return { at: add(scale(outward, furthest + reach), scale(normal, middle)), out: outward };
}

/** The middle of a tab. Upright, it keeps the same distance from every side, however the side slants. */
export function tabCentre({ at, out, end }: ClueGrip, pixel: number, width: number = TAB.width): Point {
  // The ticks that open gaps stand where the lines begin.
  const off = (end === "start" ? TAB.beyondTicks : TAB.off) + (Math.abs(out[0]) * width + Math.abs(out[1]) * TAB.height) / 2;
  return add(at, scale(out, off * pixel));
}

/** How far a point is from a tab, or null when it is out of reach. */
export function awayFromTab(grip: ClueGrip, p: Point, pixel: number): number | null {
  const [x, y] = subtract(p, tabCentre(grip, pixel));
  const away = Math.hypot(Math.max(0, Math.abs(x) - (TAB.width / 2) * pixel), Math.max(0, Math.abs(y) - (TAB.height / 2) * pixel));
  return away <= TAB.reach * pixel ? away : null;
}

/**
 * The clue slot over a cell beyond the lines of a grid: the one at the point itself, or else one that covers a part of the
 * cell there. Grid prints no such cell, as a click is meant for the clues. Between the lines, as in a notch, the cells that
 * were cut out come back from under their clues.
 */
export function cluesAt({ lattice, cells, blocks }: Field, at: Point): { field: Field; slot: Cell } | null {
  const cell = blocks.length ? lattice.cellAt(at) : null;
  if (cell === null) return null;
  const between = lattice.axes.every((axis) => {
    const [low, high] = spanOf(lattice, edgeCells(lattice, cells), axis);
    const lane = lattice.lane(cell, axis);
    return low <= lane && lane <= high;
  });
  if (between) return null;
  const outline = outlineOf(lattice, cell);
  const centre = mean(outline);
  for (const p of [at, centre, ...outline.map((corner) => mean([corner, centre]))]) {
    for (const field of blocks) {
      const slot = field.lattice.cellAt(p);
      if (slot !== null && field.cells.has(slot)) return { field, slot };
    }
  }
  return null;
}

/** The look that a new clue block gets: that of the other blocks of its grid, or else the one that suits the grid. */
export function clueLookFor(grids: ReadonlyMap<string, GridEntry>, field: Field): ClueLook {
  const [other] = field.blocks;
  return other ? (grids.get(other.id) as ClueBlock).look : clueLookBeside(field.grid.look);
}

/**
 * A drag on a tab or on the grip of a clue block. A tab gives a block of one slot at once, so that a click is enough, and
 * every slot's length that the pointer goes out adds another one.
 */
export class ClueStroke extends Stroke {
  /** The clue block it changes, and how many slots each line has. With none there is no block. */
  readonly id: string;
  depth: number;
  private readonly block: ClueBlock;
  /** The depth at the press, and the least that the marks in the block leave. */
  private readonly first: number;
  readonly least: number;

  constructor(
    private readonly draft: Draft,
    private readonly ground: Ground,
    readonly grip: ClueGrip,
    private readonly from: Point,
  ) {
    super(draft, { plain: NOWHERE, fine: NOWHERE }, from, false, () => {});
    const { document, field } = ground;
    const { kind } = field.grid;
    this.id = grip.block ?? blockId(document.grids, field.id, kind, grip);
    this.block = (grip.block && (document.grids.get(grip.block) as ClueBlock | undefined)) || newBlock(field.id, kind, grip, 1, clueLookFor(document.grids, field));
    this.least = grip.block ? slotsInUse(document, grip.block) : 0;
    this.first = grip.block ? grip.depth : 1;
    this.depth = grip.depth;
    this.set(this.first);
  }

  override get moved(): boolean {
    return this.depth !== this.grip.depth;
  }

  override move(to: Point): void {
    const { grip, least, first } = this;
    const pulled = Math.round(dot(subtract(to, this.from), grip.out) / grip.slot);
    this.set(Math.min(CLUES.slots, Math.max(least, first + pulled)));
  }

  private set(depth: number): void {
    if (depth === this.depth) return;
    this.depth = depth;
    this.draft.rewind(0);
    if (depth !== this.grip.depth) reshape(this.ground.document, this.draft, [[this.id, depth ? { ...this.block, depth } : undefined]]);
  }
}
