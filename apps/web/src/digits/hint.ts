import { shallowRef } from "vue";
import { runEngine, type CellDigit, type DigitPuzzle, type HintStepResponse, type HintTechnique, type NoHintReason } from "../engine";
import type { DigitMarks } from "./marks";
import { cloneDigitPuzzle } from "./model";
import { shadingOf } from "./shading";

/**
 * Why hints cannot help with this puzzle, or null when they can. The hint engine only reasons about
 * digits, so it refuses puzzles with run clues rather than suggest a step that ignores them.
 */
export function hintLimit(puzzle: DigitPuzzle): string | null {
  if (shadingOf(puzzle) === null) return null;
  return "Hints are not available on this grid yet. The hint solver only considers digit rules. Check answer still tests every rule, including the run clues.";
}

/** What the hint area shows. A placed step stays until the next edit, so a solving step keeps its reason. */
export type HintState =
  | { phase: "idle" }
  | { phase: "running" }
  | { phase: "placed"; cell: number; digit: number; technique: HintTechnique; message: string }
  | { phase: "none"; reason: NoHintReason; message: string }
  | { phase: "failed"; message: string };

/** The board a hint was asked for. Puzzles and marks are immutable, so identity means unchanged. */
export interface HintBoard {
  puzzle: DigitPuzzle;
  marks: DigitMarks;
}

/** The player's entries for the engine: givens come from the puzzle, and pencil marks are not sent. */
export function hintEntries(marks: DigitMarks): CellDigit[] {
  return [...marks.entries].sort((a, b) => a[0] - b[0]).map(([cell, digit]) => [cell, digit]);
}

/** A short name a Sudoku player recognizes, shown beside the cell and digit. */
export const TECHNIQUE_LABELS: Record<HintTechnique, string> = {
  "naked-single": "Naked single",
  "hidden-single": "Hidden single",
  contradiction: "Proof by contradiction",
};

export const NO_HINT_VIEWS: Record<NoHintReason, { tone: "good" | "warn" | "bad" | "neutral"; title: string }> = {
  complete: { tone: "good", title: "Every cell is filled." },
  conflict: { tone: "bad", title: "Some digits repeat." },
  impossible: { tone: "bad", title: "This grid cannot be finished." },
  stuck: { tone: "neutral", title: "No hint found." },
  limit: { tone: "warn", title: "The hint search reached its limit." },
};

/**
 * Asks the engine for one step at a time. Only one request runs; a press while it runs is ignored,
 * so repeated taps cannot queue extra steps. Any edit, undo, mode change or departure calls
 * `clear`, which aborts the request and bumps a generation counter, and `apply` checks the board
 * once more before placing, so a late reply can never fill a cell on a board it was not asked for.
 */
export function useDigitHint(options: {
  /** The current play board, or null when hints cannot apply (for example in Design). */
  current: () => HintBoard | null;
  /** Places the step as one history entry. Returns false when nothing could be placed. */
  place: (step: HintStepResponse) => boolean;
}) {
  const state = shallowRef<HintState>({ phase: "idle" });
  let controller: AbortController | null = null;
  let generation = 0;

  function clear(): void {
    generation += 1;
    controller?.abort();
    controller = null;
    if (state.value.phase !== "idle") state.value = { phase: "idle" };
  }

  async function request(): Promise<void> {
    if (state.value.phase === "running") return;
    const board = options.current();
    if (board === null || hintLimit(board.puzzle) !== null) return;
    clear();
    const mine = generation;
    const own = new AbortController();
    controller = own;
    state.value = { phase: "running" };
    const fresh = (): boolean => {
      const now = options.current();
      return mine === generation && now !== null && now.puzzle === board.puzzle && now.marks === board.marks;
    };
    try {
      const response = await runEngine(
        { op: "hint", puzzle: cloneDigitPuzzle(board.puzzle), entries: hintEntries(board.marks) },
        own.signal,
      );
      if (!fresh()) {
        // Every edit clears the hint first, so this only guards against a change that did not.
        if (mine === generation) {
          controller = null;
          state.value = { phase: "idle" };
        }
        return;
      }
      controller = null;
      if (response.status === "error") {
        state.value = { phase: "failed", message: response.message };
      } else if (response.status === "no-hint") {
        state.value = { phase: "none", reason: response.reason, message: response.message };
      } else if (options.place(response)) {
        // Placing the digit is an edit, which cleared the state; the step's reason replaces that.
        state.value = {
          phase: "placed",
          cell: response.cell,
          digit: response.digit,
          technique: response.technique,
          message: response.message,
        };
      } else {
        state.value = { phase: "failed", message: "The suggested cell is no longer empty." };
      }
    } catch (error) {
      if (mine !== generation) return;
      controller = null;
      const detail = error instanceof Error ? error.message : String(error);
      state.value = { phase: "failed", message: `The engine could not finish: ${detail}` };
    } finally {
      if (controller === own) controller = null;
    }
  }

  return { state, request, clear };
}
