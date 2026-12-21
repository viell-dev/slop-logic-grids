import { keyOf, kindOf, placeOf, type AnswerKind, type FillMark, type Key, type Mark } from "../document/design";
import { characters, visibleCharacters } from "../document/characters";
import type { DesignDocument } from "../document/document";
import { startSays } from "../document/says";
import { gridOf, type Cell } from "../geometry/names";
import { brushesFor } from "./brushes";
import { divisionsFor } from "./division";
import { pensFor } from "./paths";
import { gridsFor } from "./where";

/** What the solver can see. No positions from the answer belong here. */
export interface Write {
  choices: string[];
  long: boolean;
  grids: string[];
  given: Map<Cell, string>;
  skip: Set<Cell>;
  greyAfter?: number;
}

export interface Proposal extends ReturnType<typeof brushesFor>, ReturnType<typeof pensFor>, ReturnType<typeof divisionsFor> {
  write: Write | null;
  /** The author's side only. A cell name includes its grid. */
  answer: Map<Cell, string>;
  written: { long: boolean } | null;
  missing: Map<string, Key[]>;
  total: number;
  ready: boolean;
}

export function toolName(proposal: Proposal, kind: AnswerKind): string {
  return proposal.reading.answers?.[kind]?.name ?? kind;
}

export const answerText = (text: string): string => visibleCharacters(text).trim();

// Compare one key at a time. Even when ignoring case, one character cannot stand for two.
export const fold = (key: string) => key.toLowerCase().toUpperCase().normalize("NFC");
export function sameText(a: string, b: string, ignoreCase: boolean): boolean {
  if (a === b) return true;
  if (!ignoreCase) return false;
  const left = characters(a), right = characters(b);
  return left.length === right.length && left.every((key, i) => fold(key) === fold(right[i]!));
}

export function choicesOf(used: Set<string>): string[] {
  const choices = new Set(used);
  for (const range of ["123456789", "ABCDEFGHIJKLMNOPQRSTUVWXYZ", "abcdefghijklmnopqrstuvwxyz"]) {
    if ([...range].some((c) => used.has(c)) || (range[0] === "1" && used.has("0"))) {
      for (const c of range) choices.add(c);
    }
  }
  return [...choices].sort();
}

/** Both panels show the same buttons. Only a full set of digits puts zero below eight. */
export function keypadFor(choices: string[]) {
  const sequence = choices.join("");
  const withZero = sequence === "0123456789";
  return { keypad: withZero ? [...choices.slice(1), "0"] : choices, phone: withZero || sequence === "123456789", withZero };
}

/** Suggest a stop only when the blanks are exactly all cells of one or more distinct fill looks. */
function stops(document: DesignDocument, grids: string[], occupied: Pick<Set<Cell>, "size" | "has">): Set<Cell> {
  const skip = new Set<Cell>();
  if (grids.reduce((sum, id) => sum + document.fields.get(id)!.cells.size, 0) === occupied.size) return skip;
  for (const id of grids) {
    const used = new Set<string>();
    const blanks = new Map<Cell, string>();
    for (const cell of document.fields.get(id)!.cells) {
      const fill = document.get("start", keyOf("fill", cell)) as FillMark | undefined;
      if (!fill && !occupied.has(cell)) {
        blanks.clear();
        break;
      }
      if (!fill) continue;
      const look = JSON.stringify([fill.look.paint, fill.from ?? 0]);
      if (occupied.has(cell)) used.add(look);
      else blanks.set(cell, look);
    }
    if (![...blanks.values()].some((look) => used.has(look))) {
      for (const cell of blanks.keys()) skip.add(cell);
    }
  }
  return skip;
}

