/** Puts an answer of the engine on a sheet, with the looks that the player's tools have. */
import { keyOf, kindOf, type BorderLook, type Key, type LineLook, type Mark, type MarkKind, type SymbolMark, type TextLook } from "../document/design";
import { DesignDocument } from "../document/document";
import { linesThrough } from "../document/lines";
import { outlineOf } from "../geometry/shape";
import { WALL } from "../play/divide";
import { INK } from "../play/game";
import type { Choice } from "../play/brushes";
import type { PathLook } from "../play/paths";
import type { Proposal } from "../play/proposal";
import { fillMark } from "../tools/fill";
import type { Entered, Layer } from "./entered";
import type { Values } from "./puzzle";

/** The puzzle with this answer in the place of End. What is printed already stays in Start. */
export function withAnswer(document: DesignDocument, proposal: Proposal, { layers }: Entered, values: Values): DesignDocument {
  const { id, title, rules, colours, play, meaning } = document;
  return new DesignDocument({
    id, title, rules, play, meaning, colours: [...colours], grids: new Map(document.grids), start: new Map(document.marks("start")),
    end: new Map(layers.flatMap((layer, i) => marksOf(document, proposal, layer, values[i]!))),
  });
}

/** The marks that a layer adds to Start for these values. */
export function marksOf(document: DesignDocument, proposal: Proposal, layer: Layer, values: Values[number]): [Key, Mark][] {
  const { tool, names, only, looks, printed } = layer;
  const entered = [...values].filter(([place, value]) => value !== false && !printed.has(place));
  /** The look that a value stands for. Where there is only one, it is just there. */
  const lookOf = <T extends Choice | PathLook>(value: number | boolean, all: readonly T[]): T => (value === true ? all[0]! : looks![value as number - 1] as T);
  const lookInEnd = (kind: MarkKind) => [...document.marks("end")].find(([key]) => kindOf(key) === kind)?.[1].look;
  switch (tool) {
    case "Write": {
      const look = (lookInEnd("text") ?? INK) as TextLook;
      return entered.map(([place, value]) => [keyOf("text", place), { look, text: only ?? names?.[value as number - 1] ?? String(value) }]);
    }
    case "Shade":
    case "Place": {
      const { choices } = proposal.brushes.find(({ name }) => name === tool)!;
      return entered.map(([place, value]) => {
        const choice = lookOf(value, choices);
        return "paint" in choice ? [keyOf("fill", place), fillMark(choice, outlineOf(document.fields.of(place)!.lattice, place))] : [keyOf("symbol", place), choice as SymbolMark];
      });
    }
    case "Trace": {
      const { choices } = proposal.pens.find(({ name }) => name === tool)!;
      return entered.map(([side, value]) => [keyOf("border", side), { look: lookOf(value, choices) }]);
    }
    case "Connect": {
      const { choices } = proposal.pens.find(({ name }) => name === tool)!;
      const stretches = Map.groupBy(entered, ([, value]) => lookOf<PathLook>(value, choices));
      const lines = [...stretches].flatMap(([look, sides]) =>
        linesThrough(sides.map(([side]) => document.fields.of(side)!.lattice.beside(side) as [string, string]), look as LineLook));
      return lines.map((line, i) => [`line|#${i + 1}`, line]);
    }
    case "Divide": {
      const look = (lookInEnd("border") ?? WALL) as BorderLook;
      return entered.map(([side]) => [keyOf("border", side), { look }]);
    }
  }
}
