/**
 * What marks cover on the sheet, as plain shapes: areas, circles and strokes. Select finds the mark under the pointer by
 * them, and outlines the marks it has taken.
 */
import { kindOf, placeOf, type AreaMark, type BorderMark, type Key, type LineMark, type Mark, type SymbolMark, type TextMark } from "../document/design";
import type { Drawing } from "../document/document";
import { slicesAt } from "../document/fills";
import { isClosed } from "../document/lines";
import { fillsPlace } from "../document/texts";
import { toSheet, type Field } from "../geometry/fields";
import type { Place, Point } from "../geometry/names";
import { add, centreOf, distance, outlineOf, pointOf, scale, sliceOutline, subtract } from "../geometry/shape";
import { outlineLoops } from "./areaShapes";
import { borderLines } from "./borderShapes";
import { bulbRadius, strokeAtEnd } from "./lineShapes";
import { layerOf, layerUnder, type Layer } from "./layers";
import { areaRims, linePoints, symbolOnSheet, textOnSheet } from "./markShapes";
import type { Scene } from "./scene";
import { openWidth, outlineOfSymbol } from "./symbolShapes";
import { coverOf } from "./textShapes";

/** A part of a mark that lies in one layer of the sheet. Points and lengths are on the sheet. */
export interface Body {
  layer: Layer;
  /** Whether it is the part that lies with the fills: the wash of an area, or the backing of a text that fills its place. */
  under?: true;
  /** Outlines that enclose what is covered, where one inside another is a hole, with points that are in it: one in each cell. */
  loops?: Point[][];
  inside?: Point[];
  circle?: { at: Point; radius: number };
  strokes?: { runs: Point[][]; width: number };
  /** What shows of a circle, as path data and with the width of its line: the shape of a symbol. The pointer hits the circle. */
  shape?: { d: string; width: number };
}

/** What a part covers, whatever layer it lies in. */
export type Cover = Omit<Body, "layer">;

/** What a cell, or a part of one, covers on the sheet. Nothing when it is not there at the moment. */
export function pieceOf(field: Field, place: Place): Pick<Body, "loops" | "inside">[] {
  const { cell, slices } = slicesAt(field.lattice, place);
  const outline = outlineOf(field.lattice, cell);
  if (!outline.length) return [];
  return [{ loops: [sliceOutline(outline, slices[0]!, slices.at(-1)!).map((p) => toSheet(field, p))], inside: [toSheet(field, pointOf(field.lattice, place))] }];
}

const turnedAround = ([x, y]: Point, degrees: number) => ([a, b]: Point): Point => {
  const [c, s] = [Math.cos((degrees * Math.PI) / 180), Math.sin((degrees * Math.PI) / 180)];
  return [x + (a - x) * c - (b - y) * s, y + (a - x) * s + (b - y) * c];
};

/** What a mark covers, the part on top first. Empty when its place is not on the sheet at the moment. */
export function bodiesOf(scene: Scene, drawing: Drawing, key: Key, mark: Mark): Body[] {
  const layer = layerOf(drawing, key, mark);
  const under = layerUnder(drawing, key, mark);
  const { fields } = scene;
  switch (kindOf(key)) {
    case "fill": return pieceOf(fields.of(placeOf(key))!, placeOf(key)).map((piece) => ({ layer, ...piece }));
    case "border": {
      const field = fields.of(placeOf(key))!;
      const runs = borderLines(field, placeOf(key));
      return runs.length ? [{ layer, strokes: { runs, width: (mark as BorderMark).look.width * field.unit } }] : [];
    }
    case "symbol": {
      const placed = symbolOnSheet(scene, key, mark as SymbolMark, drawing);
      if (!placed) return [];
      const d = outlineOfSymbol(mark as SymbolMark, placed);
      const circle = { at: placed.at, radius: placed.size / 2 };
      return [{ layer, circle, ...(d === null ? {} : { shape: { d, width: (mark as SymbolMark).look.open ? openWidth(placed.size) : 0 } }) }];
    }
    case "text": {
      const written = textOnSheet(scene, key, mark as TextMark, drawing);
      if (!written) return [];
      const { laid, field } = written;
      const on = (p: Point): Point => (field ? toSheet(field, p) : p);
      const backing: Body[] = fillsPlace(key, mark as TextMark) ? pieceOf(field!, placeOf(key)).map((piece) => ({ layer: under, under: true, ...piece })) : [];
      // A clue without a number is nothing more than its paint.
      if (!(mark as TextMark).text) return backing;
      const cover = coverOf(laid, mark.look as TextMark["look"]);
      if ("radius" in cover) return [{ layer, circle: { at: on(laid.at), radius: cover.radius * (field?.unit ?? 1) } }, ...backing];
      return [{ layer, loops: [cover.box.map(on).map(turnedAround(on(laid.at), (mark as TextMark).turn ?? 0))], inside: [on(laid.at)] }, ...backing];
    }
    case "line": {
      const line = mark as LineMark;
      const runs = linePoints(fields, line);
      if (!runs) return [];
      const unit = fields.of(line.runs[0]![0]!)?.unit ?? 1;
      const radius = bulbRadius(line.look.width) * unit;
      const width = line.look.width * unit;
      const first = runs[0]!;
      const ends = isClosed(line) ? [] : [{ end: line.look.ends[0], at: first[0]!, from: first[1]! }, { end: line.look.ends[1], at: first.at(-1)!, from: first.at(-2)! }];
      const across = ends.map(({ end, at, from }) => strokeAtEnd(end, at, from, width, radius)).filter((one) => one !== null);
      return [
        { layer, strokes: { runs: [...runs, ...across], width } },
        ...ends.filter(({ end }) => end === "bulb" || end === "ring").map(({ at }): Body => ({ layer, circle: { at, radius } })),
      ];
    }
    case "area": {
      const { look } = mark as AreaMark;
      const rims = areaRims(fields, mark as AreaMark);
      if (!rims) return [];
      const { loops } = outlineLoops(look, rims);
      const outline: Body[] = loops.length ? [{ layer, strokes: { runs: loops.map((loop) => [...loop, loop[0]!]), width: look.width * rims.unit } }] : [];
      const inside = rims.cells.map((cell) => toSheet(rims.field, centreOf(rims.field.lattice, cell)));
      return [...outline, { layer: under, under: true, loops: rims.rims, inside }];
    }
  }
}

