/**
 * The outline around what is selected: an orange line outside what the marks cover, with a white edge, so that it shows
 * on every colour and hides nothing of the marks. It is as wide on the screen at every zoom.
 */
import { kindOf, type Key, type MarkKind } from "../document/design";
import type { Drawing } from "../document/document";
import type { Point } from "../geometry/names";
import { bodiesOf, type Body, type Cover } from "./bodies";
import { HIGHLIGHT } from "./overlay";
import { marksOf, type Scene } from "./scene";
import { group, path, type Shape } from "./shapes";
import { closedPath, openPath, pixels } from "./units";

/** In pixels of the screen, from the mark outward: how much of the sheet shows, the line, and its white edge. */
const GAP = 1;
const LINE = 2;
const EDGE = 1;

/** How many pieces one path has at most. A browser takes much longer for one path around thousands of marks than for many paths. */
const PIECES = 50;

/** What some marks cover, as path data: what is filled, and strokes with their width. A circle is a stroke that goes nowhere. */
export interface Covered { filled: readonly string[]; strokes: readonly { width: number; d: string }[]; from: Point; to: Point }

/** Pieces of path data as few paths. */
function joined(pieces: readonly string[]): string[] {
  const paths: string[] = [];
  for (let i = 0; i < pieces.length; i += PIECES) paths.push(pieces.slice(i, i + PIECES).join(""));
  return paths;
}

/** What the parts of marks cover together. */
export function covered(bodies: readonly Cover[]): Covered {
  const filled: string[] = [];
  const strokes = new Map<number, string[]>();
  let [left, top, right, bottom] = [Infinity, Infinity, -Infinity, -Infinity];
  const reach = ([x, y]: Point, by: number) => {
    [left, top, right, bottom] = [Math.min(left, x - by), Math.min(top, y - by), Math.max(right, x + by), Math.max(bottom, y + by)];
  };
  const stroke = (width: number, d: string) => void (strokes.get(width) ?? strokes.set(width, []).get(width)!).push(d);
  for (const { loops, circle, strokes: drawn, shape } of bodies) {
    for (const loop of loops ?? []) {
      filled.push(closedPath(loop));
      for (const p of loop) reach(p, 0);
    }
    if (shape) {
      filled.push(shape.d);
      if (shape.width) stroke(pixels(shape.width), shape.d);
    } else if (circle) stroke(pixels(2 * circle.radius), `${openPath([circle.at])}h0`);
    // The corners of a square shape reach out of its circle.
    if (circle) reach(circle.at, shape ? 1.5 * circle.radius : circle.radius);
    for (const run of drawn?.runs ?? []) {
      stroke(pixels(drawn!.width), openPath(run));
      for (const p of run) reach(p, drawn!.width / 2);
    }
  }
  return { filled: joined(filled), strokes: [...strokes].flatMap(([width, pieces]) => joined(pieces).map((d) => ({ width, d }))), from: [left, top], to: [right, bottom] };
}

/** A name that differs for every mask, as several pictures with one can stand on a page. */
function nameOf(text: string): string {
  let hash = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) hash = Math.imul(hash ^ text.charCodeAt(i), 0x01000193);
  return `around-${(hash >>> 0).toString(36)}`;
}

/** The line around what is covered. `pixel` is a pixel of the screen on the sheet. A faint one shows what a click would take. */
export function outlineShapes(
  { filled, strokes, from, to }: Covered, pixel: number, faint = false, ink = HIGHLIGHT, edge = "#ffffff",
): Shape[] {
  if (!filled.length && !strokes.length) return [];
  // Everything is drawn a little wider each time: first what is kept free, which masks the inside, then the edge and the line.
  const wider = (by: number, colour: string, fill = "none"): Shape[] => {
    const around = pixels(2 * by * pixel);
    const look = { stroke: colour, "stroke-linejoin": "round", "stroke-linecap": "round" };
    return [
      ...filled.map((d) => path(d, { ...look, fill, "stroke-width": around })),
      ...strokes.map(({ width, d }) => path(d, { ...look, fill: "none", "stroke-width": Math.round((width + around) * 100) / 100 })),
    ];
  };
  const room = (GAP + LINE + EDGE + 1) * pixel;
  const box = { x: pixels(from[0] - room), y: pixels(from[1] - room), width: pixels(to[0] - from[0] + 2 * room), height: pixels(to[1] - from[1] + 2 * room) };
  const id = nameOf([...filled, ...strokes.flatMap(({ width, d }) => [width, d]), pixel, faint].join(" "));
  return [
    { tag: "mask", attributes: { id, maskUnits: "userSpaceOnUse", ...box }, children: [{ tag: "rect", attributes: { ...box, fill: "#ffffff" } }, ...wider(GAP, "#000000", "#000000")] },
    group([...wider(GAP + LINE + EDGE, edge), ...wider(GAP + LINE, ink)], { mask: `url(#${id})`, ...(faint ? { opacity: 0.5 } : {}) }),
  ];
}

/**
 * What marks cover: each kind by itself, so that a text that is selected shows on a cell that is, and each area by itself,
 * as they can lie in one another.
 */
export function coveredBy(scene: Scene, drawing: Drawing, keys: readonly Key[]): Covered[] {
  const kinds = new Map<MarkKind, Body[]>();
  const areas: Covered[] = [];
  const marks = marksOf(scene, drawing);
  for (const key of keys) {
    const mark = marks?.get(key);
    if (!mark) continue;
    const bodies = bodiesOf(scene, drawing, key, mark);
    const kind = kindOf(key);
    if (kind === "area") areas.push(covered(bodies.slice(0, 1).map(enclosed)));
    else (kinds.get(kind) ?? kinds.set(kind, []).get(kind)!).push(...bodies);
  }
  return [...areas, ...[...kinds.values()].map(covered)];
}

/** The line of an area with all that it encloses, so that the outline goes only along the outside of it. */
const enclosed = (body: Body): Body => (body.strokes ? { ...body, loops: body.strokes.runs } : body);

/** The box that a drag of Select draws around what it selects. */
export function boxShapes([a, b]: readonly [Point, Point], pixel: number): Shape[] {
  const d = closedPath([a, [b[0], a[1]], b, [a[0], b[1]]]);
  return [
    path(d, { fill: HIGHLIGHT, "fill-opacity": 0.08, stroke: "#ffffff", "stroke-width": pixels(3 * pixel) }),
    path(d, { fill: "none", stroke: HIGHLIGHT, "stroke-width": pixels(1.5 * pixel), "stroke-dasharray": `${pixels(5 * pixel)} ${pixels(4 * pixel)}` }),
  ];
}
