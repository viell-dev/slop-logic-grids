/**
 * The looks of a grid. The barest is dots where things snap, and everything else is a part that switches on its own:
 * lines, heavier every few of them, a frame, paper, and boxes for clues. Three settings of these parts have a name. They
 * are starting points, not modes: changing a part afterwards keeps the rest.
 */
import type { ClueBlock, GridLook, Ink } from "../document/design";

export type Boxes = ClueBlock["look"]["boxes"];

/** The paper of the Paper look. */
export const CREAM: Ink = "#f4efe3";

export interface Preset {
  id: "dots" | "ruled" | "paper";
  name: string;
  title: string;
  look: GridLook;
  boxes: Boxes;
}

export const PRESETS: readonly Preset[] = [
  { id: "dots", name: "Dots", title: "Only the dots", look: { dots: true, lines: "none", frame: "none" }, boxes: "none" },
  { id: "ruled", name: "Ruled", title: "Solid lines and a heavy frame", look: { dots: false, lines: "solid", frame: "heavy" }, boxes: "none" },
  {
    id: "paper",
    name: "Paper",
    title: "Dotted lines, a heavy frame, cream paper and clue trays",
    look: { dots: false, lines: "dotted", frame: "heavy", paper: CREAM },
    boxes: "tray",
  },
];

/** A look with a change. A look without paper or heavier lines leaves them out, as a file does. */
export function withLook(look: GridLook, change: Partial<GridLook>): GridLook {
  const next = { ...look, ...change };
  if (!next.paper) delete next.paper;
  if (!next.heavyEvery) delete next.heavyEvery;
  return next;
}

/** The look a preset gives. How often lines are heavier stays, so that Ruled has them again after another look. */
export const presetLook = (look: GridLook, preset: Preset): GridLook => withLook(preset.look, { heavyEvery: look.heavyEvery });

/**
 * The preset that a look is, with the boxes of its clue blocks when it has any. How often lines are heavier does not
 * count, nor do the boxes of a grid without clue blocks.
 */
export function presetOf(look: GridLook, boxes: Boxes | null): Preset["id"] | null {
  const same = (preset: Preset) =>
    preset.look.dots === look.dots &&
    preset.look.lines === look.lines &&
    preset.look.frame === look.frame &&
    preset.look.paper === look.paper &&
    (boxes === null || preset.boxes === boxes);
  return PRESETS.find(same)?.id ?? null;
}
