import type { BorderLook } from "../document/design";
import { areaTool, type AreaSettings, type AreaTool } from "./area";
import { borderTool } from "./border";
import { fillTool, type FillSettings, type FillTool } from "./fill";
import { lineTool, type LineSettings } from "./line";
import { symbolTool, type SymbolSettings, type SymbolTool } from "./symbol";
import { textTool, type TextSettings, type TextTool } from "./text";
import type { DrawingTool } from "./tool";

/** The settings that a drawing tool works with, which are the look of its next mark. */
export interface Settings { text: TextSettings; symbol: SymbolSettings; fill: FillSettings; border: BorderLook; line: LineSettings; area: AreaSettings }
export type DrawingToolId = keyof Settings;
/** A tool with its settings. */
export type Using = { [Id in DrawingToolId]: { tool: Id; settings: Settings[Id] } }[DrawingToolId];
/** Select takes the marks that there are, Grid shapes the grid, and Hand only moves the sheet. None of them draws. */
export type ToolId = "select" | DrawingToolId | "grid" | "hand";

/** Every tool that draws. They read their settings anew for each mark. */
export const toolbox = (settings: Settings): Record<DrawingToolId, DrawingTool> & { text: TextTool; symbol: SymbolTool; fill: FillTool; area: AreaTool } => ({
  text: textTool(settings.text),
  symbol: symbolTool(settings.symbol),
  fill: fillTool(settings.fill),
  border: borderTool(settings.border),
  line: lineTool(settings.line),
  area: areaTool(settings.area),
});
