import { describe, expect, it } from "vitest";
import type { FillMark } from "./design";
import { DesignDocument, type Touched } from "./document";
import { newDesign } from "./newDesign";
import { readDesign } from "./readFile";
import { writeDesign } from "./writeFile";

const navy: FillMark = { look: { paint: "#22335c" } };
const own: FillMark = { look: { paint: "#8a3ffc" } };
const key = (column: number) => `fill|g1/f:${column},0`;

function open() {
  const document = new DesignDocument(newDesign({ kind: "square", columns: 3, rows: 3 }));
  const touched: Touched[][] = [];
  document.onTouched((list) => touched.push([...list]));
  return { document, touched, keys: () => [...document.marks("start").keys()] };
}

describe("a draft", () => {
  it("counts at once, goes back to any length, and puts back what was there", () => {
    const { document, keys } = open();
    document.edit((draft) => draft.set("start", key(0), own));
    const draft = document.begin();
    draft.set("start", key(0), navy);
    const { length } = draft;
    draft.set("start", key(1), navy);
    draft.set("start", key(0), undefined);
    expect(keys()).toEqual([key(1)]);
    draft.rewind(length);
    expect(document.get("start", key(0))).toBe(navy);
    expect(keys()).toEqual([key(0)]);
    draft.drop();
    expect(document.get("start", key(0))).toBe(own);
  });

  it("is one step however much it wrote, and no step when nothing is different", () => {
    const { document, keys } = open();
    const { revision } = document;
    document.edit((draft) => {
      draft.set("start", key(0), navy);
      draft.set("start", key(0), undefined);
    });
    expect(document.canUndo).toBe(false);
    expect(document.revision).toBe(revision);
    document.edit((draft) => [0, 1, 2].forEach((column) => draft.set("start", key(column), navy)));
    expect(keys()).toHaveLength(3);
    expect(document.undo()).toBe("start");
    expect(keys()).toEqual([]);
    expect(document.undo()).toBeNull();
  });

  it("gives way to the next one, and to undo", () => {
    const { document, keys } = open();
    document.edit((draft) => draft.set("start", key(0), navy));
    document.begin().set("start", key(1), navy);
    document.begin().set("start", key(2), navy);
    expect(keys()).toEqual([key(0), key(2)]);
    document.undo();
    expect(keys()).toEqual([]);
  });

  it("puts no mark where a file could not name it, so that every save opens again", () => {
    const { document, keys } = open();
    document.edit((draft) => {
      draft.set("start", key(999_999), navy);
      draft.set("start", key(1_000_001), navy);
      draft.set("start", "fill|g1/f:0,-12345678", navy);
    });
    expect(keys()).toEqual([key(999_999)]);
    const copy = new DesignDocument(readDesign(writeDesign(document.toDesign())));
    expect([...copy.marks("start").keys()]).toEqual([key(999_999)]);
  });
});

describe("the history", () => {
  it("goes back and forward again, and a new step ends what could be done again", () => {
    const { document, keys } = open();
    document.edit((draft) => draft.set("start", key(0), navy));
    document.edit((draft) => draft.set("about", "title", "Tides"));
    document.edit((draft) => draft.set("end", key(1), navy), "end");
    expect(document.undo()).toBe("end");
    document.undo();
    expect(document.title).toBe("");
    document.redo();
    expect(document.title).toBe("Tides");
    expect(document.canRedo).toBe(true);
    document.edit((draft) => draft.set("start", key(0), undefined));
    expect(document.canRedo).toBe(false);
    expect(keys()).toEqual([]);
  });

  it("tells which values are different, one by one while drawing and together when replayed", () => {
    const { document, touched } = open();
    document.edit((draft) => [0, 1].forEach((column) => draft.set("start", key(column), navy)));
    document.undo();
    expect(touched.map((list) => list.map((item) => item.key))).toEqual([[key(0)], [key(1)], [], [key(0), key(1)]]);
  });

  it("works out the places again when a grid is another one", () => {
    const { document } = open();
    const before = document.fields;
    expect(document.fields).toBe(before);
    const grid = document.grids.get("g1")!;
    document.edit((draft) => draft.set("grids", "g1", { ...grid, name: "Other" }));
    expect(document.fields).not.toBe(before);
  });
});

it("remembers the design's own colours in the order of their first use", () => {
  const { document } = open();
  document.edit((draft) => draft.set("start", key(0), { look: { paint: { split: ["#8a3ffc", "#1a2030"] } } }));
  document.edit((draft) => draft.set("start", key(1), { look: { paint: "#00ff0080" } }));
  document.edit((draft) => draft.set("start", key(0), undefined));
  expect(document.colours).toEqual(["#8a3ffc", "#00ff0080"]);
});

it("does not use a number again while the design is open", () => {
  const design = newDesign({ kind: "square", columns: 2, rows: 2 });
  design.end.set("line|#7", { look: { ink: "auto", width: 0.1, dash: "solid", ends: ["none", "none"] }, runs: [] });
  const document = new DesignDocument(design);
  expect([document.nextNumber(), document.nextNumber()]).toEqual([8, 9]);
});
