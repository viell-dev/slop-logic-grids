import { kindOf, type FillMark, type Key, type Mark, type SymbolMark } from "../document/design";
import type { DesignDocument, Draft } from "../document/document";
import { fillAt, setFill } from "../document/fills";
import { isPainted } from "../document/inks";
import { cutsIn, pieceAt } from "../document/pieces";
import { startsErasing } from "../document/rules";
import { paintOf } from "../document/texts";
import { putOn, puttingOn } from "../document/together";
import { toSheet, type Field } from "../geometry/fields";
import { readPlace, type Place, type Point } from "../geometry/names";
import { distance, outlineOf } from "../geometry/shape";
import { symbolOnSheet } from "../sheet/markShapes";
import { sceneOf } from "../sheet/scene";
import { paintStroke } from "../strokes/paint";
import type { Decide } from "../strokes/steps";
import { Walk } from "../strokes/walk";
import { fillMark } from "../tools/fill";
import { landingPlaces } from "../tools/places";
import { symbolStroke } from "../tools/symbol";
import { accepts, asChoice, choiceKey, locked, tileChoice, type Brush, type Choice } from "./brushes";

function positions(sheet: DesignDocument, field: Field, brush: Brush, shift: boolean) {
  const { lands } = brush;
  const cuts = lands.has("piece") ? cutsIn([sheet.marks("start")]) : () => false;
  const target = lands.size === 1 ? [...lands][0]! : lands.has("piece") && lands.size === 2 && lands.has("cell") ? "piece" : "auto";
  return landingPlaces(field.lattice, cuts, target, shift && lands.has("spot"));
}

/** The same hit test serves the pipette and the press. A place that can take an answer always wins over a clue. */
export function targetAt(sheet: DesignDocument, field: Field, point: Point, brush: Brush, shift: boolean) {
  const { lattice } = field;
  const cell = lattice.nearest(point);
  if (!cell) return null;
  const place = positions(sheet, field, brush, shift).at(cell, point);
  if (!field.cells.has(cell) && place && landingPlaces(lattice, () => false, "auto", false).at(cell, point) !== place) return null;
  return place && accepts(brush, field, place) ? place : null;
}

/** Both the pipette and crossing out a clue use the places printed at the press. */
export function cluesAt(sheet: DesignDocument, field: Field, point: Point, exact = false) {
  const { lattice } = field;
  const cell = lattice.nearest(point);
  const items: { key: Key; place: Place; mark: Mark; away: number }[] = [];
  const at = toSheet(field, point);
  if (cell) {
    const cuts = cutsIn([sheet.marks("start")]);
    const nearest = landingPlaces(lattice, cuts, "auto", false).at(cell, point);
    const places = new Set([
      nearest,
      landingPlaces(lattice, cuts, "spot", false).at(cell, point),
      ...(!exact || nearest === cell ? [pieceAt(lattice, cuts, cell, point), cell] : []),
    ]);
    for (const place of places) if (place) {
      for (const kind of ["text", "fill", "symbol"] as const) {
        for (const key of sheet.at("start", kind, place)) {
          const mark = sheet.get("start", key)!;
          const drawn = kind === "symbol" && symbolOnSheet(sceneOf(sheet), key, mark as SymbolMark, "start");
          items.push({ key, place, mark, away: drawn ? distance(at, drawn.at) : 0 });
        }
      }
    }
  }
  for (const key of sheet.anywhere("start")) {
    if (kindOf(key) !== "text" && kindOf(key) !== "symbol") continue;
    const mark = sheet.get("start", key)!;
    if (!("at" in mark) || !mark.at) continue;
    const read = readPlace(mark.at);
    if (read?.kind === "free" && distance(read.at, at) <= mark.look.size / 2) items.unshift({ key, place: mark.at, mark, away: distance(at, read.at) });
  }
  return items;
}

