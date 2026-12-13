import { describe, expect, it } from "vitest";
import { emptyAttempt, type Attempt } from "../model/answers";
import { usePlayHistory } from "./usePlayHistory";

const marks = (borders: string[]): Attempt => ({ ...emptyAttempt(), borders: new Set(borders) });

describe("play history", () => {
  it("undoes and redoes one recorded step at a time, newest first", () => {
    const history = usePlayHistory();
    const blank = emptyAttempt();
    const one = marks(["0-1"]);
    const two = marks(["0-1", "1-2"]);
    history.record({ before: blank, after: one, label: "Draw border A1–B1", kind: "stroke" });
    history.record({ before: one, after: two, label: "Draw border B1–C1", kind: "stroke" });
    expect(history.undoLabel.value).toBe("Draw border B1–C1");

    expect(history.undo()?.before).toBe(one);
    expect(history.undo()?.before).toBe(blank);
    expect(history.undo()).toBeNull();
    expect(history.canUndo.value).toBe(false);
    expect(history.redoLabel.value).toBe("Draw border A1–B1");
    expect(history.redo()?.after).toBe(one);
    expect(history.canRedo.value).toBe(true);
  });

  it("drops the redo steps when a new step is recorded, and ignores steps that change nothing", () => {
    const history = usePlayHistory();
    const blank = emptyAttempt();
    const one = marks(["0-1"]);
    history.record({ before: blank, after: one, label: "first", kind: "stroke" });
    history.undo();
    history.record({ before: blank, after: blank, label: "nothing", kind: "stroke" });
    expect(history.canRedo.value).toBe(true);
    history.record({ before: blank, after: marks(["1-2"]), label: "second", kind: "stroke" });
    expect(history.canRedo.value).toBe(false);
    expect(history.last.value?.label).toBe("second");
    history.clear();
    expect(history.canUndo.value).toBe(false);
    expect(history.last.value).toBeNull();
  });
});
