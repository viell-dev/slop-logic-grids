/** Hue in degrees [0, 360); saturation and value (brightness) in [0, 1]. */
export type Hsv = { h: number; s: number; v: number };

/** Reads `#rgb` or `#rrggbb`, with or without the `#`, as lowercase `#rrggbb`; anything else is `null`. */
export function parseHex(text: string): string | null {
  const digits = text.trim().replace(/^#/, "").toLowerCase();
  if (!/^([0-9a-f]{3}|[0-9a-f]{6})$/.test(digits)) return null;
  return `#${digits.length === 3 ? [...digits].map((digit) => digit + digit).join("") : digits}`;
}

export function hexToHsv(hex: string): Hsv {
  const channel = (start: number): number => parseInt(hex.slice(start, start + 2), 16) / 255;
  const [r, g, b] = [channel(1), channel(3), channel(5)];
  const max = Math.max(r, g, b);
  const range = max - Math.min(r, g, b);
  let h = 0;
  if (range > 0) {
    if (max === r) h = 60 * (((g - b) / range + 6) % 6);
    else if (max === g) h = 60 * ((b - r) / range + 2);
    else h = 60 * ((r - g) / range + 4);
  }
  return { h, s: max === 0 ? 0 : range / max, v: max };
}

export function hsvToHex({ h, s, v }: Hsv): string {
  const channel = (n: number): string => {
    const k = (n + h / 60) % 6;
    const value = v - v * s * Math.max(0, Math.min(k, 4 - k, 1));
    return Math.round(value * 255)
      .toString(16)
      .padStart(2, "0");
  };
  return `#${channel(5)}${channel(3)}${channel(1)}`;
}
