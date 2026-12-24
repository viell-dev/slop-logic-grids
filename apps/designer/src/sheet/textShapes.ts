/**
 * How a text is laid out on its place. In a cell, a piece or a spot it wraps and then shrinks to fit inside the cell.
 * On a side or a corner the symbols and texts there stand in a row, along the side or from left to right, and the row
 * shrinks when it is longer than 0.9 of the side. A free text keeps its size, and so does one that runs on: it begins at
 * the edge of its cell and goes on over the next ones, the way it is turned.
 */
import type { Ink, Paint, SymbolMark, TextLook, TextMark } from "../document/design";
import { slicesAt } from "../document/fills";
import { facingOf, splitFrom, SQUARE } from "../document/splits";
import type { Field } from "../geometry/fields";
import { readPlace, type Cell, type Corner, type Place, type Point } from "../geometry/names";
import { add, centreOf, distance, outlineOf, pointOf, scale, sliceOutline, subtract, turnedAround, widthOf } from "../geometry/shape";
import { contrast, inkOn } from "./contrast";
import { paintShapes } from "./paintShapes";
import { group, path, type Shape } from "./shapes";
import { circlePath, closedPath, pixels } from "./units";

/** The font of each face, the same in the designer and the player. */
export const FACES: Record<TextLook["face"], string> = {
  sans: 'system-ui, "Segoe UI", Roboto, Arial, sans-serif',
  book: 'Georgia, "Times New Roman", serif',
  mono: 'ui-monospace, Consolas, "Courier New", monospace',
};

/** How far apart lines are, how high a line of digits stands, and how far its middle is above the baseline, in ems. */
export const LINE = 1.15;
const HIGH = 0.8;
const MIDDLE = 0.36;
/** How far the caret stands after the last character, in ems. */
const AFTER = 0.06;
/** About half as wide as a digit, in ems. */
const HALF_DIGIT = 0.29;
/** How much room is left between a text and the edge of the cell, as a part of the cell's width. */
const MARGIN = 0.06;
/** How long a row on a side may be, as a part of the side, and the space between two marks in it, in cells. */
const ROW = 0.9;
const BETWEEN = 0.06;
/** How much of the width of a cell a row has on a piece of it or on one of its spots. */
const PIECE = 0.5;
/** How much room a symbol or a text that interrupts a line leaves on either side of it, in cells. */
export const ROOM = 0.05;

/**
 * The text as it is drawn. Characters that also exist as colour emoji, such as arrows and the heart, stay plain text in
 * the ink, unless the emoji form was typed with its selector. Letters, digits and signs of ASCII are left alone.
 */
export const plainText = (text: string): string =>
  text.replace(/(?![\u0000-\u007f])\p{Emoji}(?![\uFE0E\uFE0F\u20E3])/gu, (sign) => (/\p{Emoji_Presentation}/u.test(sign) ? sign : `${sign}\uFE0E`));

/** How wide a text is in ems. The sheet measures it in the browser and tests estimate it. */
export type Measure = (text: string, look: TextLook) => number;

const widths = new Map<string, number>();
let canvas: CanvasRenderingContext2D | null | undefined;

/** Measures with the browser's own fonts, and remembers what it has measured. */
export const measure: Measure = (text, { face, weight }) => widthIn(text, `${weight} 100px ${FACES[face]}`);

/** How wide a text is in ems, in a font as CSS names it with letters of 100 px. */
export function widthIn(text: string, font: string): number {
  const name = `${font} ${text}`;
  const known = widths.get(name);
  if (known !== undefined) return known;
  canvas ??= typeof document === "undefined" ? null : document.createElement("canvas").getContext("2d");
  let width = estimate(text);
  if (canvas) {
    canvas.font = font;
    width = canvas.measureText(plainText(text)).width / 100;
  }
  if (widths.size > 5000) widths.clear();
  widths.set(name, width);
  return width;
}

/** About as wide as most fonts draw it: narrow digits and letters, wide signs from other scripts. */
export function estimate(text: string): number {
  let width = 0;
  for (const character of text) {
    const code = character.codePointAt(0)!;
    width += character === " " ? 0.28 : code > 0x2e7f ? 1 : 0.58;
  }
  return width;
}

