/**
 * The tool that draws lines through the centres of cells, along corners, or through the middles of sides. One drag is one
 * line, however it turns. It goes on from the end of a line of the same look, branches from its middle, and closes when
 * it comes back to where it began. With Alt it draws one straight piece from the press to where the drag ends.
 */
import type { Key, LineLook, LineMark } from "../document/design";
import type { Draft, Drawing } from "../document/document";
import { isClosed, isOnLine, lineKeys, runsThrough, withStretch, writeWithout } from "../document/lines";
import { looksLike, sameSort } from "../document/rules";
import { towards } from "../geometry/arrows";
import { toSheet } from "../geometry/fields";
import type { Lattice } from "../geometry/lattice";
import type { Place, Point } from "../geometry/names";
import { mean, middle, outlineOf } from "../geometry/shape";
import { endAt, linePoint, lineStops, lineStroke, stopOf, stopsBeside, straightStroke, type LineStop } from "../strokes/lineStops";
import { traceStops } from "../strokes/stops";
import type { Decide } from "../strokes/steps";
import type { Positions } from "../strokes/walk";
import { landingPlaces } from "./places";
import type { DrawingTool, Ground, Keys } from "./tool";

/** What Line draws with: the look of the next line, and the sort of stop it runs through. Auto takes it from the press. */
export interface LineSettings extends LineLook { through: "auto" | LineStop }

/** The look of the next line. */
export const lineLook = ({ ink, width, dash, ends, apart }: LineSettings): LineLook =>
  ({ ink, width, dash, ends: [ends[0], ends[1]], ...(apart ? { apart: true as const } : {}) });

/** What a drag does, which its first stretch decides: it erases, the right button erases, or it draws into a line. */
type Plan = { does: "erase" } | { does: "take" } | { does: "draw"; key: Key };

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
  const next = (): LineMark => ({ look: lineLook(settings), runs: [] });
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
      const mark = next();
      const number = () => document.nextNumber();
      const lines = () => lineKeys(document.marks(drawing));
      const get = (key: Key) => draft.get(drawing, key) as LineMark;
      /** The line this drag began, which a drag that keeps apart compares with the others at its end. */
      let begun: Key | null = null;
      const plan = (a: Place, b: Place): Plan => {
        if (keys.erase) return { does: "take" };
        // A drag that decides anew, as a straight piece does at every move, keeps the number it was given.
        const fresh = () => ({ does: "draw" as const, key: (begun ??= `line|#${number()}`) });
        if (keys.ctrl || mark.look.apart) return fresh();
        const sorts = lines().filter((key) => sameSort("line", get(key), mark, a));
        const along = sorts.filter((key) => runsThrough(get(key), a, b));
        if (along.some((key) => looksLike(get(key), mark))) return { does: "erase" };
        if (along.length) return fresh();
        // It leaves a line of the same look: it goes on from its end, or else branches from its middle.
        const own = sorts.filter((key) => looksLike(get(key), mark) && isOnLine(get(key), a));
        const from = own.findLast((key) => endsAt(get(key), a)) ?? own.at(-1);
        return from === undefined ? fresh() : { does: "draw", key: from };
      };
      if (mark.look.apart && !keys.ctrl && !keys.erase) draft.settle(() => begun !== null && keepApart(draft, drawing, begun, lines()));
      const step = (a: Place, b: Place, decide: Decide) => {
        const decided = decide(() => plan(a, b));
        const through = lines().filter((key) => runsThrough(get(key), a, b));
        if (decided.does === "take") {
          // The right button takes the stretch from the line drawn last, whatever its look.
          const top = through.at(-1);
          if (top !== undefined) writeWithout(draft, drawing, top, a, b, number);
          return;
        }
        // The stretch is taken from the other lines of the same sort, unless Ctrl keeps both or every drag keeps apart.
        const takes = decided.does === "erase" || !(keys.ctrl || mark.look.apart);
        for (const key of through) {
          if (takes && key !== (decided.does === "draw" ? decided.key : null) && sameSort("line", get(key), mark, a)) writeWithout(draft, drawing, key, a, b, number);
        }
        if (decided.does !== "draw") return;
        const line = draft.get(drawing, decided.key) as LineMark | undefined;
        // After a stop that was not joined to the one before, the line has nowhere to go on from.
        if (line && !isOnLine(line, a)) return;
        draft.set(drawing, decided.key, withStretch(line, mark.look, a, b));
      };
      if (keys.alt) return straightStroke(draft, document.fields, field, press, step);
      return lineStroke(draft, field.lattice, press, sortAt(field.lattice, settings.through, press), keys.shift, step);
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

/** Whether a stop is where a line can go on: the end of a run, but not where a closed line closes. */
function endsAt(line: LineMark, stop: Place): boolean {
  if (isClosed(line) && line.runs[0]![0] === stop) return false;
  return line.runs[0]![0] === stop || line.runs.some((run) => run.at(-1) === stop);
}

/**
 * Where every drag keeps apart, a line is the same sort as another only when it runs exactly the same way, and that is
 * known only at the end of the drag. Then the same look erases both, and another look takes the place of the old one.
 */
function keepApart(draft: Draft, drawing: Drawing, drawn: Key, keys: readonly Key[]): void {
  const line = draft.get(drawing, drawn) as LineMark | undefined;
  if (!line) return;
  for (const key of keys) {
    const other = draft.get(drawing, key) as LineMark | undefined;
    if (key === drawn || !other || !sameSort("line", other, line, line.runs[0]![0]!)) continue;
    draft.set(drawing, key, undefined);
    if (looksLike(other, line)) draft.set(drawing, drawn, undefined);
  }
}
