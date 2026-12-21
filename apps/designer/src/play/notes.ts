import type { Ink } from "../document/design";
import type { Draft, Notes } from "../document/document";
import type { Cell } from "../geometry/names";

export const WRITING = ["Answer", "Corner", "Centre"] as const;
export type Writing = typeof WRITING[number];
export const MODES = [...WRITING, "Colour"] as const;
export type Mode = typeof MODES[number];
export const COLOURS = [
  ["Yellow", "#f6c445"], ["Green", "#53bd92"], ["Blue", "#5a9cf5"],
  ["Pink", "#ea7da6"], ["Violet", "#9775de"], ["Orange", "#f58437"],
] as const;

export function clearNote(draft: Draft, cell: Cell, mode: Mode) {
  const notes = { ...draft.get("notes", cell) };
  if (mode === "Corner") delete notes.corner;
  if (mode === "Centre") delete notes.centre;
  if (mode === "Colour") delete notes.colour;
  draft.set("notes", cell, Object.keys(notes).length ? notes : undefined);
}

/** Set missing notes first. The same action again clears them across the entire selection. */
export function note(draft: Draft, cells: Cell[], mode: Exclude<Mode, "Answer">, value: string, choices: string[]) {
  const kind = mode === "Corner" ? "corner" : mode === "Centre" ? "centre" : "colour";
  const remove = cells.every((cell) => {
    const notes = draft.get("notes", cell);
    return kind === "colour" ? notes?.colour === value : notes?.[kind]?.includes(value);
  });
  for (const cell of cells) {
    const notes: Notes = { ...draft.get("notes", cell) };
    if (kind === "colour") {
      if (remove) delete notes.colour;
      else notes.colour = value as Ink;
    } else {
      const have = new Set(notes[kind]);
      if (remove) have.delete(value);
      else have.add(value);
      if (have.size) notes[kind] = choices.filter((key) => have.has(key));
      else delete notes[kind];
    }
    draft.set("notes", cell, Object.keys(notes).length ? notes : undefined);
  }
}
