/** Designer's Play keeps one trial and its view per design. Player saves never have the /trial suffix. */
import { DesignDocument } from "../document/document";
import { puzzleKey } from "../play/progress";
import { propose } from "../play/proposal";
import type { DesignStore } from "./keptDesigns";

const TRIAL = /^logic-grids\/play\/1\/([\w.-]+)\/-?\d+\.-?\d+\/trial(?:\/view)?$/;
const CLEANED = "logic-grids/trials-cleaned/1";

/** Snapshot the keys before changing any of them or waiting for the designs. */
function trialsByDesign(): Map<string, string[]> {
  const found = new Map<string, string[]>();
  for (const key of Object.keys(localStorage)) {
    const id = TRIAL.exec(key)?.[1];
    if (!id) continue;
    if (!found.has(id)) found.set(id, []);
    found.get(id)!.push(key);
  }
  return found;
}

const belongsTo = (key: string, trial?: string) => trial && (key === trial || key === trial + "/view");

/** Leave the matching trial alone when reopening a design. On deletion keep the contents for Undo in Open. */
export function discardTrials(id: string, keep?: string): () => void {
  const removed = new Map<string, string>();
  try {
    for (const key of trialsByDesign().get(id) ?? []) {
      if (belongsTo(key, keep)) continue;
      if (!keep) {
        const value = localStorage.getItem(key);
        if (value !== null) removed.set(key, value);
      }
      localStorage.removeItem(key);
    }
  } catch { /* The design can still be opened or deleted with storage blocked. */ }
  return () => {
    if (!removed.size || trialsByDesign().has(id)) return;
    for (const [key, value] of removed) localStorage.setItem(key, value);
  };
}

/** Older builds left a trial for every change to Start or the tools, even after deleting the design. */
export async function cleanTrials(store: DesignStore): Promise<void> {
  try {
    if (localStorage.getItem(CLEANED)) return;
    const old = trialsByDesign();
    if (old.size) {
      const kept = new Set((await store.list()).map(({ id }) => id));
      for (const [id, keys] of old) {
        let current: string | undefined;
        if (kept.has(id)) {
          // Leave unreadable designs alone. Their trials can still be removed with them.
          const file = await store.open(id).catch(() => undefined);
          if (!file) continue;
          const design = new DesignDocument(file.design);
          current = puzzleKey(design, propose(design)) + "/trial";
        }
        for (const key of keys) if (!belongsTo(key, current)) localStorage.removeItem(key);
      }
    }
    localStorage.setItem(CLEANED, "yes");
  } catch { /* When either store is unavailable, try next time. */ }
}
