/**
 * What the Grid panel does to the grid that Grid shapes and to its clue blocks. Each is one step to undo, and tells what
 * the status bar says about it.
 */
import { blockId, CLUES, newBlock, sideWords } from "../document/clueBlocks";
import type { ClueBlock, ClueLook, GridEntry, GridLook, Ink } from "../document/design";
import type { DesignDocument, Draft } from "../document/document";
import { besideOf, cornerBeside, cornered, cornerOf, gridsOf, placedBy, UNIT_SIZE, type Beside } from "../document/placing";
import { reshape, slotsInUse, touching } from "../document/reshape";
import { closeGaps } from "../document/stacks";
import type { ClueSide } from "../geometry/clues";
import type { Field } from "../geometry/fields";
import { plural } from "../geometry/kinds";
import { clueLookFor } from "../tools/clues";
import { gapOf, gapSize, withGap } from "../tools/grid";
import { PRESETS, presetLook, withLook, type Preset } from "../tools/looks";

/** What can be measured out about a clue block: its slots per line, how long a slot is, and its space to the grid. */
export type ClueChange = Partial<Pick<ClueBlock, "depth" | "slot" | "gap">>;

export const slotWords = (depth: number): string => (depth ? `${depth} ${plural("slot", depth)}` : "No clues");

const stepped = (value: number, { least, most, step }: { least: number; most: number; step: number }): number =>
  Math.min(most, Math.max(least, Math.round(value / step) / Math.round(1 / step)));

/** One change to a document and a grid of it, with what it says. A change to nothing is no step. */
export type GridEdit = (document: DesignDocument, field: Field) => string;

const change = (document: DesignDocument, entries: readonly (readonly [string, GridEntry | undefined])[]): void =>
  document.edit((draft) => reshape(document, draft, entries), null);

/** Gives the grid a gap of a size before a line, or closes the gap there with 0. */
export const setGap = (axis: string, before: number, size: number): GridEdit => (document, { id, grid, lattice }) => {
  const now = gapOf(grid, axis, before);
  const next = Number.isFinite(size) ? gapSize(size, now) : now;
  if (next !== now) change(document, [[id, withGap(grid, lattice, axis, before, next)]]);
  return next ? `Gap ${next.toFixed(2)} cell` : "No gap";
};

/** Opens a gap of half a cell before a line, unless there is one. */
export const openGap = (axis: string, before: number): GridEdit => (document, field) =>
  (gapOf(field.grid, axis, before) ? "There is a gap there already" : setGap(axis, before, 0.5)(document, field));

/** A grid in another look, and its clue blocks in theirs. */
const gridIn = ({ id, grid }: Field, look: GridLook) => [id, { ...grid, look }] as const;
const blocksIn = ({ blocks }: Field, look: (now: ClueLook) => ClueLook) =>
  blocks.map(({ id, block }) => [id, { ...block!, look: look(block!.look) }] as const);

/** Changes parts of the look of the grid. */
export const changeLook = (part: Partial<GridLook>): GridEdit => (document, field) => {
  change(document, [gridIn(field, withLook(field.grid.look, part))]);
  return "";
};

/** Changes parts of the look of every clue block of the grid. */
export const changeClueLook = (part: Partial<ClueLook>): GridEdit => (document, field) => {
  change(document, blocksIn(field, (look) => withLook(look, part)));
  return "";
};

/** A change to a grid that shows while it is made up, as a colour while it is mixed. It is kept once it is settled. */
export type GridMix = (document: DesignDocument, field: Field, draft: Draft) => void;

/** Gives the grid paper of a colour, or none. */
export const mixPaper = (paper: Ink | undefined): GridMix => (document, field, draft) =>
  reshape(document, draft, [gridIn(field, withLook(field.grid.look, { paper }))]);

/** Gives the clue blocks of the grid paper of a colour, or none. */
export const mixCluePaper = (paper: Ink | undefined): GridMix => (document, field, draft) =>
  reshape(document, draft, blocksIn(field, (look) => withLook(look, { paper })));

/** Sets the parts of the look as a preset has them, and those of the clue blocks. */
export const usePreset = (id: Preset["id"]): GridEdit => (document, field) => {
  const preset = PRESETS.find((one) => one.id === id)!;
  change(document, [gridIn(field, presetLook(field.grid.look, preset)), ...blocksIn(field, () => ({ ...preset.clues }))]);
  return `${preset.name} look`;
};

/** Adds a clue block of one slot on a side of the grid. */
export const addClues = (side: ClueSide): GridEdit => (document, field) => {
  const { kind } = field.grid;
  change(document, [[blockId(document.grids, field.id, kind, side), newBlock(field.id, kind, side, 1, clueLookFor(document.grids, field))]]);
  return `Clues for ${sideWords(kind, side).toLowerCase()}`;
};

