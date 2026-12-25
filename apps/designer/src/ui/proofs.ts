/**
 * What was proven, by the question that the engine was asked. It outlives the Rules view: a proof goes on while the author
 * looks at the drawing, and what it has shown holds for that puzzle, whatever happens to the drawing in between.
 */
import { computed, onBeforeUnmount, ref, shallowRef } from "vue";
import type { Limit } from "@logic-grids/engine";
import type { Found } from "./verdict";
import { startEngine } from "#engine";

/** Which rules can't hold together is worth waiting for a little, as there is a verdict already. */
const BLAME: Limit = { ms: 20_000 };
/** So many are kept, for when the author takes a change back. */
const MOST = 50;

export type Proofs = ReturnType<typeof useProofs>;

export function useProofs() {
  const all = shallowRef<ReadonlyMap<string, Found>>(new Map());
  /** What is being proven, and for how many seconds. */
  const asked = ref<string | null>(null);
  const seconds = ref(0);
  /** Why the engine didn't answer the last question. */
  const failed = shallowRef<{ question: string; why: string } | null>(null);
  const engine = startEngine?.();
  let running: AbortController | undefined;

  const keep = (question: string, found: Found | null): void => {
    const others = [...all.value].filter(([other]) => other !== question);
    all.value = new Map([...others, ...(found ? [[question, found] as const] : [])].slice(-MOST));
  };

  async function prove(question: string, minutes: number): Promise<void> {
    if (!engine) return;
    stop();
    const { signal } = (running = new AbortController());
    keep(question, null);
    failed.value = null;
    asked.value = question;
    seconds.value = 0;
    const timer = setInterval(() => { seconds.value++; }, 1000);
    try {
      const proof = await engine.prove(question, { ms: minutes * 60_000 }, signal);
      if ("problems" in proof) throw new Error(proof.problems.map(({ text }) => text).join(" "));
      signal.throwIfAborted();
      keep(question, { proof, minutes });
      if (proof.verdict !== "none") return;
      const clash = await engine.clash(question, BLAME, signal);
      signal.throwIfAborted();
      if ("verdict" in clash) keep(question, { proof, minutes, clash });
    } catch (error) {
      if (!signal.aborted) failed.value = { question, why: error instanceof Error ? error.message : String(error) };
    } finally {
      clearInterval(timer);
      // Another proof can have begun since.
      if (running.signal === signal) asked.value = null;
    }
  }

  function stop(): void {
    running?.abort();
    asked.value = null;
  }
  onBeforeUnmount(() => {
    stop();
    engine?.close();
  });

  return { all: computed(() => all.value), asked: computed(() => asked.value), seconds: computed(() => seconds.value), failed: computed(() => failed.value), prove, stop };
}
