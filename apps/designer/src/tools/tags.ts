/** The name tag of a grid, which chooses the grid with a click and moves it with a drag. */
import type { Grid } from "../document/design";
import type { Draft } from "../document/document";
import { besideOf, cornerBeside, cornered, cornerOf, placedBy, snapped, type Beside } from "../document/placing";
import { reshape } from "../document/reshape";
import { same } from "../document/same";
import { edgeCells } from "../geometry/cells";
import type { Field } from "../geometry/fields";
import type { Point } from "../geometry/names";
import { outlineOf, subtract } from "../geometry/shape";
import { measure } from "../sheet/textShapes";
import { NOWHERE, Stroke } from "../strokes/stroke";
import type { Ground } from "./tool";

/**
 * How a tag looks, in pixels: its height, how far it stands above the corner of its grid and to the left of it, the room
 * before the name for a sign and after it, the size of the letters, how wide a tag may be, and how near the pointer has to
 * come. On triangles a tick between two lines slants out from that corner, so the tag keeps to its left.
 */
export const TAG = { height: 22, above: 8, aside: 20, before: 20, after: 9, letters: 12, most: 96, reach: 2 } as const;
const LETTERS = { ink: "auto", size: 1, weight: 700, face: "sans" } as const;

/** A tag in the cells of its grid, with as much of the name as there is room for. */
export interface Tag { words: string; left: number; top: number; width: number; height: number }

/**
 * The tag stands beyond the upper left corner of a grid and its clue blocks: above the topmost line, and to the left of
 * where that line begins. The grips and tabs of the sides and the ticks between the lines are all elsewhere.
 */
export function tagOf(field: Field, pixel: number): Tag {
  const [right, bottom] = topLeft(field);
  const words = shortened(field.grid.name);
  const width = (TAG.before + widthOf(words) + TAG.after) * pixel;
  const height = TAG.height * pixel;
  return { words, left: right - TAG.aside * pixel - width, top: bottom - TAG.above * pixel - height, width, height };
}

/** Whether a point of the grid is on its tag. */
export function onTag(field: Field, [x, y]: Point, pixel: number): boolean {
  const { left, top, width, height } = tagOf(field, pixel);
  const reach = TAG.reach * pixel;
  return x >= left - reach && x <= left + width + reach && y >= top - reach && y <= top + height + reach;
}

const widthOf = (words: string): number => measure(words, LETTERS) * TAG.letters;

function shortened(name: string): string {
  const room = TAG.most - TAG.before - TAG.after;
  if (widthOf(name) <= room) return name;
  const letters = [...name];
  while (letters.length > 1 && widthOf(`${letters.join("").trimEnd()}…`) > room) letters.pop();
  return `${letters.join("").trimEnd()}…`;
}

/** Where the topmost line of a grid or of its clue blocks begins. A field changes only with its grid, so it is kept. */
function topLeft(field: Field): Point {
  let corner = corners.get(field);
  if (!corner) {
    const points = [field, ...field.blocks].flatMap(({ lattice, cells, block }) => [...(block ? cells : edgeCells(lattice, cells))].flatMap((cell) => outlineOf(lattice, cell)));
    const top = points.reduce((least, [, y]) => Math.min(least, y), Infinity);
    const left = points.reduce((least, [x, y]) => (y < top + 1e-6 ? Math.min(least, x) : least), Infinity);
    corners.set(field, (corner = [left, top]));
  }
  return corner;
}
const corners = new WeakMap<Field, Point>();

/**
 * A drag on a name tag. The grid goes along, in steps of half a cell from the corner of the grid that it is placed by, or
 * from where it was when there is no other. With Alt it goes wherever the pointer does.
 */
export class MoveStroke extends Stroke {
  /** The grid it is placed by, and where it is beside it now. */
  readonly by: Field;
  place: Beside;
  private readonly first: Point;

  constructor(
    private readonly draft: Draft,
    private readonly ground: Ground,
    private readonly from: Point,
  ) {
    super(draft, { plain: NOWHERE, fine: NOWHERE }, from, false, () => {});
    const { document, field } = ground;
    this.by = placedBy(document, field) ?? field;
    this.first = cornerOf(field);
    this.place = besideOf(this.by, this.first);
  }

  /** Whether there is another grid that it is placed by. */
  get beside(): boolean {
    return this.by !== this.ground.field;
  }

  override move(to: Point, _shift?: boolean, alt = false): void {
    const { draft, first, by, ground: { document, field } } = this;
    const [x, y] = subtract(to, this.from);
    const free: Point = [first[0] + x * field.unit, first[1] + y * field.unit];
    const place = alt ? besideOf(by, free) : snapped(besideOf(by, free));
    const grid = cornered(field, alt ? free : cornerBeside(by, place));
    this.place = place;
    if (same(grid.at, (document.grids.get(field.id) as Grid).at)) return;
    draft.rewind(0);
    if (!same(grid.at, field.grid.at)) reshape(document, draft, [[field.id, grid]]);
  }
}