/** Sets a clue block. It keeps the slots that are in use. */
export const setClues = (id: string, { depth, slot, gap }: ClueChange): GridEdit => (document, field) => {
  const block = field.blocks.find((one) => one.id === id)?.block;
  if (!block) return "";
  const next = { ...block };
  if (slot !== undefined && Number.isFinite(slot)) next.slot = stepped(slot, CLUES.slot);
  if (gap !== undefined && Number.isFinite(gap)) next.gap = stepped(gap, { least: 0, ...CLUES.gap });
  if (depth !== undefined && Number.isFinite(depth)) {
    const least = Math.max(1, slotsInUse(document, id));
    next.depth = Math.min(CLUES.slots, Math.max(least, Math.round(depth)));
  }
  change(document, [[id, next]]);
  if (depth !== undefined) return next.depth > depth && depth >= 1 ? `Slot ${next.depth} is in use` : slotWords(next.depth);
  return slot === undefined ? `Gap to the grid ${next.gap.toFixed(2)} cell` : `Slots of ${next.slot.toFixed(1)} cells`;
};

/** Lets the clues of a block make room as one is typed and close up as one goes, or keeps every slot where it is. */
export const makeRoom = (id: string, shifts: boolean): GridEdit => (document, field) => {
  const block = field.blocks.find((one) => one.id === id)?.block;
  if (!block) return "";
  change(document, [[id, { ...block, shifts }]]);
  return shifts ? "Clues make room as you type" : "Every slot stays where it is";
};

/** Moves the clues of every line of a block up against the grid. */
export const closeClueGaps = (id: string): GridEdit => (document, field) => {
  const block = field.blocks.find((one) => one.id === id);
  const { revision } = document;
  if (block) document.edit((draft) => closeGaps(document, draft, block), null);
  return document.revision === revision ? "There are no gaps between these clues" : "Gaps closed";
};

/** Takes a clue block away with every mark in it. */
export const removeClues = (id: string): GridEdit => (document, field) => {
  const block = field.blocks.find((one) => one.id === id)?.block;
  if (!block) return "";
  return takeAway(document, sideWords(field.grid.kind, block), [id]);
};

/** Takes some grids and clue blocks away with every mark that touches them. */
function takeAway(document: DesignDocument, name: string, ids: readonly string[]): string {
  const marks = touching(document, ids);
  change(document, ids.map((id) => [id, undefined]));
  return `${name} taken away${marks ? `, with ${marks} ${plural("mark", marks)}. Undo brings ${marks === 1 ? "it" : "them"} back` : ""}`;
}

// ---- Several grids ---------------------------------------------------------------------------------------------------

/** Gives the grid a name. Without one it keeps the one it has. */
export const renameGrid = (name: string): GridEdit => (document, { id, grid }) => {
  if (name.trim()) change(document, [[id, { ...grid, name: name.trim() }]]);
  return "";
};

/** Gives the grid cells of another size. Its upper left corner stays where it is. */
export const sizeCells = (unit: number): GridEdit => (document, field) => {
  if (!Number.isFinite(unit)) return "";
  const next = stepped(unit, UNIT_SIZE);
  if (next !== field.unit) change(document, [[field.id, cornered(field, cornerOf(field), next)]]);
  return `Cells of ${next.toFixed(2)}`;
};

/** Puts the grid elsewhere beside the one it is placed by. */
export const placeGrid = (place: Partial<Beside>): GridEdit => (document, field) => {
  const by = placedBy(document, field);
  if (!by || !Object.values(place).every(Number.isFinite)) return "";
  const next = { ...besideOf(by, cornerOf(field)), ...place };
  change(document, [[field.id, cornered(field, cornerBeside(by, next))]]);
  return besideWords(next, by);
};

/** Where a grid lies beside another, or how far it has moved: `3 to the right and 1.5 down from Main grid`. */
export const besideWords = ({ right, down }: Beside, by?: Field): string => {
  const part = (value: number, more: string, less: string) => (value ? [`${Math.abs(value)} ${value > 0 ? more : less}`] : []);
  const words = [...part(right, "to the right", "to the left"), ...part(down, "down", "up")].join(" and ");
  return by ? (words ? `${words} from ${by.grid.name}` : `On ${by.grid.name}`) : words;
};

/** Takes the grid away with its clue blocks and every mark that touches them. The last one stays. */
export const removeGrid = (): GridEdit => (document, { id, grid, blocks }) =>
  (gridsOf(document).length > 1 ? takeAway(document, grid.name, [id, ...blocks.map((block) => block.id)]) : "");
