import type { GridEntry, Ink, Look, Mark, Paint, TextLook } from "./design";

/** The standard colours, the same on every colour line. */
export const STANDARD: readonly { ink: Ink; name: string }[] = [
  { ink: "#1a2030", name: "Black" },
  { ink: "#6b7280", name: "Grey" },
  { ink: "#cdc7ba", name: "Sand" },
  { ink: "#c8452f", name: "Red" },
  { ink: "#2f9c95", name: "Teal" },
  { ink: "#2f6fbf", name: "Blue" },
  { ink: "#22335c", name: "Navy" },
  { ink: "#ffffff", name: "White" },
];
export const SHEET: Ink = "#fcfaf5";
export const WHITE: Ink = "#ffffff";

/** Whether the backing of a text has a paint of its own. One that does not say which is white. */
export const isPainted = (backing: TextLook["backing"]): boolean => backing === "disc" || backing === "box" || backing === "place";

const standard = new Set<Ink>(["auto", ...STANDARD.map((entry) => entry.ink)]);

/** A code as typed or pasted: three, four, six or eight hex digits, with or without `#`. A colour that hides nothing drops its opacity. */
export function readCode(text: string): Ink | null {
  const digits = text.trim().replace(/^#/, "").toLowerCase();
  if (!/^([0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})$/.test(digits)) return null;
  const long = digits.length <= 4 ? [...digits].map((digit) => digit + digit).join("") : digits;
  return (long.length === 8 && long.endsWith("ff") ? `#${long.slice(0, 6)}` : `#${long}`) as Ink;
}

export const isOwn = (ink: Ink): boolean => !standard.has(ink);

export function inksOfPaint(paint: Paint): Ink[] {
  if (typeof paint === "string") return [paint];
  return "split" in paint ? paint.split : [paint.ink];
}

/** The colours of a look, or of the settings that a tool draws it with. */
export function inksOfLook(look: Look): Ink[] {
  if ("paint" in look) return inksOfPaint(look.paint);
  if ("wash" in look && look.wash) return [look.ink, look.wash];
  if (!("face" in look)) return [look.ink];
  const behind = look.backingPaint ?? (isPainted(look.backing) ? WHITE : undefined);
  return behind === undefined ? [look.ink] : [look.ink, ...inksOfPaint(behind)];
}

export const inksOfMark = (mark: Mark): Ink[] => inksOfLook(mark.look);
export const inksOfGrid = (entry: GridEntry): Ink[] => (entry.look.paper ? [entry.look.paper] : []);