/** The lines of a text where it has to fit into a width, in ems. Words longer than a line keep a line of their own. */
export function wrap(text: string, look: TextLook, room: number, measured: Measure = measure): string[] {
  return text.split("\n").flatMap((line) => {
    const words = line.split(" ");
    const lines: string[] = [];
    let current = "";
    for (const word of words) {
      const longer = current ? `${current} ${word}` : word;
      if (current && measured(longer, look) > room) {
        lines.push(current);
        current = word;
      } else current = longer;
    }
    return [...lines, current];
  });
}

/**
 * One text as it is drawn: its lines, its size and where its middle is, in cells of its grid or for a free one on the
 * sheet. Its lines stand around the middle, or all begin at the left edge of the text.
 */
export interface Laid { lines: string[]; size: number; at: Point; width: number; flush?: true }

/** The size and lines of a text that sits inside an outline, around a point of it. */
function fitInside(text: string, look: TextLook, outline: readonly Point[], at: Point, margin: number, measured: Measure): Laid {
  const room = (2 * Math.min(...crossings(outline, at, [1, 0]).map(Math.abs)) - 2 * margin) / look.size;
  const lines = wrap(text, look, Math.max(room, 0.5), measured);
  const width = Math.max(...lines.map((line) => measured(line, look)));
  const height = (lines.length - 1) * LINE + HIGH;
  const half: Point = [(width * look.size) / 2, (height * look.size) / 2];
  return { lines, size: look.size * largestScale(outline, at, half, margin), at, width };
}

/** How far from a point a line through it crosses the edges of an outline, less than zero for those behind the point. */
function crossings(outline: readonly Point[], at: Point, way: Point): number[] {
  return outline.flatMap((a, i) => {
    const b = outline[(i + 1) % outline.length]!;
    const edge = subtract(b, a);
    const across = way[0] * edge[1] - way[1] * edge[0];
    if (Math.abs(across) < 1e-12) return [];
    const t = ((a[0] - at[0]) * edge[1] - (a[1] - at[1]) * edge[0]) / across;
    const s = ((a[0] - at[0]) * way[1] - (a[1] - at[1]) * way[0]) / across;
    return s >= -1e-9 && s <= 1 + 1e-9 ? [t] : [];
  });
}

/** The way that the lines of a text run. */
const wayOf = ({ turn = 0 }: TextMark): Point => turnedAround([0, 0], turn)([1, 0]);

/** A text at its own size that begins at a point and runs on from there, the way it is turned. */
function runOn(mark: TextMark, from: Point, measured: Measure): Laid {
  const { lines, size, width } = atOwnSize(mark, from, measured);
  return { lines, size, width, at: add(from, scale(wayOf(mark), (width * size) / 2)), flush: true };
}

/** The largest part of a box, up to all of it, that fits around a point inside an outline with room to spare. */
function largestScale(outline: readonly Point[], at: Point, half: Point, margin: number): number {
  const fits = (scaled: number) => {
    const [w, h] = [half[0] * scaled, half[1] * scaled];
    const corners: Point[] = [[at[0] - w, at[1] - h], [at[0] + w, at[1] - h], [at[0] + w, at[1] + h], [at[0] - w, at[1] + h]];
    // No corner of the outline may poke into the box, as the centre of a piece larger than half its cell can.
    const pokes = outline.some(([x, y]) => x > at[0] - w - margin && x < at[0] + w + margin && y > at[1] - h - margin && y < at[1] + h + margin);
    return !pokes && corners.every((corner) => inside(outline, corner, margin));
  };
  if (fits(1)) return 1;
  let [low, high] = [0, 1];
  for (let i = 0; i < 14; i++) {
    const mid = (low + high) / 2;
    if (fits(mid)) low = mid;
    else high = mid;
  }
  return Math.max(low, 0.05);
}

