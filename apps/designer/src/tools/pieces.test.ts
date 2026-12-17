/** Cutting a cell and painting its pieces, on every kind of grid. */
import { describe, expect, it } from "vitest";
import { keyOf, type BorderLook, type FillMark } from "../document/design";
import { DesignDocument } from "../document/document";
import { partName, spokeName, type Point } from "../geometry/names";
import { centreOf, distance, middle, outlineOf, slicesOf, spokeEnd } from "../geometry/shape";
import { samples } from "../testing/kinds";
import { borderTool } from "./border";
import { fillTool } from "./fill";
import { NO_KEYS, type DrawingTool, type Ground, type Keys } from "./tool";

const look: BorderLook = { ink: "#1a2030", width: 0.02, dash: "solid" };
const navy = fillTool({ paint: "#22335c" });
const teal = fillTool({ paint: "#2f9c95" });

describe.each(samples())("Cuts on $name", (sample) => {
  const { field, start } = sample;
  const { lattice } = field;
  const outline = outlineOf(lattice, start);
  const count = slicesOf(lattice, start);
  const centre = centreOf(lattice, start);
  /** From a corner through the centre to what lies across, which is a corner or the middle of a side. */
  const across = count / 2;
  const toward = (p: Point, share: number): Point => [centre[0] + (p[0] - centre[0]) * share, centre[1] + (p[1] - centre[1]) * share];
  /** A point inside the slice between two spokes. */
  const inSlice = (slice: number, share = 0.6) => toward(middle(spokeEnd(outline, slice), spokeEnd(outline, slice + 1)), share);

  function sheet() {
    const document = new DesignDocument(sample.document.toDesign());
    const ground: Ground = { document, drawing: "start", field };
    const drag = (tool: DrawingTool, points: Point[], held: Partial<Keys> = {}) => {
      const draft = document.begin();
      const keys = { ...NO_KEYS, ...held };
      const stroke = tool.start(ground, draft, points[0]!, keys);
      for (const point of points.slice(1)) stroke.move(point, keys.shift);
      draft.commit();
    };
    const cut = (from: number, to: number) => drag(borderTool(look), [spokeEnd(outline, from), centre, spokeEnd(outline, to)], { shift: true });
    const fills = () => Object.fromEntries([...document.marks("start")].filter(([key]) => key.startsWith("fill|")).map(([key, mark]) => [key, (mark as FillMark).look.paint]));
    return { document, ground, drag, cut, fills };
  }
  const part = (first: number, last: number) => keyOf("fill", partName(start, first, last));

  it("draws from a corner through the centre, and the cell is two pieces", () => {
    const { document, drag, cut, fills } = sheet();
    cut(0, across);
    expect([...document.marks("start").keys()].sort()).toEqual([0, across].map((spoke) => keyOf("border", spokeName(start, spoke))).sort());
    drag(navy, [inSlice(0)]);
    expect(fills()).toEqual({ [part(0, across - 1)]: "#22335c" });
    drag(teal, [inSlice(across)]);
    expect(fills()).toEqual({ [part(0, across - 1)]: "#22335c", [part(across, count - 1)]: "#2f9c95" });
    drag(navy, [inSlice(1)]);
    expect(fills()).toEqual({ [part(across, count - 1)]: "#2f9c95" });
  });

  it("takes each piece as soon as a drag enters it, and gives it back", () => {
    const { drag, cut, fills } = sheet();
    cut(0, across);
    const [here, there] = [inSlice(0, 0.2), inSlice(across, 0.2)];
    drag(navy, [here, there]);
    // Two pieces of one paint are one mark.
    expect(fills()).toEqual({ [keyOf("fill", start)]: "#22335c" });
    const again = sheet();
    again.cut(0, across);
    again.drag(navy, [here, there, here]);
    expect(again.fills()).toEqual({ [part(0, across - 1)]: "#22335c" });
  });

  it("cuts from a corner to the centre when the hand runs a little beside the cut", () => {
    // Near a sharp corner the middles of its sides come close to the cut, so the room is counted in sides.
    const side = Math.min(...outline.map((p, i) => distance(p, outline[(i + 1) % outline.length]!)));
    for (let spoke = 0; spoke < count; spoke += 2) {
      const corner = spokeEnd(outline, spoke);
      const [dx, dy] = [centre[0] - corner[0], centre[1] - corner[1]];
      const length = Math.hypot(dx, dy);
      for (const by of [-0.085, 0.085]) {
        const [ox, oy] = [(-dy / length) * by * side, (dx / length) * by * side];
        const { document, drag } = sheet();
        drag(borderTool(look), [[corner[0] + dx * 0.1 + ox, corner[1] + dy * 0.1 + oy], [centre[0] + ox, centre[1] + oy]], { shift: true });
        expect([...document.marks("start").keys()]).toEqual([keyOf("border", spokeName(start, spoke))]);
      }
    }
  });

  it("divides nothing with one spoke alone", () => {
    const { drag, fills } = sheet();
    drag(borderTool(look), [spokeEnd(outline, 0), centre], { shift: true });
    drag(navy, [inSlice(0)]);
    expect(fills()).toEqual({ [keyOf("fill", start)]: "#22335c" });
  });

  it("makes a piece of every stretch between two spokes", () => {
    const { ground, cut } = sheet();
    cut(0, across);
    cut(1, 1 + across);
    const pieces = Array.from({ length: count }, (_, slice) => navy.aim(ground, inSlice(slice), NO_KEYS));
    expect(new Set(pieces).size).toBe(4);
    expect(pieces[0]).toBe(partName(start, 0, 0));
    expect(pieces[1]).toBe(partName(start, 1, across - 1));
  });

  it("keeps a paint when the cuts below it change", () => {
    const { drag, cut, fills } = sheet();
    cut(0, across);
    drag(navy, [inSlice(0)]);
    drag(borderTool(look), [spokeEnd(outline, 0), centre, spokeEnd(outline, across)], { shift: true });
    expect(fills()).toEqual({ [part(0, across - 1)]: "#22335c" });
    drag(navy, [inSlice(across)]);
    expect(fills()).toEqual({ [keyOf("fill", start)]: "#22335c" });
  });

  it("paints the wedge at the nearest side with Shift while the cell is whole", () => {
    const { ground, drag, fills, cut } = sheet();
    for (let side = 0; side < outline.length; side++) {
      expect(navy.aim(ground, inSlice(2 * side), { ...NO_KEYS, shift: true })).toBe(partName(start, 2 * side, 2 * side + 1));
    }
    drag(navy, [inSlice(2)], { shift: true });
    expect(fills()).toEqual({ [part(2, 3)]: "#22335c" });
    cut(0, across);
    expect(navy.aim(ground, inSlice(0), { ...NO_KEYS, shift: true })).toBe(partName(start, 0, across - 1));
  });
});
