import { describe, expect, it } from "vitest";
import {
  cleanText,
  cornerPoint,
  describePoint,
  estimateWidth,
  freePoint,
  knockoutColor,
  labelBox,
  labelsAt,
  nextLabelId,
  snapPoint,
} from "./canvasLabels";
import { MAX_LABEL_OFFSET, newDesign, parseDesign, serializeDesign } from "./document";

const COLS = 7;
const ROWS = 5;
const PAPER = "#FFFEFA";

describe("snapPoint", () => {
  it("can put a clue in either triangle of a split cell without snapping to its vertex", () => {
    expect(cornerPoint({ x: 1.1, y: 1.92 })).toEqual({ x: 1.25, y: 1.75 });
    expect(cornerPoint({ x: 1.7, y: 1.35 })).toEqual({ x: 1.75, y: 1.25 });
    expect(cornerPoint({ x: -0.1, y: -2.6 })).toEqual({ x: -0.25, y: -2.75 });
  });

  it("snaps to cell centres, edge midpoints and corners", () => {
    expect(snapPoint({ x: 2.4, y: 1.6 })).toEqual({ x: 2.5, y: 1.5 });
    expect(snapPoint({ x: 2.1, y: 1.6 })).toEqual({ x: 2, y: 1.5 });
    expect(snapPoint({ x: 2.6, y: 0.9 })).toEqual({ x: 2.5, y: 1 });
    expect(snapPoint({ x: 3.1, y: 2.9 })).toEqual({ x: 3, y: 3 });
  });

  it("carries on every half cell outside the grid, as deep as clues are stacked on any side", () => {
    expect(snapPoint({ x: -0.6, y: 2.5 })).toEqual({ x: -0.5, y: 2.5 });
    expect(snapPoint({ x: -0.9, y: 2.5 })).toEqual({ x: -1, y: 2.5 });
    expect(snapPoint({ x: -1.45, y: -1.45 })).toEqual({ x: -1.5, y: -1.5 });
    expect(snapPoint({ x: -3.8, y: -6.1 })).toEqual({ x: -4, y: -6 });
    expect(snapPoint({ x: COLS + 4.4, y: ROWS + 7.3 })).toEqual({ x: COLS + 4.5, y: ROWS + 7.5 });
  });

  it("stops only at what a document can store", () => {
    expect(snapPoint({ x: -1e6, y: 1e6 })).toEqual({ x: -MAX_LABEL_OFFSET, y: MAX_LABEL_OFFSET });
    expect(snapPoint({ x: MAX_LABEL_OFFSET - 0.4, y: 0 }).x).toBe(MAX_LABEL_OFFSET - 0.5);
  });

  it("never yields a negative zero", () => {
    const snapped = snapPoint({ x: -0.1, y: -0.2 });
    expect(Object.is(snapped.x, 0)).toBe(true);
    expect(Object.is(snapped.y, 0)).toBe(true);
  });
});

describe("freePoint", () => {
  it("keeps the exact position to a thousandth of a cell, inside the grid or far outside it", () => {
    expect(freePoint({ x: 2.34567, y: 1.80049 })).toEqual({ x: 2.346, y: 1.8 });
    expect(freePoint({ x: -9.00049, y: 99.12345 })).toEqual({ x: -9, y: 99.123 });
    expect(Object.is(freePoint({ x: -0.0001, y: 0 }).x, 0)).toBe(true);
  });

  it("stops only at what a document can store", () => {
    expect(freePoint({ x: -1e6, y: 1e6 })).toEqual({ x: -MAX_LABEL_OFFSET, y: MAX_LABEL_OFFSET });
  });
});

describe("placing far outside the grid", () => {
  it("gives positions a document accepts", () => {
    const label = (id: string, point: { x: number; y: number }) => ({ id, ...point, text: "7", color: "#232b38", size: 0.55 });
    const design = newDesign(COLS, ROWS);
    design.start.labels.push(label("label-1", snapPoint({ x: -1e6, y: 12.3 })), label("label-2", freePoint({ x: 40.25, y: 1e6 })));
    expect(parseDesign(serializeDesign(design)).start.labels).toEqual(design.start.labels);
  });
});

