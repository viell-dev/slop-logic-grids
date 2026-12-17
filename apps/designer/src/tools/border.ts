import { writeBorder } from "../document/cuts";
import { keyOf, type BorderLook, type BorderMark } from "../document/design";
import { startsErasing } from "../document/rules";
import { towards } from "../geometry/arrows";
import { distance, mean, middle, outlineOf } from "../geometry/shape";
import { stopPoint, stopsFrom, traceStops } from "../strokes/stops";
import { traceStroke } from "../strokes/trace";
import type { DrawingTool } from "./tool";

/** Draws along sides, and with Shift through the centre of a cell, which cuts it. */
export function borderTool(settings: BorderLook): DrawingTool {
  const next = (): BorderMark => ({ look: { ...settings } });
  return {
    aim({ field: { lattice } }, at, keys) {
      const cell = lattice.nearest(at);
      return cell && traceStops(lattice, keys.shift).at(cell, at);
    },
    // One side is not a stroke, and stray clicks are common.
    click: () => [],
    start({ document, drawing, field }, draft, press, keys) {
      return traceStroke(draft, field.lattice, press, keys.shift, (place, decide) => {
        const erase = decide(() => keys.erase || startsErasing(draft.get(drawing, keyOf("border", place)), next()));
        writeBorder(document, draft, drawing, field.lattice, place, erase ? undefined : next());
      });
    },
    sample: next,
    cursor: {
      near({ field: { lattice } }, at) {
        const cell = lattice.nearest(at);
        if (!cell) return null;
        const away = (corner: string) => distance(lattice.point(corner, cell), at);
        return lattice.corners(cell).toSorted((a, b) => away(a) - away(b))[0] ?? null;
      },
      point: ({ field }, stop) => stopPoint(field.lattice, stop),
      next: ({ field: { lattice } }, stop, way, shift) =>
        towards(stopPoint(lattice, stop), way, stopsFrom(lattice, stop, shift).map((other) => [other, stopPoint(lattice, other)] as const)),
    },
    traces: true,
    stops({ field: { lattice } }, at) {
      const cell = lattice.nearest(at);
      if (!cell) return [];
      const outline = outlineOf(lattice, cell);
      const middles = outline.map((corner, i) => middle(corner, outline[(i + 1) % outline.length]!));
      return [...outline.map((corner) => ({ at: corner, added: false })), ...[...middles, mean(outline)].map((stop) => ({ at: stop, added: true }))];
    },
  };
}