/** How far a point is from a stretch between two others. */
export function fromStretch(p: Point, a: Point, b: Point): number {
  const along = subtract(b, a);
  const length = along[0] ** 2 + along[1] ** 2;
  const t = length ? Math.min(1, Math.max(0, ((p[0] - a[0]) * along[0] + (p[1] - a[1]) * along[1]) / length)) : 0;
  return distance(p, add(a, scale(along, t)));
}

/** Whether a point lies in what some outlines enclose, with holes left out. */
export function within(loops: readonly (readonly Point[])[], [x, y]: Point): boolean {
  let inside = false;
  for (const loop of loops) {
    loop.forEach((a, i) => {
      const b = loop[(i + 1) % loop.length]!;
      if (a[1] > y !== b[1] > y && x < a[0] + ((y - a[1]) / (b[1] - a[1])) * (b[0] - a[0])) inside = !inside;
    });
  }
  return inside;
}

/** How far a point is from what a part of a mark covers, which is 0 on it. Nothing is near an area, only in it or not. */
export function awayFrom({ loops, circle, strokes }: Body, p: Point): number {
  if (loops) return within(loops, p) ? 0 : Infinity;
  if (circle) return Math.max(0, distance(circle.at, p) - circle.radius);
  let least = Infinity;
  for (const run of strokes!.runs) for (let i = 1; i < run.length; i++) least = Math.min(least, fromStretch(p, run[i - 1]!, run[i]!));
  return Math.max(0, least - strokes!.width / 2);
}

/** How deep two shapes have to reach into each other to overlap, on the sheet. Cells side by side only touch. */
const DEEP = 0.005;

/** The stretches that a shape is drawn along or bounded by, and how far it reaches beyond them. */
function stretchesOf({ loops, circle, strokes }: Cover): { stretches: [Point, Point][]; beyond: number } {
  if (circle) return { stretches: [[circle.at, circle.at]], beyond: circle.radius };
  const runs = loops ? loops.map((loop) => [...loop, loop[0]!]) : strokes!.runs;
  return { stretches: runs.flatMap((run) => run.slice(1).map((b, i): [Point, Point] => [run[i]!, b])), beyond: loops ? 0 : strokes!.width / 2 };
}

/** Which side of a stretch a point lies on: positive, negative, or 0 on its line. */
const sideOf = ([a, b]: readonly [Point, Point], p: Point): number => Math.sign(Math.round(((b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0])) * 1e6));

/** Whether two stretches cross between their ends. */
const cross = (a: [Point, Point], b: [Point, Point]): boolean =>
  sideOf(a, b[0]) * sideOf(a, b[1]) < 0 && sideOf(b, a[0]) * sideOf(b, a[1]) < 0;

/** The box around a shape: left, top, right and bottom. */
export function boxAround(body: Body): [number, number, number, number] {
  const { stretches, beyond } = stretchesOf(body);
  const box: [number, number, number, number] = [Infinity, Infinity, -Infinity, -Infinity];
  for (const stretch of stretches) {
    for (const [x, y] of stretch) {
      box[0] = Math.min(box[0], x - beyond);
      box[1] = Math.min(box[1], y - beyond);
      box[2] = Math.max(box[2], x + beyond);
      box[3] = Math.max(box[3], y + beyond);
    }
  }
  return box;
}

/** Whether two shapes cover some of the same sheet. Touching along a line is not covering. */
export function overlap(one: Cover, other: Cover): boolean {
  const [a, b] = [stretchesOf(one), stretchesOf(other)];
  const near = a.beyond + b.beyond - DEEP;
  for (const s of a.stretches) {
    for (const t of b.stretches) {
      if (cross(s, t)) return true;
      if (near > 0 && Math.min(fromStretch(s[0], ...t), fromStretch(s[1], ...t), fromStretch(t[0], ...s), fromStretch(t[1], ...s)) < near) return true;
    }
  }
  // Nothing of their edges meets, so one lies in the other as a whole or they are apart.
  const holds = ({ loops }: Cover, { inside }: Cover, { stretches }: typeof a) => loops !== undefined
    && [...(inside ?? []), ...stretches.map(([from, to]): Point => [(from[0] + to[0]) / 2, (from[1] + to[1]) / 2])]
      .some((p) => within(loops, p) && loops.every((loop) => loop.every((from, i) => fromStretch(p, from, loop[(i + 1) % loop.length]!) > DEEP)));
  return holds(one, other, b) || holds(other, one, a);
}
