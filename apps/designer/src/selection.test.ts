import { describe, expect, it } from "vitest";
import type { Drawing, Layout } from "./document";
import { regionPath } from "./grid";
import { HIT_SLOP, hitsAt, inMarquee, type Mark, markId, removeMarks, selectionTargets } from "./selection";

/** Pixels per cell: a third of a cell is a whole number of pixels, which keeps a notch's corners exact. */
const SCALE = 30;

const layoutOf = (changes: Partial<Layout> = {}): Layout => ({ gap: 0, added: [], removed: [], ...changes });
const drawingOf = (changes: Partial<Drawing> = {}): Drawing => ({
  fills: {},
  borders: {},
  labels: [],
  regions: [],
  diagonals: {},
  ...changes,
});
const INK = "#112233";
/** Two pixels wide at this scale, so it sits on the grid line with no half-pixel nudge. */
const thin = { color: INK, width: 0.05 };

const targetsOf = (
  changes: Partial<Drawing>,
  layout = layoutOf(),
  labels: Parameters<typeof selectionTargets>[3] = [],
) => selectionTargets(drawingOf(changes), { cols: 9, rows: 9, layout }, SCALE, labels);
const ids = (marks: readonly Mark[]): string[] => marks.map(markId);

describe("markId", () => {
  it("joins the kind and the key", () => {
    expect(markId({ kind: "border", key: "h,1,-2" })).toBe("border:h,1,-2");
    expect(markId({ kind: "region", key: "3" })).toBe("region:3");
  });
});

