import type { DigitShading } from "../engine";

// The number pad's key to shading: which keys shade the cell they are entered in, and the short
// legend shown above the keys in Play. It reads only the puzzle's rule, never the board.

export type PadShadingKey =
  | { kind: "digits"; digits: ReadonlySet<number>; text: string }
  | { kind: "independent"; text: string };

/** "2", "2 or 4", "2, 3, 5 or 7". */
function either(digits: readonly number[]): string {
  if (digits.length < 2) return digits.join("");
  return `${digits.slice(0, -1).join(", ")} or ${digits.at(-1)}`;
}

/**
 * The legend for a puzzle's shading, or null for an ordinary digit puzzle. Digits outside the
 * board are ignored, so a key never lights for a number the pad does not have.
 */
export function padShadingKey(shading: DigitShading | null | undefined, size: number): PadShadingKey | null {
  if (!shading) return null;
  if (shading.digits === null) return { kind: "independent", text: "Shading is separate: use Shade to mark cells" };
  const digits = [...new Set(shading.digits)].filter((digit) => digit >= 1 && digit <= size).sort((a, b) => a - b);
  let text: string;
  if (digits.length === 0) text = "No digit shades its cell";
  else if (digits.length === size) text = "Entering any digit shades its cell";
  else text = `Entering ${either(digits)} shades its cell`;
  return { kind: "digits", digits: new Set(digits), text };
}