/** Whether a point lies inside an outline that need not be convex, at least some way from its edges. */
function inside(outline: readonly Point[], p: Point, margin: number): boolean {
  let within = false;
  let nearest = Infinity;
  outline.forEach((a, i) => {
    const b = outline[(i + 1) % outline.length]!;
    if (a[1] > p[1] !== b[1] > p[1] && p[0] < a[0] + ((p[1] - a[1]) / (b[1] - a[1])) * (b[0] - a[0])) within = !within;
    const along = subtract(b, a);
    const t = Math.min(1, Math.max(0, ((p[0] - a[0]) * along[0] + (p[1] - a[1]) * along[1]) / (along[0] ** 2 + along[1] ** 2)));
    nearest = Math.min(nearest, distance(p, add(a, scale(along, t))));
  });
  return within && nearest >= margin;
}

/** The way a row runs on a place: along a side, from left to right or from top to bottom, and elsewhere to the right. */
function rowWay(field: Field, place: Place): { way: Point; length: number } {
  const { lattice } = field;
  const read = readPlace(place);
  if (read && "cell" in read) return { way: [1, 0], length: widthOf(lattice, read.cell) * (read.kind === "cell" ? 1 : PIECE) };
  if (read?.kind !== "side") return { way: [1, 0], length: widthOf(lattice, lattice.cells(place).find((cell) => lattice.corners(cell).length)!) };
  const [a, b] = lattice.ends(place).map((corner) => pointOf(lattice, corner)) as [Point, Point];
  const length = distance(a, b);
  let way = scale(subtract(b, a), 1 / length);
  if (way[0] < -1e-9 || (Math.abs(way[0]) <= 1e-9 && way[1] < 0)) way = scale(way, -1);
  return { way, length };
}

/** A mark that can stand in a row: symbols first, then texts. */
export type RowMark = TextMark | SymbolMark;

/** Whether a mark covers a circle, as a symbol and a text in a disc or a ring do, and not the box around its letters. */
export const isRound = (mark: RowMark): boolean => !("text" in mark) || mark.look.backing === "disc" || mark.look.backing === "ring";

/** One mark of a row: where its middle is, in cells of its grid, and how far it reaches along the row and across it. */
export interface InRow { at: Point; extent: number; across: number }

/**
 * Where the marks of a row on a place stand, and how much the row shrinks to fit. Every text is measured with
 * its backing and a symbol by its size, so that they make room for each other. A symbol that interrupts the line of its
 * side takes its room as well, so that its neighbours keep out of the gap, a line bent into a chevron among them.
 */
export function layRow(field: Field, place: Place, row: readonly RowMark[], measured: Measure = measure): { marks: InRow[]; shrink: number; way: Point; length: number } {
  const { way, length } = rowWay(field, place);
  const onSide = readPlace(place)?.kind === "side";
  const sizes = row.map((mark): [along: number, across: number] => {
    if (!("text" in mark)) return [mark.look.size + (onSide && mark.look.line !== "keep" ? 2 * ROOM : 0), mark.look.size];
    const lines = mark.text.split("\n");
    const width = Math.max(...lines.map((line) => measured(line, mark.look)));
    const [wide, high] = backed(width, (lines.length - 1) * LINE + HIGH, mark.look.backing);
    const [x, y] = [Math.abs(way[0]), Math.abs(way[1])];
    return [(x * wide + y * high) * mark.look.size, (y * wide + x * high) * mark.look.size];
  });
  const extents = sizes.map(([along]) => along);
  const total = extents.reduce((sum, extent) => sum + extent, 0) + BETWEEN * (row.length - 1);
  const shrink = Math.min(1, (ROW * length) / total);
  const from = add(pointOf(field.lattice, place), scale(way, (-total * shrink) / 2));
  let before = 0;
  const marks = sizes.map(([extent, across]) => {
    const at = add(from, scale(way, (before + extent / 2) * shrink));
    before += extent + BETWEEN;
    return { at, extent: extent * shrink, across: across * shrink };
  });
  return { marks, shrink, way, length };
}

/** A text of a row. */
function inRow(field: Field, place: Place, row: readonly RowMark[], index: number, measured: Measure): Laid {
  const { marks, shrink } = layRow(field, place, row, measured);
  const laid = atOwnSize(row[index] as TextMark, marks[index]!.at, measured);
  return { ...laid, size: laid.size * shrink };
}

