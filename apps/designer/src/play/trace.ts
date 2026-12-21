import { borderAt, writeBorder } from "../document/cuts";
import type { BorderLook, LineLook, LineMark } from "../document/design";
import type { DesignDocument, Draft } from "../document/document";
import { lineKeys, stretchName, writeWithout } from "../document/lines";
import { sameSort, startsErasing } from "../document/rules";
import type { Field } from "../geometry/fields";
import { readPlace, type Place, type Point } from "../geometry/names";
import { distance } from "../geometry/shape";
import { lineWriter } from "../strokes/line";
import { LineStroke } from "../strokes/lineStops";
import type { Decide } from "../strokes/steps";
import { traceStroke } from "../strokes/trace";
import { landingPlaces } from "../tools/places";
import { hasDirection, onGrid, parts, route, type Pen } from "./paths";
import { inside } from "./division";
import { allowsPlace } from "./where";

/** Use Auto's side reach (0.2) and leave its corners alone. */
export function sideAt(field: Field, point: Point) {
  const { lattice } = field;
  const cell = lattice.nearest(point);
  const side = cell && landingPlaces(lattice, () => false, "auto", false).at(cell, point);
  return side && readPlace(side)?.kind === "side" && onGrid(field, side) ? side : null;
}

/** A drag taken all the way back is not a click. */
function clickOnSide(draft: Draft, field: Field, point: Point, click: (side: Place) => void) {
  const side = sideAt(field, point);
  let dragged = false;
  if (side) {
    draft.settle(() => { if (!dragged) click(side); });
  }
  return (to?: Point) => { dragged ||= !to || distance(point, to) > 0.1; };
}

export function trace(
  sheet: DesignDocument, draft: Draft, field: Field, point: Point,
  pen: Extract<Pen, { name: "Trace" }> | { name: "Divide"; given: Set<Place>; sidesOnly?: true; implied: (side: Place) => boolean },
  look: BorderLook | undefined, right: boolean, shift: boolean,
) {
  const { lattice } = field;
  const drawing = pen.name === "Divide" ? "walls" : "end";
  const visit = (place: Place, decide: Decide) => {
    if (moved) moved();
    if (pen.name === "Divide" ? !inside(field, place) : !onGrid(field, place)) return;
    if (pen.name === "Trace" && !allowsPlace(pen.grids, field, place)) return;
    const read = readPlace(place)!;
    if (pen.sidesOnly && read.kind === "spoke") return;
    const side = read.kind === "half" ? read.side : place;
    const cross = pen.name + "|" + side;
    const clear = (where: Place) => writeBorder(sheet, draft, drawing, lattice, where, undefined);
    if (right) {
      if (parts(side).some((part) => pen.given.has(part))) return;
      if (pen.name === "Divide" && pen.implied(side)) return;
      const erase = decide(() => sheet.crosses.has(cross));
      if (!erase) clear(side);
      draft.set("crosses", cross, erase ? undefined : true);
      return;
    }
    const open = parts(place).filter((part) => !pen.given.has(part));
    if (!open.length) return;
    const where = open.length === 1 ? open[0]! : place;
    if (!look) {
      clear(where);
      draft.set("crosses", cross, undefined);
      return;
    }
    const mark = { look };
    const erase = decide(() => startsErasing(borderAt(draft, drawing, where), mark));
    if (!erase) draft.set("crosses", cross, undefined);
    writeBorder(sheet, draft, drawing, lattice, where, erase ? undefined : mark);
  };
  const moved = right && clickOnSide(draft, field, point, (side) => visit(side, (work) => work()));
  const stroke = traceStroke(draft, lattice, point, shift, visit);
  return { move(to: Point, fine: boolean) {
    if (moved) moved(to);
    stroke.move(to, fine);
  } };
}

function connect(
  sheet: DesignDocument, draft: Draft, field: Field, point: Point, pen: Pen, look: LineLook | undefined, right: boolean,
) {
  const mark: LineMark | undefined = look && { look, runs: [] };
  const draw = !right && mark && lineWriter(sheet, draft, "end", mark, { ctrl: false, erase: false }, {
    locked: (line) => pen.given.has("word|" + route(line.runs[0]!)),
    directed: pen.name === "Connect" && !!pen.directed && hasDirection(mark.look),
  });
  const visit = (a: Place, b: Place, decide: Decide) => {
    if (moved) moved();
    if (!field.cells.has(a) || !field.cells.has(b)) return;
    if (pen.name === "Connect" && (pen.skip?.has(a) || pen.skip?.has(b))) return;
    const pair = stretchName(a, b);
    const cross = "Connect|" + pair;
    const given = pen.given.get(pair);
    if (draw && mark) {
      if (given?.some((other) => sameSort("line", other, mark, a))) return;
      if (draw(a, b, decide)) draft.set("crosses", cross, undefined);
      return;
    }
    if (right && given) return;
    const erase = right && decide(() => sheet.crosses.has(cross));
    if (!erase) {
      for (const key of lineKeys(sheet.marks("end"))) writeWithout(draft, "end", key, a, b, () => sheet.nextNumber(), true);
    }
    draft.set("crosses", cross, right && !erase ? true : undefined);
  };
  const moved = right && clickOnSide(draft, field, point, (side) => {
    const [a, b] = field.lattice.beside(side);
    if (a && b) visit(a, b, (work) => work());
  });
  const stroke = new LineStroke(draft, sheet.fields, field, point, "cell", { shift: false, alt: false }, visit);
  return { move(to: Point) {
    if (moved) moved(to);
    stroke.move(to);
  } };
}

export function pathStroke(
  sheet: DesignDocument, draft: Draft, field: Field, point: Point, pen: Pen, index: number, right: boolean, shift: boolean,
) {
  return pen.name === "Trace"
    ? trace(sheet, draft, field, point, pen, pen.choices[index - 1], right, shift)
    : connect(sheet, draft, field, point, pen, pen.choices[index - 1], right);
}
