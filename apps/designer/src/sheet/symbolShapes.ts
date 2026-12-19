/**
 * What a symbol looks like. Its shape is drawn as an outline in a box a hundred wide around its middle, pointing up, so
 * that it is centred and looks the same everywhere, then turned clockwise and scaled to its size. An open shape is
 * filled with the paper behind it. Any character can be a symbol too, and so can a small block of cells.
 */
import type { SymbolMark } from "../document/design";
import type { Point } from "../geometry/names";
import { FACES } from "./textShapes";
import { group, path, type Shape } from "./shapes";
import { pixels, UNIT } from "./units";

const polygon = (points: readonly Point[]): string => `M${points.map(([x, y]) => `${round(x)} ${round(y)}`).join("L")}Z`;
const round = (value: number): number => Math.round(value * 100) / 100 || 0;
const turned = (points: readonly Point[], degrees: number): Point[] => {
  const [c, s] = [Math.cos((degrees * Math.PI) / 180), Math.sin((degrees * Math.PI) / 180)];
  return points.map(([x, y]) => [x * c - y * s, x * s + y * c]);
};
/** A regular shape with corners on a circle, the first one at the top or turned from there. */
const regular = (count: number, radius: number, from = 0): Point[] =>
  Array.from({ length: count }, (_, i) => turned([[0, -radius]], from + (360 * i) / count)[0]!);
const star = (count: number, outer: number, inner: number): Point[] =>
  regular(2 * count, 1).map(([x, y], i) => [x * (i % 2 ? inner : outer), y * (i % 2 ? inner : outer)]);
const plus = (reach: number, half: number): Point[] => [
  [-half, -reach], [half, -reach], [half, -half], [reach, -half], [reach, half], [half, half],
  [half, reach], [-half, reach], [-half, half], [-reach, half], [-reach, -half], [-half, -half],
];
const circle = (radius: number): string => `M${-radius} 0A${radius} ${radius} 0 1 1 ${radius} 0A${radius} ${radius} 0 1 1 ${-radius} 0Z`;

/** The outline around a line of some width, with square joins and flat ends. */
function thick(points: readonly Point[], width: number): Point[] {
  const half = width / 2;
  const normal = (a: Point, b: Point): Point => {
    const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
    return [((a[1] - b[1]) / length) * half, ((b[0] - a[0]) / length) * half];
  };
  const side = (list: readonly Point[]): Point[] => list.map((p, i) => {
    const before = i > 0 ? normal(list[i - 1]!, p) : null;
    const after = i < list.length - 1 ? normal(p, list[i + 1]!) : null;
    if (!before || !after) {
      const [x, y] = (before ?? after)!;
      return [p[0] + x, p[1] + y];
    }
    // Where the two edges meet, beyond the corner.
    const sum: Point = [before[0] + after[0], before[1] + after[1]];
    const scale = (half * half) / (sum[0] * before[0] + sum[1] * before[1]);
    return [p[0] + sum[0] * scale, p[1] + sum[1] * scale];
  });
  return [...side(points), ...side(points.toReversed())];
}

/**
 * The outline of every drawn shape, by the names of `document/symbols.ts`, in absolute path commands: M, L, C, Q, A and
 * Z. Each one is as symmetric as its entry there says.
 */
export const OUTLINES: Readonly<Record<string, string>> = {
  dot: circle(50),
  square: polygon([[-42, -42], [42, -42], [42, 42], [-42, 42]]),
  diamond: polygon(regular(4, 52)),
  triangle: polygon(regular(3, 56)),
  star: polygon(star(5, 54, 22)),
  cross: polygon(turned(plus(52, 9), 45)),
  tick: polygon(thick([[-40, 0], [-13, 27], [41, -29]], 17)),
  arrow: polygon([[0, -50], [32, -6], [9, -6], [9, 50], [-9, 50], [-9, -6], [-32, -6]]),
  chevron: polygon(thick([[-36, 19], [0, -17], [36, 19]], 17)),
  bar: polygon([[-50, -9], [50, -9], [50, 9], [-50, 9]]),
  plus: polygon(plus(48, 9)),
  slash: polygon(thick([[-35, 35], [35, -35]], 17)),
  "half disc": "M-50 25A50 50 0 0 1 50 25Z",
  hexagon: polygon(regular(6, 50, 30)),
  pentagon: polygon(regular(5, 52)),
  heart: "M0 44C-24 26 -50 8 -50 -14C-50 -34 -34 -46 -18 -46C-8 -46 -2 -40 0 -32C2 -40 8 -46 18 -46C34 -46 50 -34 50 -14C50 8 24 26 0 44Z",
  eye: `M-52 0Q0 -50 52 0Q0 50 -52 0Z${circle(19)}${circle(10)}`,
  flag: polygon([[-32, 50], [-32, -50], [38, -28], [-20, -6], [-20, 50]]),
  bolt: polygon([[12, -50], [-30, 7], [-3, 7], [-12, 50], [30, -7], [3, -7]]),
};

