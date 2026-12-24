/** What the player enters, as far as rules can speak about it. It is read from End, as Play does it. */
import { choiceKey } from "../document/choices";
import { ANSWERS, type AnswerKind, type BorderLook, type FillMark, type LineLook, type Mark, type SymbolMark } from "../document/design";
import type { DesignDocument } from "../document/document";
import { stretchesOf, stretchName } from "../document/lines";
import { MOST_NUMBERS } from "../document/readFile";
import type { Field } from "../geometry/fields";
import { plural } from "../geometry/kinds";
import { gridOf, readPlace, type Cell, type Place, type Side } from "../geometry/names";
import { across, sidesOf } from "../geometry/shape";
import { asChoice, tileChoice, type Brush, type Choice } from "../play/brushes";
import { lookKey, type Pen, type PathLook } from "../play/paths";
import { fold, toolName, type Proposal, type Write } from "../play/proposal";
import { placeNames } from "../play/where";

/** A number, or whether something is there. What isn't meant as a number has one too: that of its name, from 1 on. */
export type Value = number | boolean;
export type Ground = "cell" | "corner" | "side" | "inner side";

/** What one answer tool puts on places of one sort. */
export interface Layer {
  tool: AnswerKind;
  /** The word for one of them, such as `digit` or `star`. */
  word: string;
  on: Ground;
  /** The places that take one, in the order of the grid. */
  places: Place[];
  /** The number of a paint or symbol that is printed somewhere, also as part of a clue. Nothing if the player has no such one. */
  numberOf?: (field: Field, place: Place, mark: FillMark | SymbolMark) => number | null;
  /** What each can hold, from the smallest. Without these it is there or not. */
  numbers?: number[];
  /** What the numbers stand for, if they aren't meant as numbers. */
  names?: string[];
  /** What the player writes, where a cell has it or not. */
  only?: string;
  /** The paint, symbol or line that each of the names is for. */
  looks?: (Choice | PathLook)[];
  /** Whether a place may stay without a number. */
  empty: boolean;
  /** The word for the areas that these are the walls of. */
  area?: string;
  printed: ReadonlyMap<Place, Value>;
  /** What End adds to that. */
  end: ReadonlyMap<Place, Value>;
  /** Printed places with something that the player couldn't enter. Rules can't be told about it, so nothing can be proven. */
  misprinted: Place[];
  /** Places where End has something like that, or something else than what is printed there. */
  odd: Place[];
  /** Places that End says nothing about, though they need something. */
  open: Place[];
}

/** The grids are of one kind. A rule about lines or neighbours holds in each of them. */
export interface Entered { grids: Field[]; layers: Layer[] }

/** Why rules can't speak about the answer. `nothing` is no mistake, as End can still be empty. */
export interface Unread { why: string; nothing?: true }

/** Says a paint, a symbol or a line in words. */
export type Words = (choice: Choice | BorderLook | LineLook) => string;

/** What stands on a place, and whether it is printed. Nothing if the player couldn't enter it. */
interface Found { place: Place; value: Value | null; printed: boolean }
type Tool = Write | Brush | Pen | NonNullable<Proposal["division"]>;
/** What the tools have in common for the functions that read them. */
interface Reading { document: DesignDocument; proposal: Proposal; grids: Field[]; words: Words }

