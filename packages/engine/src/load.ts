import type { About, Built, Check, Clash, Comparison, Draft, Fits, Notes, Offers, Path, Possible, Problems, Proof, Question, Recognised, Sentences } from "./said.ts";

export type Limit = {
  /** Milliseconds. */
  ms: number;
  /** Less than a gigabyte, which is all that the engine can ever have. */
  megabytes?: number;
};
/** Puzzles go in as the text of their file. */
export type Engine = {
  /** Tells what is wrong with a file, and what could be a slip. The list of problems is empty if it can be used. */
  read(puzzle: string): Notes;
  /** Says the rules in plain words, also those that are unfinished. */
  say(puzzle: string): Sentences | Problems;
  /**
   * Lists the ready-made rules that can be about something. The rules in the file make no difference. Only an answer to
   * compare them with takes time. When that is up, they come without their `fit`.
   */
  offer(puzzle: string, about: About, limit: Limit): Offers | Problems;
  /** Shows a rule as blocks with gaps, also when it is unfinished. A ready-made one is taken apart. */
  build(puzzle: string, question: { rule: number }): Built | Problems;
  /** Lists what fits at a place of a rule, in place of what stands there. */
  fill(puzzle: string, question: { rule: number; path: Path }): Fits | Problems;
  /** Tells whether an answer is right. It doesn't have to name hidden layers, or what is printed. */
  check(puzzle: string, answer: Draft, limit: Limit): Check | Problems;
  /** Tells how many answers a puzzle has. */
  prove(puzzle: string, limit: Limit): Proof | Problems;
  /**
   * Tells for every place what it holds in some answer. `hear` gets what is known by then, several times a second as long
   * as there is more. That never becomes wrong, also when it is stopped.
   */
  possible(puzzle: string, limit: Limit, hear?: (layers: Possible["layers"]) => void): Possible | Problems;
  /** Names a few rules that can't all hold together, if a puzzle has no answer. */
  clash(puzzle: string, limit: Limit): Clash | Problems;
  /** Tells whether two rules mean the same. What is printed of the solution makes no difference. */
  compare(puzzle: string, question: Question, limit: Limit): Comparison | Problems;
  /** Looks for a ready-made rule that means the same as a rule of the author. The other rules make no difference. */
  recognise(puzzle: string, question: { rule: number }, limit: Limit): Recognised | Problems;
};

type Exports = {
  memory: WebAssembly.Memory;
  room(size: number): number;
  read(at: number, size: number): void;
  say(at: number, size: number): void;
  offer(at: number, size: number, about: number, aboutSize: number): void;
  build(at: number, size: number, question: number, questionSize: number): void;
  fill(at: number, size: number, question: number, questionSize: number): void;
  check(at: number, size: number, answer: number, answerSize: number): void;
  prove(at: number, size: number): void;
  possible(at: number, size: number): void;
  clash(at: number, size: number): void;
  compare(at: number, size: number, question: number, questionSize: number): void;
  recognise(at: number, size: number, question: number, questionSize: number): void;
};

const MEGABYTE = 2 ** 20;
const MEGABYTES = 768;
/** Milliseconds from one report to the next. */
const PAUSE = 100;
/** The calls that can say that they had to stop. */
const VERDICTS = new Set<keyof Engine>(["check", "prove", "possible", "clash", "compare", "recognise"]);

/**
 * The engine in this thread, which stands still until a call is done. A page uses `startEngine`.
 * A mistake in the engine is thrown. It does no harm to the calls after it.
 */
export async function loadEngine(wasm: BufferSource | WebAssembly.Module): Promise<Engine> {
  const module = wasm instanceof WebAssembly.Module ? wasm : await WebAssembly.compile(wasm);

  /** Every call gets an instance of its own, because one that failed can't be used again. */
  function call<Said>(name: keyof Engine, texts: string[], limit: Limit, hear?: (layers: Possible["layers"]) => void): Said {
    const { ms, megabytes = MEGABYTES } = limit;
    const until = performance.now() + ms;
    const outOfMemory = new Error("The engine ran out of memory.");
    let why: "time" | "memory" | undefined;
    let said = "";
    let known: Possible["layers"] = {};
    let next = 0;
    const text = (at: number, size: number) => new TextDecoder().decode(new Uint8Array(engine.memory.buffer, at, size));
    const env = {
      stop() {
        if (performance.now() >= until) why = "time";
        else if (engine.memory.buffer.byteLength > megabytes * MEGABYTE) why = "memory";
        return why ? 1 : 0;
      },
      told(at: number, size: number) { said = text(at, size); },
      listens: () => hear && performance.now() >= next ? 1 : 0,
      so_far(at: number, size: number) {
        known = JSON.parse(text(at, size));
        hear!(known);
        next = performance.now() + PAUSE;
      },
      failed(at: number, size: number) { throw new Error(`The engine has a mistake: ${text(at, size)}`); },
      out_of_memory() { throw outOfMemory; },
    };
    const engine = new WebAssembly.Instance(module, { env }).exports as Exports;
    try {
      const args = texts.flatMap((one) => {
        const bytes = new TextEncoder().encode(one);
        const at = engine.room(bytes.length);
        new Uint8Array(engine.memory.buffer, at, bytes.length).set(bytes);
        return [at, bytes.length];
      });
      (engine[name] as (...args: number[]) => void)(...args);
    } catch (error) {
      if (error !== outOfMemory || !VERDICTS.has(name)) throw error;
      why = "memory";
      said = JSON.stringify({
        verdict: "stopped",
        ...(name === "prove" && { answers: [] }),
        ...(name === "possible" && { layers: known }),
      });
    }
    const result = JSON.parse(said);
    return result.verdict === "stopped" ? { ...result, why } : result;
  }

  return {
    read: (puzzle) => call("read", [puzzle], { ms: Infinity }),
    say: (puzzle) => call("say", [puzzle], { ms: Infinity }),
    offer: (puzzle, about, limit) => call("offer", [puzzle, JSON.stringify(about)], limit),
    build: (puzzle, question) => call("build", [puzzle, JSON.stringify(question)], { ms: Infinity }),
    fill: (puzzle, question) => call("fill", [puzzle, JSON.stringify(question)], { ms: Infinity }),
    check: (puzzle, answer, limit) => call("check", [puzzle, JSON.stringify(answer)], limit),
    prove: (puzzle, limit) => call("prove", [puzzle], limit),
    possible: (puzzle, limit, hear) => call("possible", [puzzle], limit, hear),
    clash: (puzzle, limit) => call("clash", [puzzle], limit),
    compare: (puzzle, question, limit) => call("compare", [puzzle, JSON.stringify(question)], limit),
    recognise: (puzzle, question, limit) => call("recognise", [puzzle, JSON.stringify(question)], limit),
  };
}
