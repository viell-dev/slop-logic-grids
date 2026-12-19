import type { Design, Key, Mark } from "../src/document/design";
import { DesignDocument } from "../src/document/document";
import { newDesign } from "../src/document/newDesign";
import { sidesOf } from "../src/geometry/shape";

const PAINTS = ["#1a2030", "#6b7280", "#cdc7ba", "#c8452f", "#2f9c95", "#2f6fbf", "#22335c", "#ffffff"] as const;

/**
 * A grid with something everywhere: each cell has a fill, a number in Auto ink and borders on two sides, a third of them
 * in Auto ink, and fifty areas of five cells lie across it. The same size always gives the same design.
 */
export function denseDesign(side: number): Design {
  const design = newDesign({ kind: "square", columns: side, rows: side }, { dots: true, lines: "dotted", heavyEvery: 5, frame: "heavy", paper: "#f4efe3" });
  const { lattice } = new DesignDocument(design).fields.list[0]!;
  const put = (key: Key, mark: Mark) => design.start.set(key, mark);
  for (let row = 0; row < side; row++) {
    for (let column = 0; column < side; column++) {
      const cell = lattice.cell(row, column);
      const n = row * 7 + column * 3;
      put(`fill|${cell}`, { look: { paint: PAINTS[n % PAINTS.length]! } });
      put(`text|${cell}`, { look: { ink: "auto", size: 0.5, weight: 400, face: "sans" }, text: String(n % 100) });
      const border: Mark = { look: { ink: n % 3 ? "#1a2030" : "auto", width: n % 2 ? 0.08 : 0.04, dash: n % 5 ? "solid" : "dashed" } };
      const sides = sidesOf(lattice, cell);
      for (const side of [sides.at(0)!, sides.at(-1)!]) put(`border|${side}`, border);
    }
  }
  for (let n = 0; n < 50; n++) {
    const [column, row] = [(n * 11) % (side - 5), (n * 17) % side];
    const cells = Array.from({ length: 5 }, (_, i) => lattice.cell(row, column + i));
    put(`area|#${n + 1}`, { look: { outline: "dashes", ink: "#1a2030", width: 0.04 }, cells });
  }
  return { ...design, id: "00000000-0000-4000-8000-000000000000", title: `Dense ${side} × ${side}` };
}

/** The same with a solution in End that has a paint and a digit of its own in every cell. */
export function solved(design: Design): Design {
  const end = new Map<Key, Mark>();
  for (const [key, mark] of design.start) {
    if (key.startsWith("fill|")) end.set(key, { look: { paint: PAINTS[end.size % PAINTS.length]! } });
    if (key.startsWith("text|")) end.set(key, { ...mark, look: { ink: "#1f7a74", size: 0.6, weight: 400, face: "sans" }, text: String(end.size % 9 + 1) } as Mark);
  }
  return { ...design, end };
}
