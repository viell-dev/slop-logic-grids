/**
 * The tool that draws areas: cages, regions and tinted patches, each a set of whole cells. A drag that starts in an area
 * of the same look grows it where it leaves the area, and takes cells away where its first step stays inside. Anywhere
 * else a drag starts a new area, which takes the cells it covers from areas with the same kind of outline. With Label on
 * the caret waits in the corner of a new area's first cell for its total, and Tab takes it to another corner.
 */
import type { DesignDocument, Drawing } from "../document/document";
import { kindOf, type AreaLook, type AreaMark, type Key, type Mark } from "../document/design";
import type { Edit } from "../document/fills";
import type { Divides } from "../document/pieces";
import { looksLike, sameSort } from "../document/rules";
import { compareKeys } from "../document/writeFile";
import { cellTowards, nearestTowards } from "../geometry/arrows";
import type { Lattice } from "../geometry/lattice";
import { readPlace, spotName, type Cell, type Corner, type Place } from "../geometry/names";
import { outlinesOf } from "../geometry/outline";
import { around, cross, mean, outlineOf, subtract } from "../geometry/shape";
import { paintStroke } from "../strokes/paint";
import type { Decide } from "../strokes/steps";
import type { TextSettings } from "./text";
import type { DrawingTool, Ground, Keys } from "./tool";
import type { Typing } from "./typing";

/** What Area draws with: the look of the next area, and whether the caret waits for its label after the drag. */
export interface AreaSettings extends AreaLook { label: boolean }

/** The look of the next area. */
export const areaLook = ({ outline, ink, width, round, wash }: AreaSettings): AreaLook =>
  ({ outline, ink, width, ...(round ? { round: true as const } : {}), ...(wash ? { wash } : {}) });

/** How the label of an area looks: a small total in the corner of its first cell, its halo parting the outline beneath. */
export const LABEL = { size: 0.3, weight: 400, face: "sans", backing: "halo", lands: "auto", turn: 0, single: false, continues: false } as const;

/** The settings that the label of an area is typed with. Its ink is the area's. */
export const labelSettings = ({ ink }: AreaSettings): TextSettings => ({ ink, ...LABEL });

/** What a drag does with each cell: takes it from the area on top, erases it, or draws it into an area. */
type Plan = { does: "take" } | { does: "erase" } | { does: "draw"; key: Key; takes: boolean };

/** Areas are whole cells, whatever cuts there are. */
const WHOLE: Divides = () => false;

export interface AreaTool extends DrawingTool {
  /** The area that the last drag began, if it began one. Its label goes in the corner of its first cell. */
  readonly begun: Key | null;
}

