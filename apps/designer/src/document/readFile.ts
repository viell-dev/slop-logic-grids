import { WHEREABOUTS } from "../geometry/arrows";
import { cellsOf, type Run } from "../geometry/cells";
import { Fields } from "../geometry/fields";
import type { Gap } from "../geometry/gaps";
import { isKind, KINDS } from "../geometry/kinds";
import { LIMIT, readPlace, type Place, type Point, type Spelled } from "../geometry/names";
import { isPlace, slicesOf } from "../geometry/shape";
import {
  ANSWERS, GROUNDS, MARK_KINDS, PLACES, ROLES, keyOf, type Answers, type AreaLook, type BorderLook, type ClueBlock, type Design, type FillLook, type Grid, type GridEntry, type Ink,
  type DrawingChoice, type DrawingKind, type Key, type LineLook, type LineMark, type Look, type Mark, type MarkKind, type MeantRule, type Meaning, type Over, type Paint, type Sort, type Tree, type SymbolLook, type TextLook,
} from "./design";
import { slicesAt } from "./fills";
import { visibleCharacters } from "./characters";
import { cellRule, different, lockKey, paintChoice } from "./choices";
import { covers } from "./lines";
import { storedTurn } from "./symbols";
import { asObject, field, readChoice, readList, readNumber, readString } from "./jsonFields";
import { FORMAT, VERSION } from "./writeFile";

/** The most that the grids of a file may have. Far more than a puzzle needs, and little enough to open without delay. */
const MOST_CELLS = 250_000;
const MOST_STACKS = 5_000;
/** A slot costs as much as a cell. */
const MOST_SLOTS = MOST_CELLS;
const MOST_GAPS = 1_000;
/** Far more than a puzzle needs, and little enough for the engine. */
const MOST_RULES = 500;
const MOST_PARTS = 20_000;
const DEEPEST = 50;
export const MOST_NUMBERS = 1_000;
type Source = Record<string, unknown>;

/**
 * Reads a design, or throws an error whose message says why the file cannot be opened. Nothing in a file is run or
 * loaded from elsewhere.
 */
export function readDesign(text: string): Design {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    throw new Error("This is not a design. The file is damaged, or something else.");
  }
  const file = asObject(parsed, "The design");
  checkVersion(file);
  const play = file.version !== 6 && file.play !== undefined ? asObject(file.play, "Play") : {};
  const fills = play.fills === undefined ? undefined : readChoice(play.fills, "Fills", ["shade", "divide"]);
  const borders = play.borders === undefined ? undefined : readChoice(play.borders, "Borders", ["trace", "divide"]);
  const greyAfter = play.greyAfter === undefined ? undefined : readWhole(play.greyAfter, "Grey out after", 1, MOST_CELLS);

  const grids = readGrids(asObject(field(file, "grids"), "The list of grids"));
  const fields = new Fields(grids);
  const looks = asObject(field(file, "looks"), "The list of looks");
  const answers = typeof file.version === "number" && file.version >= 8 && play.answers !== undefined
    ? readAnswers(play.answers, looks, file.version, grids) : undefined;
  const tools = asObject(field(file, "tools"), "The list of tools");
  const numbers = new Set<string>();
  const drawing = (name: "start" | "end") => {
    const marks = new Map<Key, Mark>();
    for (const [key, value] of Object.entries(asObject(field(file, name), `The ${name} drawing`))) {
      marks.set(key, readMark(key, asObject(value, `"${key}"`), { fields, looks, tools, numbers }));
    }
    checkFills(marks, fields);
    return marks;
  };
  const start = drawing("start");
  const end = drawing("end");
  const leftOut = new Set<Key>();
  if (typeof file.version === "number" && file.version >= 12 && play.leftOut !== undefined) {
    for (const value of readList(play.leftOut, "Marks left out of the answer")) {
      const key = readString(value, "A mark left out of the answer");
      if (end.has(key)) leftOut.add(key);
    }
  }
  const meaning = typeof file.version === "number" && file.version >= 13 && file.meaning !== undefined ? readMeaning(file.meaning, looks) : undefined;
  return {
    id: readId(field(file, "id"), "The design's id"),
    title: readString(field(file, "title"), "The title"),
    rules: readString(field(file, "rules"), "The rules"),
    colours: readList(field(file, "colours"), "The list of colours").map((ink) => readInk(ink, "A colour of the design")),
    grids,
    start,
    end,
    ...(fills || borders || greyAfter || answers || leftOut.size ? { play: {
      ...(fills && { fills }), ...(borders && { borders }), ...(greyAfter && { greyAfter }), ...(answers && { answers }),
      ...(leftOut.size && { leftOut: [...leftOut] }),
    } } : {}),
    ...(meaning && { meaning }),
  };
}