describe("selectionTargets", () => {
  it("ignores marks hidden inside holes while keeping the rim and outside marks selectable", () => {
    const targets = targetsOf(
      { fills: { "1,1": INK, "-1,1": INK }, borders: { "v,1,1": thin, "v,2,1": thin } },
      layoutOf({ removed: ["1,1", "2,1"] }),
    );
    expect(ids(targets)).toEqual(["fill:-1,1", "border:v,1,1"]);
  });

  it("lists the marks from back to front, labels last", () => {
    const targets = targetsOf(
      {
        fills: { "1,1": "#ff0000" },
        borders: { "h,1,1": thin },
        diagonals: { "0,0": { direction: "/", color: INK, width: 0.1 } },
        regions: [{ cells: ["0,0", "1,0"], color: "auto" }],
        lines: [{ x1: 0.5, y1: 0.5, x2: 2.5, y2: 0.5, color: INK, width: 0.2 }],
      },
      layoutOf(),
      [{ id: "label-1", box: { x: 10, y: -20, width: 40, height: 16 } }],
    );
    expect(ids(targets)).toEqual(["fill:1,1", "line:0", "region:0", "diagonal:0,0", "border:h,1,1", "label:label-1"]);
  });

  it("outlines boxes and traces strokes where the artwork draws them", () => {
    const [fill, line, region, diagonal, border, label] = targetsOf(
      {
        fills: { "1,1": "#ff0000" },
        borders: { "h,1,1": { color: INK, width: 0.1 } },
        diagonals: { "0,0": { direction: "/", color: INK, width: 0.1 } },
        regions: [{ cells: ["0,0", "1,0"], color: "auto" }],
        lines: [{ x1: 0.5, y1: 0.5, x2: 2.5, y2: 0.5, color: INK, width: 0.2 }],
      },
      layoutOf(),
      [{ id: "a", box: { x: 10, y: -20, width: 40, height: 16 } }],
    );
    // A fill reaches one pixel past the far lines.
    expect(fill).toMatchObject({ path: "M30 30h31v31h-31Z", width: 0, anchors: [{ x: 45, y: 45 }] });
    expect(line).toMatchObject({ path: "M15.5 15.5L75.5 15.5", width: 6 });
    expect(region).toMatchObject({ path: "M2.5 2.5H58.5V28.5H2.5Z", width: 1 });
    expect(region?.path).toBe(regionPath(["0,0", "1,0"], SCALE, 0, layoutOf()));
    expect(region?.strokes).toEqual([
      [
        { x: 2.5, y: 2.5 },
        { x: 58.5, y: 2.5 },
        { x: 58.5, y: 28.5 },
        { x: 2.5, y: 28.5 },
        { x: 2.5, y: 2.5 },
      ],
    ]);
    expect(diagonal).toMatchObject({ path: "M0.5 30.5L30.5 0.5", width: 3 });
    // Three pixels wide: the half pixel centres an odd width on its grid line.
    expect(border).toMatchObject({ path: "M30.5 30.5L60.5 30.5", width: 3 });
    expect(label).toMatchObject({ path: "M10 -20h40v16h-40Z", width: 0, anchors: [{ x: 30, y: -12 }] });
  });

  it("gives a notched border the artwork's chevron, pointing either way on either kind of edge", () => {
    const [down, up, right, left] = targetsOf({
      borders: {
        "h,0,1": { ...thin, notch: "positive" },
        "h,1,1": { ...thin, notch: "negative" },
        "v,2,1": { ...thin, notch: "positive" },
        "v,3,1": { ...thin, notch: "negative" },
      },
    });
    expect(down?.path).toBe("M0 30L10 30L15 35L20 30L30 30");
    expect(up?.path).toBe("M30 30L40 30L45 25L50 30L60 30");
    expect(right?.path).toBe("M60 30L60 40L65 45L60 50L60 60");
    expect(left?.path).toBe("M90 30L90 40L85 45L90 50L90 60");
    // A marquee still goes by the middle of the edge, not the tip.
    expect(down?.anchors).toEqual([{ x: 15, y: 30 }]);
    expect(right?.anchors).toEqual([{ x: 60, y: 45 }]);
  });

  it("follows the layout's inserted space and gap", () => {
    const layout = layoutOf({ gap: 0.2, columnGaps: { "1": 1 } });
    const [fill, line, region, diagonal, border] = targetsOf(
      {
        fills: { "1,0": "#ff0000" },
        borders: { "v,1,0": thin },
        diagonals: { "1,0": { direction: "\\", color: INK, width: 0.1 } },
        regions: [{ cells: ["0,0", "1,0"], color: INK }],
        lines: [{ x1: 0.5, y1: 0.5, x2: 1.5, y2: 0.5, color: INK, width: 0.1 }],
      },
      layout,
    );
    // Column 1 starts a cell later, and the gap insets every side of the cell.
    expect(fill).toMatchObject({ path: "M63 3h25v25h-25Z", anchors: [{ x: 75, y: 15 }] });
    expect(line?.path).toBe("M15.5 15.5L75.5 15.5");
    expect(diagonal?.path).toBe("M63.5 3.5L87.5 27.5");
    // A border on a widened boundary runs down the middle of the space.
    expect(border).toMatchObject({ path: "M45 0L45 30", anchors: [{ x: 45, y: 15 }] });
    // The outline does not cross inserted space: each side gets its own loop.
    expect(region?.path).toBe(regionPath(["0,0", "1,0"], SCALE, 0.2, layout));
    expect(region?.strokes).toHaveLength(2);
    expect(region?.anchors).toEqual([
      { x: 15, y: 15 },
      { x: 75, y: 15 },
    ]);
  });

  it("places marks above and to the left of the grid", () => {
    const [fill, pushed, border] = targetsOf(
      { fills: { "-2,-1": "#ff0000", "0,-1": "#00ff00" }, borders: { "h,-1,-1": thin } },
      layoutOf({ rowGaps: { "0": 1 } }),
    );
    // Space at boundary 0 pushes the negative rows up by a cell.
    expect(fill).toMatchObject({ path: "M-60 -60h31v31h-31Z", anchors: [{ x: -45, y: -45 }] });
    expect(pushed?.box).toEqual({ x: 0, y: -60, width: 31, height: 31 });
    expect(border).toMatchObject({ path: "M-30 -60L0 -60", anchors: [{ x: -15, y: -60 }] });
  });

  it("skips keys that name no place on the sheet and regions left with no cells", () => {
    const targets = targetsOf({
      fills: { nowhere: "#ff0000", "5000,0": "#ff0000" },
      borders: { "h,01,2": thin, "d,1,2": thin },
      diagonals: { "1": { direction: "/", color: INK, width: 0.1 } },
      regions: [
        { cells: ["5000,0"], color: INK },
        { cells: ["0,0", "5000,0"], color: INK },
      ],
    });
    // The region that stays keeps its index in the drawing's list.
    expect(ids(targets)).toEqual(["region:1"]);
    expect(targets[0]?.anchors).toEqual([{ x: 15, y: 15 }]);
  });
});

