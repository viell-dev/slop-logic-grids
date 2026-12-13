import { computed, shallowRef } from "vue";

interface Entry<T> {
  readonly value: T;
  readonly label: string;
}

const LIMIT = 200;
const MERGE_WINDOW_MS = 1500;

/**
 * Undo and redo over immutable snapshots. Each entry holds an earlier value and the label of the
 * change that replaced it, so Undo can say what it takes back. Consecutive changes with the same
 * merge key, such as typing a title, collapse into one step.
 */
export function useHistory<T>(initial: T, same: (a: T, b: T) => boolean = Object.is) {
  const present = shallowRef<T>(initial);
  const past = shallowRef<Entry<T>[]>([]);
  const future = shallowRef<Entry<T>[]>([]);
  let lastMerge: { key: string; at: number } | null = null;

  function record(next: T, label: string, mergeKey?: string): void {
    const now = Date.now();
    const merging = mergeKey !== undefined && lastMerge?.key === mergeKey && now - lastMerge.at < MERGE_WINDOW_MS;
    if (!merging) past.value = [...past.value, { value: present.value, label }].slice(-LIMIT);
    future.value = [];
    present.value = next;
    lastMerge = mergeKey === undefined ? null : { key: mergeKey, at: now };
  }

  /** Records a change unless it leaves the value the same. Returns whether it was recorded. */
  function commit(next: T, label: string, mergeKey?: string): boolean {
    if (same(next, present.value)) return false;
    record(next, label, mergeKey);
    return true;
  }

  /** Records a step even when the value is equal, for example reopening the same puzzle afresh. */
  function replace(next: T, label: string): void {
    record(next, label);
  }

  function undo(): string | null {
    const entry = past.value.at(-1);
    if (entry === undefined) return null;
    past.value = past.value.slice(0, -1);
    future.value = [...future.value, { value: present.value, label: entry.label }];
    present.value = entry.value;
    lastMerge = null;
    return entry.label;
  }

  function redo(): string | null {
    const entry = future.value.at(-1);
    if (entry === undefined) return null;
    future.value = future.value.slice(0, -1);
    past.value = [...past.value, { value: present.value, label: entry.label }];
    present.value = entry.value;
    lastMerge = null;
    return entry.label;
  }

  /** Starts over from a value with no steps to undo or redo. */
  function reset(value: T): void {
    past.value = [];
    future.value = [];
    present.value = value;
    lastMerge = null;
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
    reset,
  };
}
