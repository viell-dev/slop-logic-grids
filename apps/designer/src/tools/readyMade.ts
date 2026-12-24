/**
 * Ready-made tools: a rail tool with its settings filled in, and a name. They are data and never code, so a ready-made
 * tool can do nothing that its rail tool cannot do with the same settings. Toolsets are named lists of them.
 */
import type { Ink, Key, Mark, Paint } from "../document/design";
import { inksOfPaint, WHITE } from "../document/inks";
import { FACING } from "../document/splits";
import type { AreaSettings } from "./area";
import type { FillSettings } from "./fill";
import type { LineSettings } from "./line";
import type { SymbolSettings } from "./symbol";
import type { TextSettings } from "./text";
import type { DrawingToolId, Settings } from "./toolbox";

export type ReadyMade = { [Id in DrawingToolId]: { name: string; tool: Id; settings: Settings[Id] } }[DrawingToolId];
export interface Toolset { name: string; tools: readonly ReadyMade[] }

const BLACK: Ink = "#1a2030";
const GREY: Ink = "#6b7280";
const SAND: Ink = "#cdc7ba";
const BLUE: Ink = "#2f6fbf";
/** See-through, so that words that share letters show where they do. */
const TEAL_WASH: Ink = "#2f9c9566";

const TEXT: TextSettings = { ink: "auto", size: 0.6, weight: 400, face: "sans", lands: "cell", turn: 0, single: true, continues: false };
const SYMBOL: SymbolSettings = { shape: "dot", ink: "auto", size: 0.24, line: "cut", lands: "side", turn: 0, aims: true };
const LINE: LineSettings = { ink: GREY, width: 0.06, dash: "solid", ends: ["none", "none"], through: "cell" };
const WALL: ReadyMade = { name: "Wall", tool: "border", settings: { ink: "auto", width: 0.12, dash: "solid" } };

const text = (name: string, look: Partial<TextSettings>): ReadyMade => ({ name, tool: "text", settings: { ...TEXT, ...look } });
const symbol = (name: string, look: Partial<SymbolSettings>): ReadyMade => ({ name, tool: "symbol", settings: { ...SYMBOL, ...look } });
const line = (name: string, look: Partial<LineSettings>): ReadyMade => ({ name, tool: "line", settings: { ...LINE, ...look } });
const fill = (name: string, paint: Paint): ReadyMade => ({ name, tool: "fill", settings: { paint, facing: FACING } satisfies FillSettings });
const CAGE: ReadyMade = { name: "Cage", tool: "area", settings: { outline: "dashes", ink: "auto", width: 0.04, label: true } satisfies AreaSettings };
const SMALL_NUMBER = text("Small number", { size: 0.3, lands: "auto", single: false });
/** Each letter goes into the next cell, so that a word is typed in one go. */
const LETTER = text("Letter", { continues: true });

export const BASICS: Toolset = {
  name: "Basics",
  tools: [
    text("Digit", {}),
    LETTER,
    SMALL_NUMBER,
    fill("Fill", SAND),
    WALL,
    line("Thin line", { ink: "auto", through: "auto" }),
    symbol("Dot", { lands: "auto" }),
    CAGE,
  ],
};

export const NUMBER_GRIDS: Toolset = {
  name: "Number grids",
  tools: [
    text("Given digit", {}),
    text("Answer digit", { ink: BLUE }),
    SMALL_NUMBER,
    WALL,
    CAGE,
    line("Thermometer", { ink: SAND, width: 0.3, ends: ["bulb", "none"] }),
    line("Arrow", { ends: ["ring", "arrow"] }),
    symbol("White dot", { open: true }),
    symbol("Black dot", { ink: BLACK }),
    symbol("Inequality sign", { shape: "chevron", size: 0.3 }),
    text("Ringed number", { size: 0.35, lands: "auto", single: false, backing: "ring" }),
    fill("Dark cell", BLACK),
  ],
};

/** A pearl is a disc that fills most of its cell. Symbols lie over lines, but a loop drawn in End passes over those of Start. */
export const LOOPS_AND_WALLS: Toolset = {
  name: "Loops and walls",
  tools: [
    WALL,
    line("Loop", { ink: BLUE, width: 0.14 }),
    symbol("Cross", { shape: "cross", ink: GREY }),
    symbol("White pearl", { size: 0.7, open: true, lands: "cell" }),
    symbol("Black pearl", { size: 0.7, ink: BLACK, lands: "cell" }),
    text("Area number", { size: 0.5, single: false }),
    { name: "Dashed guide", tool: "border", settings: { ink: GREY, width: 0.04, dash: "dashed" } },
    fill("Shaded cell", GREY),
  ],
};

