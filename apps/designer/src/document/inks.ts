import type { GridEntry, Ink, Look, Mark, Paint } from "./design";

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

const standard = new Set<Ink>(["auto", ...STANDARD.map((entry) => entry.ink)]);
export const isOwn = (ink: Ink): boolean => !standard.has(ink);

export function inksOfPaint(paint: Paint): Ink[] {
  if (typeof paint === "string") return [paint];
  return "split" in paint ? paint.split : [paint.ink];
}

function inksOfLook(look: Look): Ink[] {
  if ("paint" in look) return inksOfPaint(look.paint);
  const more = "wash" in look && look.wash ? [look.wash] : "backingPaint" in look && look.backingPaint ? inksOfPaint(look.backingPaint) : [];
  return [look.ink, ...more];
}

export const inksOfMark = (mark: Mark): Ink[] => inksOfLook(mark.look);
export const inksOfGrid = (entry: GridEntry): Ink[] => (entry.look.paper ? [entry.look.paper] : []);
