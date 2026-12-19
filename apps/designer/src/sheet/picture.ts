import type { DesignDocument, Drawing } from "../document/document";
import { gridShapes } from "./gridShapes";
import { compareKeys } from "../document/writeFile";
import { heightOf, layerOf, layerUnder, type Layer } from "./layers";
import { markParts } from "./markShapes";
import { openings, sceneOf } from "./scene";
import type { Shape } from "./shapes";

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
