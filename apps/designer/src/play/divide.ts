import type { BorderLook, Ink } from "../document/design";
import type { DesignDocument, Draft } from "../document/document";
import type { Field } from "../geometry/fields";
import { readPlace, type Place, type Point } from "../geometry/names";
import { depths, outlineOf, sidesOf, widthOf } from "../geometry/shape";
import { areaTool } from "../tools/area";
import { NO_KEYS } from "../tools/tool";
import { painted, type Division } from "./division";
import { trace } from "./trace";

export const WALL: BorderLook = { ink: "#22559a", dash: "solid", width: 0.075 };
export const WASHES = [
  ["Blue", "#438be7"], ["Gold", "#eca22e"], ["Green", "#39ae8b"],
  ["Pink", "#e86894"], ["Violet", "#8d6edb"], ["Orange", "#ef7031"],
] as const;
export type Mode = "Border" | "Paint";

function implied(field: Field, side: Place, areas: Map<Place, string>) {
  if (readPlace(side)?.kind !== "side") return false;
  const [a, b] = field.lattice.beside(side);
  return !!a && !!b && areas.has(a) && areas.has(b) && areas.get(a) !== areas.get(b);
}

/** One decision at the press. The pointer uses exactly the same reach as the stroke. */
export class Divider {
  mode: Mode | null = null;
  next = 0;

  at({ lattice }: Field, point: Point, shift: boolean): Mode {
    if (this.mode) return this.mode;
    const cell = lattice.cellAt(point);
    if (!cell || shift) return "Border";
    const depth = Math.min(...depths(outlineOf(lattice, cell), point));
    return depth <= 0.15 * widthOf(lattice, cell) ? "Border" : "Paint";
  }

  start(sheet: DesignDocument, draft: Draft, field: Field, point: Point, division: Division, choice: number, right: boolean, shift: boolean) {
    const marks = sheet.marks("end");
    if (this.at(field, point, shift) === "Border") {
      const areas = painted(marks);
      return trace(sheet, draft, field, point, {
        name: "Divide", given: division.given, implied: (side) => implied(field, side, areas),
        ...(division.sidesOnly && { sidesOnly: true as const }),
      }, choice ? WALL : undefined, right, shift);
    }
    const cell = field.lattice.cellAt(point);
    const old = cell && marks.get(painted(marks).get(cell)!);
    const previous = old && "cells" in old && old.look.wash;
    const colour = WASHES[choice > 1 ? choice - 2 : this.next % WASHES.length]![1];
    // In Auto the next colour is for a new area only. Starting on an existing area can always grow it.
    const wash: Ink = previous && (choice === 1 || previous.startsWith(colour)) ? previous : `${colour}${["68", "95", "50", "80"][this.next % 4]}`;
    const tool = areaTool({ outline: "none", ink: WALL.ink, width: WALL.width, wash, label: false }, {
      painted(cell) {
        if (!sheet.crosses.size) return;
        for (const side of sidesOf(field.lattice, cell)) {
          const key = "Divide|" + side;
          if (sheet.crosses.has(key) && implied(field, side, painted(marks))) draft.set("crosses", key, undefined);
        }
      },
    });
    const stroke = tool.start({ field, document: sheet, drawing: "end" }, draft, point, { ...NO_KEYS, erase: right || !choice });
    draft.settle(() => { if (tool.begun && marks.has(tool.begun)) this.next++; });
    return stroke;
  }
}