function readDrawingChoice(kind: DrawingKind, value: unknown, looks: Source): DrawingChoice {
  const item = asObject(value, kind + " choice");
  const id = field(item, "look");
  switch (kind) {
    case "Shade": {
      const facing = item.facing === undefined ? undefined : readNumber(item.facing, "Tile direction", 0, 360);
      return paintChoice(readLook("fill", id, looks) as FillLook, facing);
    }
    case "Place": {
      const look = readLook("symbol", id, looks) as SymbolLook;
      const turn = item.turn === undefined ? 0 : storedTurn(look.shape, readNumber(item.turn, "Symbol direction", -LIMIT, LIMIT));
      return { look, ...(turn ? { turn } : {}) };
    }
    case "Trace": return readLook("border", id, looks) as BorderLook;
    case "Connect": return readLook("line", id, looks) as LineLook;
  }
}

function readAnswers(value: unknown, looks: Source, version: number, grids: Map<string, GridEntry>): Answers {
  const answers: Answers = {};
  for (const [key, settings] of Object.entries(asObject(value, "Answer tools"))) {
    const kind = readChoice(key, "Answer tool", ANSWERS);
    const tool = asObject(settings, kind);
    const name = tool.name === undefined ? "" : readString(tool.name, "Tool name").trim();
    if (name) answers[kind] = { name };
    if (version >= 10 && tool.grids !== undefined) {
      const ids = new Set(readList(tool.grids, kind + " grids").map((id) => readId(id, "Grid id")));
      if (!ids.size || [...ids].some((id) => !grids.has(id))) throw new Error(kind + " needs a grid in this design.");
      (answers[kind] ??= {}).grids = [...ids];
    }
    if (version >= 10 && tool.on !== undefined) {
      const on = new Set(readList(tool.on, kind + " places").map((place) => readChoice(place, kind + " place", PLACES[kind])));
      if (!on.size || ((kind === "Divide" || kind === "Trace") && !on.has("side"))) {
        throw new Error(kind + " needs at least one place, including sides for borders.");
      }
      (answers[kind] ??= {}).on = [...on];
    }
    if (version >= 11 && tool.locks !== undefined) {
      const kinds = { Write: "text", Shade: "fill", Place: "symbol", Connect: "line", Trace: "border", Divide: "border" } as const;
      const seen = new Set<string>();
      const locks = readList(tool.locks, kind + " locks").map((value) => {
        const rule = asObject(value, "A setting for Start");
        const role = readChoice(rule.role, "Role in Start", ROLES);
        const cells = cellRule(role);
        if (cells && (kind === "Trace" || kind === "Divide")) throw new Error(kind + " takes borders, not cells to leave out.");
        const look = readLook(cells ? "fill" : kinds[kind], rule.look, looks);
        if ("outline" in look) throw new Error("An area cannot be a given.");
        const id = lockKey({ role, look });
        if (seen.has(id)) throw new Error(kind + " has two settings for the same look in Start.");
        seen.add(id);
        return { role, look };
      });
      if (locks.length) (answers[kind] ??= {}).locks = locks;
    }
    if (kind !== "Write") {
      if (version < 9) continue;
      if (kind === "Divide") {
        if (tool.added !== undefined) answers.Divide = { ...answers.Divide, added: readFlag(tool.added, "Add Divide") };
        continue;
      }
      const settings = answers[kind] ??= {};
      if (tool.choices !== undefined) {
        const choices = readList(tool.choices, kind + " choices");
        if (!choices.length) throw new Error(kind + " needs at least one choice.");
        settings.choices = different(choices.map((item) => readDrawingChoice(kind, item, looks)));
      }
      if (kind === "Place") {
        if (tool.ignoreDirection !== undefined) settings.ignoreDirection = readFlag(tool.ignoreDirection, "Ignore direction");
      } else if (tool.anyLook !== undefined) settings.anyLook = readFlag(tool.anyLook, "Any look");
      if (kind === "Connect") {
        if (tool.directed !== undefined) settings.directed = readFlag(tool.directed, "Direction counts");
        if (tool.perLine !== undefined) settings.perLine = readFlag(tool.perLine, "Separate lines");
      }
      continue;
    }
    const write = answers.Write ??= {};
    if (tool.choices !== undefined) {
      const choices = readString(tool.choices, "Characters");
      if (!visibleCharacters(choices).trim() || /[\r\n\t]/.test(choices)) throw new Error("Write needs visible characters on one line.");
      write.choices = choices;
    }
    if (tool.long !== undefined) write.long = readFlag(tool.long, "Longer answers");
    if (tool.ignoreCase !== undefined) write.ignoreCase = readFlag(tool.ignoreCase, "Ignore case");
  }
  return answers;
}

