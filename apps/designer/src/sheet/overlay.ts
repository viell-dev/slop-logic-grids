/** What helps while drawing: a faint look at the next mark, the cursor of the keyboard, and the dots near the pointer. */
import { SHEET } from "../document/inks";
import { keyOf, kindOf, type Key, type Mark } from "../document/design";
import type { Drawing } from "../document/document";
import { slicesAt, type Edit } from "../document/fills";
import { fillsPlace } from "../document/texts";
import { toField, toSheet, type Field } from "../geometry/fields";
import { halfName, readPlace, type Cell, type Place, type Point } from "../geometry/names";
import { add, around, distance, outlineOf, pointOf, scale, sliceOutline, subtract, widthOf } from "../geometry/shape";
import { TAB, tabCentre, type ClueGrip } from "../tools/clues";
import { GRIP, gripCentre, isTab, leftOutWords, sameGrip, TICK, type Grip } from "../tools/grid";
import { TAG, tagOf } from "../tools/tags";
import { paperOf, rimsOf } from "./gridShapes";
import { markShapes, placeOfMark } from "./markShapes";
import { marksOf, rowsOn, sceneAfter, type Scene } from "./scene";
import { group, path, type Shape } from "./shapes";
import { FACES } from "./textShapes";
import { circlePath, closedPath, openPath, pixels, UNIT } from "./units";

export const HIGHLIGHT = "#d97a06";

/** How a new mark shows before the click, and one that the click would take away. */
const FAINT = 0.4;
const GOING = 0.2;

/**
 * What a click on a place would leave there, faintly. Where it would only erase, the place grows pale. What the click
 * writes elsewhere, such as the rest of a fill that a piece is taken out of, looks as it did and is not shown. Where the
 * symbols and texts make room for each other, the whole row shows as it would be, with what goes paler where it is, and the
 * marks that move are given to be hidden meanwhile. So are the borders of a side, which open where the symbols of the row
 * stand.
 */
export function previewShapes(scene: Scene, edits: readonly Edit[], place: Place, drawing: Drawing = "start"): { shapes: Shape[]; hides: Key[] } {
  if (!edits.length) return { shapes: [], hides: [] };
  const field = scene.fields.of(place);
  const added = edits.filter((edit): edit is { key: string; value: Mark } => edit.value !== undefined && covers(scene, placeOfMark(edit.key, edit.value), place));
  const kind = readPlace(place)?.kind;
  const after = edits.some(({ key }) => kindOf(key) === "symbol" || kindOf(key) === "text") ? sceneAfter(scene, drawing, edits) : null;
  if (after && (kind === "side" || kind === "corner" || kind === "spot" || rowsOn(after, drawing, place).some(({ keys }) => keys.length > 1))) {
    const [now, then] = [marksOf(scene, drawing)!, marksOf(after, drawing)!];
    const own = new Set(added.map(({ key }) => key));
    const staying = after.row(drawing, place);
    const going = scene.row(drawing, place).filter((key) => !staying.includes(key));
    const borders = kind === "side" ? [place, halfName(place, 0), halfName(place, 1)].map((one) => keyOf("border", one)).filter((key) => then.has(key)) : [];
    const shapes = [
      ...borders.flatMap((key) => markShapes(after, key, then.get(key)!, drawing)?.shapes ?? []),
      ...going.map((key) => group(markShapes(scene, key, now.get(key)!, drawing)?.shapes ?? [], { opacity: GOING })),
      ...staying.flatMap((key) => {
        const shown = markShapes(after, key, then.get(key)!, drawing)?.shapes ?? [];
        return own.has(key) ? [group(shown, { opacity: FAINT })] : shown;
      }),
    ];
    return { shapes, hides: [...borders, ...scene.row(drawing, place)] };
  }
  const pale = field && (kind === "cell" || kind === "part") ? [path(closedPath(pieceOutline(field, place)), { fill: paperOf(field, slicesAt(field.lattice, place).cell) ?? SHEET, "fill-opacity": 0.55 })] : [];
  if (added.length) {
    // A clue that only loses its paint keeps its number, which stays as it is over the place that grows pale.
    const bared = added.filter(({ key, value }) => "text" in value && !fillsPlace(key, value) && loses(scene, drawing, key));
    if (bared.length) return { shapes: [...pale, ...bared.flatMap(({ key, value }) => markShapes(scene, key, value, drawing)?.shapes ?? [])], hides: [] };
    return { shapes: [group(added.flatMap(({ key, value }) => markShapes(scene, key, value, drawing)?.shapes ?? []), { opacity: FAINT })], hides: [] };
  }
  return { shapes: pale, hides: [] };
}

