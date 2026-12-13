import type { RunTool } from "../model/runLines";
import type { IconName } from "./types";

export interface RunToolInfo {
  readonly value: RunTool;
  /** The accessible name and visible label. */
  readonly label: string;
  readonly icon: IconName;
  /** What the tool does, shown below the palette while it is chosen. */
  readonly hint: string;
  /** The digit that chooses the tool while playing. */
  readonly key: string;
}

/** The cell tools for playing a puzzle with row and column runs, in palette order. Ink is the default. */
export const RUN_TOOLS: readonly RunToolInfo[] = [
  { value: "ink", label: "Ink", icon: "ink", hint: "Ink: tap or drag across cells to fill them.", key: "1" },
  {
    value: "background",
    label: "Background",
    icon: "background",
    hint: "Background: tap or drag across cells you know hold no ink.",
    key: "2",
  },
  { value: "erase", label: "Erase", icon: "erase", hint: "Erase: tap or drag to leave cells undecided again.", key: "3" },
];

export function runToolInfo(tool: RunTool): RunToolInfo {
  return RUN_TOOLS.find((item) => item.value === tool) ?? RUN_TOOLS[0]!;
}

export function runToolForKey(key: string): RunToolInfo | null {
  return RUN_TOOLS.find((item) => item.key === key) ?? null;
}