/** Look for a whole tile first, even over the number on it. A coloured character is the fallback. */
export function clueAt(sheet: DesignDocument, field: Field, point: Point, brush: Brush, shift: boolean): number {
  const target = targetAt(sheet, field, point, brush, shift);
  if (target && brush.choices.some((choice) => !locked(brush, target, choice))) return 0;
  const items = cluesAt(sheet, field, point);
  const offered = brush.choices.map(choiceKey);
  const inks: Choice[] = [];
  if (brush.name === "Place") items.sort((a, b) => a.away - b.away);
  for (const { place, mark } of items) {
    let choice: Choice | undefined;
    if (brush.name === "Place") {
      if ("shape" in mark.look) choice = asChoice(field, place, mark as SymbolMark);
    } else {
      if ("paint" in mark.look) choice = asChoice(field, place, mark as FillMark);
      if ("text" in mark && isPainted(mark.look.backing)) choice = asChoice(field, place, paintOf(mark));
      if ("ink" in mark.look && mark.look.ink !== "auto") inks.push({ paint: mark.look.ink });
    }
    const index = choice && offered.indexOf(choiceKey(choice));
    if (index !== undefined && index >= 0) return index + 1;
    const tile = choice && tileChoice(field, place, choice, brush.choices);
    if (tile) return brush.choices.indexOf(tile) + 1;
    if (choice && "look" in choice) {
      // An author can print a smaller example of the symbol in a clue slot.
      const size = choice.look.size;
      const wanted = choiceKey(choice);
      const like = (item: Choice) => "look" in item && choiceKey({ ...item, look: { ...item.look, size } }) === wanted;
      const similar = brush.choices.filter(like);
      if (similar.length === 1) return brush.choices.indexOf(similar[0]!) + 1;
    }
  }
  for (const ink of inks) {
    const index = offered.indexOf(choiceKey(ink));
    if (index >= 0) return index + 1;
  }
  return 0;
}

/** A cross and the answers it replaces share the draft. Rewinding a visit restores both in one go. */
export function draw(
  sheet: DesignDocument, draft: Draft, field: Field, point: Point, brush: Brush, choice: Choice | undefined, right: boolean, shift: boolean,
) {
  const { lattice } = field;
  const read = (key: string) => sheet.get("end", key);
  const visit = (place: Place, decide: Decide) => {
    if (!accepts(brush, field, place)) return;
    const cross = brush.name + "|" + place;
    const given = locked(brush, place);
    const clear = () => {
      if (brush.name === "Place") {
        for (const key of sheet.at("end", "symbol", place)) draft.set("end", key, undefined);
      } else {
        for (const { key, value } of setFill(read, lattice, place, undefined)) draft.set("end", key, value);
      }
    };
    if (right) {
      if (given) return;
      const erase = decide(() => sheet.crosses.has(cross));
      if (!erase) clear();
      draft.set("crosses", cross, erase ? undefined : true);
    } else if (!choice) {
      clear();
      draft.set("crosses", cross, undefined);
    } else if (!locked(brush, place, choice)) {
      if ("paint" in choice) {
        const at = readPlace(place)!;
        if (!("cell" in at)) return;
        const fill = fillMark(choice, outlineOf(lattice, at.cell));
        const erase = decide(() => startsErasing(fillAt(read, lattice, place), fill));
        if (!erase) draft.set("crosses", cross, undefined);
        for (const { key, value } of setFill(read, lattice, place, erase ? undefined : fill)) draft.set("end", key, value);
      } else {
        const how = decide(() => puttingOn(sheet, "end", "symbol", place, choice, false));
        if (how === "draw") draft.set("crosses", cross, undefined);
        for (const { key, value } of putOn(sheet, "end", "symbol", place, choice, how)) draft.set("end", key, value);
      }
    }
  };
  if (brush.name === "Shade") {
    const cuts = brush.lands.has("piece") ? cutsIn([sheet.marks("start")]) : () => false;
    // When filling a region the hand may come back over a cell to reach the next row.
    return paintStroke(draft, lattice, point, false, cuts, visit, false, right ? "rewind" : "keep");
  }
  const walk = new Walk(lattice, positions(sheet, field, brush, shift), lattice.cellAt(point) ?? undefined);
  return symbolStroke(draft, { plain: walk, fine: walk }, point, false, visit).press();
}