/** Whether a text fills its place with a paint as it is now. */
function loses(scene: Scene, drawing: Drawing, key: Key): boolean {
  const mark = marksOf(scene, drawing)?.get(key);
  return mark !== undefined && "text" in mark && fillsPlace(key, mark);
}

/** Whether a mark on one place covers another: the same place, or a cell or run of slices that holds all of it. */
function covers(scene: Scene, mark: Place, place: Place): boolean {
  if (mark === place) return true;
  const field = scene.fields.of(place);
  const kinds = [readPlace(mark)?.kind, readPlace(place)?.kind];
  if (!field || !kinds.every((kind) => kind === "cell" || kind === "part")) return false;
  const [outer, inner] = [slicesAt(field.lattice, mark), slicesAt(field.lattice, place)];
  return outer.cell === inner.cell && inner.slices.every((slice) => outer.slices.includes(slice));
}

/** The outline of a cell or a piece of one, on the sheet. */
function pieceOutline(field: Field, place: Place): Point[] {
  const { cell, slices } = slicesAt(field.lattice, place);
  return sliceOutline(outlineOf(field.lattice, cell), slices[0]!, slices.at(-1)!).map((p) => toSheet(field, p));
}

/** Where the keyboard draws: a cell, a piece of one, or the stop where a trace stands. */
export function cursorShapes(field: Field, place: Place, stop: Point | null, drawing: boolean): Shape[] {
  const { unit } = field;
  const d = stop ? circlePath(toSheet(field, stop), 0.16 * unit) : closedPath(pieceOutline(field, place));
  return [
    path(d, { fill: "none", stroke: "#ffffff", "stroke-width": pixels(0.1 * unit), "stroke-linejoin": "round" }),
    path(d, {
      fill: "none", stroke: HIGHLIGHT, "stroke-width": pixels(0.05 * unit), "stroke-linejoin": "round",
      ...(drawing ? {} : { "stroke-dasharray": `${pixels(0.12 * unit)} ${pixels(0.08 * unit)}` }),
    }),
  ];
}

/**
 * A text that stands at the caret, on the sheet: the box around it, and how far it is turned around its middle. An empty
 * one is the box for a text that is yet to be typed. One that is taken lies under a wash, and the next key replaces it.
 */
export interface Standing { box: Point[]; at: Point; turn: number; empty?: true; taken?: true }

/** The bar of the caret: its middle on the sheet, its height, and how far it is turned around its middle. */
export interface Bar { at: Point; height: number; turn: number }

/**
 * The caret of Text: a thin outline of the place it writes in, an arrow inside that points the way typing goes, and a
 * blinking bar where the next character appears. Nothing of it lies on a text that stands there: the arrow goes, and the
 * outline of a place smaller than a cell gives way to a box around the text. Without a way to go on there is no arrow. The
 * bar is given on the sheet.
 */