/** Rules are data for the engine, which tells what is wrong with them. Here they only have to be of a size that it can take. */
function readMeaning(value: unknown, looks: Source): Meaning {
  const entry = asObject(value, "The meaning");
  const marks: Record<string, Sort> = {};
  for (const [id, value] of Object.entries(asObject(field(entry, "marks"), "The marks that rules speak about"))) {
    if (!/^m[1-9]\d{0,5}$/.test(id)) throw new Error(`"${id}" is not a name for marks that rules speak about.`);
    const sort = asObject(value, `"${id}"`);
    const kind = readChoice(field(sort, "kind"), `The kind of "${id}"`, MARK_KINDS);
    marks[id] = {
      kind,
      look: readLook(kind, field(sort, "look"), looks),
      ...optional(sort, "on", (on) => readChoice(on, `The places of "${id}"`, GROUNDS)),
      ...optional(sort, "side", (side) => readChoice(side, `The side of "${id}"`, WHEREABOUTS)),
      ...optional(sort, "text", (text) => readString(text, `The text of "${id}"`)),
      ...optional(sort, "about", (about) => (about === "self" || about === "region" ? about : readWhole(about, `What "${id}" is about`, 1))),
    };
  }
  const list = readList(field(entry, "rules"), "The rules for the engine");
  if (list.length > MOST_RULES) throw new Error(`There are more than ${MOST_RULES} rules for the engine.`);
  let left = MOST_PARTS;
  const readTree = (value: unknown, depth: number): Tree => {
    if (--left < 0 || depth > DEEPEST) throw new Error("The rules for the engine are too long.");
    if (Array.isArray(value)) return value.map((part) => readTree(part, depth + 1));
    if (value === null || typeof value === "boolean") return value;
    if (typeof value === "number") return readWhole(value, "A number in a rule");
    const text = readString(value, "A part of a rule");
    if (text.length > 200) throw new Error("A name in a rule is too long.");
    // Marks that the file doesn't name leave a gap. Otherwise the rule would be about the next ones that get this name.
    const [, id] = /^@(m\d+)(?: |$)/.exec(text) ?? [];
    return id !== undefined && !Object.hasOwn(marks, id) ? null : text;
  };
  const rules = list.map((value): MeantRule => {
    const rule = asObject(value, "A rule for the engine");
    if (rule.use === undefined) {
      const each = optional(rule, "each", (places) => {
        const tree = readTree(places, 0);
        if (!Array.isArray(tree) || tree.length !== 2 || typeof tree[0] !== "string") throw new Error("A rule has a name for each of its places.");
        return tree as [string, Tree];
      });
      return { ...each, must: readTree(field(rule, "must"), 0) };
    }
    const blanks = Object.entries(asObject(field(rule, "with"), "What a rule is filled in with"));
    return {
      use: readString(field(rule, "use"), "The name of a rule"),
      with: Object.fromEntries(blanks.map(([blank, value]) => [blank, readTree(value, 0)])),
    };
  });
  const numbers = optional(entry, "numbers", (value) => {
    const range = asObject(value, "The numbers of the player");
    const from = readWhole(field(range, "from"), "The lowest number of the player", 0, MOST_NUMBERS);
    return { from, to: readWhole(field(range, "to"), "The highest number of the player", from, from + MOST_NUMBERS - 1) };
  });
  return { marks, rules, ...numbers, ...(field(entry, "empty") === undefined ? {} : readTrue(field(entry, "empty"), "The meaning", "empty")) };
}

