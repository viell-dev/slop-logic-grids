import { describe, expect, it } from "vitest";
import type { Ink, Mark } from "../document/design";
import { Studio } from "./studio";

const RED = "#c8452f", TEAL = "#2f9c95", PLUM = "#7a3b69", GOLD = "#e0a91f";
/** Those that Picture clues always begins with. */
const FIRST = ["#22335c", RED, TEAL];
const fill = (paint: object | Ink): Mark => ({ look: { paint } }) as Mark;

/** A design of 3 × 3 squares, painted with one step for each of these colours from the upper left corner on. */
function painted(...inks: Ink[]): Studio {
  const studio = new Studio();
  studio.create({ kind: "square", columns: 3, rows: 3 });
  inks.forEach((ink, x) => studio.document.edit((draft) => draft.set("start", `fill|g1/f:${x},0`, fill(ink))));
  return studio;
}
const paints = (studio: Studio) => [...studio.document.marks("start").values()].map(({ look }) => (look as { paint: unknown }).paint);

describe("changing a colour everywhere", () => {
  it("is one step from the first colour to the one at which the hand lets go", () => {
    const studio = painted(PLUM, RED, PLUM);
    for (const ink of ["#111111", RED, "#222222", GOLD] as Ink[]) studio.changeEverywhere(PLUM, ink);
    // It shows already, red was only passed, and leaving now would lose it.
    expect(paints(studio)).toEqual([GOLD, RED, GOLD]);
    expect(studio.unsaved).toBe(true);
    expect(studio.state.message).toBe("Changed in 2 marks");
    studio.settleLook();
    studio.undo();
    expect(paints(studio)).toEqual([PLUM, RED, PLUM]);
    studio.redo();
    expect(paints(studio)).toEqual([GOLD, RED, GOLD]);
  });

  it("gives the new colour the place of the old one in both lists, and undo gives it back", () => {
    const studio = painted(PLUM, "#123456", RED);
    const lists = () => [[...studio.state.colours], [...studio.state.pictureColours]];
    const before = lists();
    expect(before).toEqual([[PLUM, "#123456"], [...FIRST, PLUM, "#123456"]]);
    for (const ink of ["#111111", "#222222", GOLD] as Ink[]) studio.changeEverywhere(PLUM, ink);
    studio.settleLook();
    const after = [[GOLD, "#123456"], [...FIRST, GOLD, "#123456"]];
    expect(lists()).toEqual(after);
    studio.undo();
    expect(lists()).toEqual(before);
    studio.redo();
    expect(lists()).toEqual(after);
    // One that becomes another which is there already leaves the lists as they are.
    studio.changeEverywhere(GOLD, "#123456");
    studio.settleLook();
    expect(paints(studio)).toEqual(["#123456", "#123456", RED]);
    expect(lists()).toEqual(after);
    studio.undo();
    expect(lists()).toEqual(after);
  });

  it("goes along in the settings of the tools, and back with undo unless they have got other colours since", () => {
    const studio = painted(RED);
    const { state } = studio;
    Object.assign(state.fill, { paint: { split: [RED, TEAL] } });
    Object.assign(state.line, { ink: RED });
    Object.assign(state.border, { ink: TEAL });
    studio.changeEverywhere(RED, TEAL);
    studio.settleLook();
    expect([state.fill.paint, state.line.ink, state.border.ink]).toEqual([{ split: [TEAL, TEAL] }, TEAL, TEAL]);
    state.line.width = 0.4;
    studio.undo();
    // Which of the two was red is still known.
    expect([state.fill.paint, state.line.ink, state.border.ink]).toEqual([{ split: [RED, TEAL] }, RED, TEAL]);
    expect(state.line.width).toBe(0.4);
    studio.redo();
    state.line.ink = GOLD;
    studio.undo();
    expect([state.fill.paint, state.line.ink]).toEqual([{ split: [RED, TEAL] }, GOLD]);
  });

  it("leaves a tool without a paint behind its texts after undo, where it had none", () => {
    const studio = painted("#ffffff");
    const { state } = studio;
    Object.assign(state.text, { backing: "disc" });
    studio.changeEverywhere("#ffffff", GOLD);
    studio.settleLook();
    expect(state.text.backingPaint).toBe(GOLD);
    studio.undo();
    expect("backingPaint" in state.text).toBe(false);
    studio.redo();
    expect(state.text.backingPaint).toBe(GOLD);
  });

  it("is kept before anything else is done, and is no step when the colour is the same again", () => {
    const studio = painted(RED);
    studio.changeEverywhere(RED, GOLD);
    studio.setTitle("Picture");
    expect(paints(studio)).toEqual([GOLD]);
    studio.undo();
    expect([studio.document.title, paints(studio)]).toEqual(["", [GOLD]]);
    const { revision } = studio.document;
    studio.changeEverywhere(GOLD, PLUM);
    studio.changeEverywhere(GOLD, GOLD);
    studio.settleLook();
    expect(studio.document.revision).toBe(revision);
  });
});

describe("mixing a colour for what is selected", () => {
  it("adds the colour it ends at to Picture clues, not those on the way", () => {
    const studio = painted(RED, RED);
    studio.choose("select");
    studio.takeAll();
    for (const ink of ["#111111", "#222222", GOLD] as Ink[]) studio.restyle({ paint: ink });
    expect(studio.state.pictureColours).toEqual(FIRST);
    studio.settleLook();
    expect(paints(studio)).toEqual([GOLD, GOLD]);
    expect(studio.state.pictureColours).toEqual([...FIRST, GOLD]);
  });
});