/**
 * Where a text on a place of a grid stands and how large it is, in cells of the grid. `row` holds the symbols and texts
 * that it stands beside in their order, the text itself included. With them it shares the room there, also if it runs on
 * elsewhere. `crowd` holds the rows on the corner that a spot leans toward, which a text on the spot keeps clear of.
 */
export function layText(
  field: Field,
  place: Place,
  mark: TextMark,
  row: readonly RowMark[] = [mark],
  measured: Measure = measure,
  crowd: readonly (readonly RowMark[])[] = [],
): Laid {
  const { lattice } = field;
  const read = readPlace(place);
  if (read?.kind === "side" || read?.kind === "corner" || row.length > 1) return inRow(field, place, row, Math.max(0, row.indexOf(mark)), measured);
  const cell = read?.kind === "cell" ? place : (read as { cell: string }).cell;
  const outline = outlineOf(lattice, cell);
  const margin = (read?.kind === "spot" ? MARGIN * 0.7 : MARGIN) * widthOf(lattice, cell);
  const room = read?.kind === "part" ? sliceOutline(outline, ...ends(slicesAt(lattice, place).slices)) : outline;
  const middle = pointOf(lattice, place);
  if (mark.look.runsOn) {
    // From the edge behind the middle, and on a spot from where a single digit would begin.
    const back = Math.min(...crossings(room, middle, scale(wayOf(mark), -1)).filter((away) => away > 0)) - margin;
    const less = read?.kind === "spot" ? Math.min(back, HALF_DIGIT * mark.look.size) : back;
    return runOn(mark, subtract(middle, scale(wayOf(mark), less)), measured);
  }
  const lay = (at: Point) => fitInside(mark.text, mark.look, room, at, margin, measured);
  const laid = lay(middle);
  if (read?.kind !== "spot" || read.spoke % 2 || !crowd.length) return laid;
  return clearOf(field, cell, lattice.corners(cell)[read.spoke >> 1]!, laid, lay, crowd, measured);
}

/**
 * A text on a spot of a cell that keeps clear of the marks on the corner it leans toward: as far from them as the marks
 * of a row keep from each other, moved from its spot toward the middle of the cell, and no further than that. `lay` gives
 * the text at a point, where it may be smaller to fit.
 */
function clearOf(field: Field, cell: Cell, corner: Corner, laid: Laid, lay: (at: Point) => Laid, crowd: readonly (readonly RowMark[])[], measured: Measure): Laid {
  const marks = crowd.flatMap((row) => layRow(field, corner, row, measured).marks.map((one, i) => ({ ...one, round: isRound(row[i]!) })));
  // A row on a corner runs across, so its boxes stand square to the text's.
  const clear = ({ at: [x, y], width, lines, size }: Laid) => marks.every(({ at, extent, across, round }) => {
    const [dx, dy] = [Math.abs(x - at[0]) - (width * size) / 2, Math.abs(y - at[1]) - (((lines.length - 1) * LINE + HIGH) * size) / 2];
    if (round) return Math.hypot(Math.max(dx, 0), Math.max(dy, 0)) >= across / 2 + BETWEEN;
    return Math.hypot(Math.max(dx - extent / 2, 0), Math.max(dy - across / 2, 0)) >= BETWEEN;
  });
  if (clear(laid)) return laid;
  const toward = subtract(centreOf(field.lattice, cell), laid.at);
  let [low, high] = [0, 1];
  for (let i = 0; i < 14; i++) {
    const part = (low + high) / 2;
    if (clear(lay(add(laid.at, scale(toward, part))))) high = part;
    else low = part;
  }
  return lay(add(laid.at, scale(toward, high)));
}

const ends = (slices: readonly number[]): [number, number] => [slices[0]!, slices.at(-1)!];

/** How far a disc or a ring reaches beyond the text at least, and how small it can be, in units of the text's size. */
const ROUND = { pad: 0.08, least: 0.42 };
/** How far a box reaches beyond the text. */
const BOX_PAD = 0.12;