function checkVersion(file: Source): void {
  const format = field(file, "format");
  const version = field(file, "version");
  if (typeof format !== "string" || !format.startsWith("logic-grid")) {
    throw new Error("This is not a Logic Grids design.");
  }
  const wrong = wrongVersion(format === FORMAT ? version : 0);
  if (wrong) throw wrong;
}

/** Only this error is safe to explain to a solver. Neither message includes text from the file. */
export class VersionError extends Error {
  constructor(readonly newer: boolean) {
    super(newer
      ? "A later version of Logic Grids made this design."
      : "An earlier prototype made this design, and this one cannot read it. Draw the puzzle again.");
  }
}

/** Why a design of some version cannot be read, if it cannot. */
export function wrongVersion(version: unknown): Error | null {
  if (typeof version !== "number" || !Number.isInteger(version)) return new Error("The design has no valid version number.");
  return version >= 6 && version <= VERSION ? null : new VersionError(version > VERSION);
}

function readId(value: unknown, name: string): string {
  const id = readString(value, name);
  if (!/^[\w.-]{1,100}$/.test(id)) throw new Error(`${name} must be made of letters, digits, dots and dashes.`);
  return id;
}

function readWhole(value: unknown, name: string, min = -LIMIT, max = LIMIT): number {
  const whole = readNumber(value, name, min, max);
  if (!Number.isInteger(whole)) throw new Error(`${name} must be a whole number.`);
  return whole;
}

function readFlag(value: unknown, name: string): boolean {
  if (typeof value !== "boolean") throw new Error(`${name} must be true or false.`);
  return value;
}

