import type { DesignDocument, Drawing } from "../document/document";
import { gridShapes } from "./gridShapes";
import { LAYERS, layerOf, layerUnder, markParts } from "./markShapes";
import { openings, sceneOf } from "./scene";
import type { Shape } from "./shapes";

/** A whole design at once, in the order in which the sheet lays it out. For help, samples and other small pictures. */
export function pictureOf(document: DesignDocument, shown: readonly Drawing[] = ["start"]): Shape[] {
  const scene = sceneOf(document, shown);
  const grids = document.fields.list.map((field) => gridShapes(field, openings(scene)));
  return LAYERS.flatMap((layer) => {
    if (layer === "paper") return grids.flatMap((grid) => grid.paper);
    if (layer === "printed") return grids.flatMap((grid) => grid.printed);
    return shown.flatMap((drawing) => [...document.marks(drawing)].flatMap(([key, mark]) => {
      if (layer === layerUnder(drawing, key)) return markParts(scene, key, mark, drawing)?.under ?? [];
      return layer === layerOf(drawing, key) ? (markParts(scene, key, mark, drawing)?.shapes ?? []) : [];
    }));
  });
}
