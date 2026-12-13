import type { AnswerMode, CellColor } from "../model/geometry";
import { backgroundOf } from "../model/runLines";
import { asksBorders, asksColors } from "../model/puzzle";
import type { CellTool, IconName, SideTool } from "./types";

export interface ToolInfo<T extends string> {
  readonly value: T;
  readonly label: string;
  readonly hint: string;
  readonly icon: IconName;
  /** The digit that selects the tool while designing. */
  readonly key: string;
}

export const CELL_TOOLS: readonly ToolInfo<CellTool>[] = [
  { value: "blue", label: "Blue clue", hint: "Fix a cell blue", icon: "blue", key: "1" },
  { value: "yellow", label: "Yellow clue", hint: "Fix a cell yellow", icon: "yellow", key: "2" },
  { value: "hole", label: "Cut / restore", hint: "Remove a cell from the board or put it back", icon: "cut", key: "3" },
  { value: "erase", label: "Erase", hint: "Remove a cell's color clue", icon: "erase", key: "4" },
  {
    value: "area",
    label: "Area size",
    hint: "Give the number of cells in the region containing a cell, or change or remove it",
    icon: "area",
    key: "9",
  },
  {
    value: "shape",
    label: "Cell shape",
    hint: "Draw the shape of the region containing a cell, or change or remove it",
    icon: "shape",
    key: "H",
  },
];

export const SIDE_TOOLS: readonly ToolInfo<SideTool>[] = [
  {
    value: "edge",
    label: "Border / open",
    hint: "Cycle a side through fixed border, fixed open, and no side clue",
    icon: "side",
    key: "5",
  },
  { value: "same", label: "Same color", hint: "The cells on both sides of this line share a color", icon: "same", key: "6" },
  {
    value: "different",
    label: "Different colors",
    hint: "The cells on both sides of this line have different colors",
    icon: "different",
    key: "7",
  },
  {
    value: "difference",
    label: "Area difference",
    hint: "Give how many cells the regions on either side differ by, or change or remove it",
    icon: "difference",
    key: "0",
  },
  { value: "clear", label: "Clear side", hint: "Remove every clue from a side", icon: "clear-side", key: "8" },
];

/**
 * Without colors to answer, color clues have no meaning; cells can still be cut out. Area sizes and
 * cell shapes describe regions, so they need players to answer with borders.
 */
export function cellToolAvailable(tool: CellTool, mode: AnswerMode): boolean {
  if (tool === "area" || tool === "shape") return asksBorders(mode);
  return tool === "hole" || asksColors(mode);
}

/** Size differences compare regions, so like fixed sides they need players to answer with borders. */
export function sideToolAvailable(tool: SideTool, mode: AnswerMode): boolean {
  if (tool === "edge" || tool === "difference") return asksBorders(mode);
  if (tool === "same" || tool === "different") return asksColors(mode);
  return true;
}

/**
 * While the run rule is on, the two color clues are ink and background, in that order and on keys 1
 * and 2, whichever stored color the puzzle uses as ink.
 */
function cellToolsWithInk(ink: CellColor | null): readonly ToolInfo<CellTool>[] {
  if (ink === null) return CELL_TOOLS;
  const [, , ...rest] = CELL_TOOLS;
  return [
    { value: ink, label: "Ink clue", hint: "Fix a cell as ink", icon: "ink", key: "1" },
    { value: backgroundOf({ ink }), label: "Background clue", hint: "Fix a cell as background", icon: "background", key: "2" },
    ...rest,
  ];
}

export function cellToolsFor(mode: AnswerMode, ink: CellColor | null = null): ToolInfo<CellTool>[] {
  return cellToolsWithInk(ink).filter((tool) => cellToolAvailable(tool.value, mode));
}

export function sideToolsFor(mode: AnswerMode): ToolInfo<SideTool>[] {
  return SIDE_TOOLS.filter((tool) => sideToolAvailable(tool.value, mode));
}

export type ToolChoice = { group: "cell"; tool: ToolInfo<CellTool> } | { group: "side"; tool: ToolInfo<SideTool> };

/** The tool a digit or letter shortcut names, whether or not the current answer mode offers it. */
export function toolForKey(key: string, ink: CellColor | null = null): ToolChoice | null {
  const cell = cellToolsWithInk(ink).find((tool) => tool.key.toLowerCase() === key.toLowerCase());
  if (cell !== undefined) return { group: "cell", tool: cell };
  const side = SIDE_TOOLS.find((tool) => tool.key === key);
  return side === undefined ? null : { group: "side", tool: side };
}
