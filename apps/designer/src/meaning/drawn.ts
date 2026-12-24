/** What is drawn in Start, sorted into the kinds of marks that the rules have to explain. */
import { kindOf, placeOf, type AreaMark, type BorderLook, type Key, type Mark, type MeantRule, type Sort, type TextLook, type TextMark, type Tree } from "../document/design";
import type { DesignDocument } from "../document/document";
import { fillsPlace } from "../document/texts";
import { compareKeys } from "../document/writeFile";
import type { Whereabouts } from "../geometry/arrows";
import { gridOf, readPlace, type Cell, type Side } from "../geometry/names";
import { patchesOf } from "../geometry/patches";
import type { Proposal } from "../play/proposal";
import { heavyBetween } from "../sheet/gridShapes";
import { placeOfMark } from "../sheet/markShapes";
import { areaKeys, labelPlaces } from "../tools/area";
import { groundOf, sideOf, Sorts } from "./sorts";

export interface Drawn {
  /** What rules call these marks. A sort that no rule speaks about yet has the name that it would get. */
  id: string;
  sort: Sort;
  /** None when the marks are gone, and only the rules about them are left. */
  keys: Key[];
  /** The text that belongs to an area, by the key of the area. */
  labels: ReadonlyMap<Key, Key>;
  /** The sides of the grid where these clues stand, if there are several. */
  sides?: Whereabouts[];
  /** For borders, and for the heavier lines of a grid: the parts that they divide a grid into, if they do and are meant to. */
  parts?: Cell[][];
}

/** With more texts than this in one look, they are the letters of a puzzle, and no marks that each mean something. */
const MOST_TEXTS = 8;
/** The heavier lines are no marks, so there is no look of theirs to find. */
const HEAVY: BorderLook = { ink: "auto", width: 0.065, dash: "solid" };

/** The order of the list: what usually needs a rule comes first. */
const ORDER = ["area", "line", "symbol", "text", "border", "fill"];

/** The marks in Start that are a part of the answer, so they need no explanation. */
export const printedIn = (proposal: Proposal): Set<Key> =>
  new Set([...proposal.groups.values()].flatMap((looks) => [...looks.values()].flatMap(({ cells, fixed }) => (cells ? [] : fixed))));

export function drawnIn(document: DesignDocument, printed: ReadonlySet<Key>): Drawn[] {
  const { meaning } = document;
  const marks = document.marks("start");
  const labels = labelsIn(document, printed);
  const taken = new Set([...printed, ...labels.values()]);
  const known = Object.entries(meaning.marks);
  const sorts = new Sorts(known.map(([, sort]) => sort));
  const found = new Map<Sort, Key[]>(known.map(([, sort]) => [sort, []]));
  const boxes = document.fields.list.filter(({ block }) => !block).flatMap((field) => {
    const parts = patchesOf(field, (_, a, b) => heavyBetween(field, a, b));
    return parts.length > 1 ? parts : [];
  });
  const heavy = boxes.length ? sorts.of("border", HEAVY, "heavy") : null;
  if (heavy && !found.has(heavy)) found.set(heavy, []);
  const paints = clueLooks(document);
  const looks = new Sorts();
  const byLook = new Map<Sort, { key: Key; text: string | undefined }[]>();
  for (const key of [...marks.keys()].sort(compareKeys)) {
    if (taken.has(key)) continue;
    const mark = marks.get(key)!;
    const on = groundOf(document, key, mark);
    const label = labels.get(key);
    const said = kindOf(key) === "area" ? label && marks.get(label) : on === "free" || on === "clue" ? undefined : mark;
    const words = said && "text" in said ? readText(said.text).words : undefined;
    // Signs that only point to different sides are of one sort.
    const text = words !== undefined && POINTING[words] !== undefined ? "<" : words;
    const look = looks.of(kindOf(key), on === "clue" && "text" in mark ? clueLook(key, mark, paints) : mark.look, on);
    if (!byLook.has(look)) byLook.set(look, []);
    byLook.get(look)!.push({ key, text });
  }
  for (const [{ kind, look, on }, members] of byLook) {
    const areApart = on === "clue" && sorts.areApart(kind, look);
    const isWords = new Set(members.map(({ text }) => text)).size > MOST_TEXTS;
    for (const { key, text } of members) {
      const sort = sorts.of(kind, look, on, isWords && !sorts.knows(kind, look, on, text) ? undefined : text, areApart ? sideOf(document, key, marks.get(key)!) : undefined);
      const keys = found.get(sort);
      if (keys) keys.push(key);
      else found.set(sort, [key]);
    }
  }
  const ids = new Map(known.map(([id, sort]) => [sort, id]));
  let last = Math.max(0, ...known.map(([id]) => Number(id.slice(1))));
  const place = ({ kind, on }: Sort) => (on === "heavy" ? 0 : ORDER.indexOf(kind));
  const spoken = new Set(meaning.rules.flatMap(marksOfRule));
  const all = [...found].filter(([sort, keys]) => keys.length || sort.on === "heavy" || spoken.has(ids.get(sort)!)).sort(([a, x], [b, y]) => place(a) - place(b) || y.length - x.length);
  return all.map(([sort, keys]) => {
    const parts = sort.on === "heavy" ? boxes : sort.kind === "border" && sort.about !== "self" ? partsBetween(document, keys) : undefined;
    const sides = sort.on === "clue" ? [...new Set(keys.map((key) => sideOf(document, key, marks.get(key)!)!))] : [];
    return { id: ids.get(sort) ?? `m${++last}`, sort, keys, labels, ...(sides.length > 1 && { sides }), ...(parts && { parts }) };
  });
}

