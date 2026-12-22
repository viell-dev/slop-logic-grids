import type { DesignDocument } from "../document/document";
import { Game, type Progress } from "../play/game";
import type { Proposal } from "../play/proposal";
import { puzzleKey } from "../play/progress";
import { OFF, type Helpers } from "../play/guides";
import type { Size, View } from "../sheet/view";
import { KeptDesigns } from "./keptDesigns";

/** Only puzzles opened to play go here. Opening a file to solve never writes to the designer's list. */
export const puzzles = new KeptDesigns("logic-grids-puzzles");

const HERE = "logic-grids/playing";
const SETTINGS = "logic-grids/guides";
const keys = new WeakMap<Game, string>();

export function playingHere(id: string | null) {
  try {
    if (id) sessionStorage.setItem(HERE, id);
    else sessionStorage.removeItem(HERE);
  } catch { /* Play can also be opened from the designer. */ }
}

export function wasPlaying(id: string): boolean {
  try { return sessionStorage.getItem(HERE) === id; }
  catch { return false; }
}

export function openGame(design: DesignDocument, proposal: Proposal, side: "designer" | "player") {
  // Keep the existing player saves. Trying even the very same file in Designer gets its own undo, notes and view.
  const id = puzzleKey(design, proposal);
  const key = side === "designer" ? id + "/trial" : id;
  let game: Game | undefined;
  try {
    const saved = localStorage.getItem(key);
    if (saved) game = new Game(design, proposal, JSON.parse(saved) as Progress);
  } catch { /* An unreadable save does not prevent playing. */ }
  game ??= new Game(design, proposal);
  keys.set(game, key);
  try {
    const choices = JSON.parse(localStorage.getItem(SETTINGS) ?? "{}") as Helpers;
    for (const name of Object.keys(OFF) as (keyof Helpers)[]) game.guides.helpers[name] = choices[name] === true;
  } catch { /* The helpers start off. */ }
  const kept = side === "player" && puzzles.keepPuzzle(key, design.toDesign()).then(() => true, () => false);
  return { game, key, kept };
}

export function keepHelpers(choices: Helpers) {
  try { localStorage.setItem(SETTINGS, JSON.stringify(choices)); }
  catch { /* Still usable until the tab is closed. */ }
}

/** Panning and zooming need only a few numbers, even on a sheet with a long undo history. */
export function keptView(game: Game): { view: View; size: Size } | undefined {
  const key = keys.get(game);
  if (!key) return;
  try {
    const saved = localStorage.getItem(key + "/view");
    if (!saved) return;
    const { view, size } = JSON.parse(saved) as { view: View; size: Size };
    if ([view.x, view.y, view.zoom, size.width, size.height].every(Number.isFinite) && view.zoom > 0) return { view, size };
  } catch { /* Start at the designer's view. */ }
}

export function keepView(game: Game, view: View, size: Size) {
  const key = keys.get(game);
  if (!key) return;
  try { localStorage.setItem(key + "/view", JSON.stringify({ view, size })); }
  catch { /* keepGame reports when the browser cannot save progress. */ }
}

export function keepGame(game: Game): boolean {
  const key = keys.get(game);
  if (!key) return false;
  try {
    localStorage.setItem(key, JSON.stringify(game.progress()));
    return true;
  } catch { return false; }
}
