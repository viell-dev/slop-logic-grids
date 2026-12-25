/**
 * What was proven, and what all answers have together, by the question that the engine was asked. It outlives the Rules
 * view: the engine goes on while the author looks at the drawing, and what it has shown holds for that puzzle, whatever
 * happens to the drawing in between.
 */
import { computed, onBeforeUnmount, ref, shallowRef } from "vue";
import type { Limit } from "@logic-grids/engine";
import { joined, type Known } from "../meaning/survey";
import type { Found } from "./verdict";
import { startEngine } from "#engine";

/** Which rules can't hold together is worth waiting for a little, as there is a verdict already. */
const BLAME: Limit = { ms: 20_000 };
/** So many are kept, for when the author takes a change back. */
const MOST = 50;
/** So many milliseconds a report of the engine stays, so that the sheet isn't drawn all the time. */
const PAUSE = 250;

/** What is known about all answers. `end` tells why there is no more of it, and is missing as long as the engine works. */
export interface Surveyed { known: Known; minutes: number; end?: "all" | "author" | "time" | "memory" }

/** Adds something at the end, and forgets what was there first. */
function kept<T>(all: ReadonlyMap<string, T>, question: string, one: T | null): ReadonlyMap<string, T> {
  const others = [...all].filter(([other]) => other !== question);
  return new Map([...others, ...(one ? [[question, one] as const] : [])].slice(-MOST));
}

export type Proofs = ReturnType<typeof useProofs>;

export function useProofs() {
  const all = shallowRef<ReadonlyMap<string, Found>>(new Map());
  const surveys = shallowRef<ReadonlyMap<string, Surveyed>>(new Map());
  /** What the engine is working on, and for how many seconds. */
  const asked = ref<string | null>(null);
  const seconds = ref(0);
  /** Why the engine didn't answer the last question. */
  const failed = shallowRef<{ question: string; why: string } | null>(null);
  const engine = startEngine?.();
  let running: AbortController | undefined;

  /** Ends what the engine is doing, and has it do something else. */
  async function run(question: string, work: (signal: AbortSignal) => Promise<void>): Promise<void> {
    stop();
    const { signal } = (running = new AbortController());
    failed.value = null;
    asked.value = question;
    seconds.value = 0;
    const timer = setInterval(() => { seconds.value++; }, 1000);
    try {
      await work(signal);
    } catch (error) {
      if (!signal.aborted) failed.value = { question, why: error instanceof Error ? error.message : String(error) };
    } finally {
      clearInterval(timer);
      // Another proof can have begun since.
      if (running.signal === signal) asked.value = null;
    }
  }

  async function prove(question: string, minutes: number): Promise<void> {
    if (!engine) return;
    const keep = (found: Found | null) => { all.value = kept(all.value, question, found); };
    keep(null);
    await run(question, async (signal) => {
      const proof = await engine.prove(question, { ms: minutes * 60_000 }, signal);
      if ("problems" in proof) throw new Error(proof.problems.map(({ text }) => text).join(" "));
      signal.throwIfAborted();
      keep({ proof, minutes });
      if (proof.verdict !== "none") return;
      const clash = await engine.clash(question, BLAME, signal);
      signal.throwIfAborted();
      if ("verdict" in clash) keep({ proof, minutes, clash });
    });
  }

  /** Finds out what all answers have on each place, and adds that to what is known already. */
  async function survey(question: string, minutes: number): Promise<void> {
    if (!engine) return;
    const before = surveys.value.get(question)?.known ?? {};
    let last: Known = {};
    let next = 0;
    const keep = (known: Known, end?: Surveyed["end"]) => {
      surveys.value = kept(surveys.value, question, { known: joined(before, known), minutes, ...(end && { end }) });
    };
    const hear = (known: Known) => {
      last = known;
      if (performance.now() < next) return;
      keep(known);
      next = performance.now() + PAUSE;
    };
    keep({});
    await run(question, async (signal) => {
      let end: Surveyed["end"] = "author";
      try {
        const told = await engine.possible(question, { ms: minutes * 60_000 }, hear, signal);
        if ("problems" in told) throw new Error(told.problems.map(({ text }) => text).join(" "));
        if (told.verdict === "cannot say") throw new Error(told.text);
        last = told.layers;
        end = told.verdict === "stopped" ? told.why : "all";
      } finally {
        keep(last, end);
      }
    });
  }

  function stop(): void {
    running?.abort();
    asked.value = null;
  }
  onBeforeUnmount(() => {
    stop();
    engine?.close();
  });

  return { all: computed(() => all.value), surveys: computed(() => surveys.value), asked: computed(() => asked.value), seconds: computed(() => seconds.value), failed: computed(() => failed.value), prove, survey, stop };
}