/** Characters that point as an arrow does, by the degrees clockwise from up. */
export const POINTING: Partial<Record<string, number>> = { "<": 270, ">": 90, "^": 0, "∧": 0, "∨": 180, "←": 270, "→": 90, "↑": 0, "↓": 180 };

/** The number in a text, and what the text says besides: `12×` is 12 and `#×`. One with several numbers is only words. */
export function readText(text: string): { number: number | null; words?: string } {
  const all = text.trim();
  const [, before, digits, after] = /^(\D*?)(-?\d{1,6})(\D*)$/.exec(all) ?? [];
  if (digits === undefined) return { number: null, ...(all && { words: all }) };
  return { number: Number(digits), ...((before || after) && { words: `${before}#${after}` }) };
}

/** The first look in each clue block that also paints its slot. */
function clueLooks(document: DesignDocument): Map<string, TextLook> {
  const looks = new Map<string, TextLook>();
  for (const [key, mark] of document.marks("start")) {
    const block = "text" in mark && fillsPlace(key, mark) ? gridOf(placeOf(key))! : null;
    if (block !== null && !looks.has(block)) looks.set(block, (mark as TextMark).look);
  }
  return looks;
}

/** The paint of a clue is a part of what it says, as its number is. A 0 is about no paint, so it goes with the others of its block. */
function clueLook(key: Key, mark: TextMark, paints: ReadonlyMap<string, TextLook>): TextLook {
  const zero = mark.text.trim() === "0" && !fillsPlace(key, mark) ? paints.get(gridOf(placeOf(key)) ?? "") : undefined;
  const { backingPaint, ...look } = zero ?? mark.look;
  return look.backing === "place" || !backingPaint ? look : mark.look;
}

/** The parts of a grid that some borders divide it into. Nothing if one of them ends inside of a part, as only some of them are a wall then. */
function partsBetween(document: DesignDocument, keys: readonly Key[]): Cell[][] | undefined {
  const halves = new Map<Side, Set<number>>();
  for (const key of keys) {
    const read = readPlace(placeOf(key));
    if (read?.kind !== "side" && read?.kind !== "half") return undefined;
    const side = read.kind === "side" ? placeOf(key) : read.side;
    halves.set(side, new Set([...halves.get(side) ?? [], ...(read.kind === "side" ? [0, 1] : [read.end])]));
  }
  if ([...halves.values()].some((ends) => ends.size < 2)) return undefined;
  const all: Cell[][] = [];
  for (const id of new Set([...halves.keys()].map(gridOf))) {
    const field = document.fields.get(id!);
    if (!field || field.block) return undefined;
    const parts = patchesOf(field, (side) => halves.has(side));
    const partOf = new Map(parts.flatMap((cells, i) => cells.map((cell) => [cell, i] as const)));
    const isWall = (side: Side): boolean => {
      const [a, b] = field.lattice.beside(side).map((cell) => partOf.get(cell));
      return a === undefined || b === undefined || a !== b;
    };
    if (parts.length < 2 || parts.length === field.cells.size || ![...halves.keys()].every((side) => gridOf(side) !== id || isWall(side))) return undefined;
    all.push(...parts);
  }
  return all.length ? all : undefined;
}

/** An area is labelled by a text in one of its corners, or else by the only one that stands anywhere inside of its cells. */
function labelsIn(document: DesignDocument, printed: ReadonlySet<Key>): Map<Key, Key> {
  const marks = document.marks("start");
  const areas = areaKeys(marks).sort(compareKeys);
  const labels = new Map<Key, Key>();
  if (!areas.length) return labels;
  const inside = new Map<Cell, Key[]>();
  for (const [key, mark] of marks) {
    const read = "text" in mark && !printed.has(key) ? readPlace(placeOfMark(key, mark)) : null;
    if (read?.kind === "spot") inside.set(read.cell, [...inside.get(read.cell) ?? [], key]);
  }
  const taken = new Set<Key>();
  const label = (area: Key, text: Key | undefined) => {
    if (text === undefined || taken.has(text)) return;
    labels.set(area, text);
    taken.add(text);
  };
  for (const key of areas) {
    const area = marks.get(key) as AreaMark;
    const field = document.fields.of(area.cells[0]!);
    if (!field || !area.cells.some((cell) => inside.has(cell))) continue;
    label(key, labelPlaces(field.lattice, area).flatMap((place) => document.at("start", "text", place)).find((text) => !taken.has(text)));
  }
  for (const key of areas) {
    if (labels.has(key)) continue;
    const texts = (marks.get(key) as AreaMark).cells.flatMap((cell) => inside.get(cell) ?? []).filter((text) => !taken.has(text));
    if (texts.length === 1) label(key, texts[0]);
  }
  return labels;
}

/** A mark of a sort that has none on the sheet any more, for its picture and its name. */
export const markLike = ({ kind, look }: Sort): [Key, Mark] => [`${kind}|@0,0`, { look, text: "", runs: [], cells: [] } as unknown as Mark];

/** The sorts of marks that a rule speaks about, by their names. */
export function marksOfRule(rule: MeantRule): string[] {
  const marksOf = (tree: Tree): string[] =>
    (Array.isArray(tree) ? tree.flatMap(marksOf) : typeof tree === "string" ? /^@(m\d+)/.exec(tree)?.slice(1) ?? [] : []);
  return [...new Set(marksOf("use" in rule ? Object.values(rule.with) : [rule.each ?? null, rule.must]))];
}
