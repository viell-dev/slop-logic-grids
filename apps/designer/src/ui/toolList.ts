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

/** The tools on the rail, in order. Those of later slices join here. */
export const TOOLS: readonly ToolEntry[] = [
  {
    id: "text", name: "Text", key: "T", icon: "text",
    hints: [
      { keys: ["Point"], does: "type there" },
      { keys: ["Click"], does: "turn the way" },
      { keys: ["Drag"], does: "pick places" },
      { keys: ["Right drag"], does: "erase" },
      { keys: ["Alt"], does: "free text" },
      { keys: ["Ctrl", "Click"], does: "a second text" },
      { keys: ["Shift"], does: "on spots", held: "held: on a spot of the cell" },
      { keys: ["Esc"], does: "put the caret away" },
    ],
  },
  {
    id: "fill", name: "Fill", key: "F", icon: "fill",
    hints: [
      { keys: ["Drag"], does: "paint cells" },
      { keys: ["Back up"], does: "takes back" },
      { keys: ["Right drag"], does: "erase" },
      { keys: ["Shift"], does: "a piece of a cell", held: "held: the part of a cell at one side" },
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
    id: "hand", name: "Hand", key: "H", icon: "hand",
    hints: [
      { keys: ["Drag"], does: "move the sheet" },
      { keys: ["Wheel"], does: "scroll" },
      { keys: ["Ctrl", "Wheel"], does: "zoom" },
    ],
  },
];
