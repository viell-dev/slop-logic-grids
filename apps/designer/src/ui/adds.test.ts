import { describe, expect, it } from "vitest";
import type { Ink, Key, Mark } from "../document/design";
import { DesignDocument } from "../document/document";
import { newDesign } from "../document/newDesign";
import { toolsets } from "../tools/readyMade";
import { EndAdds } from "./adds";
import { nextMark } from "./sample";

const NAVY = "#22335c";
const answer = toolsets([]).flatMap(({ tools }) => tools).find(({ name }) => name === "Answer digit")!;
const digit = (words: string): Mark => nextMark(answer, words);
const text = (words: string, look: object = {}): Mark => ({ look: { ink: "auto", size: 0.6, weight: 400, face: "sans", ...look }, text: words }) as Mark;
const fill = (paint: Ink): Mark => ({ look: { paint } });
const line = (...stops: string[]): Mark => ({ look: { ink: NAVY, width: 0.1, dash: "solid", ends: ["none", "none"] }, runs: [stops.map((stop) => `g1/f:${stop}`)] });

/** What End adds in a design with a clue at the top of each column. */
function added(start: Record<Key, Mark>, end: Record<Key, Mark>) {
  const document = new DesignDocument(newDesign({ kind: "square", columns: 4, rows: 4 }, undefined, { sides: [{ axis: "y", end: "start" }], slots: 1 }));
  // Written as changes of the whole design, so that nothing is left out.
  document.edit((draft) => {
    for (const [key, mark] of Object.entries(start)) draft.set("start", key, mark);
    for (const [key, mark] of Object.entries(end)) draft.set("end", key, mark);
  }, null);
  const { groups, ...rest } = new EndAdds(document).list(toolsets([]));
  return { ...rest, groups, lines: groups.map(({ keys, name, what }) => `${keys.length} ${name}, ${what}`) };
}

describe("What End adds", () => {
  it("is nothing at first", () => {
    expect(added({ "text|g1/f:0,0": text("3") }, {})).toEqual({ words: "0 marks", groups: [], lines: [], again: [], differ: [] });
  });

  it("goes by look and by where the marks lie, the most first, with the names of the ready-made tools", () => {
    const { words, lines, groups } = added({}, {
      "fill|g1/f:0,0": fill(NAVY),
      "text|g1/f:0,1": digit("1"),
      "text|g1/f:1,1": digit("2"),
      "text|g1/f:2,1": digit("3"),
      // The one that landed beside its cell shows as a line of its own.
      "text|g1/e:3,1,W": digit("4"),
      "text|g1.top/f:0;0": digit("5"),
      "line|#1": line("0,2", "1,2"),
      "line|#2": line("0,3", "1,3"),
    });
    expect(words).toBe("8 marks");
    expect(lines).toEqual(["3 Answer digit, text in cells", "2 Navy line, lines", "1 Navy cell, fill in cells", "1 Answer digit, text on sides", "1 Answer digit, text beside the grid"]);
    expect(groups[0]).toMatchObject({ keys: ["text|g1/f:0,1", "text|g1/f:1,1", "text|g1/f:2,1"], text: "1", using: { tool: "text" } });
  });

  it("takes marks of one look together, whatever the order in which it was written down", () => {
    const turned: Mark = { look: { width: 0.1, ink: NAVY, ends: ["none", "none"], dash: "solid" }, runs: [["g1/f:0,3", "g1/f:1,3"]] };
    expect(added({}, { "line|#1": line("0,2", "1,2"), "line|#2": turned }).lines).toEqual(["2 Navy line, lines"]);
  });

  it("counts apart what Start has come to say as well, and names texts over another one", () => {
    const { words, lines, again, differ } = added(
      { "text|g1/f:0,0": text("5"), "text|g1/f:1,0": text("6"), "fill|g1/f:2,0": fill(NAVY), "fill|g1/f:3,0": fill(NAVY) },
      { "text|g1/f:0,0": digit("5"), "text|g1/f:1,0": digit("7"), "fill|g1/f:2,0": fill(NAVY), "fill|g1/f:3,0": fill("#c8452f") },
    );
    expect(again).toEqual(["text|g1/f:0,0", "fill|g1/f:2,0"]);
    expect(differ).toEqual(["text|g1/f:1,0"]);
    expect(words).toBe("2 marks");
    expect(lines).toEqual(["1 Answer digit, text in cells", "1 Red cell, fill in cells"]);
  });

  it("is the same list when it is kept up step by step as when it is made anew", () => {
    const document = new DesignDocument(newDesign({ kind: "square", columns: 4, rows: 4 }, undefined, { sides: [{ axis: "y", end: "start" }], slots: 1 }));
    const kept = new EndAdds(document);
    const list = () => {
      const now = kept.list(toolsets([]));
      expect(now).toEqual(new EndAdds(document).list(toolsets([])));
      // A mark that comes back is the last one of its drawing, and so are the groups of one size in another order.
      return [now.words, ...now.groups.map(({ keys, name }) => `${keys.length} ${name}`).sort(), `${now.again.length} again`, `${now.differ.length} over another`];
    };
    expect(list()).toEqual(["0 marks", "0 again", "0 over another"]);
    const steps: [() => void, string[]][] = [
      [() => document.edit((draft) => ["0,0", "1,0", "2,0"].forEach((cell) => draft.set("end", `text|g1/f:${cell}`, digit("5"))), "end"), ["3 marks", "3 Answer digit", "0 again", "0 over another"]],
      [() => document.edit((draft) => draft.set("end", "fill|g1/f:1,0", fill(NAVY)), "end"), ["4 marks", "1 Navy cell", "3 Answer digit", "0 again", "0 over another"]],
      // Start changes beneath: the same digit, another one, and the same paint.
      [() => document.edit((draft) => draft.set("start", "text|g1/f:0,0", text("5")), "start"), ["3 marks", "1 Navy cell", "2 Answer digit", "1 again", "0 over another"]],
      [() => document.edit((draft) => draft.set("start", "text|g1/f:1,0", text("6")), "start"), ["3 marks", "1 Navy cell", "2 Answer digit", "1 again", "1 over another"]],
      [() => document.edit((draft) => draft.set("start", "fill|g1/f:1,0", fill(NAVY)), "start"), ["2 marks", "2 Answer digit", "2 again", "1 over another"]],
      // A mark of End gets another look, and another one goes.
      [() => document.edit((draft) => draft.set("end", "text|g1/f:2,0", text("5", { ink: NAVY, size: 0.3 })), "end"), ["2 marks", "1 Answer digit", "1 Navy text", "2 again", "1 over another"]],
      [() => document.edit((draft) => draft.set("end", "text|g1/f:1,0", undefined), "end"), ["1 mark", "1 Navy text", "2 again", "0 over another"]],
    ];
    for (const [step, expected] of steps) {
      step();
      expect(list()).toEqual(expected);
    }
    for (const [, expected] of steps.slice(0, -1).reverse()) {
      document.undo();
      expect(list()).toEqual(expected);
    }
    for (const [, expected] of steps.slice(1)) {
      document.redo();
      expect(list()).toEqual(expected);
    }
    // A stroke in the making that is dropped leaves nothing behind.
    const draft = document.begin("end");
    draft.set("end", "fill|g1/f:3,3", fill(NAVY));
    draft.set("end", "text|g1/f:2,0", undefined);
    expect(list()).toEqual(["1 mark", "1 Navy cell", "2 again", "0 over another"]);
    draft.drop();
    expect(list()).toEqual(steps.at(-1)![1]);
  });
});
