/** What the panel says about the marks that are selected, and about those that lie where the last click was. */
import { kindOf, type AreaMark, type BorderMark, type FillMark, type Key, type LineMark, type Mark, type MarkKind, type SymbolMark, type TextMark } from "../document/design";
import type { DesignDocument, Drawing } from "../document/document";
import { same } from "../document/same";
import { toField } from "../geometry/fields";
import { readPlace, type Point } from "../geometry/names";
import { plural } from "../geometry/kinds";
import type { Toolset } from "../tools/readyMade";
import type { Selecting } from "../tools/select";
import type { DrawingToolId, Using } from "../tools/toolbox";
import { nextMark } from "./sample";
import { areaWords, borderWords, cellWords, lineWords, paintWords, shapeWords, textWords } from "./words";

export interface Selected {
  keys: readonly Key[];
  /** How many there are: `1 line`, `3 texts`, or `5 marks` of several kinds. */
  words: string;
  /** The kinds, when there are several, with how many there are of each. */
  kinds: { kind: MarkKind; words: string }[];
  /** The settings that the panel shows, when all are of one kind. */
  using: Using | null;
  /** What the first one says, when it is a text. */
  text: string;
  /** Whether texts and symbols that share a place with others stand side by side there, or lie over each other. */
  sharing: "beside" | "over" | null;
}

export interface Here {
  /** The cell in words, or nothing beside the grid. */
  where: string;
  /** The marks there, the top one first. */
  marks: { key: Key; words: string; look: string; chosen: boolean }[];
}

export const counted = (count: number, word: string): string => `${count} ${plural(word, count)}`;

/** What is selected, or null for nothing. `using` are the settings to show for it. */
export function selectedOf(document: DesignDocument, drawing: Drawing, { keys, kinds, sharing }: Selecting, using: Using | null): Selected | null {
  const [first] = keys;
  const mark = first === undefined ? undefined : document.get(drawing, first);
  if (!mark) return null;
  const several = kinds.size > 1;
  return {
    keys,
    words: counted(keys.length, several ? "mark" : kindOf(first!)),
    kinds: several ? [...kinds].map(([kind, count]) => ({ kind, words: counted(count, kind) })) : [],
    using,
    text: "text" in mark ? mark.text : "",
    sharing,
  };
}

/** What there is where the last click was, with the name of the ready-made tool that draws each mark, or else its look in words. */
export function hereOf(document: DesignDocument, drawing: Drawing, selecting: Selecting, toolsets: readonly Toolset[]): Here | null {
  const { here, where: at, keys } = selecting;
  if (!here || !at) return null;
  return {
    where: whereIs(document, at),
    marks: here.here.map((key) => {
      const mark = document.get(drawing, key)!;
      return { key, words: markWords(key, mark), look: nameOf(toolsets, kindOf(key), mark) ?? lookWords(key, mark), chosen: keys.includes(key) };
    }),
  };
}

/** The cell at a point of the sheet in words, and nothing beside the grids. */
export function whereIs(document: DesignDocument, at: Point): string {
  const [field] = document.fields.printedAt(at);
  const cell = field && field.lattice.cellAt(toField(field, at));
  return field && cell ? cellWords(field, cell) : "";
}

/** The ready-made tool that draws marks with this look. */
export function nameOf(toolsets: readonly Toolset[], kind: DrawingToolId, { look }: Mark): string | undefined {
  return toolsets.flatMap(({ tools }) => tools).find((ready) => ready.tool === kind && same(nextMark(ready).look, look))?.name;
}

/** A mark in a few words: what it is, with what it says, or how far it goes. */
export function markWords(key: Key, mark: Mark): string {
  switch (kindOf(key)) {
    case "text": return `Text ${textWords(mark as TextMark)}`;
    case "symbol": return `Symbol · ${shapeWords((mark as SymbolMark).look)}`;
    case "fill": return `Fill · ${paintWords((mark as FillMark).look.paint)}`;
    case "border": return `Border · ${borderWords((mark as BorderMark).look)}`;
    case "line": {
      const stops = new Set((mark as LineMark).runs.flat());
      const cells = [...stops].every((stop) => readPlace(stop)?.kind === "cell");
      return `Line · ${counted(stops.size, cells ? "cell" : "stop")}`;
    }
    case "area": return `Area · ${counted((mark as AreaMark).cells.length, "cell")}`;
  }
}

/** How a line or an area looks, which its words leave out. */
const lookWords = (key: Key, mark: Mark): string =>
  kindOf(key) === "line" ? lineWords((mark as LineMark).look, (mark as LineMark).over) : kindOf(key) === "area" ? areaWords((mark as AreaMark).look) : "";
