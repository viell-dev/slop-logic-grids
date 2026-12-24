/**
 * My tools: ready-made tools of one's own, which the browser keeps as text. What it has kept is data from outside, as a
 * file is, so a tool that cannot be read is left out, and the others are there all the same.
 */
import type { AreaLook, BorderLook, FillLook, LineLook, SymbolLook, TextLook } from "../document/design";
import { asObject, field, readChoice, readList, readNumber, readString } from "../document/jsonFields";
import { readLook, readOver } from "../document/readFile";
import type { ReadyMade } from "./readyMade";
import { DRAWING, type DrawingToolId, type Using } from "./toolbox";

export const LONGEST_NAME = 40;

const LANDS = ["auto", "cell", "side", "corner", "spot", "piece", "free"] as const;

/** A name as it is kept: without spaces around it, and not longer than the list has room for. */
export const tidy = (name: string, longest = LONGEST_NAME): string => [...name.trim().replace(/\s+/g, " ")].slice(0, longest).join("").trim();

export const writeMyTools = (tools: readonly ReadyMade[]): string => JSON.stringify(tools);

export function readMyTools(text: string | null): ReadyMade[] {
  let kept: unknown;
  try {
    kept = JSON.parse(text ?? "[]");
  } catch {
    return [];
  }
  const tools: ReadyMade[] = [];
  for (const one of Array.isArray(kept) ? kept : []) {
    const tool = readTool(one);
    if (tool && !tools.some(({ name }) => name === tool.name)) tools.push(tool);
  }
  return tools;
}

function readTool(value: unknown): ReadyMade | null {
  try {
    const entry = asObject(value, "A tool");
    const name = tidy(readString(field(entry, "name"), "The name of a tool"));
    return name ? { name, ...readUsing(readChoice(field(entry, "tool"), name, DRAWING), asObject(field(entry, "settings"), name), name) } : null;
  } catch {
    return null;
  }
}

/** The look is read as that of a mark in a file, and what only a tool has beside it. */
function readUsing(tool: DrawingToolId, settings: Record<string, unknown>, name: string): Using {
  const look = readLook(tool, "kept", { kept: settings });
  const choice = <const Choice extends string>(key: string, choices: readonly Choice[]) => readChoice(field(settings, key), name, choices);
  const degrees = (key: string) => readNumber(field(settings, key), name, -360, 360);
  const isOn = (key: string) => field(settings, key) === true;
  const facing = field(settings, "facing") === undefined ? {} : { facing: degrees("facing") };
  switch (tool) {
    case "fill": return { tool, settings: { ...(look as FillLook), ...facing } };
    case "border": return { tool, settings: look as BorderLook };
    case "text":
      return { tool, settings: { ...(look as TextLook), lands: choice("lands", LANDS), turn: degrees("turn"), single: isOn("single"), continues: isOn("continues"), ...facing } };
    case "symbol": return { tool, settings: { line: "cut", ...(look as SymbolLook), lands: choice("lands", LANDS), turn: degrees("turn"), aims: isOn("aims") } };
    case "line": {
      const over = readOver(settings, name);
      return { tool, settings: { ...(look as LineLook), through: choice("through", ["auto", "cell", "corner", "side"]), ...over } };
    }
    case "area": return { tool, settings: { ...(look as AreaLook), label: isOn("label") } };
  }
}

/** The tools with this one, in the place of the one called `was` where there is one, or else at the end. */
export function withTool(tools: readonly ReadyMade[], tool: ReadyMade, was = tool.name): ReadyMade[] {
  const at = tools.findIndex(({ name }) => name === was);
  const placed = at < 0 ? [...tools, tool] : tools.map((one, i) => (i === at ? tool : one));
  return placed.filter((one) => one === tool || one.name !== tool.name);
}

/** A name that no tool has yet: the name itself, or with the next number behind it. */
export function freeName(tools: readonly ReadyMade[], name: string): string {
  const taken = new Set(tools.map((one) => one.name));
  for (let n = 1; ; n++) {
    const behind = n === 1 ? "" : ` ${n}`;
    const one = tidy(name, LONGEST_NAME - behind.length) + behind;
    if (!taken.has(one)) return one;
  }
}
