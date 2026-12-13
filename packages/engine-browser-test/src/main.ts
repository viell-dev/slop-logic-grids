import stitchApart from "../../../examples/a-stitch-apart.logic-grid.json";
import aroundBend from "../../../examples/around-the-bend.logic-grid.json";
import around from "../../../examples/around-the-gap.logic-grid.json";
import bend from "../../../examples/bend-and-count.logic-grid.json";
import stitch from "../../../examples/cross-stitch.logic-grid.json";
import crossingNine from "../../../examples/crossing-nine.logic-grid.json";
import doubleBend from "../../../examples/double-bend.logic-grid.json";
import fourCorners from "../../../examples/four-corners.logic-grid.json";
import four from "../../../examples/four-from-the-top.logic-grid.json";
import hooks from "../../../examples/four-hooks.logic-grid.json";
import littleKey from "../../../examples/little-key.logic-grid.json";
import morning from "../../../examples/morning-squares.logic-grid.json";
import evenPicture from "../../../examples/even-picture.logic-grid.json";
import primeTime from "../../../examples/prime-time.logic-grid.json";
import crossing from "../../../examples/one-crossing.logic-grid.json";
import onePlace from "../../../examples/one-place.logic-grid.json";
import repeat from "../../../examples/one-repeat.logic-grid.json";
import sharedStep from "../../../examples/shared-step.logic-grid.json";
import otherChoice from "../../../examples/the-other-choice.logic-grid.json";
import shortGroups from "../../../examples/three-and-two.logic-grid.json";
import three from "../../../examples/three-in-one.logic-grid.json";
import corner from "../../../examples/turn-the-corner.logic-grid.json";
import sails from "../../../examples/twin-sails.logic-grid.json";
import elbows from "../../../examples/two-elbows.logic-grid.json";
import zero from "../../../examples/zero-one-two.logic-grid.json";
import expected from "../../../fixtures/expected.json";
import multiple from "../../../fixtures/multiple.json";
import none from "../../../fixtures/none.json";
import unique from "../../../fixtures/unique.json";
import * as engine from "../../../apps/web/src/engine/index.ts";

/** Records every worker the engine starts and whether it was terminated. */
const workers: Array<{ worker: Worker; terminated: boolean }> = [];

class TrackedWorker extends Worker {
  readonly record = { worker: this, terminated: false };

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
 * color, so 31 dominoes would need 31 cells of each color. This gives the partition search
 * enough work to exercise cancellation and the node budget.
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
    "a-stitch-apart.logic-grid.json": engine.decodePuzzle(stitchApart),
    "around-the-bend.logic-grid.json": engine.decodePuzzle(aroundBend),
    "around-the-gap.logic-grid.json": engine.decodePuzzle(around),
    "bend-and-count.logic-grid.json": engine.decodePuzzle(bend),
    "cross-stitch.logic-grid.json": engine.decodePuzzle(stitch),
    "crossing-nine.logic-grid.json": engine.decodeDigitPuzzle(crossingNine),
    "double-bend.logic-grid.json": engine.decodePuzzle(doubleBend),
    "four-corners.logic-grid.json": engine.decodeDigitPuzzle(fourCorners),
    "four-from-the-top.logic-grid.json": engine.decodePuzzle(four),
    "four-hooks.logic-grid.json": engine.decodeDigitPuzzle(hooks),
    "little-key.logic-grid.json": engine.decodePuzzle(littleKey),
    "morning-squares.logic-grid.json": engine.decodeDigitPuzzle(morning),
    "even-picture.logic-grid.json": engine.decodeDigitPuzzle(evenPicture),
    "prime-time.logic-grid.json": engine.decodeDigitPuzzle(primeTime),
    "one-crossing.logic-grid.json": engine.decodePuzzle(crossing),
    "one-place.logic-grid.json": engine.decodeDigitPuzzle(onePlace),
    "one-repeat.logic-grid.json": engine.decodePuzzle(repeat),
    "shared-step.logic-grid.json": engine.decodePuzzle(sharedStep),
    "the-other-choice.logic-grid.json": engine.decodeDigitPuzzle(otherChoice),
    "three-and-two.logic-grid.json": engine.decodeDigitPuzzle(shortGroups),
    "three-in-one.logic-grid.json": engine.decodePuzzle(three),
    "turn-the-corner.logic-grid.json": engine.decodePuzzle(corner),
    "twin-sails.logic-grid.json": engine.decodePuzzle(sails),
    "two-elbows.logic-grid.json": engine.decodePuzzle(elbows),
    "zero-one-two.logic-grid.json": engine.decodePuzzle(zero),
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
