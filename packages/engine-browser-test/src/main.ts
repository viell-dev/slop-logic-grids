import expected from "../../../fixtures/expected.json";
import multiple from "../../../fixtures/multiple.json";
import none from "../../../fixtures/none.json";
import unique from "../../../fixtures/unique.json";
import * as engine from "../../../apps/web/src/engine/index.ts";

/** Records every worker the engine starts and whether it was terminated. */
const workers: Array<{ terminated: boolean }> = [];

class TrackedWorker extends Worker {
  readonly record = { terminated: false };

  constructor(url: string | URL, options?: WorkerOptions) {
    super(url, options);
    workers.push(this.record);
  }

  override terminate(): void {
    this.record.terminated = true;
    super.terminate();
  }
}

globalThis.Worker = TrackedWorker;

/**
 * Dominoes cannot cover a chessboard with two opposite corners removed: both corners have the same
 * color, so 31 dominoes would need 31 cells of each color. A backtracking search does not see
 * that argument and takes a very long time to rule out every arrangement, which gives the
 * cancellation tests a search to interrupt.
 */
const slow: engine.Puzzle = {
  version: 1,
  title: "Mutilated chessboard",
  width: 8,
  height: 8,
  holes: [0, 63],
  colors: [],
  edges: [],
  rules: { alternate: false, regionSize: 2 },
};

const harness = {
  engine,
  workers,
  fixtures: {
    "multiple.json": engine.decodePuzzle(multiple),
    "unique.json": engine.decodePuzzle(unique),
    "none.json": engine.decodePuzzle(none),
  },
  expected: expected as unknown as Record<string, engine.SolveResponse>,
  slow,
};

declare global {
  interface Window {
    harness: typeof harness;
  }
}

window.harness = harness;
document.querySelector("#status")!.textContent = "Ready";
