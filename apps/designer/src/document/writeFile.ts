import { runsOf, cellsOf } from "../geometry/cells";
import { KINDS } from "../geometry/kinds";
import { number } from "../geometry/names";
import { ANSWERS, withLeftOut, type Design, type GridEntry, type Key, type Look, type Mark, type Meaning, type Play } from "./design";
import { inksOfGrid, inksOfMark } from "./inks";
import { answerInks } from "./choices";

export const FORMAT = "logic-grids";
export const VERSION = 13;

/** The oldest version that can hold a design, so that an older Logic Grids opens every design that it would show as it is. */
function versionFor(marks: readonly Mark[], play?: Play, meaning?: Meaning) {
  if (meaning || marks.some((mark) => ("over" in mark && mark.over) || ("runsOn" in mark.look && mark.look.runsOn))) return VERSION;
  if (!play) return 6;
  if (play.leftOut?.length) return 12;
  if (!play.answers) return 7;
  if (Object.values(play.answers).some((tool) => tool.locks?.length)) return 11;
  if (Object.values(play.answers).some((tool) => tool.grids || tool.on)) return 10;
  const drawing = Object.entries(play.answers).some(([kind, tool]) =>
    kind !== "Write" && Object.keys(tool).some((field) => field !== "name"));
  return drawing ? 9 : 8;
}

/**
 * A design as readable text: one line for every look and every mark. What was deleted or redrawn on the way leaves no
 * trace, so saving twice gives the same bytes.
 */
export function writeDesign(design: Design): string {
  const looks = new Names<Look>("l");
  const tools = new Names<string>("t");
  let running = 0;
  const leftOut: Key[] = [];
  const drawing = (marks: ReadonlyMap<Key, Mark>, omitted?: Set<Key>) => {
    const keys = [...marks.keys()].sort(compareKeys);
    const written = tidyKeys(keys, () => ++running);
    if (omitted) keys.forEach((key, i) => { if (omitted.has(key)) leftOut.push(written[i]!); });
    return keys.map((key, i) => entry(written[i]!, inline(markFields(marks.get(key)!, looks, tools))));
  };
  const start = drawing(design.start);
  const end = drawing(design.end, design.play?.leftOut && new Set(design.play.leftOut));
  const settings = design.play && withLeftOut(design.play, leftOut);
  const play = settings && playFields(settings, looks);
  const meaning = design.meaning && meaningFields(design.meaning, looks);

  const used = new Set([...design.grids.values()].flatMap(inksOfGrid));
  if (design.play) for (const ink of answerInks(design.play)) used.add(ink);
  for (const marks of [design.start, design.end]) for (const mark of marks.values()) for (const ink of inksOfMark(mark)) used.add(ink);

  return `${block([
    entry("format", inline(FORMAT)),
    entry("version", inline(versionFor([...design.start.values(), ...design.end.values()], settings, design.meaning))),
    entry("id", inline(design.id)),
    entry("title", inline(design.title)),
    entry("rules", inline(design.rules)),
    entry("colours", inline(design.colours.filter((ink) => used.has(ink)))),
    entry("grids", block([...design.grids].map(([id, grid]) => entry(id, gridText(grid))))),
    entry("looks", block(looks.list().map(([id, look]) => entry(id, inline(look))))),
    entry("tools", block(tools.list().map(([id, name]) => entry(id, inline({ name }))))),
    entry("start", block(start)),
    entry("end", block(end)),
    ...(play ? [entry("play", inline(play))] : []),
    ...(meaning ? [entry("meaning", block(meaning))] : []),
  ])}\n`;
}

/** The order in which the author changed settings must not affect a saved file. */
function playFields(play: Play, looks: Names<Look>) {
  const fields = pick(play, "fills", "borders", "greyAfter", "leftOut");
  if (play.answers) {
    const answers: Record<string, unknown> = {};
    for (const kind of ANSWERS) {
      const tool = play.answers[kind];
      if (!tool) continue;
      const settings = pick(tool, "name", "grids", "on", "choices", "long", "ignoreCase", "anyLook", "ignoreDirection", "directed", "perLine", "added");
      if ("choices" in tool && Array.isArray(tool.choices)) {
        settings.choices = tool.choices.map((item) => ({
          look: lookName(looks, "look" in item ? item.look : item),
          ...pick(item, "turn", "facing"),
        }));
      }
      if (tool.locks?.length) settings.locks = tool.locks.map(({ role, look }) => ({
        role, look: lookName(looks, look),
      }));
      answers[kind] = settings;
    }
    fields.answers = answers;
  }
  return fields;
}

/** Every sort of marks and every rule on a line of its own. */
function meaningFields(meaning: Meaning, looks: Names<Look>): string[] {
  const marks = Object.entries(meaning.marks).sort(([a], [b]) => compareKeys(a, b)).map(([id, { kind, look, ...sort }]) =>
    entry(id, inline({ kind, look: lookName(looks, look), ...pick(sort, "on", "side", "text", "about") })));
  const rules = meaning.rules.map((rule) => `  ${inline(pick(rule, "use", "with", "each", "must"))}`);
  return [
    ...Object.entries(pick(meaning, "numbers", "empty")).map(([name, value]) => entry(name, inline(value))),
    entry("marks", block(marks)),
    entry("rules", rules.length ? `[\n${rules.join(",\n")}\n]` : "[]"),
  ];
}