describe("hitsAt", () => {
  const stacked = targetsOf(
    {
      fills: { "0,0": "#ff0000" },
      borders: { "v,0,0": thin },
      regions: [{ cells: ["0,0"], color: INK }],
      lines: [{ x1: 0, y1: 0.5, x2: 1, y2: 0.5, color: INK, width: 0.1 }],
    },
    layoutOf(),
    [{ id: "a", box: { x: 0, y: 10, width: 10, height: 10 } }],
  );

  it("puts the label first, then border, region outline, line and fill", () => {
    expect(ids(hitsAt(stacked, { x: 2.5, y: 15 }))).toEqual(["label:a", "border:v,0,0", "region:0", "line:0", "fill:0,0"]);
  });

  it("leaves a region out when the point is inside it rather than on its outline", () => {
    expect(ids(hitsAt(stacked, { x: 12, y: 24 }))).toEqual(["fill:0,0"]);
    expect(hitsAt(stacked, { x: 200, y: 200 })).toEqual([]);
  });

  it("returns plain marks", () => {
    expect(hitsAt(stacked, { x: 12, y: 24 })).toEqual([{ kind: "fill", key: "0,0" }]);
  });

  it("reaches a few pixels past a thin stroke's ink and no further", () => {
    const targets = targetsOf({ borders: { "h,0,0": thin } });
    // The border is two pixels wide, so its ink ends one pixel from the grid line.
    expect(hitsAt(targets, { x: 15, y: -(1 + HIT_SLOP) })).toHaveLength(1);
    expect(hitsAt(targets, { x: 15, y: -(1.1 + HIT_SLOP) })).toHaveLength(0);
    // Past the end of the edge as well.
    expect(hitsAt(targets, { x: 30 + 1 + HIT_SLOP, y: 0 })).toHaveLength(1);
    expect(hitsAt(targets, { x: 30 + 1.1 + HIT_SLOP, y: 0 })).toHaveLength(0);
  });

  it("follows a notch's chevron", () => {
    const targets = targetsOf({ borders: { "h,0,1": { ...thin, notch: "positive" } } });
    expect(hitsAt(targets, { x: 15, y: 35 })).toHaveLength(1);
    expect(hitsAt(targets, { x: 15, y: 40 })).toHaveLength(0);
    // The straight ends still count.
    expect(hitsAt(targets, { x: 3, y: 31 })).toHaveLength(1);
  });

  it("orders a border and a diagonal by which is nearer, and puts the border first when both are under the point", () => {
    const targets = targetsOf({
      borders: { "h,0,0": thin },
      diagonals: { "0,0": { direction: "\\", color: INK, width: 0.1 } },
    });
    expect(ids(hitsAt(targets, { x: 6, y: 3.5 }))).toEqual(["diagonal:0,0", "border:h,0,0"]);
    expect(ids(hitsAt(targets, { x: 6, y: 1.5 }))).toEqual(["border:h,0,0", "diagonal:0,0"]);
    expect(ids(hitsAt(targets, { x: 1, y: 1 }))).toEqual(["border:h,0,0", "diagonal:0,0"]);
    expect(ids(hitsAt(targets, { x: 15, y: 15 }))).toEqual(["diagonal:0,0"]);
  });

  it("puts the later of two overlapping marks of a kind first", () => {
    const targets = targetsOf(
      {
        lines: [
          { x1: 0, y1: 0, x2: 2, y2: 2, color: INK, width: 0.1 },
          { x1: 0, y1: 2, x2: 2, y2: 0, color: INK, width: 0.1 },
        ],
      },
      layoutOf(),
      [
        { id: "under", box: { x: 20, y: 20, width: 20, height: 20 } },
        { id: "over", box: { x: 25, y: 25, width: 20, height: 20 } },
      ],
    );
    expect(ids(hitsAt(targets, { x: 30.5, y: 30.5 }))).toEqual(["label:over", "label:under", "line:1", "line:0"]);
    // A label's box counts to its sides and not past them.
    expect(ids(hitsAt(targets, { x: 45, y: 30 }))).toEqual(["label:over"]);
    expect(ids(hitsAt(targets, { x: 45.5, y: 30 }))).toEqual([]);
  });

  it("hits marks where the layout's spacing puts them", () => {
    const layout = layoutOf({ columnGaps: { "1": 1 } });
    const targets = targetsOf({ fills: { "1,0": "#ff0000" }, borders: { "v,1,0": thin } }, layout);
    expect(ids(hitsAt(targets, { x: 45, y: 15 }))).toEqual(["border:v,1,0"]);
    expect(ids(hitsAt(targets, { x: 75, y: 15 }))).toEqual(["fill:1,0"]);
    expect(hitsAt(targets, { x: 36, y: 15 })).toEqual([]);
  });
});

