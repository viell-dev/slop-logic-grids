import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import type { Place } from "../geometry/names";
import { keyOf, type AreaLook, type Key, type LineLook, type Mark, type Paint, type TextLook } from "./design";
import { DesignDocument } from "./document";
import { stepped } from "./moving";
import { newDesign } from "./newDesign";
import { placedOf, putDown, restyled, takeAway, type Placed } from "./placed";
import { readDesign } from "./readFile";

const sheet = () => new DesignDocument(newDesign({ kind: "square", columns: 6, rows: 6 }, { dots: false, lines: "solid", frame: "heavy" }, { sides: [], slots: 1 }));
const fill = (paint: Paint): Mark => ({ look: { paint } });
const border = (ink: `#${string}`): Mark => ({ look: { ink, width: 0.1, dash: "solid" } });
const text = (words: string): Mark => ({ look: { ink: "auto", size: 0.6, weight: 400, face: "sans" } as TextLook, text: words });
const symbol = (shape: string): Mark => ({ look: { shape, ink: "auto", size: 0.5 } });
const line = (runs: Place[][], over: Partial<LineLook> = {}): Mark => ({ look: { ink: "#b45309", width: 0.2, dash: "solid", ends: ["none", "none"], ...over }, runs });
const area = (cells: Place[], over: Partial<AreaLook> = {}): Mark => ({ look: { outline: "dashes", ink: "auto", width: 0.05, ...over }, cells });

function write(document: DesignDocument, marks: Record<Key, Mark>): void {
  document.edit((draft) => { for (const [key, mark] of Object.entries(marks)) draft.set("start", key, mark); });
}
/** Takes marks away and puts them down a step further, as one change. */
function move(document: DesignDocument, keys: readonly Key[], from: Place, to: Place): Key[] {
  const marks = stepped(document.fields, placedOf(document, "start", keys), from, to)!;
  let after: Key[] = [];
  document.edit((draft) => {
    takeAway(document, draft, "start", keys);
    after = putDown(document, draft, "start", marks);
  });
  return after;
}
const marksOf = (document: DesignDocument) => Object.fromEntries([...document.marks("start")].sort(([a], [b]) => (a < b ? -1 : 1)));
const textAt = (document: DesignDocument, key: Key) => (document.get("start", key) as { text: string } | undefined)?.text;