export function areaTool(settings: AreaSettings, play?: { painted(cell: Cell): void }): AreaTool {
  const next = (cells: Place[] = []): AreaMark => ({ look: areaLook(settings), cells });
  let begun: Key | null = null;

  /** The areas of a drawing, the one drawn last on top. */
  const areasOf = ({ document, drawing }: Ground): Key[] => areaKeys(document.marks(drawing));

  /**
   * What a drag that starts in a cell does, as far as that cell decides it: null in an area of the same look, where the
   * first step decides. `fresh` gives the key of a new area.
   */
  function planAt(ground: Ground, read: (key: Key) => Mark | undefined, cell: Cell, keys: Keys, fresh: () => Key): Plan | null {
    if (keys.erase) return { does: "take" };
    if (keys.ctrl) return { does: "draw", key: fresh(), takes: false };
    const own = areasOf(ground).filter((key) => holds(read(key), cell) && looksLike(read(key)!, next()));
    return own.length ? null : { does: "draw", key: fresh(), takes: true };
  }

  /** What a cell does to the areas there. */
  function visit(ground: Ground, read: (key: Key) => Mark | undefined, plan: Plan, cell: Cell): Edit[] {
    const edits = new Edits(read);
    const keys = areasOf(ground).filter((key) => holds(edits.get(key), cell));
    if (plan.does === "take") {
      const top = keys.at(-1);
      if (top !== undefined) edits.without(top, cell);
      return edits.list();
    }
    const mark = next();
    const others = keys.filter((key) => sameSort("area", edits.get(key)!, mark, cell));
    if (plan.does === "erase") {
      for (const key of others) edits.without(key, cell);
      return edits.list();
    }
    if (plan.takes) for (const key of others) if (key !== plan.key) edits.without(key, cell);
    edits.with(plan.key, cell, mark);
    return edits.list();
  }

  return {
    get begun() { return begun; },
    aim: ({ field: { lattice } }, at) => lattice.cellAt(at),
    // What a drag that never leaves its cell does. On an area of the same look it takes the cell out.
    click(ground, cell, keys) {
      const marks = ground.document.marks(ground.drawing);
      const read = (key: Key) => marks.get(key);
      const plan = planAt(ground, read, cell, keys, () => `area|#${ground.document.nextNumber()}`) ?? { does: "erase" };
      return visit(ground, read, plan, cell);
    },
    start(ground, draft, press, keys) {
      begun = null;
      const { lattice } = ground.field;
      const read = (key: Key) => draft.get(ground.drawing, key);
      const write = (edits: readonly Edit[]) => { for (const { key, value } of edits) draft.set(ground.drawing, key, value); };
      const fresh = () => (begun = `area|#${ground.document.nextNumber()}`);
      /** Whether the press is yet to be visited, and the cell pressed in an area of the same look, which the first step decides about. */
      const at: { first: boolean; pressed: Cell | null } = { first: true, pressed: null };
      // Areas are whole cells, so Shift does not make the stroke finer.
      const stroke = paintStroke(draft, lattice, press, false, WHOLE, paint, false);
      function paint(cell: Place, decide: Decide): void {
        if (play && !ground.field.cells.has(cell)) return;
        visitCell(cell, decide);
        play?.painted(cell);
      }
      function visitCell(cell: Place, decide: Decide): void {
        const { pressed } = at;
        if (at.first) {
          at.first = false;
          const plan = planAt(ground, read, cell, keys, fresh);
          if (plan) write(visit(ground, read, decide(() => plan), cell));
          else at.pressed = cell;
          return;
        }
        // The first step out of the area grows it, and the first step that stays inside erases.
        const plan = decide((): Plan => {
          const own = areasOf(ground).filter((key) => holds(read(key), pressed!) && looksLike(read(key)!, next()));
          const grown = own.at(-1)!;
          return holds(read(grown), cell) ? { does: "erase" } : { does: "draw", key: grown, takes: true };
        });
        if (pressed !== null && plan.does === "erase") write(visit(ground, read, plan, pressed));
        write(visit(ground, read, plan, cell));
      }
      // A drag that ends where it was pressed in an area of the same look is a click there, which takes the cell out.
      const { pressed } = at;
      if (pressed !== null) draft.settle(() => { if (!stroke.moved) write(visit(ground, read, { does: "erase" }, pressed)); });
      return stroke;
    },
    sample: next,
    cursor: {
      near: ({ field: { lattice } }, at) => lattice.nearest(at),
      point: ({ field: { lattice } }, cell) => mean(outlineOf(lattice, cell)),
      next({ field: { lattice } }, cell, way) {
        const straight = cellTowards(lattice, cell, way);
        if (straight) return straight;
        const others = around(lattice, cell).filter((other) => other !== cell);
        return nearestTowards(mean(outlineOf(lattice, cell)), way, others.map((other) => [other, mean(outlineOf(lattice, other))] as const));
      },
    },
    traces: false,
  };
}

/** The areas among some marks, the one drawn last at the end. */
export const areaKeys = (marks: ReadonlyMap<Key, Mark>): Key[] => [...marks.keys()].filter((key) => kindOf(key) === "area").sort(compareKeys);

const holds = (mark: Mark | undefined, cell: Cell): boolean => mark !== undefined && (mark as AreaMark).cells.includes(cell);

/** Changes to areas that build on each other within one cell's visit. */
class Edits {
  private readonly changed = new Map<Key, AreaMark | undefined>();
  constructor(private readonly read: (key: Key) => Mark | undefined) {}

  get(key: Key): AreaMark | undefined {
    return this.changed.has(key) ? this.changed.get(key) : (this.read(key) as AreaMark | undefined);
  }