describe("inMarquee", () => {
  const targets = targetsOf(
    {
      fills: { "1,1": "#ff0000" },
      borders: { "h,1,1": thin, "v,2,1": { ...thin, notch: "positive" } },
      diagonals: { "1,1": { direction: "/", color: INK, width: 0.1 } },
      regions: [{ cells: ["0,2", "1,2"], color: INK }],
      lines: [{ x1: 0.5, y1: 0.5, x2: 2.5, y2: 0.5, color: INK, width: 0.1 }],
    },
    layoutOf(),
    [{ id: "a", box: { x: 0, y: 0, width: 20, height: 10 } }],
  );

  it("takes cells by their centre and borders by the middle of their edge, sides of the box included", () => {
    const picked = ["fill:1,1", "diagonal:1,1", "border:h,1,1", "border:v,2,1"];
    expect(ids(inMarquee(targets, { x: 30, y: 30, width: 30, height: 30 }))).toEqual(picked);
    expect(ids(inMarquee(targets, { x: 60, y: 60, width: -30, height: -30 }))).toEqual(picked);
    expect(ids(inMarquee(targets, { x: 31, y: 31, width: 28, height: 29 }))).toEqual(["fill:1,1", "diagonal:1,1"]);
  });

  it("needs both ends of a line", () => {
    expect(ids(inMarquee(targets, { x: 12, y: 12, width: 40, height: 6 }))).toEqual([]);
    expect(ids(inMarquee(targets, { x: 12, y: 12, width: 64, height: 6 }))).toEqual(["line:0"]);
  });

  it("needs every cell of a region", () => {
    expect(ids(inMarquee(targets, { x: 0, y: 62, width: 30, height: 28 }))).toEqual([]);
    expect(ids(inMarquee(targets, { x: 10, y: 70, width: 40, height: 10 }))).toEqual(["region:0"]);
  });

  it("takes a label by the centre of its box", () => {
    expect(ids(inMarquee(targets, { x: 10, y: 5, width: 2, height: 2 }))).toEqual(["label:a"]);
    expect(ids(inMarquee(targets, { x: 0, y: 0, width: 9, height: 10 }))).toEqual([]);
  });

  it("works in displayed pixels on a spaced sheet with negative cells", () => {
    const spaced = targetsOf({ fills: { "-1,0": "#ff0000", "1,0": "#00ff00" } }, layoutOf({ columnGaps: { "0": 1, "1": 2 } }));
    // Column -1 is drawn from -60 to -30, and column 1 from 90 to 120.
    expect(ids(inMarquee(spaced, { x: -50, y: 0, width: 10, height: 30 }))).toEqual(["fill:-1,0"]);
    expect(ids(inMarquee(spaced, { x: 100, y: 10, width: 10, height: 10 }))).toEqual(["fill:1,0"]);
    expect(ids(inMarquee(spaced, { x: -20, y: 0, width: 110, height: 30 }))).toEqual([]);
  });
});

