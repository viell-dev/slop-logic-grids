/** What a click or Space does on a cell while designing. */
export type CellTool = "blue" | "yellow" | "hole" | "erase" | "area" | "shape";
/** What a click or Space does on the side between two cells while designing. */
export type SideTool = "edge" | "same" | "different" | "clear" | "difference";

export type BoardMode = "design" | "play" | "view";
export type CellAction = "primary" | "blue" | "yellow" | "clear" | "hole" | "area" | "shape" | "count" | "chain";
export type EdgeAction = "primary" | "border" | "open" | "same" | "different" | "clear" | "difference";

export type IconName =
  | "blue"
  | "yellow"
  | "cut"
  | "erase"
  | "side"
  | "same"
  | "different"
  | "clear-side"
  | "mode-colors"
  | "mode-borders"
  | "mode-both"
  | "undo"
  | "redo"
  | "open-file"
  | "save-file"
  | "search"
  | "check"
  | "alert"
  | "info"
  | "stop"
  | "reset"
  | "blank"
  | "spark"
  | "keyboard"
  | "shape"
  | "close"
  | "ink"
  | "background"
  | "runs"
  | "area"
  | "difference"
  | "count"
  | "chain";
