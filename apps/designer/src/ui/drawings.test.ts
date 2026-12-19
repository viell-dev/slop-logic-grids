/** Start and End in the designer: what the steps of their one history do to the drawing that shows. */
import { describe, expect, it, vi } from "vitest";
import type { Ink, Mark } from "../document/design";
import { writeDesign } from "../document/writeFile";
import { openFile } from "./files";
import { changeLook } from "./gridEdits";
import { Studio } from "./studio";

vi.mock("./files", async (actual) => ({ ...(await actual<typeof import("./files")>()), openFile: vi.fn() }));
vi.stubGlobal("window", { confirm: () => true });

const PLUM = "#7a3b69", GOLD = "#e0a91f";
const fill = (paint: Ink): Mark => ({ look: { paint } });

/** A design with one fill in Start, the first cell, and one in End, the second. End shows. */
function solved(): Studio {
  const studio = new Studio();
  studio.create({ kind: "square", columns: 3, rows: 3 });
  studio.document.edit((draft) => draft.set("start", "fill|g1/f:0,0", fill(PLUM)), "start");
  studio.setDrawing("end");
  studio.document.edit((draft) => draft.set("end", "fill|g1/f:1,0", fill(GOLD)), "end");
  return studio;
}
const marks = (studio: Studio) => (["start", "end"] as const).map((drawing) => [...studio.document.marks(drawing).keys()].map((key) => key.slice(-3)));

describe("Start and End", () => {
  it("go to the drawing that a step belongs to when it is undone or done again, and say so", () => {
    const studio = solved();
    const { state } = studio;
    studio.undo();
    expect([state.drawing, state.message]).toEqual(["end", "Undone"]);
    studio.undo();
    expect([state.drawing, state.message]).toEqual(["start", "Undone in Start, where you are now"]);
    studio.undo();
    expect([state.drawing, state.message]).toEqual(["start", "Nothing to undo"]);
    studio.redo();
    studio.redo();
    expect([state.drawing, state.message]).toEqual(["end", "Done again in End, where you are now"]);
    expect(marks(studio)).toEqual([["0,0"], ["1,0"]]);
  });

  it("stay where they are when a change to the whole design is undone", () => {
    const studio = solved();
    const { state } = studio;
    studio.editGrid(changeLook({ frame: "heavy" }));
    studio.setTitle("Solved");
    studio.changeEverywhere(PLUM, GOLD);
    studio.settleLook();
    for (const _ of [1, 2, 3]) studio.undo();
    expect([state.drawing, state.message, state.title]).toEqual(["end", "Undone", ""]);
    expect(marks(studio)).toEqual([["0,0"], ["1,0"]]);
    studio.setDrawing("start");
    for (const _ of [1, 2, 3]) studio.redo();
    expect([state.drawing, state.message, state.title]).toEqual(["start", "Done again", "Solved"]);
  });

  it("both give their colours to Picture clues, also in a design that is opened, which shows Start", async () => {
    const studio = solved();
    expect(studio.state.pictureColours.slice(3)).toEqual([PLUM, GOLD]);
    const text = writeDesign(studio.document.toDesign());
    studio.create({ kind: "square", columns: 3, rows: 3 });
    expect([studio.state.drawing, studio.state.pictureColours.length]).toEqual(["start", 3]);
    studio.setDrawing("end");
    vi.mocked(openFile).mockResolvedValue({ name: "solved.json", text });
    await studio.openFile();
    expect([studio.state.message, studio.state.drawing]).toEqual(["Opened solved.json", "start"]);
    expect(studio.state.pictureColours.slice(0, 2)).toEqual([PLUM, GOLD]);
    expect(studio.state.pictureColours).toHaveLength(3);
  });

  it("select in the drawing that shows and nowhere else", () => {
    const studio = solved();
    studio.choose("select");
    studio.takeAll();
    expect(studio.state.message).toBe("1 mark selected");
    studio.deleteSelected();
    expect(marks(studio)).toEqual([["0,0"], []]);
    // What an undo brings back is selected again, until the other drawing shows.
    studio.undo();
    studio.setDrawing("start");
    studio.deleteSelected();
    expect(marks(studio)).toEqual([["0,0"], ["1,0"]]);
    studio.setDrawing("end");
    studio.undo();
    studio.redo();
    studio.setDrawing("start");
    studio.takeAll();
    studio.deleteSelected();
    expect(marks(studio)).toEqual([[], ["1,0"]]);
  });

  it("say why a mark of End is not written that Start has already", () => {
    const studio = solved();
    studio.document.edit((draft) => draft.set("end", "fill|g1/f:0,0", fill(PLUM)), "end");
    expect(studio.state.message).toBe("Start has this already, so End adds nothing");
    studio.document.edit((draft) => {
      draft.set("end", "fill|g1/f:0,0", fill(PLUM));
      draft.set("end", "fill|g1/p:0,0,0-3", fill(PLUM));
    }, "end");
    expect(studio.state.message).toBe("2 marks left out, as Start has the same");
  });
});
