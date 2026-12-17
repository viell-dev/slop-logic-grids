import type { BorderLook, FillLook } from "../document/design";
import { borderTool } from "./border";
import { fillTool } from "./fill";
import { textTool, type TextSettings, type TextTool } from "./text";
import type { DrawingTool } from "./tool";

/** The settings that a drawing tool works with, which are the look of its next mark. */
export interface Settings { text: TextSettings; fill: FillLook; border: BorderLook }
export type DrawingToolId = keyof Settings;
export type ToolId = DrawingToolId | "hand";

/** Every tool that draws. They read their settings anew for each mark. */
export const toolbox = (settings: Settings): Record<DrawingToolId, DrawingTool> & { text: TextTool } => ({
  text: textTool(settings.text),
  fill: fillTool(settings.fill),
  border: borderTool(settings.border),
});
