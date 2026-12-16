/**
 * The fill and border layers as the canvas draws and edits them: reading their keys, copying them for a stroke to
 * edit, telling whether a stroke changed anything, and naming a face or edge for the status line.
 */

import { parseEdge, parseFace, type Drawing, type Paint } from "./document";

/** Shift can mix diagonal and ordinary steps in one border stroke. */
export type StrokePaint = Paint & Pick<Drawing, "diagonals">;

export function sameStroke(a: StrokePaint, b: StrokePaint): boolean {
  if (!samePaint(a, b)) return false;
  if (a.diagonals === b.diagonals) return true;
  const keys = Object.keys(a.diagonals);
  return keys.length === Object.keys(b.diagonals).length && keys.every((key) => {
    const one = a.diagonals[key];
    const other = b.diagonals[key];
    return one && other && one.color === other.color && one.width === other.width && one.direction === other.direction;
  });
}

/** A copy of the drawing's paint that a stroke may edit freely without touching the drawing. */
export function copyPaint(drawing: Paint): Paint {
  return { fills: { ...drawing.fills }, borders: { ...drawing.borders } };
}

/** Whether two paints draw the same thing, comparing colours and widths rather than object identity. */
export function samePaint(a: Paint, b: Paint): boolean {
  const fills = Object.keys(a.fills);
  const borders = Object.keys(a.borders);
  if (fills.length !== Object.keys(b.fills).length || borders.length !== Object.keys(b.borders).length) return false;
  if (!fills.every((key) => a.fills[key] === b.fills[key])) return false;
  return borders.every((key) => {
    const one = a.borders[key];
    const other = b.borders[key];
    return one !== undefined && other !== undefined && one.color === other.color && one.width === other.width && one.notch === other.notch;
  });
}

/** Names a face or border key in one-based column,row terms, or returns an empty string for anything else. */
export function describeKey(key: string, cols: number, rows: number): string {
  const face = parseFace(key, cols, rows);
  if (face) return `Cell ${face.x + 1},${face.y + 1}`;
  const edge = parseEdge(key, cols, rows);
  if (!edge) return "";
  const { x1: x, y1: y } = edge;
  if (edge.y1 === edge.y2) {
    if (y === 0) return `Top edge of cell ${x + 1},1`;
    if (y === rows) return `Bottom edge of cell ${x + 1},${rows}`;
    return `Edge between cells ${x + 1},${y} and ${x + 1},${y + 1}`;
  }
  if (x === 0) return `Left edge of cell 1,${y + 1}`;
  if (x === cols) return `Right edge of cell ${cols},${y + 1}`;
  return `Edge between cells ${x},${y + 1} and ${x + 1},${y + 1}`;
}
