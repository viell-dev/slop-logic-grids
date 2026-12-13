import type { Paint, RegionTool } from "../model/regions";

export interface RegionToolInfo {
  readonly value: RegionTool;
  /** The accessible name, which starts with the visible label. */
  readonly label: string;
  /** The text on the button where there is room for it. */
  readonly short: string;
  readonly kind: "draw" | "paint" | "erase";
  /** What the tool does, shown below the palette while it is chosen. */
  readonly hint: string;
  /** The digit that chooses the tool while playing. */
  readonly key: string;
}

const PAINT_NAMES: Readonly<Record<Paint, string>> = { blue: "Blue", yellow: "Yellow", teal: "Teal", coral: "Coral" };

const paintTool = (paint: Paint, key: string): RegionToolInfo => ({
  value: paint,
  label: `${PAINT_NAMES[paint]} paint`,
  short: PAINT_NAMES[paint],
  kind: "paint",
  hint: `${PAINT_NAMES[paint]} paint: tap or drag across cells. Neighbors in another paint are divided by a border.`,
  key,
});

/** The play tools for a borders-only puzzle, in palette order. Drawing borders comes first and is the default. */
export const REGION_TOOLS: readonly RegionToolInfo[] = [
  {
    value: "border",
    label: "Border",
    short: "Border",
    kind: "draw",
    hint: "Border: tap or drag along the lines between cells to divide them.",
    key: "1",
  },
  paintTool("blue", "2"),
  paintTool("yellow", "3"),
  paintTool("teal", "4"),
  paintTool("coral", "5"),
  {
    value: "erase-paint",
    label: "Erase paint",
    short: "Erase paint",
    kind: "erase",
    hint: "Erase paint: tap or drag across cells. Borders you drew stay.",
    key: "6",
  },
  {
    value: "erase-border",
    label: "Erase borders",
    short: "Erase borders",
    kind: "erase",
    hint: "Erase borders: tap or drag along lines. Paint and fixed clues stay.",
    key: "7",
  },
];

export function regionToolInfo(tool: RegionTool): RegionToolInfo {
  return REGION_TOOLS.find((item) => item.value === tool) ?? REGION_TOOLS[0]!;
}

export function regionToolForKey(key: string): RegionToolInfo | null {
  return REGION_TOOLS.find((item) => item.key === key) ?? null;
}

export function paintName(paint: Paint): string {
  return PAINT_NAMES[paint].toLowerCase();
}