export function enteredIn(document: DesignDocument, proposal: Proposal, words: Words): Entered | Unread {
  const { write, brushes, pens, division } = proposal;
  const tools: [AnswerKind, Tool][] = [
    ...(write ? [["Write", write] as [AnswerKind, Tool]] : []),
    ...[...brushes, ...pens].map((tool): [AnswerKind, Tool] => [tool.name, tool]),
    ...(division ? [["Divide", division] as [AnswerKind, Tool]] : []),
  ];
  if (!tools.length) {
    return proposal.missing.size ? { why: "End holds something that belongs to no answer tool. The panel of End says what." }
      : { why: "This is read from End, which is still empty. You can also say it here.", nothing: true };
  }
  const used = new Set(tools.flatMap(([, tool]) => tool.grids));
  const grids = document.fields.list.filter(({ id }) => used.has(id));
  if (!grids.length || grids.some(({ block }) => block)) return { why: "The player enters something into clues. Rules can only speak about the cells of a grid." };
  if (new Set(grids.map(({ grid }) => grid.kind)).size > 1) return { why: "The player enters something on grids of different kinds. Rules can only speak about one kind at a time." };

  const reading = { document, proposal, grids, words };
  const layers: Layer[] = [];
  for (const [kind, tool] of tools.sort(([a], [b]) => ANSWERS.indexOf(a) - ANSWERS.indexOf(b))) {
    const layer = tool.grids.length < used.size ? "It goes into only some of the grids."
      : kind === "Write" ? writtenBy(tool as Write, reading)
      : kind === "Divide" ? dividedBy(tool as NonNullable<Proposal["division"]>, reading)
      : "lands" in tool ? placedBy(tool, reading) : drawnBy(tool as Pen, reading);
    if (typeof layer === "string") return { why: `${toolName(proposal, kind)}: ${layer} Rules can't speak about that yet.` };
    // An empty End doesn't say that a place stays empty.
    layers.push(proposal.total ? layer : { ...layer, open: layer.places.filter((place) => !layer.printed.has(place)) });
  }
  return { grids, layers };
}

/** The word of the author for what a tool enters, if they gave it a name. */
function wordOf({ proposal }: Reading, kind: AnswerKind, usual: string): string {
  const own = proposal.reading.answers?.[kind]?.name;
  return own ? own.charAt(0).toLowerCase() + own.slice(1) : usual;
}

/** Sorts what was found into what is printed, what End adds, and what the player couldn't enter. */
function layerOf(layer: Omit<Layer, "printed" | "end" | "misprinted" | "odd" | "open">, found: Iterable<Found>): Layer {
  const [printed, end] = [new Map<Place, Value>(), new Map<Place, Value>()];
  const [misprinted, odd]: [Place[], Place[]] = [[], []];
  const all = [...found];
  for (const { place, value } of all.filter((one) => one.printed)) {
    if (value === null) misprinted.push(place);
    else printed.set(place, value);
  }
  for (const { place, value } of all.filter((one) => !one.printed)) {
    // What is printed stays, whatever End has there.
    if (printed.has(place) ? printed.get(place) !== value : value === null && !misprinted.includes(place)) odd.push(place);
    else if (value !== null && !printed.has(place)) end.set(place, value);
  }
  const taken = new Set([...misprinted, ...odd]);
  const open = layer.numbers && !layer.empty ? layer.places.filter((place) => !printed.has(place) && !end.has(place) && !taken.has(place)) : [];
  return { ...layer, printed, end, misprinted, odd, open };
}

// ---- Texts ---------------------------------------------------------------------------------------------------------------

const asNumber = (text: string): number | null => (/^(0|[1-9]\d{0,5})$/.test(text) ? Number(text) : null);
const range = (from: number, to: number): number[] => Array.from({ length: Math.min(to - from, MOST_NUMBERS) + 1 }, (_, i) => from + i);

