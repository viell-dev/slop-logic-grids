import type { TextSettings } from "../tools/text";
import type { ToolId } from "../tools/toolbox";
import type { IconName } from "./Icon.vue";

export interface Hint {
  keys: readonly string[];
  does: string;
  /** What it says instead while Shift counts. */
  held?: string;
}
export interface ToolEntry {
  id: ToolId;
  name: string;
  key: string;
  icon: IconName;
  /** What the status bar says about the pointer. A key without a use in this tool is not listed. */
  hints: readonly Hint[];
}

/** What the status bar says while the page is shown for export. */
export const PAGE_HINTS: readonly Hint[] = [
  { keys: ["Esc"], does: "close" },
  { keys: ["Drag"], does: "move the page" },
  { keys: ["Ctrl", "Wheel"], does: "zoom" },
];

/** What the status bar says while the rules show. */
export const RULES_HINTS: readonly Hint[] = [
  { keys: ["Esc"], does: "back to the drawing" },
  { keys: ["Click"], does: "find a mark in the list" },
  { keys: ["Drag"], does: "move the puzzle" },
  { keys: ["Ctrl", "Wheel"], does: "zoom" },
];

/** What it says while a rule is built there. */
export const BUILD_HINTS: readonly Hint[] = [
  { keys: ["Esc"], does: "finish the rule" },
  { keys: ["Arrows"], does: "go through what fits" },
  { keys: ["Enter"], does: "put it in" },
  { keys: ["Del"], does: "take a block out" },
  { keys: ["Click"], does: "put a mark in" },
];

/** The tools on the rail, in order. Those of later slices join here. */
export const TOOLS: readonly ToolEntry[] = [
  {
    id: "select", name: "Select", key: "V", icon: "select",
    hints: [
      { keys: ["Click"], does: "take the top mark" },
      { keys: ["Alt", "Click"], does: "the one below" },
      { keys: ["Shift", "Click"], does: "add or take out" },
      { keys: ["Drag"], does: "move, or draw a box" },
      { keys: ["Ctrl", "Drag"], does: "copy" },
      { keys: ["Arrows"], does: "move by one step" },
      { keys: ["Del"], does: "delete" },
      { keys: ["Double-click"], does: "edit words, or take a whole border" },
    ],
  },
  {
    id: "text", name: "Text", key: "T", icon: "text",
    hints: [
      { keys: ["Click"], does: "type there" },
      { keys: ["Right drag"], does: "erase" },
      { keys: ["Alt"], does: "free text" },
      { keys: ["Ctrl", "Click"], does: "a second text" },
      { keys: ["Shift"], does: "in a corner of the cell", held: "held: in a corner or at a side of the cell" },
      { keys: ["Enter"], does: "end the typing" },
    ],
  },
  {
    id: "symbol", name: "Symbol", key: "S", icon: "symbol",
    hints: [
      { keys: ["Click"], does: "place, replace or erase" },
      { keys: ["Drag"], does: "stamp every place passed" },
      { keys: ["Right drag"], does: "erase" },
      { keys: ["R"], does: "turn" },
      { keys: ["Shift"], does: "in a corner of the cell", held: "held: in a corner or at a side of the cell" },
      { keys: ["Alt"], does: "off the grid" },
      { keys: ["Ctrl"], does: "keep both" },
    ],
  },
  {
    id: "fill", name: "Fill", key: "F", icon: "fill",
    hints: [
      { keys: ["Drag"], does: "paint cells" },
      { keys: ["Back up"], does: "takes back" },
      { keys: ["Right drag"], does: "erase" },
      { keys: ["Shift"], does: "a piece of a cell", held: "held: the part of a cell at one side" },
      { keys: ["R"], does: "turn the split" },
      { keys: ["Space"], does: "pan" },
    ],
  },
  {
    id: "border", name: "Border", key: "B", icon: "border",
    hints: [
      { keys: ["Drag"], does: "trace along sides" },
      { keys: ["Back up"], does: "takes back" },
      { keys: ["Right drag"], does: "erase" },
      { keys: ["Shift"], does: "also through a cell", held: "held: also through a cell's centre and side middles" },
      { keys: ["Space"], does: "pan" },
    ],
  },
  {
    id: "line", name: "Line", key: "L", icon: "line",
    hints: [
      { keys: ["Drag"], does: "trace through cells, slantwise too" },
      { keys: ["Back up"], does: "takes back" },
      { keys: ["Right drag"], does: "erase" },
      { keys: ["Shift"], does: "finer", held: "held: through cells, corners and middles alike" },
      { keys: ["Alt"], does: "straight piece" },
      { keys: ["Ctrl"], does: "keep both" },
      { keys: ["Space"], does: "pan" },
    ],
  },
  {
    id: "area", name: "Area", key: "A", icon: "area",
    hints: [
      { keys: ["Drag"], does: "draw an area over cells" },
      { keys: ["Back up"], does: "takes back" },
      { keys: ["Right drag"], does: "erase" },
      { keys: ["Ctrl"], does: "keep both" },
      { keys: ["Space"], does: "pan" },
    ],
  },
  {
    id: "eraser", name: "Eraser", key: "E", icon: "eraser",
    hints: [
      { keys: ["Click"], does: "erase the top mark" },
      { keys: ["Drag"], does: "erase what it passes over" },
      { keys: ["Back up"], does: "brings it back" },
      { keys: ["Space"], does: "pan" },
    ],
  },
  {
    id: "grid", name: "Grid", key: "G", icon: "grid",
    hints: [
      { keys: ["Click"], does: "cut a cell out or bring it back" },
      { keys: ["Drag"], does: "the same for every cell it passes" },
      { keys: ["Drag a grip"], does: "add, take away or space lines" },
      { keys: ["+ clues"], does: "pull out slots for clues" },
      { keys: ["Drag the name"], does: "move the grid" },
      { keys: ["Alt"], does: "without snapping" },
      { keys: ["Right drag"], does: "cut" },
      { keys: ["Space"], does: "pan" },
    ],
  },
  {
    id: "hand", name: "Hand", key: "H", icon: "hand",
    hints: [
      { keys: ["Drag"], does: "move the sheet" },
      { keys: ["Wheel"], does: "scroll" },
      { keys: ["Ctrl", "Wheel"], does: "zoom" },
    ],
  },
];

