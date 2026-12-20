import type { DesignDocument, Drawing } from "../document/document";
import { SHEET } from "../document/inks";
import { compareKeys } from "../document/writeFile";
import { toSheet } from "../geometry/fields";
import type { Point } from "../geometry/names";
import { boundsOf, type Bounds } from "../geometry/outline";
import { outlineOf } from "../geometry/shape";
import { bodiesOf, boxAround } from "./bodies";
import { gridShapes, isPrinted } from "./gridShapes";
import { heightOf, layerOf, layerUnder, type Layer } from "./layers";
import { markOutline, markParts } from "./markShapes";
import { openings, sceneOf } from "./scene";
import { toElement, type Shape } from "./shapes";
import { UNIT } from "./units";

/** A whole design at once, in the order in which the sheet lays it out. For help, samples and other small pictures. */
export function pictureOf(document: DesignDocument, shown: readonly Drawing[] = ["start"]): Shape[] {
  const scene = sceneOf(document, shown);
  const grids = document.fields.list.map((field) => gridShapes(field, openings(scene)));
  const layers = new Map<Layer, Shape[]>([["paper", grids.flatMap((grid) => grid.paper)], ["printed", grids.flatMap((grid) => grid.printed)]]);
  const put = (layer: Layer, shapes: readonly Shape[]) => {
    if (!layers.has(layer)) layers.set(layer, []);
    layers.get(layer)!.push(...shapes);
  };
  for (const drawing of shown) {
    for (const [key, mark] of [...document.marks(drawing)].sort(([a], [b]) => compareKeys(a, b))) {
      const parts = markParts(scene, key, mark, drawing);
      if (!parts) continue;
      put(layerUnder(drawing, key, mark), parts.under);
      put(layerOf(drawing, key, mark), parts.shapes);
    }
  }
  return [...layers].sort(([a], [b]) => heightOf(a) - heightOf(b)).flatMap(([, shapes]) => shapes);
}

/** What the grids and the marks of some drawings take up on the sheet. */
export function extentOf(document: DesignDocument, shown: readonly Drawing[]): Bounds {
  const { fields } = document;
  const cells = fields.list.flatMap((field) => [...field.cells].flatMap((cell) => outlineOf(field.lattice, cell).map((point) => toSheet(field, point))));
  const marks = shown.flatMap((drawing) => [...document.marks(drawing)].flatMap(([key, mark]) => markOutline(fields, key, mark)));
  return boundsOf([...cells, ...marks]) ?? { left: 0, top: 0, right: 1, bottom: 1 };
}

/**
 * What is drawn takes up this much of the sheet: the grids and clue blocks with something printed, and all that the marks
 * cover. Where nothing is drawn at all, it is the place of the grids.
 */
export function drawnBounds(document: DesignDocument, shown: readonly Drawing[]): Bounds {
  const scene = sceneOf(document, shown);
  const cells = document.fields.list.filter(isPrinted)
    .flatMap((field) => [...field.cells].flatMap((cell) => outlineOf(field.lattice, cell).map((point) => toSheet(field, point))));
  const marks = shown.flatMap((drawing) => [...document.marks(drawing)].flatMap(([key, mark]) => bodiesOf(scene, drawing, key, mark).flatMap((body): Point[] => {
    const [left, top, right, bottom] = boxAround(body);
    return left <= right ? [[left, top], [right, bottom]] : [];
  })));
  return boundsOf([...cells, ...marks]) ?? extentOf(document, shown);
}

/** The picture as an image of its own, with a little of the sheet around it, for a place where it only has to be seen. */
export function imageOf(document: DesignDocument, shown: readonly Drawing[]): Blob {
  const { left, top, right, bottom } = extentOf(document, shown);
  const margin = Math.max(right - left, bottom - top) * 0.04;
  const [x, y, width, height] = [left - margin, top - margin, right - left + 2 * margin, bottom - top + 2 * margin].map((value) => value * UNIT);
  const svg = window.document.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.setAttribute("viewBox", `${x} ${y} ${width} ${height}`);
  svg.append(...[{ tag: "rect", attributes: { x: x!, y: y!, width: width!, height: height!, fill: SHEET } } satisfies Shape, ...pictureOf(document, shown)].map(toElement));
  return fileOf(svg);
}

/** An SVG as a file. A text can hold characters that such a file must not have, and they are left out. */
export const fileOf = (svg: SVGSVGElement): Blob =>
  new Blob([new XMLSerializer().serializeToString(svg).replace(/[^\t\n\r\u0020-\uD7FF\uE000-\uFFFD\u{10000}-\u{10FFFF}]/gu, "")], { type: "image/svg+xml" });