function writtenBy(write: Write, reading: Reading): Layer | string {
  const { grids, proposal: { answer }, document: { meaning, play } } = reading;
  const settings = play.answers?.Write;
  const places = placesOn(grids, "cell").filter((cell) => !write.skip.has(cell));
  // End can have something else in a cell than what is printed there.
  const written = [write.given, answer];
  const texts = written.flatMap((from) => places.flatMap((cell) => from.get(cell) ?? []));
  const chosen = settings?.choices === undefined || write.long ? null : write.choices;
  const asFound = (valueOf: (text: string) => Value | null) => written.flatMap((from, i) => places.flatMap((place): Found[] => {
    const text = from.get(place);
    return text === undefined ? [] : [{ place, value: valueOf(text), printed: !i }];
  }));
  if (meaning.numbers || [...texts, ...chosen ?? []].every((text) => asNumber(text) !== null)) {
    const [found, offered] = [texts, chosen ?? []].map((some) => some.map((text) => asNumber(text) ?? 0)) as [number[], number[]];
    const numbers = meaning.numbers ? range(meaning.numbers.from, meaning.numbers.to)
      : chosen ? offered.sort((a, b) => a - b)
      : range(found.includes(0) ? 0 : 1, Math.max(1, ...found));
    if (numbers.length > MOST_NUMBERS) return `The numbers go beyond ${MOST_NUMBERS}.`;
    const allowed = new Set(numbers);
    const word = wordOf(reading, "Write", nounOf(numbers));
    return layerOf({ tool: "Write", word, on: "cell", places, numbers, empty: !!meaning.empty }, asFound((text) => {
      const number = asNumber(text);
      return number !== null && allowed.has(number) ? number : null;
    }));
  }
  if (write.long) return "The player writes whole words.";
  const same = settings?.ignoreCase ? fold : (text: string) => text;
  const used = new Set(texts.map(same));
  const names = chosen ?? write.choices.filter((key) => used.has(same(key)));
  const positions = new Map(names.map((name, i) => [same(name), i + 1]));
  const word = wordOf(reading, "Write", names.length > 1 && names.every((name) => /^\p{L}$/u.test(name)) ? "letter" : "symbol");
  // With one key a cell has it or not.
  return names.length === 1 ? layerOf({ tool: "Write", word, on: "cell", places, only: names[0]!, empty: false }, asFound((text) => positions.has(same(text)) || null))
    : layerOf({ tool: "Write", word, on: "cell", places, numbers: range(1, names.length), names, empty: !!meaning.empty }, asFound((text) => positions.get(same(text)) ?? null));
}

// ---- Paint and symbols -----------------------------------------------------------------------------------------------------

/** Numbers each of some looks in their order. Those that count as the same get one number. */
function numbered<T>(all: readonly T[], keyOf: (look: T) => string, nameOf: (look: T) => string): { names: string[]; looks: T[]; positions: Map<string, number> } {
  const [names, looks, positions] = [[] as string[], [] as T[], new Map<string, number>()];
  for (const look of all) {
    if (positions.has(keyOf(look))) continue;
    const name = nameOf(look);
    let unlike = name;
    for (let n = 2; names.includes(unlike); n++) unlike = `${name} (${n})`;
    names.push(unlike);
    looks.push(look);
    positions.set(keyOf(look), names.length);
  }
  return { names, looks, positions };
}

/** A layer of what was found, which is yes or no if there is only one thing to enter. A place may stay empty if one does in End. */
function layerFor(tool: AnswerKind, word: string, on: Ground, places: Place[], { names, looks }: Pick<Layer, "looks"> & { names: string[] }, found: Found[]): Layer {
  if (names.length < 2) return layerOf({ tool, word, on, places, empty: false }, found.map((one) => ({ ...one, value: one.value === null ? null : one.value !== false })));
  const taken = new Set(found.map(({ place }) => place));
  return layerOf({ tool, word, on, places, numbers: range(1, names.length), names, looks, empty: places.some((place) => !taken.has(place)) }, found.filter(({ value }) => value !== false));
}

