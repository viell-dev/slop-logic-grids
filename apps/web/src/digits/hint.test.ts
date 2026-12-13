import { beforeEach, describe, expect, it, vi } from "vitest";
import type { HintRequest, HintResponse, HintStepResponse } from "../engine";
import { runEngine } from "../engine";
import { useDigitHint, hintEntries, type HintBoard } from "./hint";
import { EMPTY_MARKS, withEntry, withNoteToggled, type DigitMarks } from "./marks";
import { blankDigitPuzzle, withGiven } from "./model";

vi.mock("../engine", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../engine")>()),
  runEngine: vi.fn(),
}));

const engine = vi.mocked(runEngine as (request: HintRequest, signal?: AbortSignal) => Promise<HintResponse>);

interface Pending {
  request: HintRequest;
  signal: AbortSignal | undefined;
  resolve: (response: HintResponse) => void;
  reject: (error: unknown) => void;
}

let pending: Pending[] = [];
beforeEach(() => {
  pending = [];
  engine.mockReset();
  engine.mockImplementation(
    (request, signal) =>
      new Promise<HintResponse>((resolve, reject) => {
        pending.push({ request, signal, resolve, reject });
      }),
  );
});

const puzzle = withGiven(blankDigitPuzzle(4), 0, 1);
const step: HintStepResponse = { status: "hint", cell: 3, digit: 4, technique: "naked-single", message: "D1 must be 4." };
const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

function setup(marks: DigitMarks = EMPTY_MARKS) {
  const board: { value: HintBoard | null } = { value: { puzzle, marks } };
  const place = vi.fn((placed: HintStepResponse) => {
    // Placing is an edit, and every edit clears the hint, as the app's marks watcher does.
    hint.clear();
    board.value = { puzzle, marks: withEntry(puzzle, board.value!.marks, placed.cell, placed.digit) };
    return true;
  });
  const hint = useDigitHint({ current: () => board.value, place });
  return { board, place, hint };
}

describe("hint entries", () => {
  it("sends only the player's entries, in cell order, without notes", () => {
    let marks = withEntry(puzzle, EMPTY_MARKS, 9, 2);
    marks = withEntry(puzzle, marks, 2, 3);
    marks = withNoteToggled(puzzle, marks, 5, 4);
    expect(hintEntries(marks)).toEqual([
      [2, 3],
      [9, 2],
    ]);
  });
});

describe("hint requests", () => {
  it("places one step and keeps its reason", async () => {
    const { hint, place } = setup();
    const done = hint.request();
    expect(hint.state.value).toEqual({ phase: "running" });
    expect(pending[0]!.request).toMatchObject({ op: "hint", entries: [] });
    expect(pending[0]!.request.puzzle).not.toBe(puzzle);
    pending[0]!.resolve(step);
    await done;
    expect(place).toHaveBeenCalledOnce();
    expect(hint.state.value).toEqual({ phase: "placed", cell: 3, digit: 4, technique: "naked-single", message: "D1 must be 4." });
  });

  it("ignores presses while a request runs, so only one step is asked for", async () => {
    const { hint, place } = setup();
    const done = hint.request();
    void hint.request();
    void hint.request();
    expect(engine).toHaveBeenCalledOnce();
    pending[0]!.resolve(step);
    await done;
    expect(place).toHaveBeenCalledOnce();
  });

  it("aborts on clear and never places a late reply", async () => {
    const { hint, place } = setup();
    const done = hint.request();
    hint.clear();
    expect(pending[0]!.signal?.aborted).toBe(true);
    expect(hint.state.value).toEqual({ phase: "idle" });
    pending[0]!.resolve(step);
    await done;
    expect(place).not.toHaveBeenCalled();
    expect(hint.state.value).toEqual({ phase: "idle" });
  });

  it("drops a reply for a board that changed, even without a clear", async () => {
    const { hint, place, board } = setup();
    const done = hint.request();
    board.value = { puzzle, marks: withEntry(puzzle, EMPTY_MARKS, 1, 2) };
    pending[0]!.resolve(step);
    await done;
    expect(place).not.toHaveBeenCalled();
    expect(hint.state.value).toEqual({ phase: "idle" });
  });

  it("drops a reply once hints no longer apply, for example in Design", async () => {
    const { hint, place, board } = setup();
    const done = hint.request();
    board.value = null;
    pending[0]!.resolve(step);
    await done;
    expect(place).not.toHaveBeenCalled();
  });

  it("does not ask when hints do not apply", async () => {
    const { hint, board } = setup();
    board.value = null;
    await hint.request();
    expect(engine).not.toHaveBeenCalled();
    expect(hint.state.value).toEqual({ phase: "idle" });
  });

  it("explains a missing hint without placing anything", async () => {
    const { hint, place } = setup();
    const done = hint.request();
    pending[0]!.resolve({ status: "no-hint", reason: "stuck", message: "No supported step." });
    await done;
    expect(place).not.toHaveBeenCalled();
    expect(hint.state.value).toEqual({ phase: "none", reason: "stuck", message: "No supported step." });
  });

  it("reports engine errors and failures, then allows another request", async () => {
    const { hint } = setup();
    let done = hint.request();
    pending[0]!.resolve({ status: "error", message: "Bad request." } as unknown as HintResponse);
    await done;
    expect(hint.state.value).toEqual({ phase: "failed", message: "Bad request." });
    done = hint.request();
    pending[1]!.reject(new Error("worker died"));
    await done;
    expect(hint.state.value).toEqual({ phase: "failed", message: "The engine could not finish: worker died" });
  });

  it("ignores an abort rejection after a clear and starts fresh afterwards", async () => {
    const { hint, place } = setup();
    const first = hint.request();
    hint.clear();
    pending[0]!.reject(new DOMException("aborted", "AbortError"));
    await first;
    expect(hint.state.value).toEqual({ phase: "idle" });
    const second = hint.request();
    expect(engine).toHaveBeenCalledTimes(2);
    pending[1]!.resolve(step);
    await second;
    await settle();
    expect(place).toHaveBeenCalledOnce();
  });

  it("reports a step that could not be placed", async () => {
    const board: { value: HintBoard | null } = { value: { puzzle, marks: EMPTY_MARKS } };
    const hint = useDigitHint({ current: () => board.value, place: () => false });
    const done = hint.request();
    pending[0]!.resolve(step);
    await done;
    expect(hint.state.value.phase).toBe("failed");
  });
});