function readInk(value: unknown, name: string, auto = true): Ink {
  const ink = readString(value, name).toLowerCase();
  if ((auto && ink === "auto") || /^#([0-9a-f]{6}|[0-9a-f]{8})$/.test(ink)) return ink as Ink;
  throw new Error(`${name} is not a colour.`);
}

/** Reads a field only when the file has it, and leaves it out otherwise. */
function optional<Name extends string, Value>(
  source: Source,
  name: Name,
  read: (value: unknown) => Value,
): { [N in Name]?: Value } {
  const value = field(source, name);
  return value === undefined ? {} : ({ [name]: read(value) } as { [N in Name]: Value });
}

// ---- Grids ---------------------------------------------------------------------------------------------------------

function readGrids(source: Source): Map<string, GridEntry> {
  const grids = new Map<string, GridEntry>();
  let cells = 0;
  for (const [id, value] of Object.entries(source)) {
    const name = `The grid "${readId(id, "The id of a grid")}"`;
    const entry = asObject(value, name);
    const kind = field(entry, "kind");
    if (kind === "clues") grids.set(id, readClues(entry, name));
    else if (isKind(kind)) {
      const grid = readGrid(kind, entry, name);
      cells += grid.cells.reduce((sum, [, first, last]) => sum + last - first + 1, 0);
      if (cells > MOST_CELLS) throw new Error(`The grids have more than ${MOST_CELLS.toLocaleString("en")} cells.`);
      grids.set(id, grid);
    } else throw new Error(`${name} is of a kind this version does not know.`);
  }
  let [stacks, slots] = [0, 0];
  const lines = new Map<string, number>();
  for (const [id, entry] of grids) {
    if (entry.kind !== "clues") continue;
    const grid = grids.get(entry.of);
    if (!grid || grid.kind === "clues") throw new Error(`The clue block "${id}" belongs to a grid that is not there.`);
    if (!Object.hasOwn(KINDS[grid.kind].lines, entry.axis)) throw new Error(`The clue block "${id}" has an unknown direction.`);
    const direction = `${entry.of} ${entry.axis}`;
    if (!lines.has(direction)) lines.set(direction, countLines(grid, entry.axis));
    stacks += lines.get(direction)!;
    slots += lines.get(direction)! * entry.depth;
    if (stacks > MOST_STACKS) throw new Error(`The clue blocks have more than ${MOST_STACKS.toLocaleString("en")} stacks.`);
    if (slots > MOST_SLOTS) throw new Error(`The clue blocks have more than ${MOST_SLOTS.toLocaleString("en")} slots.`);
  }
  return grids;
}

/** How many lines of cells a grid has in one direction. */
function countLines(grid: Grid, axis: string): number {
  const lattice = KINDS[grid.kind].lattice("");
  return new Set(Array.from(cellsOf(lattice, grid.cells), (cell) => lattice.lane(cell, axis))).size;
}

function readGrid(kind: Grid["kind"], entry: Source, name: string): Grid {
  const at = readList(field(entry, "at"), `${name}: its place`).map((value) => readNumber(value, `${name}: its place`, -LIMIT, LIMIT));
  if (at.length !== 2) throw new Error(`${name}: its place needs two numbers.`);
  const look = asObject(field(entry, "look"), `${name}: its look`);
  return {
    kind,
    name: readString(field(entry, "name"), `${name}: its name`),
    at: at as unknown as Point,
    unit: readNumber(field(entry, "unit"), `${name}: its size`, 0.01, 1000),
    cells: readRuns(field(entry, "cells"), name),
    gaps: readGaps(kind, field(entry, "gaps"), name),
    look: {
      dots: readFlag(field(look, "dots"), `${name}: its dots`),
      lines: readChoice(field(look, "lines"), `${name}: its lines`, ["none", "dotted", "solid"]),
      ...optional(look, "heavyEvery", (value) => readWhole(value, `${name}: the heavier lines`, 1, 1000)),
      frame: readChoice(field(look, "frame"), `${name}: its frame`, ["none", "thin", "heavy", "corners"]),
      ...optional(look, "paper", (value) => readInk(value, `${name}: its paper`, false)),
    },
  };
}

function readRuns(value: unknown, name: string): Run[] {
  const runs = readList(value, `${name}: its cells`).map((item): Run => {
    const [line, first, last, ...rest] = readList(item, `${name}: a stretch of cells`).map((part) =>
      readWhole(part, `${name}: a stretch of cells`));
    if (line === undefined || first === undefined || last === undefined || rest.length || last < first) {
      throw new Error(`${name}: a stretch of cells needs a line, a first and a last cell.`);
    }
    return [line, first, last];
  });
  const sorted = [...runs].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  if (sorted.some(([line, first], i) => i > 0 && sorted[i - 1]![0] === line && sorted[i - 1]![2] >= first)) {
    throw new Error(`${name} lists a cell twice.`);
  }
  return runs;
}

function readGaps(kind: Grid["kind"], value: unknown, name: string): Gap[] {
  const seen = new Set<string>();
  const gaps = readList(value, `${name}: its gaps`);
  if (gaps.length > MOST_GAPS) throw new Error(`${name} has more than ${MOST_GAPS.toLocaleString("en")} gaps.`);
  return gaps.map((item) => {
    const entry = asObject(item, `${name}: a gap`);
    const axis = readChoice(field(entry, "axis"), `${name}: the direction of a gap`, Object.keys(KINDS[kind].lines));
    const before = readWhole(field(entry, "before"), `${name}: the line of a gap`);
    if (seen.has(`${axis} ${before}`)) throw new Error(`${name} has two gaps in one place.`);
    seen.add(`${axis} ${before}`);
    return { axis, before, size: readNumber(field(entry, "size"), `${name}: the size of a gap`, 0, 1000) };
  });
}

function readClues(entry: Source, name: string): ClueBlock {
  const look = asObject(field(entry, "look"), `${name}: its look`);
  return {
    kind: "clues",
    name: readString(field(entry, "name"), `${name}: its name`),
    of: readString(field(entry, "of"), `${name}: its grid`),
    axis: readString(field(entry, "axis"), `${name}: its direction`),
    end: readChoice(field(entry, "end"), `${name}: its end`, ["start", "end"]),
    depth: readWhole(field(entry, "depth"), `${name}: its slots`, 1, 100),
    slot: readNumber(field(entry, "slot"), `${name}: the length of a slot`, 0.1, 100),
    gap: readNumber(field(entry, "gap"), `${name}: its space to the grid`, 0, 100),
    shifts: readFlag(field(entry, "shifts"), `${name}: whether its clues make room`),
    look: {
      lines: readChoice(field(look, "lines"), `${name}: its lines`, ["none", "dotted", "solid"]),
      frame: readChoice(field(look, "frame"), `${name}: its frame`, ["none", "thin", "heavy", "corners"]),
      ...optional(look, "paper", (value) => readInk(value, `${name}: its paper`, false)),
    },
  };
}

// ---- Marks ---------------------------------------------------------------------------------------------------------

interface Shelf { fields: Fields; looks: Source; tools: Source; numbers: Set<string> }

/** The kinds of place each mark can sit on. A line has its stops there, and an area its cells. */
const SITS_ON: Record<MarkKind, readonly Spelled["kind"][]> = {
  fill: ["cell", "part"],
  border: ["side", "half", "spoke"],
  text: ["cell", "side", "corner", "part", "spot"],
  symbol: ["cell", "side", "corner", "part", "spot"],
  line: ["cell", "side", "corner", "part", "free"],
  area: ["cell"],
};

function readMark(key: Key, entry: Source, shelf: Shelf): Mark {
  const match = /^(fill|border|text|symbol|line|area)\|(?:#([1-9]\d{0,9})|([^~]+)(?:~([1-9]\d{0,5}))?)$/.exec(key);
  if (!match) throw new Error(`"${key}" is not the name of a mark.`);
  const [, name, running, place, beside] = match;
  const kind = name as MarkKind;
  const numbered = kind === "line" || kind === "area";
  if (running ? kind === "fill" || kind === "border" : numbered) throw new Error(`"${key}" is not the name of a mark.`);
  if (beside && (kind === "fill" || kind === "border")) throw new Error(`"${key}" would be a second ${kind} on one place.`);
  if (running) {
    if (shelf.numbers.has(running)) throw new Error(`The number of "${key}" is used twice.`);
    shelf.numbers.add(running);
  } else checkPlace(place!, kind, shelf.fields);

  const base = {
    look: readLook(kind, field(entry, "look"), shelf.looks),
    ...optional(entry, "z", (value) => readWhole(value, `The order of "${key}"`)),
    ...optional(entry, "by", (value) => readTool(value, shelf.tools)),
    ...optional(entry, "share", (value) => readChoice(value, `"${key}"`, ["beside", "over"])),
  };
  const turn = optional(entry, "turn", (value) => readNumber(value, `The direction of "${key}"`, -LIMIT, LIMIT));
  const from = optional(entry, "from", (value) =>
    readWhole(value, `The direction of "${key}"`, 0, spokesAt(place, shelf.fields) - 1));
  const at = () => (running ? { at: readFree(field(entry, "at"), key) } : {});
  const places = (value: unknown) => readList(value, `"${key}"`).map((item) => {
    const own = readString(item, `A place of "${key}"`);
    checkPlace(own, kind, shelf.fields);
    return own;
  });
  switch (kind) {
    case "fill": return { ...base, ...from } as Mark;
    case "border": return base as Mark;
    case "text": return { ...base, text: readString(field(entry, "text"), `"${key}"`), ...turn, ...from, ...at() } as Mark;
    case "symbol": {
      // A turn is stored below the angle after which the shape looks the same again.
      const stored = storedTurn((base.look as SymbolLook).shape, turn.turn ?? 0);
      return { ...base, ...(stored ? { turn: stored } : {}), ...at() } as Mark;
    }
    case "line": {
      const runs = readList(field(entry, "runs"), `"${key}"`).map(places);
      if (!runs.length || runs.some((run) => run.length < 2)) throw new Error(`"${key}" has no two ends.`);
      const stops = new Set(runs[0]);
      for (const run of runs) {
        if (!stops.has(run[0]!)) throw new Error(`A branch of "${key}" does not begin on it.`);
        for (const stop of run) stops.add(stop);
      }
      return { ...base, runs, ...((base.look as LineLook).ends.some(covers) ? readOver(entry, `"${key}"`) : {}) } as Mark;
    }
    case "area": {
      const cells = places(field(entry, "cells"));
      const grids = new Set(cells.map((cell) => shelf.fields.of(cell)));
      if (grids.size !== 1) throw new Error(`"${key}" has no cells, or cells of several grids.`);
      if (new Set(cells).size < cells.length) throw new Error(`"${key}" lists a cell twice.`);
      return { ...base, cells } as Mark;
    }
  }
}

function checkPlace(place: Place, kind: MarkKind, fields: Fields): void {
  const read = readPlace(place);
  const own = fields.of(place);
  const known = read?.kind === "free" || (own !== undefined && isPlace(own.lattice, place));
  if (!read || !known) throw new Error(`"${place}" is not a place in this design.`);
  if (!SITS_ON[kind].includes(read.kind)) throw new Error(`"${place}" cannot hold a ${kind}.`);
}

/** How many spokes a paint can begin at: those of the cell it lies in, or the eight of a square. */
function spokesAt(place: Place | undefined, fields: Fields): number {
  const read = place === undefined ? null : readPlace(place);
  return (read && "cell" in read && slicesOf(fields.of(place!)!.lattice, read.cell)) || 8;
}

function readFree(value: unknown, key: Key): Place {
  const place = readString(value, `The place of "${key}"`);
  if (readPlace(place)?.kind !== "free") throw new Error(`"${place}" is not a point on the sheet.`);
  return place;
}

/** Two fills on one part of a cell could not both be seen. */
function checkFills(marks: ReadonlyMap<Key, Mark>, fields: Fields): void {
  const taken = new Set<string>();
  for (const key of marks.keys()) {
    if (!key.startsWith("fill|")) continue;
    const place = key.slice(key.indexOf("|") + 1);
    const { cell, slices } = slicesAt(fields.of(place)!.lattice, place);
    for (const slice of slices) {
      if (taken.has(`${cell} ${slice}`)) throw new Error(`"${keyOf("fill", place)}" lies on another fill.`);
      taken.add(`${cell} ${slice}`);
    }
  }
}

function readTool(value: unknown, tools: Source): string {
  const id = readString(value, "The tool of a mark");
  return readString(field(asObject(field(tools, id), `The tool "${id}"`), "name"), `The name of the tool "${id}"`);
}

// ---- Looks ---------------------------------------------------------------------------------------------------------

const DASHES = ["solid", "dashed", "dotted"] as const;
const ENDS = ["none", "bulb", "ring", "arrow", "bar"] as const;

/** The look that a name stands for among some looks. What else is written with it is left out. */
export function readLook(kind: MarkKind, value: unknown, looks: Source): Look {
  const id = readString(value, "The look of a mark");
  const name = `The look "${id}"`;
  const look = asObject(field(looks, id), name);
  const ink = () => readInk(field(look, "ink"), name);
  // A free text is measured on the sheet: its size is that of the cells it was typed over times their unit.
  const size = () => readNumber(field(look, "size"), name, 0.001, 2000);
  const width = () => readNumber(field(look, "width"), name, 0.001, 100);
  const on = (flag: string) => (field(look, flag) === undefined ? {} : readTrue(field(look, flag), name, flag));
  switch (kind) {
    case "fill": return { paint: readPaint(field(look, "paint"), name) } satisfies FillLook;
    case "border":
      return { ink: ink(), width: width(), dash: readChoice(field(look, "dash"), name, [...DASHES, "blank"]) } satisfies BorderLook;
    case "text":
      return {
        ink: ink(),
        size: size(),
        weight: field(look, "weight") === 400 ? 400 : readBold(field(look, "weight"), name),
        face: readChoice(field(look, "face"), name, ["sans", "book", "mono"]),
        ...optional(look, "backing", (backing) => readChoice(backing, name, ["halo", "disc", "ring", "box", "place"])),
        ...optional(look, "backingPaint", (paint) => readPaint(paint, name)),
        ...on("runsOn"),
      } satisfies TextLook;
    case "symbol":
      return {
        shape: readShape(field(look, "shape"), name),
        ink: ink(),
        size: size(),
        ...on("open"),
        ...lineOf(look, name),
      } satisfies SymbolLook;
    case "line": {
      const ends = readList(field(look, "ends"), name).map((end) => readChoice(end, name, ENDS));
      if (ends.length !== 2) throw new Error(`${name} needs two ends.`);
      return {
        ink: ink(), width: width(), dash: readChoice(field(look, "dash"), name, DASHES), ends: [ends[0]!, ends[1]!], ...on("apart"),
      } satisfies LineLook;
    }
    case "area":
      return {
        outline: readChoice(field(look, "outline"), name, ["dashes", "line", "sides", "none"]),
        ink: ink(),
        width: width(),
        ...on("round"),
        ...optional(look, "wash", (wash) => readInk(wash, name, false)),
      } satisfies AreaLook;
  }
}

/** How many stops a bulb or a ring covers. One is what each covers without saying so. */
export const readOver = (source: Source, name: string): Pick<LineMark, "over"> =>
  optional(source, "over", (value) => readWhole(value, `${name}: the cells under its end`, 2, 3) as Over);

/** Interrupting the line beneath is what a symbol does without saying so, which keeps one way to store it. */
function lineOf(look: Source, name: string): Pick<SymbolLook, "line"> {
  const line = optional(look, "line", (value) => readChoice(value, name, ["cut", "join", "keep"])).line;
  return line === undefined || line === "cut" ? {} : { line };
}

function readTrue<Name extends string>(value: unknown, name: string, flag: Name): { [N in Name]?: true } {
  if (value !== true) throw new Error(`${name}: "${flag}" can only be true.`);
  return { [flag]: true } as { [N in Name]: true };
}

function readBold(value: unknown, name: string): 700 {
  if (value !== 700) throw new Error(`${name}: the weight must be 400 or 700.`);
  return 700;
}

function readPaint(value: unknown, name: string): Paint {
  if (typeof value === "string") return readInk(value, name);
  const paint = asObject(value, name);
  if (field(paint, "split") !== undefined) {
    const inks = readList(field(paint, "split"), name).map((ink) => readInk(ink, name));
    if (inks.length !== 2) throw new Error(`${name} needs two colours.`);
    return { split: [inks[0]!, inks[1]!] };
  }
  return { pattern: readChoice(field(paint, "pattern"), name, ["hatch", "cross", "dots"]), ink: readInk(field(paint, "ink"), name) };
}

function readShape(value: unknown, name: string): SymbolLook["shape"] {
  if (typeof value === "string") return value;
  const shape = asObject(value, name);
  if (field(shape, "character") !== undefined) return { character: readString(field(shape, "character"), name) };
  const cells = readList(field(shape, "cells"), name).map((cell): [number, number] => {
    const [x, y, ...rest] = readList(cell, name).map((part) => readWhole(part, name, 0, 4));
    if (x === undefined || y === undefined || rest.length) throw new Error(`${name}: a block needs two numbers.`);
    return [x, y];
  });
  if (!cells.length) throw new Error(`${name} has no blocks.`);
  return { cells };
}