/** Moves a point of the shape's box onto the sheet. */
interface Placing { at: Point; size: number; turn: number }
const placed = ({ at, size, turn }: Placing) => {
  const [c, s] = [Math.cos((turn * Math.PI) / 180), Math.sin((turn * Math.PI) / 180)];
  const scale = size / 100;
  return ([x, y]: Point): Point => [at[0] + (x * c - y * s) * scale, at[1] + (x * s + y * c) * scale];
};

/** Path data of a shape's outline, turned, scaled and placed on the sheet. Arcs keep their radius, as only circles are drawn. */
export function placePath(d: string, placing: Placing): string {
  const move = placed(placing);
  const px = (p: Point) => `${round(p[0] * UNIT)} ${round(p[1] * UNIT)}`;
  return [...d.matchAll(/([MLCQAZ])([^MLCQAZ]*)/g)].map(([, command, rest]) => {
    const n = rest!.trim().split(/[\s,]+/).filter(Boolean).map(Number);
    const pairs = (list: number[]) => list.flatMap((_, i) => (i % 2 ? [] : [px(move([list[i]!, list[i + 1]!]))])).join(" ");
    if (command === "Z") return "Z";
    if (command !== "A") return `${command}${pairs(n)}`;
    const radius = round((n[0]! * placing.size * UNIT) / 100);
    return `A${radius} ${radius} 0 ${n[3]} ${n[4]} ${px(move([n[5]!, n[6]!]))}`;
  }).join("");
}

/** The cells of a block shape around their middle, as large as the box allows, with some space between them. */
export function blockPath(cells: readonly (readonly [number, number])[]): string {
  const xs = cells.map(([x]) => x);
  const ys = cells.map(([, y]) => y);
  const across = Math.max(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys)) + 1;
  const step = 100 / across;
  const [mx, my] = [(Math.min(...xs) + Math.max(...xs) + 1) / 2, (Math.min(...ys) + Math.max(...ys) + 1) / 2];
  const inset = step * 0.06;
  return cells.map(([x, y]) => {
    const [left, top] = [(x - mx) * step + inset, (y - my) * step + inset];
    const [right, bottom] = [left + step - 2 * inset, top + step - 2 * inset];
    return polygon([[left, top], [right, top], [right, bottom], [left, bottom]]);
  }).join("");
}

/** The outline of a symbol on the sheet, as path data, or null for a character. */
export function outlineOfSymbol({ look: { shape }, turn = 0 }: SymbolMark, { at, size }: Pick<SymbolPlacing, "at" | "size">): string | null {
  if (typeof shape === "object" && "character" in shape) return null;
  return placePath(typeof shape === "string" ? (OUTLINES[shape] ?? OUTLINES.dot!) : blockPath(shape.cells), { at, size, turn });
}

/** How wide the line of an open symbol is. */
export const openWidth = (size: number): number => Math.max(0.07 * size, 0.015);

/** How a symbol is drawn: its middle and size on the sheet, its ink, and the paper an open shape is filled with. */
export interface SymbolPlacing { at: Point; size: number; ink: string; paper: string }

/** The shapes of a symbol on the sheet. */
export function symbolShapes(mark: SymbolMark, { at, size, ink, paper }: SymbolPlacing): Shape[] {
  const { shape, open } = mark.look;
  const turn = mark.turn ?? 0;
  if (typeof shape === "object" && "character" in shape) {
    // A character stands as high as a digit of a text of that size, with its middle on the place.
    const [x, y] = [pixels(at[0]), pixels(at[1])];
    const text: Shape = {
      tag: "text",
      attributes: {
        x, y: pixels(at[1] + 0.36 * size), "font-size": pixels(size), "font-family": FACES.sans, "text-anchor": "middle",
        fill: open ? paper : ink, ...(open ? { stroke: ink, "stroke-width": pixels(0.05 * size), "paint-order": "stroke" } : {}),
      },
      text: shape.character,
    };
    return [turn ? group([text], { transform: `rotate(${turn} ${x} ${y})` }) : text];
  }
  const outline = outlineOfSymbol(mark, { at, size })!;
  const fill = { "fill-rule": "evenodd" };
  if (!open) return [path(outline, { ...fill, fill: ink })];
  return [path(outline, { ...fill, fill: paper, stroke: ink, "stroke-width": pixels(openWidth(size)), "stroke-linejoin": "round" })];
}

/** The turn clockwise from up of a direction on the sheet. */
export const bearing = ([x, y]: Point): number => {
  const degrees = (Math.atan2(x, -y) * 180) / Math.PI;
  return Math.round((degrees + 360) * 1e4) / 1e4 % 360;
};
