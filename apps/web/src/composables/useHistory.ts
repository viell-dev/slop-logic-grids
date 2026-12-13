import { computed, shallowRef } from "vue";
import type { Puzzle } from "../engine";
import { puzzleKey } from "../model/puzzle";

interface Entry {
  readonly puzzle: Puzzle;
  readonly label: string;
}

const LIMIT = 200;
const MERGE_WINDOW_MS = 1500;

/**
 * Undo and redo for author edits. Each entry holds an immutable puzzle snapshot and the label of the
 * edit that produced the next state. Consecutive edits with the same merge key, such as typing a
 * title, collapse into one step.
 */
export function useHistory(initial: Puzzle) {
  const present = shallowRef<Puzzle>(initial);
  const past = shallowRef<Entry[]>([]);
  const future = shallowRef<Entry[]>([]);
  let lastMerge: { key: string; at: number } | null = null;

  function record(next: Puzzle, label: string, mergeKey?: string): void {
    const now = Date.now();
    const merging = mergeKey !== undefined && lastMerge?.key === mergeKey && now - lastMerge.at < MERGE_WINDOW_MS;
    if (!merging) past.value = [...past.value, { puzzle: present.value, label }].slice(-LIMIT);
    future.value = [];
    present.value = next;
    lastMerge = mergeKey === undefined ? null : { key: mergeKey, at: now };
  }

  function commit(next: Puzzle, label: string, mergeKey?: string): boolean {
    if (puzzleKey(next) === puzzleKey(present.value)) return false;
    record(next, label, mergeKey);
    return true;
  }

  /** Reopening the same puzzle starts a fresh attempt. Undo must recover the previous one. */
  function replace(next: Puzzle, label: string): void {
    record(next, label);
  }

  function undo(): string | null {
    const entry = past.value.at(-1);
    if (entry === undefined) return null;
    past.value = past.value.slice(0, -1);
    future.value = [...future.value, { puzzle: present.value, label: entry.label }];
    present.value = entry.puzzle;
    lastMerge = null;
    return entry.label;
  }

  function redo(): string | null {
    const entry = future.value.at(-1);
    if (entry === undefined) return null;
    future.value = future.value.slice(0, -1);
    past.value = [...past.value, { puzzle: present.value, label: entry.label }];
    present.value = entry.puzzle;
    lastMerge = null;
    return entry.label;
  }

  return {
    present: computed(() => present.value),
    canUndo: computed(() => past.value.length > 0),
    canRedo: computed(() => future.value.length > 0),
    undoLabel: computed(() => past.value.at(-1)?.label ?? null),
    redoLabel: computed(() => future.value.at(-1)?.label ?? null),
    commit,
    replace,
    undo,
    redo,
  };
}