  /** An area without the cell. One without cells is gone. */
  without(key: Key, cell: Cell): void {
    const area = this.get(key);
    if (!area) return;
    const cells = area.cells.filter((own) => own !== cell);
    this.changed.set(key, cells.length ? { ...area, cells } : undefined);
  }

  /** An area with the cell, begun with a look where there is none yet. */
  with(key: Key, cell: Cell, begun: AreaMark): void {
    const area = this.get(key) ?? begun;
    if (area.cells.includes(cell)) return;
    this.changed.set(key, { ...area, cells: [...area.cells, cell].sort(compareKeys) });
  }

  list(): Edit[] {
    return [...this.changed].map(([key, value]) => ({ key, value }));
  }
}

/** The first cell of an area in reading order: the highest, and of those at one height the leftmost. */
export function firstCell(lattice: Lattice, cells: readonly Cell[]): Cell | undefined {
  const centre = (cell: Cell) => mean(outlineOf(lattice, cell));
  return cells.toSorted((a, b) => {
    const [[ax, ay], [bx, by]] = [centre(a), centre(b)];
    return Math.abs(ay - by) > 1e-6 ? ay - by : ax - bx;
  })[0];
}

/** Where the label of an area goes: the spot towards the top left corner of its first cell. */
export function labelPlace(lattice: Lattice, area: AreaMark): Place | null {
  const cell = firstCell(lattice, area.cells);
  if (cell === undefined) return null;
  const outline = outlineOf(lattice, cell);
  let corner = 0;
  outline.forEach(([x, y], i) => {
    const [cx, cy] = outline[corner]!;
    if (y < cy - 1e-6 || (Math.abs(y - cy) <= 1e-6 && x < cx)) corner = i;
  });
  return spotName(cell, 2 * corner);
}

/** The corners where the outer walls of an area turn outward, wall by wall and clockwise, and the spots toward them. */
function outwardCorners(lattice: Lattice, area: AreaMark): { corner: Corner; spot: Place }[][] {
  return outlinesOf(lattice, area.cells).flatMap((wall) => {
    const points = wall.map(({ point }) => point);
    const next = (i: number) => points[(i + 1) % points.length]!;
    // The walls of holes go round the other way.
    if (points.reduce((sum, p, i) => sum + cross(p, next(i)), 0) <= 0) return [];
    return [wall.flatMap(({ corner, cell, point }, i) =>
      cross(subtract(point, points[(i + points.length - 1) % points.length]!), subtract(next(i), point)) > 1e-9
        ? [{ corner, spot: spotName(cell, 2 * lattice.corners(cell).indexOf(corner)) }]
        : [])];
  });
}

/**
 * Where a label on a spot toward a corner of an area's outer wall goes next: toward the next corner clockwise that the
 * wall turns outward at, or back toward the one before. Null when it does not stand toward such a corner.
 */
export function nextLabelPlace(lattice: Lattice, area: AreaMark, place: Place, back: boolean): Place | null {
  const read = readPlace(place);
  const corner = read?.kind === "spot" && read.spoke % 2 === 0 ? lattice.corners(read.cell)[read.spoke >> 1] : undefined;
  for (const corners of outwardCorners(lattice, area)) {
    const i = corners.findIndex((one) => one.corner === corner);
    if (i >= 0) return corners[(i + (back ? corners.length - 1 : 1)) % corners.length]!.spot;
  }
  return null;
}

/** Every spot that a label of an area can be on, the one it goes on first. */
export function labelPlaces(lattice: Lattice, area: AreaMark): Place[] {
  const first = labelPlace(lattice, area);
  return first === null ? [] : [...new Set([first, ...outwardCorners(lattice, area).flat().map(({ spot }) => spot)])];
}

/**
 * A key while the caret waits for the label of an area. Tab takes it, with what waits there, toward the next corner of the
 * area's outer wall, and Shift and Tab back. Tells whether it did.
 */
export function labelKey(typing: Typing, document: DesignDocument, area: Key, key: string, shift: boolean, drawing: Drawing = "start"): boolean {
  const { caret } = typing;
  const mark = key === "Tab" && caret ? (document.get(drawing, area) as AreaMark | undefined) : undefined;
  const place = mark && nextLabelPlace(caret!.field.lattice, mark, caret!.target.place, shift);
  if (!place) return false;
  typing.carry(place);
  return true;
}