/** Read the additions, never the order in which the author drew them or the ready-made tools they used. */
export function propose(document: DesignDocument, repeated?: ReadonlySet<Key>): Proposal {
  // A full number grid repeats the same handful of texts thousands of times. Split each into graphemes just once.
  const known = new Map<string, { text: string; parts: string[] }>();
  const read = (raw: string) => {
    let value = known.get(raw);
    if (!value) {
      const text = answerText(raw);
      value = { text, parts: characters(text) };
      known.set(raw, value);
    }
    return value;
  };
  const missing = new Map<string, Key[]>();
  const reported = new Set<Key>();
  const miss = (reason: string, key: Key) => {
    if (reported.has(key)) return;
    reported.add(key);
    const keys = missing.get(reason) ?? [];
    keys.push(key);
    missing.set(reason, keys);
  };
  const texts = new Map<Cell, string>();
  const drawings = new Map<Key, Mark>();
  const paths = new Map<Key, Mark>();
  const areas = new Map<Key, Mark>();
  const keys = new Map<Cell, Key>();
  const used = new Set<string>();
  const on = new Set<string>();
  let long = false;
  let total = 0;
  for (const [key, mark] of document.marks("end")) {
    if (repeated ? repeated.has(key) : startSays(document, key, mark)) continue;
    total++;
    if ("cells" in mark) {
      areas.set(key, mark);
      continue;
    }
    if (kindOf(key) === "border" || "runs" in mark) {
      paths.set(key, mark);
      continue;
    }
    if ("paint" in mark.look || "shape" in mark.look) {
      drawings.set(key, mark);
      continue;
    }
    if (!("text" in mark)) {
      miss("No answer tool yet for " + kindOf(key) + " marks", key);
      continue;
    }
    const cell = placeOf(key);
    const field = document.fields.of(cell);
    if (!field?.cells.has(cell)) {
      miss("Write needs text in a printed cell", key);
      continue;
    }
    const { text, parts } = read(mark.text);
    if (!text || /[\r\n\t]/.test(text)) {
      miss("Write needs visible text on one line", key);
      continue;
    }
    for (const part of parts) used.add(part);
    long ||= parts.length > 1;
    on.add(field.id);
    if (texts.has(cell)) {
      miss("Two answers in one cell", key);
      continue;
    }
    keys.set(cell, key);
    texts.set(cell, text);
  }

  const answer = new Map<Cell, string>();
  const tools = {
    ...divisionsFor(document, areas, drawings, paths, miss),
    ...brushesFor(document, drawings, miss, (grids, occupied) => stops(document, grids, occupied)),
    ...pensFor(document, paths, miss),
  };
  const settings = tools.reading.answers?.Write;
  const written = used.size ? { long } : null;
  if (!written && !settings?.choices) {
    const ready = total > 0 && !!(tools.division || tools.brushes.length || tools.pens.length) && !missing.size;
    return { ...tools, write: null, written, answer, missing, total, ready };
  }
  // With no examples, offer a hand-set keypad on the grids but keep the clue blocks for clues.
  if (!written) for (const [id, grid] of document.grids) if (grid.kind !== "clues") on.add(id);
  const grids = gridsFor(document, "Write", on);
  const enabled = new Set(grids);
  long = settings?.long ?? long;
  const choices = settings?.choices ? [...new Set(characters(visibleCharacters(settings.choices)))].sort() : choicesOf(used);
  const ignoreCase = !!settings?.ignoreCase;
  const compare = ignoreCase ? fold : (key: string) => key;
  const offered = new Set(choices.map(compare));
  const canType = (parts: string[]) => parts.every((c) => offered.has(compare(c)));
  const given = new Map<Cell, string>();
  for (const [key, mark] of document.marks("start")) {
    if (!("text" in mark)) continue;
    const cell = placeOf(key);
    if (!enabled.has(gridOf(cell) ?? "") || !document.fields.of(cell)?.cells.has(cell)) continue;
    const { text, parts } = read(mark.text);
    if (parts.length && (long || parts.length === 1) && canType(parts)) given.set(cell, text);
  }
  for (const [cell, text] of given) answer.set(cell, text);
  for (const [cell, text] of texts) {
    const locked = given.get(cell);
    const { parts } = read(text);
    if (settings?.grids && !enabled.has(gridOf(cell)!)) miss("Write is off on this grid", keys.get(cell)!);
    else if (locked && !sameText(locked, text, ignoreCase)) miss("A different answer is locked in Start", keys.get(cell)!);
    else if (!long && parts.length > 1) miss("Write allows only one character per cell", keys.get(cell)!);
    else if (!canType(parts)) miss("A character is missing from the keypad", keys.get(cell)!);
    answer.set(cell, text);
  }
  const { greyAfter } = document.play;
  const skip = written ? stops(document, grids, answer) : new Set<Cell>();
  const write = { choices, long, grids, given, skip, ...(greyAfter && { greyAfter }) };
  return { ...tools, write, written, answer, missing, total, ready: total > 0 && !missing.size };
}

/** Both lists include the givens. Compare the whole answer, including anything in an otherwise empty cell. */
export function matches(proposal: Proposal, marks: ReadonlyMap<Key, Mark>, walls: ReadonlyMap<Key, Mark> = new Map()): boolean {
  const { write, answer, ready } = proposal;
  if (!ready) return false;
  const actual = new Map(write?.given);
  for (const [key, mark] of marks) {
    if (!("text" in mark)) continue;
    const text = answerText(mark.text);
    if (text) actual.set(placeOf(key), text);
  }
  if (actual.size !== answer.size) return false;
  const ignoreCase = !!proposal.reading.answers?.Write?.ignoreCase;
  for (const [cell, text] of actual) {
    const expected = answer.get(cell);
    if (expected === undefined || !sameText(expected, text, ignoreCase)) return false;
  }
  return proposal.sameDrawing(marks) && proposal.samePaths(marks) && proposal.sameDivision(marks, walls);
}
