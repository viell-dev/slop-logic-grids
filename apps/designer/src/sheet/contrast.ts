/** Which ink shows on a colour, by the contrast ratio of WCAG 2. */
import { SHEET } from "../document/inks";
import type { Ink } from "../document/design";

type Channels = [red: number, green: number, blue: number, alpha: number];

const DARK: Ink = "#1a2030";
const LIGHT: Ink = "#ffffff";

function channels(ink: Ink): Channels {
  const value = (start: number) => parseInt(ink.slice(start, start + 2), 16);
  return [value(1), value(3), value(5), ink.length === 9 ? value(7) / 255 : 1];
}

/**
 * Colours that were worked out before. A sheet full of texts in Auto asks the same few questions thousands of times. The
 * lists are emptied when they grow large, so a design with very many colours costs only the work.
 */
const remembered = <T>(work: (name: string) => T) => {
  const known = new Map<string, T>();
  return (name: string): T => {
    let value = known.get(name);
    if (value === undefined) {
      if (known.size > 4096) known.clear();
      known.set(name, (value = work(name)));
    }
    return value;
  };
};

/** What is seen of a colour that lies over others, the lowest one last. The sheet is below all of them. */
export const seen = (inks: readonly Ink[]): Ink => mixes(inks.join(" "));
const mixes = remembered((names): Ink => {
  const inks = (names ? names.split(" ") : []) as Ink[];
  let mixed = channels(SHEET);
  for (const ink of inks.toReversed()) {
    const [red, green, blue, alpha] = channels(ink);
    mixed = [red, green, blue].map((value, i) => value * alpha + mixed[i]! * (1 - alpha)).concat(1) as Channels;
  }
  return `#${mixed.slice(0, 3).map((value) => Math.round(value).toString(16).padStart(2, "0")).join("")}`;
});

/** How bright a colour looks, from 0 for black to 1 for white. Green counts most and blue least. */
const luminance = remembered((ink): number => {
  const linear = channels(ink as Ink).slice(0, 3).map((value) => {
    const share = value / 255;
    return share <= 0.04045 ? share / 12.92 : ((share + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * linear[0]! + 0.7152 * linear[1]! + 0.0722 * linear[2]!;
});

export function contrast(a: Ink, b: Ink): number {
  const [high, low] = [luminance(a), luminance(b)].sort((x, y) => y - x) as [number, number];
  return (high + 0.05) / (low + 0.05);
}

/** The ink that Auto stands for: dark or white, whichever shows better on the background where it shows least. */
export function inkOn(...backgrounds: Ink[]): Ink {
  const distinct = [...new Set(backgrounds)];
  const least = (ink: Ink) => Math.min(...distinct.map((background) => contrast(ink, background)));
  return least(DARK) >= least(LIGHT) ? DARK : LIGHT;
}
