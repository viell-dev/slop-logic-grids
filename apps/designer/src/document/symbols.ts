/**
 * The drawn shapes a symbol can take, in the order of the panel, and what the model needs to know of them: after how
 * many degrees each looks the same again, which ones point somewhere, and which are one stroke that can bend into the
 * line beneath. A character and a block of cells are shapes too, and need a whole turn.
 */
import type { SymbolLook } from "./design";

export interface ShapeKind {
  name: string;
  /** After how many degrees it looks the same again, or 0 for one that looks the same at any turn. */
  repeats: number;
  /** Whether aiming with the pointer turns it. */
  aims?: true;
  /** Whether it is one stroke, which can bend into the line beneath it on a side. */
  joins?: true;
}

export const SHAPES: readonly ShapeKind[] = [
  { name: "dot", repeats: 0 },
  { name: "square", repeats: 90 },
  { name: "diamond", repeats: 90 },
  { name: "triangle", repeats: 120 },
  { name: "star", repeats: 72 },
  { name: "cross", repeats: 90 },
  { name: "tick", repeats: 360 },
  { name: "arrow", repeats: 360, aims: true },
  { name: "chevron", repeats: 360, aims: true, joins: true },
  { name: "bar", repeats: 180 },
  { name: "plus", repeats: 90 },
  { name: "slash", repeats: 180 },
  { name: "half disc", repeats: 360 },
  { name: "hexagon", repeats: 60 },
  { name: "pentagon", repeats: 72 },
  { name: "heart", repeats: 360 },
  { name: "eye", repeats: 180 },
  { name: "flag", repeats: 360 },
  { name: "bolt", repeats: 180 },
];
const BY_NAME = new Map(SHAPES.map((kind) => [kind.name, kind]));

/** What the model knows of a drawn shape, or nothing for a character, a block, or a name it does not know. */
export const shapeKind = (shape: SymbolLook["shape"]): ShapeKind | undefined => (typeof shape === "string" ? BY_NAME.get(shape) : undefined);

/** A turn as it is stored: in degrees clockwise, below the angle after which the shape looks the same again. */
export function storedTurn(shape: SymbolLook["shape"], degrees: number): number {
  const repeats = shapeKind(shape)?.repeats ?? 360;
  if (!repeats) return 0;
  const turn = Math.round((((degrees % repeats) + repeats) % repeats) * 1e4) / 1e4;
  return turn >= repeats ? 0 : turn;
}
