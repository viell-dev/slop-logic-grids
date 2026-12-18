/**
 * Colour codes as the designer writes them, `#rrggbb` or with the opacity as `#rrggbbaa`, and the hue, saturation,
 * brightness and opacity that the picker shows.
 */
import type { Ink } from "../document/design";
import { readCode } from "../document/inks";

/** Hue in degrees, and saturation, brightness and opacity from 0 to 1. */
export interface Hsva { h: number; s: number; v: number; a: number }

const hex = (value: number): string => Math.round(Math.min(1, Math.max(0, value)) * 255).toString(16).padStart(2, "0");

/** The code of a colour. Fully opaque, it has six digits. */
export function codeOf({ h, s, v, a }: Hsva): Ink {
  const channel = (n: number) => {
    const k = (n + h / 60) % 6;
    return v - v * s * Math.max(0, Math.min(k, 4 - k, 1));
  };
  const opacity = Math.round(a * 255) >= 255 ? "" : hex(a);
  return `#${hex(channel(5))}${hex(channel(3))}${hex(channel(1))}${opacity}` as Ink;
}

/** The hue, saturation, brightness and opacity of a code. A grey keeps the hue it is given, as it has none of its own. */
export function hsvaOf(ink: Ink, hue = 0): Hsva {
  const code = readCode(ink) ?? "#000000";
  const [r, g, b, a = 255] = (code.slice(1).match(/../g) ?? []).map((pair) => parseInt(pair, 16));
  const [red, green, blue] = [r!, g!, b!].map((value) => value / 255) as [number, number, number];
  const high = Math.max(red, green, blue);
  const range = high - Math.min(red, green, blue);
  let h = hue;
  if (range > 0) {
    const sector = high === red ? ((green - blue) / range + 6) % 6 : high === green ? (blue - red) / range + 2 : (red - green) / range + 4;
    h = sector * 60;
  }
  return { h, s: high === 0 ? 0 : range / high, v: high, a: a / 255 };
}