export function caretShapes(field: Field, place: Place, way: Point | null, bar: Bar | null, text: Standing | null = null): Shape[] {
  const { unit, lattice } = field;
  const line = { fill: "none", stroke: HIGHLIGHT, "stroke-width": pixels(0.035 * unit), "stroke-linejoin": "round", "stroke-linecap": "round" };
  const halo = { ...line, stroke: "#ffffff", "stroke-width": pixels(0.08 * unit) };
  const read = readPlace(place);
  const boxed = text !== null && read?.kind !== "cell" && read?.kind !== "part";
  const turned = ({ at, turn }: { at: Point; turn: number }): Shape["attributes"] => (turn ? { transform: `rotate(${turn} ${pixels(at[0])} ${pixels(at[1])})` } : {});
  const outline = boxed ? closedPath(text.box) : placeOutline(field, place);
  const under = text?.empty ? { ...halo, fill: "#ffffff" } : halo;
  const shapes: Shape[] = [under, line].map((look) => path(outline, { ...look, ...(boxed ? turned(text) : {}) }));
  if (way && !text && read?.kind !== "free") {
    // An arrow inside the place points the way that typing goes. A shaft behind its head tells which end leads, also in a
    // triangle.
    const cell = read && "cell" in read ? read.cell : lattice.nearest(pointOf(lattice, place));
    const centre = pointOf(lattice, place);
    const width = cell ? widthOf(lattice, cell) : 0.8;
    const along = (share: number) => add(centre, scale(way, share * width));
    const [tail, back, tip] = [along(0.12), along(0.27), along(0.45)];
    const across = scale([-way[1], way[0]], 0.1 * width);
    const shaft = openPath([tail, back].map((p) => toSheet(field, p)));
    const head = closedPath([tip, add(back, across), subtract(back, across)].map((p) => toSheet(field, p)));
    shapes.push(path(shaft, halo), path(shaft, line));
    shapes.push(path(head, { fill: HIGHLIGHT, stroke: "#ffffff", "stroke-width": pixels(0.02 * unit), "stroke-linejoin": "round" }));
  }
  if (text?.taken) shapes.push(path(closedPath(text.box), { fill: HIGHLIGHT, "fill-opacity": "0.35", class: "taken", ...turned(text) }));
  if (!bar) return shapes;
  const [x, y] = bar.at;
  shapes.push(path(openPath([[x, y - bar.height / 2], [x, y + bar.height / 2]]), {
    stroke: HIGHLIGHT, "stroke-width": pixels(0.04 * unit), "stroke-linecap": "round", class: "blink", ...turned(bar),
  }));
  return shapes;
}

/** Where a click of Text would put the caret: a faint outline of the place, as the caret draws it. */
export function aimShapes(field: Field, place: Place): Shape[] {
  const d = placeOutline(field, place);
  return [path(d, { fill: "none", stroke: HIGHLIGHT, "stroke-opacity": "0.45", "stroke-width": pixels(0.03 * field.unit), "stroke-linejoin": "round", "stroke-linecap": "round" })];
}

/** The outline of a place for the caret: the cell or piece, a line along a side, or a ring around a point. */
function placeOutline(field: Field, place: Place): string {
  const read = readPlace(place);
  const { lattice, unit } = field;
  if (read?.kind === "free") return circlePath(read.at, 0.1 * unit);
  if (read?.kind === "cell" || read?.kind === "part") return closedPath(pieceOutline(field, place));
  if (read?.kind === "side") {
    const [a, b] = lattice.ends(place).map((corner) => toSheet(field, pointOf(lattice, corner))) as [Point, Point];
    const inset = scale(subtract(b, a), 0.18);
    return openPath([add(a, inset), subtract(b, inset)]);
  }
  return circlePath(toSheet(field, pointOf(lattice, place)), (read?.kind === "spot" ? 0.12 : 0.14) * unit);
}

/** The stops that a stroke can make around the pointer. Those that only Shift adds are larger. */
export function stopShapes(field: Field, stops: readonly { at: Point; added: boolean }[]): Shape[] {
  return stops.map(({ at, added }) => path(circlePath(toSheet(field, at), (added ? 0.075 : 0.045) * field.unit), {
    fill: "#ffffff", stroke: HIGHLIGHT, "stroke-width": pixels(0.035 * field.unit),
  }));
}

/** The snapping places near the pointer that lie outside of the printed cells, fading with the distance. */
export function nearbyDots(field: Field, p: Point, reach = 2.6): Shape[] {
  const own = toField(field, p);
  const first = field.lattice.nearest(own);
  if (!first) return [];
  // From corner to corner over the cells between them. This runs for every move of the pointer, so each corner counts once,
  // or once on either side of a gap.
  const cells = new Set([first]);
  const seen = new Set<string>();
  const points: Point[] = [];
  for (const cell of cells) {
    for (const corner of field.lattice.corners(cell)) {
      const point = field.lattice.point(corner, cell);
      if (distance(point, own) > reach || seen.has(String(point))) continue;
      seen.add(String(point));
      const beside = field.lattice.cells(corner);
      if (!beside.some((other) => field.cells.has(other))) points.push(point);
      for (const other of beside) cells.add(other);
    }
  }
  return points.map((point) =>
    path(circlePath(toSheet(field, point), 0.032 * field.unit), {
      fill: "#8d8371", "fill-opacity": Math.round(45 * (1 - distance(point, own) / reach)) / 100,
    }));
}

