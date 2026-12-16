/**
 * Which ink stays legible on a colour. The choice follows the WCAG 2 contrast ratio, which compares relative
 * luminance: how bright a colour looks, with green counting most and blue least. Nothing here touches the DOM.
 */

import { parseHex } from "./colour";

export const DARK_INK = "#000000";
export const LIGHT_INK = "#ffffff";

/** A colour's relative luminance, from 0 for black to 1 for white. */
function luminance(hex: string): number {
  const channel = (start: number): number => {
    const value = parseInt(hex.slice(start, start + 2), 16) / 255;
    return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * channel(1) + 0.7152 * channel(3) + 0.0722 * channel(5);
}

/**
 * Black or white, whichever contrasts more with the background. The background is `#rgb` or `#rrggbb`; anything
 * else gets black, the ink for the pale sheet behind an unfilled cell.
 */
export function autoInk(background: string): string {
  const hex = parseHex(background);
  if (!hex) return DARK_INK;
  const level = luminance(hex);
  // Black's ratio is (level + 0.05) / 0.05 and white's is 1.05 / (level + 0.05).
  return (level + 0.05) ** 2 >= 0.05 * 1.05 ? DARK_INK : LIGHT_INK;
}