function gridText(grid: GridEntry): string {
  const lines = grid.kind === "clues"
    ? [
        { kind: grid.kind, name: grid.name, of: grid.of, axis: grid.axis, end: grid.end },
        { depth: grid.depth, slot: grid.slot, gap: grid.gap, shifts: grid.shifts },
        { look: pick(grid.look, "lines", "frame", "paper") },
      ]
    : [
        { kind: grid.kind, name: grid.name, at: grid.at.map(number), unit: grid.unit },
        { cells: tidyRuns(grid) },
        { gaps: [...grid.gaps].sort((a, b) => compare(a.axis, b.axis) || a.before - b.before).map((gap) => pick(gap, "axis", "before", "size")) },
        { look: pick(grid.look, "dots", "lines", "heavyEvery", "frame", "paper") },
      ];
  return block(lines.map((fields) => inline(fields).slice(2, -2)));
}

/** The same cells always give the same stretches, however they were cut and restored. */
function tidyRuns(grid: Exclude<GridEntry, { kind: "clues" }>) {
  const lattice = KINDS[grid.kind].lattice("");
  return runsOf(lattice, new Set(cellsOf(lattice, grid.cells)));
}

const LOOK_FIELDS = [
  "paint", "shape", "outline", "ink", "size", "width", "weight", "face", "backing", "backingPaint", "runsOn", "dash", "ends", "apart",
  "open", "line", "round", "wash",
] as const;

/** The name of a look. Its settings are in the same order, whatever the order in which they were made. */
const lookName = (looks: Names<Look>, look: object): string => looks.of(pick(look, ...LOOK_FIELDS) as unknown as Look);

function markFields(mark: Mark, looks: Names<Look>, tools: Names<string>): Record<string, unknown> {
  const look = lookName(looks, mark.look);
  const rest = pick(mark as Mark & Record<string, unknown>, "text", "runs", "over", "cells", "turn", "from", "at", "share", "z");
  return { look, ...rest, ...(mark.by === undefined ? {} : { by: tools.of(mark.by) }) };
}

/** Short names for values, numbered by their first use. Equal values get one name. */
class Names<Value> {
  private readonly names = new Map<string, [name: string, value: Value]>();
  constructor(private readonly letter: string) {}
  of(value: Value): string {
    const text = JSON.stringify(value);
    const known = this.names.get(text) ?? [`${this.letter}${this.names.size + 1}`, value];
    this.names.set(text, known);
    return known[0];
  }
  list(): [name: string, value: Value][] {
    return [...this.names.values()];
  }
}

function pick(source: object, ...names: string[]): Record<string, unknown> {
  const values = source as Record<string, unknown>;
  return Object.fromEntries(names.filter((name) => values[name] !== undefined).map((name) => [name, values[name]]));
}

// ---- Keys -----------------------------------------------------------------------------------------------------------

const compare = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);

/** The parts of keys that were compared before. The sheet compares the same keys again with every mark it draws. */
const parsed = new Map<Key, readonly (string | number)[]>();
function partsOf(key: Key): readonly (string | number)[] {
  let parts = parsed.get(key);
  if (!parts) {
    if (parsed.size > 100_000) parsed.clear();
    const texts = key.match(/(?<=[:,;@])-?\d+(\.\d+)?|\d+(\.\d+)?|\D/g) ?? [];
    parsed.set(key, (parts = texts.map((text) => (/\d/.test(text) ? Number(text) : text))));
  }
  return parts;
}

/** Compares keys with the numbers inside of them as numbers. A minus belongs to a number only where one can begin. */
export function compareKeys(a: Key, b: Key): number {
  const [left, right] = [partsOf(a), partsOf(b)];
  for (let i = 0; i < Math.min(left.length, right.length); i++) {
    const [x, y] = [left[i]!, right[i]!];
    const order = typeof x === "number" && typeof y === "number" ? x - y : compare(String(x), String(y));
    if (order) return order;
  }
  return left.length - right.length;
}

/** Writes running numbers, and the numbers of several marks on one place, as 1, 2, 3 in their order. */
function tidyKeys(keys: readonly Key[], next: () => number): Key[] {
  const seen = new Map<string, number>();
  return keys.map((key) => {
    const numbered = /^(\w+\|)#\d+$/.exec(key);
    if (numbered) return `${numbered[1]}#${next()}`;
    const place = key.replace(/~\d+$/, "");
    const count = seen.get(place) ?? 0;
    seen.set(place, count + 1);
    return count ? `${place}~${count}` : place;
  });
}

// ---- Text ----------------------------------------------------------------------------------------------------------

/** A value on one line, with spaces where a person would put them. */
function inline(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(inline).join(", ")}]`;
  if (typeof value === "object" && value !== null) {
    const fields = Object.entries(value).map(([name, inner]) => entry(name, inline(inner)));
    return fields.length ? `{ ${fields.join(", ")} }` : "{}";
  }
  return JSON.stringify(value);
}

const entry = (name: string, text: string): string => `${JSON.stringify(name)}: ${text}`;

/** Only line breaks between entries are indented. A text may hold separators that `^` takes for the start of a line. */
const block = (entries: readonly string[]): string =>
  entries.length ? `{\n${entries.map((text) => `  ${text.replaceAll("\n", "\n  ")}`).join(",\n")}\n}` : "{}";