describe("describePoint", () => {
  it("names what a snapped position is attached to", () => {
    expect(describePoint({ x: 2.5, y: 1.5 }, COLS, ROWS)).toBe("Cell 3,2 centre");
    expect(describePoint({ x: 2, y: 1.5 }, COLS, ROWS)).toBe("Edge between cells 2,2 and 3,2");
    expect(describePoint({ x: 2.5, y: 1 }, COLS, ROWS)).toBe("Edge between cells 3,1 and 3,2");
    expect(describePoint({ x: 0, y: 1.5 }, COLS, ROWS)).toBe("Left edge of cell 1,2");
    expect(describePoint({ x: COLS, y: 1.5 }, COLS, ROWS)).toBe("Right edge of cell 7,2");
    expect(describePoint({ x: 2.5, y: ROWS }, COLS, ROWS)).toBe("Bottom edge of cell 3,5");
    expect(describePoint({ x: 3, y: 4 }, COLS, ROWS)).toBe("Corner 3,4");
    expect(describePoint({ x: -0.5, y: 2.5 }, COLS, ROWS)).toBe("Outside the grid at -0.5,2.5");
  });

  it("says when a position is free", () => {
    expect(describePoint({ x: 2.346, y: 1.8 }, COLS, ROWS, true)).toBe("Free position 2.35,1.8");
  });
});

describe("cleanText", () => {
  it("keeps Unicode text exactly as entered", () => {
    const family = "👨‍👩‍👧‍👦";
    const combining = "é ñ";
    for (const text of ["数 7", "Σ←🙂", family, combining, "한글", "½ ≠ ⅓", "🇸🇪", "✔︎", "أهلا"]) {
      expect(cleanText(text)).toBe(text);
    }
    // Composed and decomposed spellings are different strings and both are the author's to choose.
    expect(cleanText("é")).not.toBe(cleanText("é"));
  });

  it("makes one line of pasted text and trims the ends", () => {
    expect(cleanText("  1\r\n2\t3 \n")).toBe("1 2 3");
    expect(cleanText("a b\u0000c")).toBe("a b c");
    expect(cleanText(" \n\t ")).toBe("");
  });

  it("keeps spaces inside the text", () => {
    expect(cleanText("1  2")).toBe("1  2");
  });
});

describe("nextLabelId", () => {
  it("counts on from the highest numbered label and ignores other ids", () => {
    expect(nextLabelId([])).toBe("label-1");
    expect(nextLabelId([{ id: "label-2" }, { id: "label-9" }, { id: "imported" }, { id: "label-03" }])).toBe("label-10");
  });
});

describe("label geometry", () => {
  it("estimates width by what a reader sees as characters", () => {
    expect(estimateWidth("12")).toBeCloseTo(1.2);
    expect(estimateWidth("é")).toBeCloseTo(estimateWidth("e"));
    expect(estimateWidth("👨‍👩‍👧‍👦")).toBe(1);
    expect(estimateWidth("数独")).toBe(2);
    expect(estimateWidth("a b")).toBeCloseTo(1.5);
  });

  it("centres a label's box on its position with a sensible minimum width", () => {
    expect(labelBox({ x: 2, y: 1.5, size: 0.5 }, 2)).toEqual({ x: 1.5, y: 1.2, width: 1, height: 0.6 });
    expect(labelBox({ x: 0, y: 0, size: 1 }, 0).width).toBe(0.5);
  });

  it("finds the labels on a point, topmost first", () => {
    const labels = [
      { id: "a", x: 1.5, y: 1.5 },
      { id: "b", x: 2, y: 1.5 },
      { id: "c", x: 1.5, y: 1.5 },
    ];
    expect(labelsAt(labels, { x: 1.5, y: 1.5 }).map((label) => label.id)).toEqual(["c", "a"]);
    expect(labelsAt(labels, { x: 1, y: 1.5 })).toEqual([]);
  });
});

