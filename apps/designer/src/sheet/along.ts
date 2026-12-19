/**
 * What a pointer runs over on its way across the sheet, for the Eraser: whole marks, and the parts of those that go on
 * from cell to cell.
 */
import { cutsSeen } from "../document/cuts";
import { kindOf, placeOf, type Key, type LineMark, type Mark } from "../document/design";
import type { DesignDocument, Drawing } from "../document/document";
import { slicesAt } from "../document/fills";
import { isClosed } from "../document/lines";
import { pieceAt } from "../document/pieces";
import { toField } from "../geometry/fields";
import type { Cell, Place, Point } from "../geometry/names";
import { dot, middle, subtract } from "../geometry/shape";
import { awayFrom, bodiesOf, boxAround, fromStretch, overlap, within, type Body, type Cover } from "./bodies";
import { nearby } from "./hits";
import { linePoints } from "./markShapes";
import { sceneOf } from "./scene";

/**
 * A whole mark, or the part of one that the pointer is on. Of a paint that is the piece of its cell, of an area one of its
 * cells, and of a line the stretch between two stops.
 */
export interface Run { key: Key; place?: Place; cell?: Cell; stretch?: [Place, Place] }

/** A mark with the parts that it covers, and the box around each: left, top, right and bottom. */
interface Near { key: Key; mark: Mark; bodies: Body[]; boxes: [number, number, number, number][] }

/** How a text or a symbol lies depends on the cuts of its cell and on what else is on its place. Others lie as they are. */
const lies = (key: Key): boolean => !["text", "symbol"].includes(kindOf(key));

/**
 * Looks along a way, one short piece after the other. The marks around a cell are the same for all pieces in it, so they
 * are found once for each cell.
 */
export class Along {
  private around: { cells: string; near: Near[] } | null = null;
  private readonly known = new Map<Key, Near>();

  /** `reach` is how far from something thin the pointer can be, on the sheet. Paint and areas it has to be in. */
  constructor(
    private readonly document: DesignDocument,
    private readonly drawing: Drawing,
    private readonly reach: number,
    private readonly counts: (key: Key) => boolean,
  ) {}

  /**
   * Says that marks have changed. A paint, an area or a line that is there no longer needs no word, as nothing else on the
   * sheet depends on it.
   */
  changed(): void {
    this.around = null;
    for (const key of this.known.keys()) if (!lies(key)) this.known.delete(key);
  }

  /**
   * What lies on a piece of the way, which is shorter than the cells are wide. Of what covers cells, and of lines, it
   * counts where the middle of the piece is, so that a way that ends on a stop of a line has not yet run over the next
   * stretch.
   */
  over(from: Point, to: Point): Run[] {
    const { document, drawing, reach } = this;
    const { fields } = document;
    const at = middle(from, to);
    const way: Cover = { strokes: { runs: [[from, to]], width: 2 * reach } };
    const [left, right] = from[0] < to[0] ? [from[0], to[0]] : [to[0], from[0]];
    const [top, bottom] = from[1] < to[1] ? [from[1], to[1]] : [to[1], from[1]];
    return this.near(at).flatMap(({ key, mark, bodies, boxes }): Run[] => {
      // Most marks around a cell are not where the pointer is.
      if (!boxes.some(([x0, y0, x1, y1]) => right >= x0 - reach && left <= x1 + reach && bottom >= y0 - reach && top <= y1 + reach)) return [];
      const kind = kindOf(key);
      if (kind === "fill") {
        const field = fields.of(placeOf(key))!;
        const { cell, slices } = slicesAt(field.lattice, placeOf(key));
        const p = toField(field, at);
        if (field.lattice.cellAt(p) !== cell) return [];
        const place = pieceAt(field.lattice, cutsSeen(document, drawing), cell, p);
        const own = new Set(slicesAt(field.lattice, place).slices);
        // A paint over several pieces goes from the one that the pointer is in. One on a part of a piece is taken as it is.
        if (!slices.every((slice) => own.has(slice))) return [{ key, place }];
        return bodies.some((body) => awayFrom(body, at) === 0) ? [{ key }] : [];
      }
      if ("cells" in mark) {
        const field = fields.of(mark.cells[0]!);
        const cell = field?.lattice.cellAt(toField(field, at));
        return cell != null && mark.cells.includes(cell) ? [{ key, cell }] : [];
      }
      if (kind === "border") {
        const on = bodies.some(({ strokes }) => strokes!.runs.some(([a, b]) => passes(a!, b!, from, to, reach + strokes!.width / 2)));
        return on ? [{ key }] : [];
      }
      if (!bodies.some((body) => (body.under ? within(body.loops!, at) : overlap(body, way)))) return [];
      return "runs" in mark ? this.stretchesAt(mark, at).map((stretch) => ({ key, stretch })) : [{ key }];
    });
  }