describe("removeMarks", () => {
  const line = (x: number) => ({ x1: x, y1: 0, x2: x, y2: 1, color: INK, width: 0.1 });
  const label = (id: string) => ({ id, x: 0.5, y: 0.5, text: id, color: "auto", size: 0.5 });
  const full = (): Drawing =>
    drawingOf({
      fills: { "0,0": "#ff0000", "-1,2": "#00ff00" },
      borders: { "h,0,0": thin, "v,0,0": { ...thin, notch: "negative" } },
      diagonals: { "0,0": { direction: "/", color: INK, width: 0.1 }, "1,0": { direction: "\\", color: INK, width: 0.1 } },
      labels: [label("label-1"), label("label-2")],
      regions: ["0,0", "1,0", "2,0", "3,0"].map((cell) => ({ cells: [cell], color: INK })),
      lines: [line(0), line(1), line(2)],
    });

  it("returns the drawing itself when it holds none of the marks", () => {
    const drawing = full();
    expect(removeMarks(drawing, [])).toBe(drawing);
    const absent: Mark[] = [
      { kind: "fill", key: "9,9" },
      { kind: "border", key: "0,0" },
      { kind: "label", key: "0,0" },
      { kind: "line", key: "3" },
      { kind: "line", key: "01" },
      { kind: "region", key: "-0" },
      { kind: "region", key: "1.0" },
    ];
    expect(removeMarks(drawing, absent)).toBe(drawing);
    const bare = drawingOf();
    expect(removeMarks(bare, [{ kind: "line", key: "0" }])).toBe(bare);
  });

  it("takes out one mark of each kind and leaves the input alone", () => {
    const drawing = full();
    const before = structuredClone(drawing);
    const result = removeMarks(drawing, [
      { kind: "fill", key: "0,0" },
      { kind: "border", key: "v,0,0" },
      { kind: "diagonal", key: "1,0" },
      { kind: "label", key: "label-1" },
      { kind: "line", key: "1" },
      { kind: "region", key: "2" },
    ]);
    expect(drawing).toEqual(before);
    expect(result).toEqual({
      ...before,
      fills: { "-1,2": "#00ff00" },
      borders: { "h,0,0": thin },
      diagonals: { "0,0": before.diagonals["0,0"] },
      labels: [label("label-2")],
      lines: [line(0), line(2)],
      regions: [before.regions[0], before.regions[1], before.regions[3]],
    });
  });

  it("keeps the identity of every part that loses nothing", () => {
    const drawing = full();
    const result = removeMarks(drawing, [{ kind: "fill", key: "0,0" }]);
    expect(result).not.toBe(drawing);
    expect(result.borders).toBe(drawing.borders);
    expect(result.diagonals).toBe(drawing.diagonals);
    expect(result.labels).toBe(drawing.labels);
    expect(result.regions).toBe(drawing.regions);
    expect(result.lines).toBe(drawing.lines);
    expect(result.regions[1]).toBe(drawing.regions[1]);
  });

  it("removes several lines and regions by their indexes in the drawing it was given", () => {
    const drawing = full();
    const result = removeMarks(drawing, [
      { kind: "region", key: "2" },
      { kind: "region", key: "0" },
      { kind: "line", key: "1" },
      { kind: "line", key: "0" },
      { kind: "line", key: "0" },
    ]);
    expect(result.regions).toEqual([drawing.regions[1], drawing.regions[3]]);
    expect(result.lines).toEqual([line(2)]);
  });

  it("leaves `lines` out once none stay, and keeps anything else the drawing carries", () => {
    const drawing = { ...full(), note: "kept" };
    const result = removeMarks(drawing, ["0", "1", "2"].map((key): Mark => ({ kind: "line", key })));
    expect("lines" in result).toBe(false);
    expect(result).toEqual({ ...drawing, lines: undefined });
    expect((result as typeof drawing).note).toBe("kept");
  });

  it("removes every mark that selection finds", () => {
    const drawing = full();
    const boxes = drawing.labels.map(({ id }) => ({ id, box: { x: 0, y: 0, width: 10, height: 10 } }));
    const targets = selectionTargets(drawing, { cols: 9, rows: 9, layout: layoutOf() }, SCALE, boxes);
    expect(removeMarks(drawing, targets)).toEqual(drawingOf());
  });
});
