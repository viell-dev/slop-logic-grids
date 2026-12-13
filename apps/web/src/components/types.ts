export type DesignTool = "blue" | "yellow" | "hole" | "erase";

export type BoardMode = "design" | "play" | "view";
export type CellAction = "primary" | "blue" | "yellow" | "clear" | "hole";
export type EdgeAction = "primary" | "border" | "open" | "clear";

export type IconName =
  | "blue"
  | "yellow"
  | "cut"
  | "erase"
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
  | "close";
