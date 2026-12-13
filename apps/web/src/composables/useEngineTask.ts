import { onBeforeUnmount, shallowRef } from "vue";
import { runEngine, type Request, type Response } from "../engine";

export type TaskState =
  | { phase: "idle" }
  | { phase: "running"; startedAt: number }
  | { phase: "done"; response: Response; key: string }
  | { phase: "failed"; message: string }
  | { phase: "cancelled" }
  | { phase: "outdated" };

/**
 * Runs one engine request at a time for a single purpose (analysis or checking). Every new run,
 * cancellation, or invalidation aborts the previous request and bumps a generation counter, so a
 * response that arrives late can never replace the state of newer input.
 */
export function useEngineTask() {
  const state = shallowRef<TaskState>({ phase: "idle" });
  let controller: AbortController | null = null;
  let generation = 0;

  function stop(): void {
    generation += 1;
    controller?.abort();
    controller = null;
  }

  async function run(request: Request, key: string): Promise<void> {
    stop();
    const mine = generation;
    const ownController = new AbortController();
    controller = ownController;
    state.value = { phase: "running", startedAt: performance.now() };
    try {
      const response = await runEngine(request, ownController.signal);
      if (mine !== generation) return;
      state.value =
        response.status === "error"
          ? { phase: "failed", message: response.message }
          : { phase: "done", response, key };
    } catch (error) {
      if (mine !== generation) return;
      const detail = error instanceof Error ? error.message : String(error);
      state.value = { phase: "failed", message: `The engine could not finish: ${detail}` };
    } finally {
      if (controller === ownController) controller = null;
    }
  }

  function cancel(): void {
    if (state.value.phase !== "running") return;
    stop();
    state.value = { phase: "cancelled" };
  }

  /** Marks any result as belonging to an older input, and aborts work still in progress. */
  function invalidate(): void {
    const phase = state.value.phase;
    stop();
    if (phase !== "idle" && phase !== "outdated") state.value = { phase: "outdated" };
  }

  function clear(): void {
    stop();
    state.value = { phase: "idle" };
  }

  onBeforeUnmount(stop);

  return { state, run, cancel, invalidate, clear };
}