describe("knockoutColor", () => {
  const box = (x: number, y: number, size = 0.5, widthEm = 0.7) => labelBox({ x, y, size }, widthEm);
  const knockout = (x: number, y: number, fills: Record<string, string> = {}, size?: number, widthEm?: number) =>
    knockoutColor(box(x, y, size, widthEm), { x, y }, fills, COLS, ROWS, PAPER);

  it("follows actual cell outlines through additions, gaps and holes", () => {
    const layout = { gap: 0, added: ["-2,1", "-1,1"], removed: ["1,1", "2,1"] };
    const fills = { "-2,1": "#232b38", "-1,1": "#232b38" };
    const at = (x: number) => knockoutColor(box(x, 1.5), { x, y: 1.5 }, fills, COLS, ROWS, PAPER, layout);
    expect(at(-1)).toBe("#232b38");
    expect(at(2)).toBeNull();
    expect(at(3)).toBe(PAPER);
    layout.gap = 0.2;
    expect(at(-1)).toBe(PAPER);
  });

  it("is not needed for a label that stays inside one cell", () => {
    expect(knockout(2.5, 1.5)).toBeNull();
    expect(knockout(2.5, 1.5, { "2,1": "#cfe2f6" })).toBeNull();
  });

  it("is not needed outside the grid, where no line runs", () => {
    expect(knockout(-0.5, 2.5)).toBeNull();
    expect(knockout(2.5, -1)).toBeNull();
    expect(knockout(COLS + 1, ROWS + 1)).toBeNull();
  });

  it("clears a freestanding border on the sheet and follows the actual surface in a widened gap", () => {
    const borders = { "v,-2,2": { color: "#123456", width: 0.1 } };
    const fills = { "-3,2": "#000000", "-2,2": "#000000" };
    const mark = { x: -2, y: 2.5 };
    const test = (columnGaps: Record<string, number>) =>
      knockoutColor(box(mark.x, mark.y), mark, fills, COLS, ROWS, PAPER,
        { added: [], removed: [], gap: 0, columnGaps }, borders);
    expect(test({})).toBe("#000000");
    expect(test({ "-2": 1 })).toBe(PAPER);
    expect(knockoutColor(box(-2, 1.5), { x: -2, y: 1.5 }, fills, COLS, ROWS, PAPER, undefined, borders)).toBeNull();
  });

  it("clears with paper for a mark on an edge or corner between unfilled cells", () => {
    expect(knockout(3, 1.5)).toBe(PAPER);
    expect(knockout(2.5, 2)).toBe(PAPER);
    expect(knockout(3, 2)).toBe(PAPER);
  });

  it("clears the perimeter line too", () => {
    expect(knockout(0, 1.5)).toBe(PAPER);
    expect(knockout(2.5, ROWS)).toBe(PAPER);
  });

  it("clears with the fill when every cell around the mark shares it", () => {
    const fills = { "2,1": "#cfe2f6", "3,1": "#cfe2f6", "2,2": "#cfe2f6", "3,2": "#fbe3b9" };
    expect(knockout(3, 1.5, fills)).toBe("#cfe2f6");
    expect(knockout(2.5, 2, fills)).toBe("#cfe2f6");
    // Around the corner one cell differs, and on the perimeter one side is bare paper.
    expect(knockout(3, 2, fills)).toBe(PAPER);
    expect(knockout(3.5, 2, fills)).toBe(PAPER);
    expect(knockout(0, 1.5, { "0,1": "#cfe2f6" })).toBe(PAPER);
  });

  it("covers a wide label in a cell that spills over its lines, using that cell's colour", () => {
    expect(knockout(2.5, 1.5, {}, 0.6, 3)).toBe(PAPER);
    expect(knockout(2.5, 1.5, { "2,1": "#fff2a8" }, 0.6, 3)).toBe("#fff2a8");
  });

  it("treats a free label that straddles a line like one placed on it", () => {
    expect(knockout(2.9, 1.5)).toBe(PAPER);
    expect(knockout(2.9, 1.5, { "2,1": "#fff2a8" })).toBe("#fff2a8");
    expect(knockout(2.6, 1.5)).toBeNull();
  });
});