export const WORDS: Toolset = {
  name: "Words",
  tools: [
    LETTER,
    fill("Block", BLACK),
    fill("Cut block", { split: [BLACK, WHITE] }),
    text("Clue text", { size: 0.2, single: false }),
    symbol("Bent arrow", { shape: { character: "↳" }, size: 0.3, lands: "auto" }),
    line("Highlight", { ink: TEAL_WASH, width: 0.6, apart: true }),
    text("Long label", { size: 0.4, single: false, runsOn: true }),
  ],
};

/** The colours that Picture clues starts with, before any cell is painted. */
export const PICTURE_START: readonly Ink[] = ["#22335c", "#c8452f", "#2f9c95"];

/**
 * Picture clues for the colours that cells are painted with: a cell and its clue for each colour, numbered in that order,
 * so that a colour that joins takes the next numbers and the others keep theirs. Then a ruled-out mark, a cell and a
 * clue in the first two colours, and a wall. A clue fills its whole slot, as a cell does, and has Continue on, so that a
 * whole stack is typed in one go.
 */
export function pictureClues(colours: readonly Ink[]): Toolset {
  const clue = (name: string, backingPaint: Paint) => text(name, { size: 0.5, single: false, continues: true, backing: "place", backingPaint });
  const [first, second = first] = colours as [Ink, ...Ink[]];
  return {
    name: "Picture clues",
    tools: [
      ...colours.flatMap((ink, i) => [fill(`Cell ${i + 1}`, ink), clue(`Clue ${i + 1}`, ink)]),
      symbol("Ruled out", { shape: "cross", ink: GREY, size: 0.3, lands: "cell" }),
      fill("Half cell", { split: [first, second] }),
      clue("Half clue", { split: [first, second] }),
      WALL,
    ],
  };
}

export const MY_TOOLS = "My tools";

/** The toolsets in the order of their list, with Picture clues in these colours, and the tools that a person keeps for themselves. */
export const toolsets = (colours: readonly Ink[], own: readonly ReadyMade[] = []): readonly Toolset[] =>
  [BASICS, NUMBER_GRIDS, pictureClues(colours), LOOPS_AND_WALLS, WORDS, { name: MY_TOOLS, tools: own }];

/** The colours that cells are painted with, by fills and by clues that fill their slots, in the order of the marks, each once. */
export function paintedWith(marks: Iterable<[Key, Mark]>): Ink[] {
  const colours = new Set<Ink>();
  for (const [, { look }] of marks) {
    const paint = "paint" in look ? look.paint : "backing" in look && look.backing === "place" ? look.backingPaint : undefined;
    if (paint) for (const ink of inksOfPaint(paint)) colours.add(ink);
  }
  return [...colours];
}

/**
 * The colours of Picture clues once cells are painted with some more, while the design is open. A new colour takes the
 * place of the first that the list starts with and no cell is painted with, and after those it joins at the end. So
 * every colour in use stays where it is under the hand.
 */
export function withColours(known: readonly Ink[], more: readonly Ink[], used: readonly Ink[]): Ink[] {
  const colours = [...known];
  for (const ink of more) {
    if (colours.includes(ink)) continue;
    const spare = colours.findIndex((one) => PICTURE_START.includes(one) && !used.includes(one));
    colours.splice(spare < 0 ? colours.length : spare, 1, ink);
  }
  return colours;
}

/**
 * The colours of Picture clues when a design is opened: those its cells are painted with, filled up to three with the
 * colours it starts with.
 */
export const pictureColoursOf = (marks: Iterable<[Key, Mark]>): Ink[] => {
  const colours = paintedWith(marks);
  for (const ink of PICTURE_START) if (colours.length < 3 && !colours.includes(ink)) colours.push(ink);
  return colours;
};

/** Whether two settings are the same. A setting that is not there is the same as one that is undefined. */
export function sameSettings(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (typeof a !== "object" || typeof b !== "object" || a === null || b === null || Array.isArray(a) !== Array.isArray(b)) return false;
  const keys = new Set([...Object.keys(a), ...Object.keys(b)]);
  return [...keys].every((key) => sameSettings((a as Record<string, unknown>)[key], (b as Record<string, unknown>)[key]));
}