describe("marks taken away and put down", () => {
  it("leave the whole example as it was when they go back to where they were", () => {
    const document = new DesignDocument(readDesign(readFileSync(new URL("../../../../docs/plans/example-design.json", import.meta.url), "utf8")));
    for (const drawing of ["start", "end"] as const) {
      const before = [...document.marks(drawing)].sort(([a], [b]) => (a < b ? -1 : 1));
      const keys = before.map(([key]) => key);
      const draft = document.begin(drawing);
      const marks = placedOf(document, drawing, keys);
      takeAway(document, draft, drawing, keys);
      expect(document.marks(drawing).size).toBe(0);
      expect(putDown(document, draft, drawing, marks)).toEqual(keys);
      expect([...document.marks(drawing)].sort(([a], [b]) => (a < b ? -1 : 1))).toEqual(before);
      draft.drop();
    }
  });

  it("take the place of the same sort where they land, and one undo brings everything back", () => {
    const document = sheet();
    write(document, {
      "fill|g1/f:1,1": fill("#ff0000"), "text|g1/f:1,1": text("5"), "symbol|g1/v:1,1": symbol("disc"), "border|g1/e:1,1,W": border("#111111"),
      "fill|g1/f:3,1": fill("#00ff00"), "text|g1/f:3,1": text("7"), "text|g1/f:3,1~1": text("8"), "symbol|g1/v:3,1": symbol("star"), "border|g1/e:3,1,W": border("#222222"),
      "symbol|g1/f:3,1": symbol("ring"),
    });
    const before = marksOf(document);
    const after = move(document, ["fill|g1/f:1,1", "text|g1/f:1,1", "symbol|g1/v:1,1", "border|g1/e:1,1,W"], "g1/f:1,1", "g1/f:3,1");
    expect(after).toEqual(["fill|g1/f:3,1", "text|g1/f:3,1", "symbol|g1/v:3,1~1", "border|g1/e:3,1,W"]);
    expect(marksOf(document)).toEqual({
      "border|g1/e:3,1,W": border("#111111"), "fill|g1/f:3,1": fill("#ff0000"), "symbol|g1/f:3,1": symbol("ring"),
      // A star stays beside a disc on a corner.
      "symbol|g1/v:3,1": symbol("star"), "symbol|g1/v:3,1~1": symbol("disc"), "text|g1/f:3,1": text("5"),
    });
    document.undo();
    expect(marksOf(document)).toEqual(before);
  });

  it("stay side by side when they go together", () => {
    const document = sheet();
    write(document, { "text|g1/f:1,1": text("a"), "text|g1/f:1,1~1": text("b"), "text|g1/f:1,2": text("c") });
    expect(move(document, ["text|g1/f:1,1", "text|g1/f:1,1~1"], "g1/f:1,1", "g1/f:1,2")).toEqual(["text|g1/f:1,2", "text|g1/f:1,2~1"]);
    expect([textAt(document, "text|g1/f:1,2"), textAt(document, "text|g1/f:1,2~1")]).toEqual(["a", "b"]);
    // One of them goes back, beside the other or in its place.
    expect(move(document, ["text|g1/f:1,2~1"], "g1/f:1,2", "g1/f:1,1")).toEqual(["text|g1/f:1,1"]);
  });

  it("keep their numbers as lines and areas, and take stretches and cells from the same sort", () => {
    const document = sheet();
    write(document, {
      "line|#1": line([["g1/f:0,0", "g1/f:1,0", "g1/f:2,0"]]), "line|#2": line([["g1/f:0,1", "g1/f:1,1", "g1/f:2,1", "g1/f:3,1"]], { ink: "#000000" }),
      "line|#3": line([["g1/f:0,1", "g1/f:1,1"]], { ends: ["bulb", "none"] }), "line|#4": line([["g1/f:1,0", "g1/f:2,0"]], { ink: "#00ff00" }),
      "area|#5": area(["g1/f:0,0", "g1/f:1,0"]), "area|#6": area(["g1/f:0,1", "g1/f:1,1", "g1/f:2,1"], { ink: "#ff0000" }), "area|#7": area(["g1/f:0,1"], { outline: "none", wash: "#eeeeee" }),
    });
    expect(move(document, ["line|#1", "line|#4", "area|#5"], "g1/f:0,0", "g1/f:0,1")).toEqual(["line|#1", "line|#4", "area|#5"]);
    expect(marksOf(document)).toEqual({
      "line|#1": line([["g1/f:0,1", "g1/f:1,1", "g1/f:2,1"]]), "line|#2": line([["g1/f:2,1", "g1/f:3,1"]], { ink: "#000000" }),
      "line|#3": line([["g1/f:0,1", "g1/f:1,1"]], { ends: ["bulb", "none"] }), "line|#4": line([["g1/f:1,1", "g1/f:2,1"]], { ink: "#00ff00" }),
      "area|#5": area(["g1/f:0,1", "g1/f:1,1"]), "area|#6": area(["g1/f:2,1"], { ink: "#ff0000" }), "area|#7": area(["g1/f:0,1"], { outline: "none", wash: "#eeeeee" }),
    });
  });

  it("take the whole of a line with ends that one like it lands on", () => {
    const document = sheet();
    const arrow = (row: number, ink: LineLook["ink"]) => line([[0, 1, 2, 3].map((x) => `g1/f:${x},${row}`)], { ink, ends: ["ring", "arrow"] });
    write(document, { "line|#1": arrow(0, "#c8452f"), "line|#2": arrow(1, "#22335c") });
    move(document, ["line|#1"], "g1/f:0,0", "g1/f:0,1");
    expect(marksOf(document)).toEqual({ "line|#1": arrow(1, "#c8452f") });
  });

  it("carry the clues of a cut cell along, and land on the piece or the cell that is there", () => {
    const cut = { "border|g1/r:1,1,0": border("#111111"), "border|g1/r:1,1,4": border("#111111") };
    const document = sheet();
    write(document, { ...cut, "text|g1/p:1,1,0-3": text("3"), "text|g1/p:1,1,4-7": text("4") });
    const keys = [...document.marks("start").keys()];
    expect(move(document, keys, "g1/f:1,1", "g1/f:3,1").map((key) => key.replace("3,1", "1,1"))).toEqual(keys);
    // Without the cut, a clue lands on the cell, and the cut alone leaves them on the whole cell.
    expect(move(document, ["text|g1/p:3,1,0-3"], "g1/f:3,1", "g1/f:4,1")).toEqual(["text|g1/f:4,1"]);
    move(document, ["border|g1/r:3,1,0", "border|g1/r:3,1,4"], "g1/f:3,1", "g1/f:5,1");
    expect(textAt(document, "text|g1/f:3,1")).toBe("4");
    // On another cut, on the piece that holds the first slice of its own.
    write(document, { "border|g1/r:2,2,2": border("#111111"), "border|g1/r:2,2,6": border("#111111") });
    write(document, { "text|g1/p:1,2,0-3": text("5") });
    expect(move(document, ["text|g1/p:1,2,0-3"], "g1/f:1,2", "g1/f:2,2")).toEqual(["text|g1/p:2,2,6-1"]);
  });
});

describe("marks in another look", () => {
  const restyle = (document: DesignDocument, marks: readonly Placed[]): Key[] => {
    let keys: Key[] = [];
    document.edit((draft) => { keys = restyled(document, draft, "start", marks); });
    return keys;
  };

  it("become one where two parts of a cell or two halves of a side look the same", () => {
    const document = sheet();
    write(document, {
      "fill|g1/p:1,1,0-3": fill("#ff0000"), "fill|g1/p:1,1,4-7": fill("#00ff00"),
      "border|g1/h:2,2,W,0": border("#111111"), "border|g1/h:2,2,W,1": border("#222222"), "text|g1/f:1,1": text("5"),
    });
    const keys = restyle(document, [
      { key: "fill|g1/p:1,1,4-7", mark: fill("#ff0000") }, { key: "border|g1/h:2,2,W,0", mark: border("#222222") }, { key: "text|g1/f:1,1", mark: text("6") },
    ]);
    expect(keys).toEqual(["fill|g1/f:1,1", "border|g1/e:2,2,W", "text|g1/f:1,1"]);
    expect([...document.marks("start").keys()].sort()).toEqual([...keys].sort());
    document.undo();
    expect(document.marks("start").size).toBe(5);
  });

  it("stay where they are in every other way", () => {
    const document = sheet();
    const keys = [keyOf("line", "#1"), keyOf("area", "#2"), keyOf("symbol", "g1/v:1,1")];
    write(document, { [keys[0]!]: line([["g1/f:0,0", "g1/f:1,0"]]), [keys[1]!]: area(["g1/f:0,0"]), [keys[2]!]: symbol("disc") });
    const marks = placedOf(document, "start", keys).map(({ key, mark }) => ({ key, mark: { ...mark, look: { ...mark.look, ink: "#ff0000" } } as Mark }));
    expect(restyle(document, marks)).toEqual(keys);
    for (const { key, mark } of marks) expect(document.get("start", key)).toEqual(mark);
  });
});
