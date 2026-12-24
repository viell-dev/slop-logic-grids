/** Making clue blocks: what they are called, the names they get in the design, and what a new one is like. */
import { wayWords, type Whereabouts } from "../geometry/arrows";
import type { ClueSide } from "../geometry/clues";
import { KINDS, lineWords, type KindName } from "../geometry/kinds";
import { scale } from "../geometry/shape";
import type { ClueBlock, ClueLook, GridEntry, GridLook } from "./design";

/** What a clue block can be set to: its slots per line, the length of a slot and the space to the grid, in cells. */
export const CLUES = { slots: 100, slot: { least: 0.5, most: 10, step: 0.1 }, gap: { most: 4, step: 0.05 } } as const;

const capital = (words: string): string => words.charAt(0).toUpperCase() + words.slice(1);

/** Where the lines of one direction end, as seen from the middle of the grid: `top`, `lower right` and so on. */
export function whereabouts(kind: KindName, { axis, end }: ClueSide): Whereabouts {
  const heading = KINDS[kind].lattice("").heading(axis);
  return wayWords(scale(heading, end === "start" ? -1 : 1));
}

/** What a clue block is called: the lines it describes, and at which end of them it stands. `Columns, top`. */
export const sideWords = (kind: KindName, side: ClueSide): string => `${capital(lineWords(kind, side.axis, 2))}, ${whereabouts(kind, side)}`;

/** A name in the design for the clue block on a side of a grid, as `g1.top`, that nothing has yet. */
export function blockId(grids: ReadonlyMap<string, GridEntry>, of: string, kind: KindName, side: ClueSide): string {
  const id = `${of}.${whereabouts(kind, side).replace(" ", "-")}`;
  for (let more = 1; ; more++) {
    const name = more === 1 ? id : `${id}-${more}`;
    if (!grids.has(name)) return name;
  }
}

/** Clues that stand on the sheet, and clues with a tray of paper under each. */
export const BARE: ClueLook = { lines: "none", frame: "none" };
export const TRAYS: ClueLook = { ...BARE, paper: "#e9e3d3" };

/** The look of the first clue block of a grid: on paper its clues stand on trays, and beside bare lines or dots on the sheet. */
export const clueLookBeside = (look: GridLook): ClueLook => (look.paper ? TRAYS : BARE);

/** A new clue block on a side of a grid, with a little space to it. */
export const newBlock = (of: string, kind: KindName, side: ClueSide, depth: number, look: ClueLook): ClueBlock => ({
  kind: "clues", name: sideWords(kind, side), of, axis: side.axis, end: side.end, depth, slot: 1, gap: 0.12, shifts: true, look: { ...look },
});
