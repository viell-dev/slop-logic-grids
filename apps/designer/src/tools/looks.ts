/**
 * The looks of a grid. The barest is dots where things snap, and everything else is a part that switches on its own:
 * lines, heavier every few of them, a frame and paper, and the same parts again for its clue blocks. Three settings of
 * these parts have a name. They are starting points, not modes: changing a part afterwards keeps the rest.
 */
import { BARE, TRAYS } from "../document/clueBlocks";
import type { ClueLook, GridLook, Ink } from "../document/design";
import { same } from "../document/same";

/** The paper of the Paper look. */
export const CREAM: Ink = "#f4efe3";

export interface Preset {
  id: "dots" | "ruled" | "paper";
  name: string;
  title: string;
  look: GridLook;
  clues: ClueLook;
}

export const PRESETS: readonly Preset[] = [
  { id: "dots", name: "Dots", title: "Only the dots", look: { dots: true, lines: "none", frame: "none" }, clues: BARE },
  { id: "ruled", name: "Ruled", title: "Solid lines and a heavy frame", look: { dots: false, lines: "solid", frame: "heavy" }, clues: BARE },
  {
    id: "paper",
    name: "Paper",
    title: "Dotted lines, a heavy frame, cream paper and clue trays",
    look: { dots: false, lines: "dotted", frame: "heavy", paper: CREAM },
    clues: TRAYS,
  },
];

/** A look with a change. A look without paper or heavier lines leaves them out, as a file does. */
export function withLook<Look extends { paper?: Ink; heavyEvery?: number }>(look: Look, change: Partial<Look>): Look {
  const next = { ...look, ...change };
  if (!next.paper) delete next.paper;
  if (!next.heavyEvery) delete next.heavyEvery;
  return next;
}

/** The look a preset gives. How often lines are heavier stays, so that Ruled has them again after another look. */
export const presetLook = (look: GridLook, preset: Preset): GridLook => withLook(preset.look, { heavyEvery: look.heavyEvery });

/**
 * The preset that a look is, with that of its clue blocks when it has any. How often lines are heavier does not count.
 */
export function presetOf(look: GridLook, clues: ClueLook | null): Preset["id"] | null {
  const { heavyEvery: _, ...plain } = look;
  return PRESETS.find((preset) => same(preset.look, plain) && (clues === null || same(preset.clues, clues)))?.id ?? null;
}
