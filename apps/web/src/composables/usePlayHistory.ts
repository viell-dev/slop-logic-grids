import { computed, shallowRef } from "vue";
import type { Attempt } from "../model/answers";

/**
 * What produced a step: a gesture on the board, clearing every mark, or bringing cleared marks back.
 * Only strokes are edits that can finish a puzzle; the others just move between earlier states.
 */
export type PlayStepKind = "stroke" | "reset" | "restore";

export interface PlayStep {
  readonly before: Attempt;
  readonly after: Attempt;
  readonly label: string;
  readonly kind: PlayStepKind;
}

const LIMIT = 200;

/**
 * Undo and redo for a player's marks, one committed gesture at a time. Steps hold immutable attempt
 * snapshots, so undoing restores exactly the marks from before the gesture. The history belongs to
 * one puzzle: clear it whenever the puzzle changes, because cell and side IDs depend on the board.
 */
export function usePlayHistory() {
  const past = shallowRef<PlayStep[]>([]);
  const future = shallowRef<PlayStep[]>([]);

  function record(step: PlayStep): void {
    if (step.before === step.after) return;
    past.value = [...past.value, step].slice(-LIMIT);
    future.value = [];
  }

  /** Takes back the latest step. The caller restores `before`. */
  function undo(): PlayStep | null {
    const step = past.value.at(-1);
    if (step === undefined) return null;
    past.value = past.value.slice(0, -1);
    future.value = [...future.value, step];
    return step;
  }

  /** Repeats the latest undone step. The caller restores `after`. */
  function redo(): PlayStep | null {
    const step = future.value.at(-1);
    if (step === undefined) return null;
    future.value = future.value.slice(0, -1);
    past.value = [...past.value, step];
    return step;
  }

  function clear(): void {
    past.value = [];
    future.value = [];
  }

  return {
    canUndo: computed(() => past.value.length > 0),
    canRedo: computed(() => future.value.length > 0),
    undoLabel: computed(() => past.value.at(-1)?.label ?? null),
    redoLabel: computed(() => future.value.at(-1)?.label ?? null),
    /** The latest step, so a restore can tell whether it would simply undo a reset. */
    last: computed(() => past.value.at(-1) ?? null),
    record,
    undo,
    redo,
    clear,
  };
}
