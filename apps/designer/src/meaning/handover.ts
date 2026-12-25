/**
 * What lies between a puzzle with one answer and a solver who gets "Solved!" for it. Play knows nothing of rules and goes by
 * End, so End has to show that answer, and the answer tools have to let the solver enter it.
 */
import { characters } from "../document/characters";
import { keyOf, kindOf, placeOf, type Key, type Mark } from "../document/design";
import { DesignDocument } from "../document/document";
import { keyBeside } from "../document/together";
import { gridOf, readPlace, type Place } from "../geometry/names";
import { inside } from "../play/division";
import { answerText, fold, matches, NOT_ON_KEYPAD, propose, type Proposal } from "../play/proposal";
import type { Entered, Layer } from "./entered";
import { marksOf } from "./onSheet";
import type { Values } from "./puzzle";

/** Where End has something else than an answer, and where it says nothing yet. */
export interface Apart { wrong: Place[]; lacking: Place[] }

/** Compares one layer. What is still open in another one on the same place doesn't matter. */
export function apartFrom({ printed, end, odd, open }: Layer, values: Values[number]): Apart {
  const [isOdd, isOpen] = [new Set(odd), new Set(open)];
  const apart: Apart = { wrong: [], lacking: [] };
  for (const place of new Set([...values.keys(), ...printed.keys(), ...end.keys(), ...odd, ...open])) {
    const [should, is] = [values.get(place) ?? false, printed.get(place) ?? end.get(place) ?? false];
    if (isOdd.has(place) || (is !== false && is !== should)) apart.wrong.push(place);
    else if (is !== should || isOpen.has(place)) apart.lacking.push(place);
  }
  return apart;
}

/**
 * Puts an answer into End, as one step. Marks that say the same already keep their looks, and those that are no part of the
 * answer stay. What the borders or the paint of End are is said as well, as Play would ask for it.
 */
export function copyToEnd(document: DesignDocument, proposal: Proposal, { layers }: Entered, values: Values): void {
  document.edit((draft) => {
    const mine = keysByTool(document, proposal);
    // The new marks look like those in End, so they are made before any of these go.
    const all = layers.map((layer, i) => marksOf(document, proposal, layer, values[i]!));
    for (const [i, layer] of layers.entries()) {
      const { wrong, lacking } = apartFrom(layer, values[i]!);
      const apart = new Set([...wrong, ...lacking]);
      if (!apart.size) continue;
      // A line has no place of its own, and nobody can tell which area a wall belongs to.
      const isWhole = layer.tool === "Connect" || layer.tool === "Divide";
      for (const key of mine(layer.tool)) if (isWhole || apart.has(onWhole(placeOf(key)))) draft.set("end", key, undefined);
      for (const [key, mark] of all[i]!) {
        const kind = kindOf(key);
        if (isWhole || apart.has(placeOf(key))) draft.set("end", kind === "line" ? keyOf(kind, `#${document.nextNumber()}`) : keyBeside(document, "end", placeOf(key), kind), mark);
      }
    }
    const { questions, reading } = propose(document);
    const divides = layers.some(({ tool }) => tool === "Divide");
    const said = [...questions].filter((kind) => !reading[kind]);
    if (said.length) draft.set("play", "settings", { ...reading, ...Object.fromEntries(said.map((kind) => [kind, kind === "fills" ? "shade" : divides ? "divide" : "trace"])) });
  }, null);
}

/** The cell for a piece of it. */
function onWhole(place: Place): Place {
  const read = readPlace(place);
  return read?.kind === "part" ? read.cell : place;
}

/** The marks of End that each answer tool stands for. */
function keysByTool(document: DesignDocument, proposal: Proposal): (tool: Layer["tool"]) => Key[] {
  const leftOut = new Set(document.play.leftOut);
  const all = [...document.marks("end").keys()].filter((key) => !leftOut.has(key));
  const placesOf = (added: readonly { place: Place }[] = []) => new Set(added.map(({ place }) => onWhole(place)));
  const [shaded, traced, connected] = [placesOf(proposal.placed.get("Shade")), placesOf(proposal.drawn.get("Trace")), placesOf(proposal.drawn.get("Connect"))];
  const isWall = (place: Place): boolean => {
    const grid = gridOf(place);
    return !traced.has(place) && !!grid && !!proposal.division?.grids.includes(grid) && inside(document.fields.get(grid)!, place);
  };
  return (tool) => all.filter((key) => {
    const [kind, place] = [kindOf(key), placeOf(key)];
    switch (tool) {
      case "Write": return kind === "text";
      case "Shade": return kind === "fill" && (proposal.reading.fills !== "divide" || shaded.has(onWhole(place)));
      case "Place": return kind === "symbol";
      case "Trace": return kind === "border" && traced.has(place);
      case "Connect": return kind === "line" && connected.has(place);
      case "Divide": return kind === "area" || (kind === "border" && isWall(place)) || (kind === "fill" && proposal.reading.fills === "divide" && !shaded.has(onWhole(place)));
    }
  });
}

/** Why a solver who enters the answer wouldn't be told that they solved it. `setup` when the answer tools of End can change that. */
export interface Hurdle { words: string; setup: boolean }

const READINGS = { fills: "the paint in End is colours or areas", borders: "the borders in End are a line or walls" };

/** What is in a solver's way once End shows the answer. If it doesn't yet, that is told for an End that the answer was copied to. */
export function hurdlesFor(document: DesignDocument, proposal: Proposal, entered: Entered, values: Values, isShown: boolean): Hurdle[] {
  if (!isShown) {
    const copy = new DesignDocument(document.toDesign());
    copyToEnd(copy, proposal, entered, values);
    return hurdlesFor(copy, propose(copy), entered, values, true);
  }
  const { questions, reading, missing } = proposal;
  const hurdles = [
    ...[...questions].filter((kind) => !reading[kind]).map((kind): Hurdle => ({ words: `Say above whether ${READINGS[kind]}. Until then, Play can't check anything.`, setup: false })),
    ...[...missing].map(([why, keys]): Hurdle => ({ words: why === NOT_ON_KEYPAD ? `The keypad in Play lacks ${lackingKeys(document, proposal, keys)}.` : `Play can't check End: ${why}.`, setup: true })),
  ];
  if (hurdles.length || isAccepted(document, proposal, entered, values)) return hurdles;
  return [proposal.total ? { words: "Play wouldn't accept it, as End has something besides it.", setup: true } : { words: "There is nothing to enter, so Play has nothing to check.", setup: false }];
}

/** Whether a solver who enters it is told that they solved the puzzle. */
function isAccepted(document: DesignDocument, proposal: Proposal, { layers }: Entered, values: Values): boolean {
  const [marks, walls] = [new Map<Key, Mark>(), new Map<Key, Mark>()];
  for (const [i, layer] of layers.entries()) for (const [key, mark] of marksOf(document, proposal, layer, values[i]!)) (layer.tool === "Divide" ? walls : marks).set(key, mark);
  return matches(proposal, marks, walls);
}

/** The characters of some texts that the solver has no key for. */
function lackingKeys(document: DesignDocument, { write, reading }: Proposal, keys: readonly Key[]): string {
  const same = reading.answers?.Write?.ignoreCase ? fold : (text: string) => text;
  const offered = new Set(write?.choices.map(same));
  const texts = keys.map((key) => document.get("end", key)).flatMap((mark) => (mark && "text" in mark ? characters(answerText(mark.text)) : []));
  return new Intl.ListFormat("en").format([...new Set(texts)].filter((text) => !offered.has(same(text))).sort());
}