  /** The marks around a point that count, with what they cover. */
  private near(at: Point): Near[] {
    const { document, drawing } = this;
    const scene = sceneOf(document, [drawing]);
    const cells = document.fields.list.map((field) => field.lattice.nearest(toField(field, at)) ?? "").join(" ");
    const marks = document.marks(drawing);
    const look = (key: Key): Near => {
      const mark = marks.get(key)!;
      const known = this.known.get(key);
      if (known?.mark === mark) return known;
      const bodies = bodiesOf(scene, drawing, key, mark);
      const near = { key, mark, bodies, boxes: bodies.map(boxAround) };
      this.known.set(key, near);
      return near;
    };
    if (this.around?.cells !== cells) this.around = { cells, near: [...nearby(document, scene, drawing, at).near].filter(this.counts).map(look) };
    const { around } = this;
    around.near = around.near.filter(({ key }) => marks.has(key)).map(({ key }) => look(key));
    return around.near;
  }

  /**
   * The stretch of a line that a point lies beside, the nearest one, or all that are as near, as two that meet there. Past
   * the end of a stretch counts only where the line ends in a shape, such as a bulb, so that what is left of a line that
   * has just been cut stays.
   */
  private stretchesAt(line: LineMark, at: Point): [Place, Place][] {
    const points = linePoints(this.document.fields, line)!;
    const shaped = line.look.ends.map((end) => end !== "none" && !isClosed(line));
    const all = line.runs.flatMap((run, r) => run.slice(1).flatMap((stop, i): { stretch: [Place, Place]; away: number }[] => {
      const [a, b] = [points[r]![i]!, points[r]![i + 1]!];
      const t = alongOf(at, a, b);
      const before = t < -NONE && !(shaped[0] && r === 0 && i === 0);
      const past = t > 1 + NONE && !(shaped[1] && r === 0 && i === run.length - 2);
      return before || past ? [] : [{ stretch: [run[i]!, stop], away: fromStretch(at, a, b) }];
    }));
    const least = Math.min(...all.map(({ away }) => away));
    return all.filter(({ away }) => away < least + NONE).map(({ stretch }) => stretch);
  }
}

/** What is no distance but the rounding of numbers. */
const NONE = 1e-9;

/** How far along the stretch from one point to another a third one is, from 0 at its start to 1 at its end. */
function alongOf(p: Point, a: Point, b: Point): number {
  const along = subtract(b, a);
  return dot(subtract(p, a), along) / dot(along, along);
}

/** How much of a border counts as its ends, where others meet it. */
const END = 0.15;

/**
 * Whether a way crosses a border, or goes along it no more than `across` beside it. A way along one border passes the ends
 * of others and leaves those alone.
 */
function passes(a: Point, b: Point, from: Point, to: Point, across: number): boolean {
  const along = subtract(b, a);
  /** How far from the line of the border a point is, and on which side of it. */
  const beside = (p: Point) => (along[0] * (p[1] - a[1]) - along[1] * (p[0] - a[0])) / Math.hypot(...along);
  const [one, other] = [from, to].map((p) => ({ t: alongOf(p, a, b), beside: beside(p) })) as [{ t: number; beside: number }, { t: number; beside: number }];
  // Where the way crosses the line of the border, or else its middle.
  const crosses = one.beside * other.beside < 0;
  const share = crosses ? one.beside / (one.beside - other.beside) : 0.5;
  const t = one.t + (other.t - one.t) * share;
  return t >= END && t <= 1 - END && (crosses || Math.abs(one.beside + other.beside) / 2 <= across);
}