/** The hints of Select while the words of a text are edited. */
export const WORDS_HINTS: readonly Hint[] = [
  { keys: ["Type"], does: "change the words" },
  { keys: ["Shift", "Enter"], does: "another line" },
  { keys: ["Enter"], does: "end the typing" },
];

/** The hints of Copy a look, with any tool. */
export const LOOK_HINTS: readonly Hint[] = [
  { keys: ["Click"], does: "copy the look of the top mark" },
  { keys: ["Esc"], does: "leave it" },
];

/** The hints of Area while the caret waits for the label of a new area. */
export const LABEL_HINTS: readonly Hint[] = [
  { keys: ["Type"], does: "the total" },
  { keys: ["Enter"], does: "end the label" },
  { keys: ["Tab"], does: "another corner for it" },
  { keys: ["Drag"], does: "the next area" },
  { keys: ["Right drag"], does: "erase" },
];

/**
 * The hints of Text. With Continue the keys go on from place to place, and in a clue block from clue to clue. A backing of
 * two colours can be turned while the caret shows.
 */
export function textHints({ hints: all }: ToolEntry, { continues, single, backingPaint }: TextSettings, clues: boolean): readonly Hint[] {
  const splits = typeof backingPaint === "object" && "split" in backingPaint;
  const hints = splits ? [...all, { keys: ["Alt", "R"], does: "turn the split" }] : all;
  if (!continues) return hints;
  const [click, ...rest] = hints.filter(({ keys }) => !keys.includes("Enter"));
  const keys: Hint[] = [
    ...(clues ? [{ keys: ["Space"], does: "the next clue" }] : []),
    { keys: ["Enter"], does: clues || single ? "the next line" : "the next place" },
    { keys: ["Esc"], does: "end the typing" },
  ];
  return [click!, ...keys, { keys: ["Drag"], does: "set the way to continue" }, ...rest];
}