function placedBy(brush: Brush, reading: Reading): Layer | string {
  const { document, proposal, grids, words } = reading;
  const { name, choices, lands, skip } = brush;
  const [on, ...more] = lands;
  if (more.length || (on !== "cell" && on !== "side" && on !== "corner")) {
    return `It goes ${new Intl.ListFormat("en").format([...lands].map((land) => (land === "cell" ? "into cells" : `on ${placeNames[land].toLowerCase()}`)))}.`;
  }
  const settings = document.play.answers;
  const keyOf = (choice: Choice): string => {
    if ("paint" in choice) return settings?.Shade?.anyLook ? "" : choiceKey(choice);
    return choiceKey(settings?.Place?.ignoreDirection ? { look: choice.look } : choice);
  };
  const several = numbered(choices, keyOf, words);
  const { names, positions } = several;
  const numberOf = (field: Field, place: Place, mark: FillMark | SymbolMark): number | null => {
    const choice = asChoice(field, place, mark);
    return positions.get(keyOf(choice)) ?? positions.get(keyOf(tileChoice(field, place, choice, choices) ?? choice)) ?? null;
  };
  const valueOf = (place: Place, mark: Mark) => numberOf(document.fields.of(place)!, place, mark as FillMark | SymbolMark);
  const found = [
    ...[...brush.given].flatMap(([place, marks]) => marks.map((mark): Found => ({ place, value: valueOf(place, mark), printed: true }))),
    ...(proposal.placed.get(name) ?? []).map(({ place, mark }): Found => ({ place, value: valueOf(place, mark), printed: false })),
  ];
  const all = placesOn(grids, on);
  if (names.length < 2) {
    // The player can't have it in a cell that is left out.
    const never = on === "cell" ? [...skip].map((place): Found => ({ place, value: false, printed: true })) : [];
    const [choice] = choices;
    const usual = name === "Shade" ? "shade" : choice && "look" in choice && typeof choice.look.shape === "string" ? choice.look.shape : "symbol";
    return layerFor(name, wordOf(reading, name, usual), on, all, several, [...found, ...never]);
  }
  const values = new Map<Place, Value | null>();
  for (const { place, value } of found) {
    if (values.has(place) && values.get(place) !== value) return "Several can be on one place.";
    values.set(place, value);
  }
  const places = on === "cell" ? all.filter((cell) => !skip.has(cell)) : all;
  return { ...layerFor(name, wordOf(reading, name, name === "Shade" ? "colour" : "symbol"), on, places, several, found), numberOf };
}

// ---- Lines and walls -------------------------------------------------------------------------------------------------------

/** The sides that some halves of sides make up. Nothing if there is more, such as a cut through a cell. */
function sidesFrom(parts: Iterable<Place>): Set<Side> | null {
  const [whole, half] = [new Set<Side>(), new Set<Side>()];
  for (const part of parts) {
    const read = readPlace(part);
    if (read?.kind !== "half") return null;
    if (half.delete(read.side)) whole.add(read.side);
    else half.add(read.side);
  }
  return half.size ? null : whole;
}

function drawnBy(pen: Pen, reading: Reading): Layer | string {
  const { document, proposal, grids, words } = reading;
  const settings = document.play.answers;
  const anyLook = pen.name === "Trace" ? settings?.Trace?.anyLook !== false : !!settings?.Connect?.anyLook;
  const keyOf = (look: PathLook): string => (anyLook ? "" : lookKey(look));
  const several = numbered<PathLook>(pen.choices, keyOf, words);
  const valueOf = ({ look }: Mark): number | null => several.positions.get(keyOf(look as PathLook)) ?? null;
  const drawn = proposal.drawn.get(pen.name) ?? [];
  const word = wordOf(reading, pen.name, "line");
  const found: Found[] = [];
  if (pen.name === "Trace") {
    for (const [part, marks] of pen.given) {
      const read = readPlace(part);
      if (read?.kind !== "half") return "It also cuts through cells.";
      found.push(...marks.map((mark): Found => ({ place: read.side, value: valueOf(mark), printed: true })));
    }
    for (const { place, mark } of drawn) {
      if (readPlace(place)?.kind !== "side") return "It also draws half a side, or cuts through cells.";
      found.push({ place, value: valueOf(mark), printed: false });
    }
    return layerFor("Trace", word, "side", placesOn(grids, "side"), several, found);
  }
  if (pen.directed) return "The direction of a line counts.";
  if (pen.choices.some(({ apart }) => apart)) return "Each line counts on its own.";
  const between = sidesByStretch(grids);
  const add = (stretches: Iterable<string>, mark: Mark, printed: boolean): boolean => [...stretches].every((stretch) => {
    const place = between.get(stretch);
    if (place !== undefined) found.push({ place, value: valueOf(mark), printed });
    return place !== undefined;
  });
  const given = [...pen.given].every(([stretch, marks]) => marks.every((mark) => add([stretch], mark, true)));
  if (!given || !drawn.every(({ mark }) => "runs" in mark && add(stretchesOf(mark), mark, false))) return "It also goes through corners.";
  // It never enters a cell that is left out.
  for (const cell of pen.skip ?? []) for (const side of sidesOf(document.fields.of(cell)!.lattice, cell)) found.push({ place: side, value: false, printed: true });
  const inner = placesOn(grids, "inner side");
  const known = new Set(inner);
  return layerFor("Connect", word, "inner side", inner, several, found.filter(({ place }) => known.has(place)));
}

