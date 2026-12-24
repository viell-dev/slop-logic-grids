/** What is drawn in Start, sorted into the kinds of marks that the rules have to explain. */
import { kindOf, type AreaMark, type Key, type Mark, type Sort, type Tree } from "../document/design";
import type { DesignDocument } from "../document/document";
import { compareKeys } from "../document/writeFile";
import { readPlace, type Cell } from "../geometry/names";
import type { Proposal } from "../play/proposal";
import { placeOfMark } from "../sheet/markShapes";
import { areaKeys, labelPlaces } from "../tools/area";
import { groundOf, Sorts } from "./sorts";

export interface Drawn {
  /** What rules call these marks. A sort that no rule speaks about yet has the name that it would get. */
  id: string;
  sort: Sort;
  /** None when the marks are gone, and only the rules about them are left. */
  keys: Key[];
  /** The text that belongs to an area, by the key of the area. */
  labels: ReadonlyMap<Key, Key>;
}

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
  for (const key of [...marks.keys()].sort(compareKeys)) {
    if (taken.has(key)) continue;
    const mark = marks.get(key)!;
    const sort = sorts.of(kindOf(key), mark.look, groundOf(document, key, mark));
    const keys = found.get(sort);
    if (keys) keys.push(key);
    else found.set(sort, [key]);
  }
  const ids = new Map(known.map(([id, sort]) => [sort, id]));
  let last = Math.max(0, ...known.map(([id]) => Number(id.slice(1))));
  const all = [...found].sort(([a, x], [b, y]) => ORDER.indexOf(a.kind) - ORDER.indexOf(b.kind) || y.length - x.length);
  return all.map(([sort, keys]) => ({ id: ids.get(sort) ?? `m${++last}`, sort, keys, labels }));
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
export function marksOfRule(tree: Tree | Record<string, Tree>): string[] {
  if (typeof tree === "string") return tree.startsWith("@m") ? [tree.slice(1)] : [];
  return typeof tree === "object" && tree !== null ? [...new Set(Object.values(tree).flatMap(marksOfRule))] : [];
}
