/**
 * The tool that draws lines through the centres of cells, along corners, or through the middles of sides. One drag is one
 * line, however it turns. It goes on from the end of a line of the same look, branches from its middle, and closes when
 * it comes back to where it began. While Alt is held it goes on in one straight piece, from the last stop reached to
 * where the pointer is.
 */
import type { LineLook, LineMark, Over } from "../document/design";
import { covers } from "../document/lines";
import { towards } from "../geometry/arrows";
import { toSheet } from "../geometry/fields";
import type { Lattice } from "../geometry/lattice";
import type { Place, Point } from "../geometry/names";
import { mean, middle, outlineOf } from "../geometry/shape";
import { endAt, linePoint, LineStroke, lineStops, stopOf, stopsBeside, type LineStop } from "../strokes/lineStops";
import { traceStops } from "../strokes/stops";
import { lineWriter } from "../strokes/line";
import type { Positions } from "../strokes/walk";
import { landingPlaces } from "./places";
import type { DrawingTool, Ground } from "./tool";

/**
 * What Line draws with: the look of the next line, the sort of stop it runs through, which Auto takes from the press, and
 * how many stops its bulb or its ring covers.
 */
export interface LineSettings extends LineLook { through: "auto" | LineStop; over?: Over }

/** The look of the next line. */
export const lineLook = ({ ink, width, dash, ends, apart }: LineSettings): LineLook =>
  ({ ink, width, dash, ends: [ends[0], ends[1]], ...(apart ? { apart: true as const } : {}) });

/** The next line, which has no stops yet. Without a bulb or a ring there is nothing that covers any. */
export const lineMark = (settings: LineSettings): LineMark =>
  ({ look: lineLook(settings), runs: [], ...(settings.over && settings.ends.some(covers) ? { over: settings.over } : {}) });

/** The stops of each sort on a lattice, worked out once, since the pointer asks for them at every move. */
const known = new WeakMap<Lattice, Map<string, Positions>>();
function stopsOn(lattice: Lattice, sort: LineStop | "fine"): Positions {
  const own = known.get(lattice) ?? new Map<string, Positions>();
  known.set(lattice, own);
  let positions = own.get(sort);
  if (!positions) own.set(sort, (positions = sort === "fine" ? traceStops(lattice, true) : lineStops(lattice, sort)));
  return positions;
}
const NO_CUTS = () => false;

/** The sort of stop under a point: the one the settings name, or on Auto the corner, the side or the cell it is nearest. */
function sortAt(lattice: Lattice, through: LineSettings["through"], at: Point): LineStop {
  if (through !== "auto") return through;
  const cell = lattice.nearest(at);
  const place = cell && landingPlaces(lattice, NO_CUTS, "auto", false).at(cell, at);
  return (place === null ? null : stopOf(place)) ?? "cell";
}

export function lineTool(settings: LineSettings): DrawingTool {
  const next = () => lineMark(settings);
  const stopAt = ({ field: { lattice } }: Ground, at: Point, shift: boolean): Place | null => {
    const cell = lattice.nearest(at);
    return cell && stopsOn(lattice, shift ? "fine" : sortAt(lattice, settings.through, at)).at(cell, at);
  };

  return {
    // With Alt an end lands on a stop only when it is close, and is free otherwise.
    aim: (ground, at, keys) => (keys.alt ? endAt(ground.document.fields, toSheet(ground.field, at), ground.field) : stopAt(ground, at, keys.shift)),
    // One stop is not a line, and stray clicks are common.
    click: () => [],
    start({ document, drawing, field }, draft, press, keys) {
      const step = lineWriter(document, draft, drawing, next(), keys);
      return new LineStroke(draft, document.fields, field, press, sortAt(field.lattice, settings.through, press), keys, step);
    },
    sample: next,
    cursor: {
      near: (ground, at) => stopAt(ground, at, false),
      point: ({ field }, stop) => linePoint(field.lattice, stop),
      next({ field: { lattice } }, stop, way, shift) {
        const beside = stopsBeside(lattice, stop, shift);
        return towards(linePoint(lattice, stop), way, beside.map((other) => [other, linePoint(lattice, other)] as const));
      },
    },
    traces: true,
    stops({ field: { lattice } }, at) {
      const cell = lattice.nearest(at);
      if (!cell) return [];
      const outline = outlineOf(lattice, cell);
      const sort = sortAt(lattice, settings.through, at);
      const middles = outline.map((corner, i) => middle(corner, outline[(i + 1) % outline.length]!));
      return [
        ...outline.map((corner) => ({ at: corner, added: sort !== "corner" })),
        ...middles.map((stop) => ({ at: stop, added: sort !== "side" })),
        { at: mean(outline), added: sort !== "cell" },
      ];
    },
  };
}