/**
 * Grips of the Grid tool: a short bar outside each side of a grid and on the outer edge of each clue block, a tick where
 * every two lines meet beyond them, and a tab where a clue block can be pulled out. The one under the pointer or being
 * pulled is brighter, and one for clues then shows which lines they describe. A tab under the pointer shows the slots it
 * would give, and one that is being `pulled` only those there are.
 */
export function gripShapes(field: Field, grips: readonly Grip[], pixel: number, active: Grip | null, pulled = false): Shape[] {
  const guides = active?.kind === "clues" && (active.depth || !pulled) ? clueGuides(field, active) : [];
  return guides.concat(grips.flatMap((grip) => {
    if (isTab(grip)) return tabShapes(field, grip, "+ clues", TAB.width, pixel, active !== null && sameGrip(active, grip));
    const missing = grip.kind === "clues" ? leftOutWords(field, grip.block!) : "";
    const label = grip.kind === "clues" && missing ? tabShapes(field, grip, missing, 6.4 * missing.length + 16, pixel, false) : [];
    // A bar lies along its edge. A tick lies along its lines, beyond the bars.
    const [lengthwise, length, thickness]: [Point, number, number] = grip.kind === "gap"
      ? [grip.out, TICK.to - TICK.from, TICK.thickness]
      : [[-grip.out[1], grip.out[0]], GRIP.length, GRIP.thickness];
    const centre = gripCentre(grip, pixel);
    const half = (length / 2) * pixel;
    const width = pixels(thickness * pixel * field.unit);
    const d = openPath([add(centre, scale(lengthwise, -half)), add(centre, scale(lengthwise, half))].map((p) => toSheet(field, p)));
    const on = active !== null && sameGrip(active, grip);
    const line = { fill: "none", "stroke-linecap": "round" };
    return [
      ...label,
      path(d, { ...line, stroke: "#ffffff", "stroke-width": width + pixels(3 * pixel * field.unit) }),
      path(d, { ...line, stroke: on ? HIGHLIGHT : GRIP_INK, "stroke-width": width }),
    ];
  }));
}
const GRIP_INK = "#5d6675";

/** A tab with words on it: the one that pulls out clues, and the one of a clue block that says which lines have none. */
function tabShapes(field: Field, grip: ClueGrip, words: string, wide: number, pixel: number, on: boolean): Shape[] {
  const size = pixel * field.unit * UNIT;
  const [x, y] = toSheet(field, tabCentre(grip, pixel, wide)).map((at) => at * UNIT) as [number, number];
  const width = wide * size;
  const ink = on ? HIGHLIGHT : GRIP_INK;
  return [
    {
      tag: "rect",
      attributes: {
        x: x - width / 2, y: y - (TAB.height / 2) * size, width, height: TAB.height * size, rx: (TAB.height / 2) * size,
        fill: on ? "#fff4e2" : "#ffffff", "fill-opacity": "0.94", stroke: ink, "stroke-width": size, "stroke-dasharray": `${4 * size} ${3 * size}`,
      },
    },
    {
      tag: "text",
      attributes: { x, y: y + 4 * size, fill: ink, "font-size": 12 * size, "font-weight": 600, "text-anchor": "middle", "font-family": FACES.sans },
      text: words,
    },
  ];
}

/**
 * The name tag of a grid, with a sign that it can be dragged. That of the grid that Grid shapes is filled, and one under the
 * pointer has a brighter rim.
 */
