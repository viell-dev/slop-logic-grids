import type { Engine } from "./load.ts";
import type { Asked, Heard } from "./worker.ts";

/** The same calls, each with a promise. A signal ends a call at once, also in the middle of a proof. */
export type BackgroundEngine = {
  [Name in keyof Engine]: (...args: [...Parameters<Engine[Name]>, signal?: AbortSignal]) => Promise<ReturnType<Engine[Name]>>;
} & {
  /** Ends a call that is running, and frees the memory. The next call starts the engine again. */
  close(): void;
};

/** The engine in a worker, so that the page keeps working. It takes one call after another. */
export function startEngine(): BackgroundEngine {
  let worker: Worker | undefined;
  let fail: ((reason: unknown) => void) | undefined;
  let last: Promise<unknown> = Promise.resolve();

  function close(reason: unknown) {
    worker?.terminate();
    worker = undefined;
    fail?.(reason);
  }

  function ask<Said, SoFar = never>(
    name: keyof Engine,
    args: unknown[],
    signal?: AbortSignal,
    hear?: (soFar: SoFar) => void,
  ): Promise<Said> {
    const abort = () => close(signal?.reason);
    const run = () => new Promise<Said>((resolve, reject) => {
      signal?.throwIfAborted();
      signal?.addEventListener("abort", abort);
      fail = reject;
      worker ??= new Worker(new URL("./worker.ts", import.meta.url), { type: "module" });
      worker.onmessage = ({ data }: MessageEvent<Heard>) => {
        if ("soFar" in data) hear?.(data.soFar as SoFar);
        // The next call gets a new worker, in case this one couldn't load the engine.
        else if ("error" in data) close(data.error);
        else resolve(data.said as Said);
      };
      worker.onerror = ({ message }) => close(new Error(message || "The engine could not be loaded."));
      worker.postMessage({ name, args } satisfies Asked);
    }).finally(() => signal?.removeEventListener("abort", abort));
    const answer = last.then(run);
    last = answer.catch(() => undefined);
    return answer;
  }

  return {
    read: (puzzle, signal) => ask("read", [puzzle], signal),
    say: (puzzle, signal) => ask("say", [puzzle], signal),
    offer: (puzzle, about, limit, signal) => ask("offer", [puzzle, about, limit], signal),
    build: (puzzle, question, signal) => ask("build", [puzzle, question], signal),
    fill: (puzzle, question, signal) => ask("fill", [puzzle, question], signal),
    check: (puzzle, answer, limit, signal) => ask("check", [puzzle, answer, limit], signal),
    prove: (puzzle, limit, signal) => ask("prove", [puzzle, limit], signal),
    possible: (puzzle, limit, hear, signal) => ask("possible", [puzzle, limit], signal, hear),
    clash: (puzzle, limit, signal) => ask("clash", [puzzle, limit], signal),
    compare: (puzzle, question, limit, signal) => ask("compare", [puzzle, question, limit], signal),
    recognise: (puzzle, question, limit, signal) => ask("recognise", [puzzle, question, limit], signal),
    close: () => close(new DOMException("The engine was closed.", "AbortError")),
  };
}
