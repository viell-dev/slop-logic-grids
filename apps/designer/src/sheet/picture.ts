import type { DesignDocument, Drawing } from "../document/document";
import { gridShapes } from "./gridShapes";
import type { AreaMark } from "../document/design";
import { areaParts, LAYERS, layerOf, markShapes } from "./markShapes";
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
      // The wash of an area lies under the fills, and its outline in the area's own layer.
      if (key.startsWith("area|")) {
        if (layer === `${drawing} wash`) return areaParts(scene, mark as AreaMark)?.wash ?? [];
        return layer === layerOf(drawing, key) ? (areaParts(scene, mark as AreaMark)?.outline ?? []) : [];
      }
      return layerOf(drawing, key) === layer ? (markShapes(scene, key, mark, drawing)?.shapes ?? []) : [];
    }));
  });
}
