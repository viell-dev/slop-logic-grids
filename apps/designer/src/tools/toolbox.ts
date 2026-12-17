import type { BorderLook, FillLook } from "../document/design";
import { borderTool } from "./border";
import { fillTool } from "./fill";
import { lineTool, type LineSettings } from "./line";
import { symbolTool, type SymbolSettings, type SymbolTool } from "./symbol";
import { textTool, type TextSettings, type TextTool } from "./text";
import type { DrawingTool } from "./tool";

/** The settings that a drawing tool works with, which are the look of its next mark. */
export interface Settings { text: TextSettings; symbol: SymbolSettings; fill: FillLook; border: BorderLook; line: LineSettings }
export type DrawingToolId = keyof Settings;
export type ToolId = DrawingToolId | "hand";

/** Every tool that draws. They read their settings anew for each mark. */
export const toolbox = (settings: Settings): Record<DrawingToolId, DrawingTool> & { text: TextTool; symbol: SymbolTool } => ({
  text: textTool(settings.text),
  symbol: symbolTool(settings.symbol),
  fill: fillTool(settings.fill),
  border: borderTool(settings.border),
  line: lineTool(settings.line),
});