export function tagShapes(field: Field, pixel: number, chosen: boolean, on: boolean): Shape[] {
  const { words, left, top, width, height } = tagOf(field, pixel);
  const size = pixel * field.unit * UNIT;
  const [x, y] = toSheet(field, [left, top]).map((at) => at * UNIT) as [number, number];
  const [wide, high] = [width * field.unit * UNIT, height * field.unit * UNIT];
  const ink = chosen ? "#ffffff" : on ? HIGHLIGHT : GRIP_INK;
  const dots = [0, 1].flatMap((column) => [-1, 0, 1].map((row) => circlePath([(x + (9 + 4.5 * column) * size) / UNIT, (y + high / 2 + 4.5 * row * size) / UNIT], (1.4 * size) / UNIT)));
  return [
    { tag: "rect", attributes: { x, y, width: wide, height: high, rx: 4 * size, fill: chosen ? TAG_INK : "#ffffff", "fill-opacity": chosen ? 1 : "0.94", stroke: on ? HIGHLIGHT : chosen ? "#ffffff" : GRIP_INK, "stroke-width": (on ? 2 : 1) * size } },
    path(dots.join(""), { fill: ink }),
    {
      tag: "text",
      attributes: { x: x + TAG.before * size, y: y + high / 2 + 4.2 * size, fill: ink, "font-size": TAG.letters * size, "font-weight": 700, "font-family": FACES.sans },
      text: words,
    },
  ];
}
/** Dark enough for white letters. */
const TAG_INK = "#a85a00";

/** Which lines the clues describe: the slots they have, or the first ones of a new block, and an arrow into each line. */
function clueGuides(field: Field, { stand: { rims, outward }, depth, slot, gap }: ClueGrip): Shape[] {
  const out = (p: Point, cells: number) => toSheet(field, add(p, scale(outward, cells)));
  const slots = rims.flatMap(([low, high]) => Array.from({ length: Math.max(1, depth) }, (_, i) =>
    closedPath([out(low, gap + i * slot), out(high, gap + i * slot), out(high, gap + (i + 1) * slot), out(low, gap + (i + 1) * slot)]))).join("");
  const side: Point = [-outward[1], outward[0]];
  const arrows = rims.map(([low, high]) => {
    const from = scale(add(low, high), 0.5);
    const tip = add(from, scale(outward, -0.82));
    const wing = (way: number) => toSheet(field, add(add(tip, scale(outward, 0.16)), scale(side, 0.11 * way)));
    return openPath([out(from, -0.14), toSheet(field, tip)]) + openPath([wing(1), toSheet(field, tip), wing(-1)]);
  }).join("");
  const { unit } = field;
  const line = { fill: "none", "stroke-linejoin": "round", "stroke-linecap": "round" };
  return [
    path(slots, { fill: HIGHLIGHT, "fill-opacity": 0.08, stroke: HIGHLIGHT, "stroke-width": pixels(0.03 * unit), "stroke-dasharray": `${pixels(0.1 * unit)} ${pixels(0.08 * unit)}` }),
    path(arrows, { ...line, stroke: "#ffffff", "stroke-width": pixels(0.13 * unit) }),
    path(arrows, { ...line, stroke: HIGHLIGHT, "stroke-width": pixels(0.05 * unit) }),
  ];
}

/** The rim of the printed cells, holes included, which Grid shows over any look of the grid. */
export function rimShapes(field: Field, pixel: number): Shape[] {
  const dash = pixels(4 * pixel * field.unit);
  return [path(rimOf(field), { fill: "none", stroke: GRIP_INK, "stroke-width": pixels(1.5 * pixel * field.unit), "stroke-dasharray": `${dash} ${dash}` })];
}

const rimOf = (field: Field): string => rimsOf(field).map((turns) => closedPath(turns.map(({ point }) => toSheet(field, point)))).join("");

/** The clue block that a click of Grid chooses for the panel. */
export const choiceShapes = (field: Field): Shape[] => [path(rimOf(field), { fill: HIGHLIGHT, "fill-opacity": 0.1 })];

/** What a click of Grid does to a cell: a printed one is tinted before it is cut out, another shows the rim it gets. */
export function shapingShapes(field: Field, cell: Cell, cuts: boolean): Shape[] {
  const { unit } = field;
  const d = closedPath(outlineOf(field.lattice, cell).map((p) => toSheet(field, p)));
  const rim = {
    fill: "none", stroke: HIGHLIGHT, "stroke-width": pixels(0.04 * unit), "stroke-linejoin": "round",
    "stroke-dasharray": `${pixels(0.12 * unit)} ${pixels(0.08 * unit)}`,
  };
  return cuts ? [path(d, { fill: HIGHLIGHT, "fill-opacity": 0.18 }), path(d, rim)] : [path(d, rim)];
}
