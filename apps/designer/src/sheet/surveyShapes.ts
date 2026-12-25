/** What different answers have on a place, side by side and small. None of it is part of a design. */
import type { Key, Mark } from "../document/design";
import { toSheet } from "../geometry/fields";
import { readPlace, type Place, type Point } from "../geometry/names";
import { add, depths, outlineOf, pointOf, scale, widthOf } from "../geometry/shape";
import { markShapes } from "./markShapes";
import type { Scene } from "./scene";
import { group, path, type Shape } from "./shapes";
import { FACES } from "./textShapes";
import { openPath, pixels } from "./units";

/** What stands on a place in some answers. `empty` when it can stay empty, and `open` when nobody knows all of it yet. */
interface Several { place: Place; marks: [Key, Mark][]; empty: boolean; open: boolean }
export interface Surveyed {
  /** Where nothing stands in any answer. */
  never: Place[];
  /** What is there in some answers and not in others. */
  some: [Key, Mark][];
  several: Several[];
}

const INK = "#4d5b76";
/** How strong something shows that isn't there in every answer, and what is known of a place that isn't finished. */
const PALE = 0.35;
const UNSURE = 0.5;
/** The part of a cell that small marks share, and what they have on a side or a corner, where there is less room. */
const ROOM = { cell: 0.86, other: 0.4 };
/** How large the cross is that says that nothing stands on a place, as a part of the cell too. */
const CROSS = { cell: 0.17, other: 0.11 };
const BESIDE = 0.68;
/** Long texts lie below each other. They are lower than a cell, so they can be larger than the rows are apart. */
const LINES_APART = 1.3;

export function surveyShapes(scene: Scene, { never, some, several }: Surveyed): Shape[] {
  const crosses = never.map((place) => {
    const { at, width, on, outline } = spotOf(scene, place);
    // Beside something that is printed there, as far to the bottom right as the cell goes.
    const corner = outline.reduce<Point>((best, one) => (one[0] + one[1] > best[0] + best[1] ? one : best), [0, 0]);
    return crossAt(scene.row("start", place).length ? add(at, scale(corner, BESIDE)) : at, width * CROSS[on]);
  });
  return [
    ...(crosses.length ? [path(crosses.join(""), { ...LINES, "data-survey": "never" })] : []),
    ...(some.length ? [group(some.flatMap(([key, mark]) => markShapes(scene, key, mark, "end")?.shapes ?? []), { opacity: PALE, "data-survey": "some" })] : []),
    ...several.map((one) => together(scene, one)),
  ];
}

const LINES = { stroke: INK, "stroke-width": 1.5, "stroke-linecap": "round", fill: "none" };
const crossAt = ([x, y]: Point, size: number): string => {
  const r = size / 2;
  return openPath([[x - r, y - r], [x + r, y + r]]) + openPath([[x - r, y + r], [x + r, y - r]]);
};

/** Where the middle of a place is on the sheet, how wide the cell is there, and the outline of a cell around its middle. */
function spotOf(scene: Scene, place: Place): { at: Point; width: number; on: "cell" | "other"; outline: Point[] } {
  const field = scene.fields.of(place)!;
  const { lattice, unit } = field;
  const kind = readPlace(place)?.kind;
  const [cell] = kind === "cell" ? [place] : kind === "side" ? lattice.beside(place) : lattice.cells(place);
  const middle = pointOf(lattice, place);
  const outline = kind === "cell" ? outlineOf(lattice, place).map((corner) => scale(add(corner, scale(middle, -1)), unit)) : [];
  return { at: toSheet(field, middle), width: widthOf(lattice, cell!) * unit, on: kind === "cell" ? "cell" : "other", outline };
}

/** So many points in rows around the middle, one apart. Either the last row is a short one, or the first. */
function inRows(count: number, columns: number, isShortFirst: boolean): Point[] {
  const rows = Math.ceil(count / columns);
  const lacking = rows * columns - count;
  return Array.from({ length: rows }, (_, row) => {
    const inRow = columns - (row === (isShortFirst ? 0 : rows - 1) ? lacking : 0);
    return Array.from({ length: inRow }, (_, i): Point => [i - (inRow - 1) / 2, row - (rows - 1) / 2]);
  }).flat();
}

/** All of it in rows, as large as there is room. In a triangle that stands on a side, the short row is at the top. */
function together(scene: Scene, { place, marks, empty, open }: Several): Shape {
  const { at, width, on, outline } = spotOf(scene, place);
  const count = marks.length + Number(empty) + Number(open);
  const isLong = marks.some(([, mark]) => "text" in mark && mark.text.length > 2);
  const columns = isLong ? Math.max(1, Math.round(Math.sqrt(count / 2))) : Math.ceil(Math.sqrt(count));
  const rows = Math.ceil(count / columns);
  const slot = (width * ROOM[on]) / Math.max(columns, rows);
  const by = Math.min(1 / columns, LINES_APART / rows);
  const [usual, turned] = [false, true].map((isShortFirst) =>
    inRows(count, columns, isShortFirst).map(([x, y]): Point => [(x * width * ROOM[on]) / columns, y * slot]));
  const depth = (points: Point[]) => Math.min(...points.flatMap((point) => depths(outline, point)));
  const middles = (depth(turned!) > depth(usual!) + 0.01 ? turned! : usual!).map((point) => add(at, point));
  const small = marks.map(([key, mark], i) => {
    const [x, y] = middles[i]!;
    return group(markShapes(scene, key, mark, "end")?.shapes ?? [], { transform: `translate(${pixels(x - at[0] * by)} ${pixels(y - at[1] * by)}) scale(${by})` });
  });
  const others = [
    ...(empty ? [path(crossAt(middles[marks.length]!, slot * 0.34), LINES)] : []),
    ...(open ? [question(middles[count - 1]!, slot)] : []),
  ];
  return group([...(open && small.length ? [group(small, { opacity: UNSURE })] : small), ...others], { "data-survey": open ? "open" : "several" });
}
function question([x, y]: Point, slot: number): Shape {
  const size = Math.min(slot * 0.7, 0.4);
  return { tag: "text", text: "?", attributes: { x: pixels(x), y: pixels(y + size * 0.35), "text-anchor": "middle", "font-size": pixels(size), "font-family": FACES.sans, fill: INK } };
}