function dividedBy(division: NonNullable<Proposal["division"]>, reading: Reading): Layer | string {
  const [given, expected] = [sidesFrom(division.given), sidesFrom(division.expected)];
  if (!given || !expected) return "It also draws half a side, or cuts through cells.";
  const found = [...expected].map((place): Found => ({ place, value: true, printed: given.has(place) }));
  const layer = layerOf({ tool: "Divide", word: "wall", area: wordOf(reading, "Divide", "area"), on: "inner side", places: placesOn(reading.grids, "inner side"), empty: false }, found);
  return { ...layer, open: [...division.gaps] };
}

function sidesByStretch(grids: readonly Field[]): Map<string, Side> {
  const sides = new Map<string, Side>();
  for (const { cells, lattice } of grids) for (const cell of cells) for (const side of sidesOf(lattice, cell)) {
    const other = across(lattice, cell, side);
    if (other && cells.has(other)) sides.set(stretchName(cell, other), side);
  }
  return sides;
}

const placesOn = (grids: readonly Field[], on: Ground): Place[] => grids.flatMap((grid) => placesIn(grid, on));
function placesIn({ cells, lattice }: Field, on: Ground): Place[] {
  if (on === "cell") return [...cells];
  if (on === "corner") return [...new Set([...cells].flatMap((cell) => lattice.corners(cell)))];
  const sides = [...new Set([...cells].flatMap((cell) => sidesOf(lattice, cell)))];
  return on === "side" ? sides : sides.filter((side) => {
    const beside = lattice.beside(side);
    return beside.length === 2 && beside.every((cell) => cells.has(cell));
  });
}

/** The cells that a place belongs to. */
export function cellsAt(grids: readonly Field[], place: Place): Cell[] {
  const grid = grids.find(({ id }) => id === gridOf(place));
  if (!grid) return [];
  const { cells, lattice } = grid;
  const kind = readPlace(place)?.kind;
  const around = kind === "cell" ? [place] : kind === "side" ? lattice.beside(place) : kind === "corner" ? lattice.cells(place) : [];
  return around.filter((cell) => cells.has(cell));
}

// ---- In words --------------------------------------------------------------------------------------------------------------

/** `1 to 5`, or `2, 4 and 8` where some are left out. */
export function numberWords(numbers: readonly number[]): string {
  const [first, last] = [numbers[0]!, numbers.at(-1)!];
  if (numbers.length > 2 && last - first === numbers.length - 1) return `${first} to ${last}`;
  return new Intl.ListFormat("en").format(numbers.map(String));
}
const nounOf = (numbers: readonly number[]): string => (numbers.at(-1)! < 10 ? "digit" : "number");

const WHERE: Record<Ground, string> = { cell: "in cells", corner: "on corners", side: "along the sides of cells", "inner side": "from cell to cell" };
/** What goes into a layer: `Colours: red, yellow and blue`, or `Star: in cells` if there is just one thing. */
export function layerWords({ word, on, numbers, names, area }: Layer): string {
  const upper = word.charAt(0).toUpperCase() + word.slice(1);
  if (area !== undefined) return `Walls that divide the grid into ${plural(area, 2)}`;
  if (!numbers) return `${upper}: ${WHERE[on]}`;
  return `${plural(upper, 2)}: ${names ? new Intl.ListFormat("en").format(names) : numberWords(numbers)}`;
}
