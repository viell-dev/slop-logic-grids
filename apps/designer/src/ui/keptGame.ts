import type { DesignDocument } from "../document/document";
import { Game, type Progress } from "../play/game";
import type { Proposal } from "../play/proposal";
import { puzzleKey } from "../play/progress";
import { OFF, type Helpers } from "../play/guides";
import type { Size, View } from "../sheet/view";
import { KeptDesigns } from "./keptDesigns";
import { cleanTrials, discardTrials } from "./trials";

/** Only puzzles opened to play go here. Opening a file to solve never writes to the designer's list. */
export const puzzles = new KeptDesigns("logic-grids-puzzles");
void cleanTrials(new KeptDesigns());

const HERE = "logic-grids/playing";
const SETTINGS = "logic-grids/guides";
interface Save { key: string; last: string | null; view: string | null }
const saves = new WeakMap<Game, Save>();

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

/** So many milliseconds a tab that was just closed or loaded again can take to let go of its game. */
const PARTING = 500;

/** Hold the right to edit this game until the tab opens a different puzzle or closes. Never queue a stale save. */
export function claimGame(key: string): Promise<(() => void) | null> {
  const signal = AbortSignal.timeout(PARTING);
  return new Promise((resolve, reject) => {
    navigator.locks.request(key, { signal }, () => new Promise<void>((release) => resolve(release)))
      .catch((error: unknown) => (signal.aborted ? resolve(null) : reject(error)));
  });
}

export function tryDesign(design: DesignDocument, proposal: Proposal): Game {
  const key = puzzleKey(design, proposal) + "/trial";
  discardTrials(design.id, key);
  return openGame(design, proposal, key);
}

export function openGame(design: DesignDocument, proposal: Proposal, key: string, writable = true): Game {
  let game: Game | undefined;
  let last: string | null = null;
  try {
    last = localStorage.getItem(key);
    if (last) game = new Game(design, proposal, JSON.parse(last) as Progress);
  } catch { /* An unreadable save does not prevent playing. */ }
  game ??= new Game(design, proposal);
  if (writable) saves.set(game, { key, last, view: null });
  try {
    const choices = JSON.parse(localStorage.getItem(SETTINGS) ?? "{}") as Helpers;
    for (const name of Object.keys(OFF) as (keyof Helpers)[]) game.guides.helpers[name] = choices[name] === true;
  } catch { /* The helpers start off. */ }
  return game;
}

export function keepHelpers(choices: Helpers) {
  try { localStorage.setItem(SETTINGS, JSON.stringify(choices)); }
  catch { /* Still usable until the tab is closed. */ }
}

/** Panning and zooming need only a few numbers, even on a sheet with a long undo history. */
export function keptView(game: Game): { view: View; size: Size } | undefined {
  const save = saves.get(game);
  if (!save) return;
  try {
    save.view = localStorage.getItem(save.key + "/view");
    if (!save.view) return;
    const { view, size } = JSON.parse(save.view) as { view: View; size: Size };
    if ([view.x, view.y, view.zoom, size.width, size.height].every(Number.isFinite) && view.zoom > 0) return { view, size };
  } catch { /* Start at the designer's view. */ }
}

export function keepView(game: Game, view: View, size: Size) {
  const save = saves.get(game);
  if (!save) return;
  try {
    const key = save.key + "/view";
    if (localStorage.getItem(key) !== save.view) return;
    const next = JSON.stringify({ view, size });
    if (next !== save.view) localStorage.setItem(key, next);
    save.view = next;
  } catch { /* keepGame reports when the browser cannot save progress. */ }
}

export function keepGame(game: Game): boolean {
  const save = saves.get(game);
  if (!save) return false;
  try {
    // A trial may have been replaced or deleted in a different Designer tab.
    if (localStorage.getItem(save.key) !== save.last) return false;
    const next = JSON.stringify(game.progress());
    if (next !== save.last) localStorage.setItem(save.key, next);
    save.last = next;
    return true;
  } catch { return false; }
}
