/** How a design was exported last, kept in this browser. None of it is part of the design or its file. */
import type { PageSettings } from "../sheet/page";

export interface ExportSettings extends PageSettings {
  /** How many pixels of the picture there are for one of the page at size one. */
  size: 1 | 2 | 3;
}

const PLACE = "logic-grids/export/1";
/** Of so many designs the settings are kept, those that were exported last. */
const MOST = 200;

/** How small and large the letters of the rules can be, 1 being their usual size. */
export const RULES_SIZE = { min: 0.8, max: 2, step: 0.1 };

/** A design that was never exported begins with these, and with the name and the title of the rules that were used last. */
const FIRST: ExportSettings = { drawing: "start", title: true, name: "", rules: "right", rulesTitle: "Rules", rulesSize: 1, background: "sheet", size: 1 };
const CHOICES: { [K in "drawing" | "rules" | "background" | "size"]: readonly ExportSettings[K][] } = {
  drawing: ["start", "end"], rules: ["none", "right", "below"], background: ["sheet", "white", "none"], size: [1, 2, 3],
};

interface Kept { name: string; rulesTitle: string; designs: Record<string, ExportSettings> }

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null && !Array.isArray(value);

/** Settings as far as they can be read, with what fits in the place of the rest. */
function settingsFrom(value: unknown, otherwise: ExportSettings): ExportSettings {
  if (!isRecord(value)) return otherwise;
  const choice = <K extends keyof typeof CHOICES>(name: K): ExportSettings[K] => CHOICES[name].find((one) => one === value[name]) ?? otherwise[name];
  const words = (name: "name" | "rulesTitle") => (typeof value[name] === "string" ? value[name] : otherwise[name]);
  const { rulesSize } = value;
  return {
    drawing: choice("drawing"), title: typeof value.title === "boolean" ? value.title : otherwise.title, name: words("name"),
    rules: choice("rules"), rulesTitle: words("rulesTitle"),
    rulesSize: typeof rulesSize === "number" && rulesSize >= RULES_SIZE.min && rulesSize <= RULES_SIZE.max ? rulesSize : otherwise.rulesSize,
    background: choice("background"), size: choice("size"),
  };
}

function read(): Kept {
  let value: unknown;
  try {
    value = JSON.parse(localStorage.getItem(PLACE) ?? "null");
  } catch { /* What cannot be read is as if it was not there. */ }
  const { name, rulesTitle } = settingsFrom(value, FIRST);
  const designs = isRecord(value) && isRecord(value.designs) ? Object.entries(value.designs) : [];
  return { name, rulesTitle, designs: Object.fromEntries(designs.map(([id, settings]) => [id, settingsFrom(settings, { ...FIRST, name, rulesTitle })])) };
}

/** The settings that a design was exported with last, or those it begins with. */
export function exportSettings(id: string): ExportSettings {
  const { name, rulesTitle, designs } = read();
  return Object.hasOwn(designs, id) ? designs[id]! : { ...FIRST, name, rulesTitle };
}

/** A browser that refuses to keep them only begins anew the next time. */
export function keepExportSettings(id: string, settings: ExportSettings): void {
  const { [id]: _, ...others } = read().designs;
  const designs = Object.fromEntries([...Object.entries(others).slice(1 - MOST), [id, settings]]);
  try {
    localStorage.setItem(PLACE, JSON.stringify({ name: settings.name, rulesTitle: settings.rulesTitle, designs } satisfies Kept));
  } catch { /* They last as long as the page is open for export. */ }
}

/** No browser is sure to make a picture with more pixels than this on a side. */
export const MOST_PIXELS = 16_384;
const fits = (page: { width: number; height: number }, size: number) => Math.max(page.width, page.height) * size <= MOST_PIXELS;

/** The sizes in which a page can be made into a picture, and the one to make: the one chosen or the next smaller one. */
export function sizesFor(page: { width: number; height: number }, chosen: ExportSettings["size"]): { possible: ExportSettings["size"][]; size: ExportSettings["size"] | null } {
  const possible = CHOICES.size.filter((size) => fits(page, size));
  return { possible, size: possible.findLast((size) => size <= chosen) ?? null };
}