/** The width and height that a text takes with its backing, in units of its size, from those of its letters. */
function backed(width: number, height: number, backing: TextLook["backing"]): Point {
  if (backing === "disc" || backing === "ring") {
    const across = 2 * (Math.max(Math.hypot(width, height) / 2, ROUND.least) + ROUND.pad);
    return [across, across];
  }
  return backing === "box" ? [width + 2 * BOX_PAD, height + 2 * BOX_PAD] : [width, height];
}

/** Digits, capitals and signs, which do not reach below the line they stand on, but for the digits of the book face. */
const ON_LINE = /^[\p{Nd}\p{Lu}\s+\-−×÷=<>!?.:%#&*]*$/u;
const onLine = (line: string, { face }: TextLook) => ON_LINE.test(line) && !(face === "book" && /\d/.test(line));

/** What a laid text covers with its backing: a circle for a disc or a ring, or else a box. In the units of the layout. */
export function coverOf({ lines, size, at: [x, y], width }: Laid, look: TextLook): { radius: number } | { box: Point[] } {
  const line = lines.every((one) => onLine(one, look)) ? HIGH : LINE;
  const [wide, high] = backed(width, (lines.length - 1) * LINE + line, look.backing).map((length) => (length * size) / 2) as [number, number];
  return look.backing === "disc" || look.backing === "ring" ? { radius: wide } : { box: [[x - wide, y - high], [x + wide, y - high], [x + wide, y + high], [x - wide, y + high]] };
}

/** The lines of a text at its own size, around a point. */
function atOwnSize({ text, look }: TextMark, at: Point, measured: Measure): Laid {
  const lines = text.split("\n");
  return { lines, size: look.size, at, width: Math.max(...lines.map((line) => measured(line, look))) };
}

/** A free text, in sheet units: around its point, or running on from there. */
export const layFree = (mark: TextMark, at: Point, measured: Measure = measure): Laid =>
  (mark.look.runsOn ? runOn : atOwnSize)(mark, at, measured);

/** The outline of the box a laid text covers before it is turned, in the same units as the layout. */
export function boxOf({ lines, size, at, width }: Laid): Point[] {
  const [w, h] = [(width * size) / 2, (((lines.length - 1) * LINE + HIGH) * size) / 2];
  return [[at[0] - w, at[1] - h], [at[0] + w, at[1] - h], [at[0] + w, at[1] + h], [at[0] - w, at[1] + h]];
}

/** Where a caret stands after the last character of a laid text, and how high it is, in the units of the layout. */
export function endOf({ lines, size, at, width, flush }: Laid, look: TextLook, measured: Measure = measure): { at: Point; height: number } {
  const last = lines.length - 1;
  const own = measured(lines[last]!, look);
  const right = flush ? own - width / 2 : own / 2;
  return { at: [at[0] + (right + AFTER) * size, at[1] + (last * LINE * size) / 2], height: LINE * size };
}

/** The box around a laid text with its backing and the caret that stands after it, in the units of the layout. */
export function aroundText({ lines, size, at: [x, y], width }: Laid, look: TextLook, room: number): Point[] {
  const [wide, high] = backed(width, (lines.length - 1) * LINE + HIGH, look.backing);
  const [w, h] = [Math.max(wide, width + 2 * AFTER), Math.max(high, lines.length * LINE)].map((length) => (length * size) / 2 + room) as [number, number];
  return [[x - w, y - h], [x + w, y - h], [x + w, y + h], [x - w, y + h]];
}

/**
 * The shapes of a laid text on the sheet. `toSheet` moves points of the layout there and `unit` scales its lengths.
 * `cell` is the outline of the cell the text is in, which a backing of two colours is split by. A backing of the whole
 * place is not among them, as it lies with the fills. A clue without a number has nothing else.
 */
export function textShapes(
  laid: Laid,
  mark: TextMark,
  ink: string,
  sheet: { toSheet: (p: Point) => Point; unit: number; cell?: Point[]; paper: string },
): Shape[] {
  const { look } = mark;
  if (!mark.text) return [];
  const size = laid.size * sheet.unit;
  const at = sheet.toSheet(laid.at);
  const [x, y] = [pixels(at[0] - (laid.flush ? (laid.width * size) / 2 : 0)), pixels(at[1])];
  const first = (-(laid.lines.length - 1) * LINE) / 2 + MIDDLE;
  const attributes: Shape["attributes"] = {
    x, y: pixels(at[1] + first * size), "font-size": pixels(size), "font-family": FACES[look.face], "font-weight": look.weight,
    "text-anchor": laid.flush ? "start" : "middle", fill: ink,
    ...(look.backing === "halo" ? { stroke: haloOf(ink, sheet.paper), "stroke-width": pixels(0.16 * size), "stroke-linejoin": "round", "paint-order": "stroke" } : {}),
  };
  const text: Shape = laid.lines.length === 1
    ? { tag: "text", attributes, text: plainText(laid.lines[0]!) }
    : { tag: "text", attributes, children: laid.lines.map((line, i) => ({ tag: "tspan", attributes: { x, dy: i ? pixels(LINE * size) : 0 }, text: plainText(line) })) };
  const shapes = [...backing(laid, mark, ink, sheet), text];
  return mark.turn ? [group(shapes, { transform: `rotate(${mark.turn} ${pixels(at[0])} ${y})` })] : shapes;
}

/** A halo is of paper, unless the ink would not show on paper. Then it is dark or white, whichever shows the ink best. */
const haloOf = (ink: string, paper: string): string => (contrast(ink as Ink, paper as Ink) >= 3 ? paper : inkOn(ink as Ink));

/** What a text stands on: a disc, a ring or a box, in the paint of its backing. */
function backing(laid: Laid, mark: TextMark, ink: string, sheet: Parameters<typeof textShapes>[3]): Shape[] {
  const { backing: kind, backingPaint = "#ffffff" } = mark.look;
  if (!kind || kind === "halo" || kind === "place") return [];
  const size = laid.size * sheet.unit;
  const at = sheet.toSheet(laid.at);
  const box = boxOf(laid).map(sheet.toSheet);
  const radius = Math.max(distance(box[0]!, box[2]!) / 2, ROUND.least * size) + ROUND.pad * size;
  if (kind === "ring") return [path(circlePath(at, radius), { fill: "none", stroke: ink, "stroke-width": pixels(0.07 * size) })];
  if (kind === "disc") {
    if (typeof backingPaint === "string") return [path(circlePath(at, radius), { fill: backingPaint === "auto" ? sheet.paper : backingPaint })];
    const round = Array.from({ length: DISC }, (_, i): Point => {
      const angle = (2 * Math.PI * i) / DISC;
      return [at[0] + radius * Math.cos(angle), at[1] + radius * Math.sin(angle)];
    });
    return painted(backingPaint, round, mark, sheet);
  }
  const pad = BOX_PAD * size;
  const [w, h] = [box[1]![0] - box[0]![0] + 2 * pad, box[2]![1] - box[0]![1] + 2 * pad];
  const corners: Point[] = [[at[0] - w / 2, at[1] - h / 2], [at[0] + w / 2, at[1] - h / 2], [at[0] + w / 2, at[1] + h / 2], [at[0] - w / 2, at[1] + h / 2]];
  const rim = { stroke: ink, "stroke-width": pixels(0.04 * size), "stroke-linejoin": "round" } as const;
  if (typeof backingPaint === "string") return [path(closedPath(corners), { fill: backingPaint === "auto" ? sheet.paper : backingPaint, ...rim })];
  return [...painted(backingPaint, corners, mark, sheet), path(closedPath(corners), { fill: "none", ...rim })];
}

/** How many corners the outline of a disc has that a pattern or two colours are laid in. */
const DISC = 48;

/**
 * A pattern or two colours in a disc or a box. Two colours are split from corner to corner of it, the way that faces
 * most nearly as the split of the text's cell, or of a square where it is in none.
 */
function painted(paint: Exclude<Paint, string>, outline: Point[], mark: TextMark, sheet: { cell?: Point[]; unit: number }): Shape[] {
  const all = Array.from({ length: 2 * outline.length }, (_, i) => i);
  const from = "split" in paint ? splitFrom(outline, facingOf(sheet.cell ?? SQUARE, mark.from ?? 0)) : 0;
  return paintShapes(paint, outline, all, from, sheet.unit);
}

