import type { DrawingToolId } from "./toolbox";

type Range = readonly [lowest: number, highest: number, step: number];

/**
 * The numbers that the panel of each tool sets with a slider: the lowest, the highest and the step. The panels and the
 * check of the ready-made tools both read them, so that a ready-made tool never has a number its panel cannot set.
 */
export const LIMITS = {
  text: { size: [0.15, 1.2, 0.05], turn: [-180, 180, 15] },
  symbol: { size: [0.1, 1.2, 0.02], turn: [-180, 180, 15] },
  border: { width: [0.02, 0.4, 0.01] },
  line: { width: [0.02, 0.6, 0.01] },
  area: { width: [0.02, 0.3, 0.01] },
} as const satisfies Partial<Record<DrawingToolId, Record<string, Range>>>;

/** The attributes of a slider for a range. */
export const slider = ([min, max, step]: Range) => ({ min, max, step });
