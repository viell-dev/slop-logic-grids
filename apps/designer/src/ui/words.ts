/** Says in words where the pointer is and what is there. */
import { keyOf, type AreaLook, type AreaMark, type BorderLook, type BorderMark, type FillMark, type LineLook, type LineMark, type Paint, type SymbolLook, type SymbolMark, type TextMark } from "../document/design";
import type { DesignDocument, Drawing } from "../document/document";
import { fillAt } from "../document/fills";
import { covers, isOnLine, lineKeys } from "../document/lines";
import { STANDARD } from "../document/inks";
import { fillsPlace, paintOf } from "../document/texts";
import type { Field } from "../geometry/fields";
import { KINDS, plural } from "../geometry/kinds";
import { halfName, readPlace, type Cell, type Place, type Point } from "../geometry/names";
import { wayWords } from "../geometry/arrows";
import { centreOf, middle, outlineOf, slicesFrom, slicesOf, spokeEnd, subtract } from "../geometry/shape";
import { areaKeys } from "../tools/area";
import type { Uses } from "../tools/recolour";
import type { DrawingToolId, Using } from "../tools/toolbox";
import type { Choice } from "../play/brushes";

export function choiceWords(choice: Choice | BorderLook | LineLook): string {
  if ("ends" in choice) return lineWords(choice) + (choice.apart ? ", separate lines" : "");
  if ("dash" in choice) return borderWords(choice) + " border";
  if ("paint" in choice) {
    const paint = paintWords(choice.paint);
    return choice.facing === undefined ? paint : paint + ", first colour " + facingWords(choice.facing);
  }
  const { look, turn } = choice;
  return paintWords(look.ink) + " " + shapeWords(look) + (turn ? " turned " + turn + "°" : "");
}

const lowest = new WeakMap<Field, Record<string, number>>();

/** Lines are counted from the first one that has a printed cell. */
function firstLanes(field: Field): Record<string, number> {
  const known = lowest.get(field);
  if (known) return known;
  const lanes = Object.fromEntries(field.lattice.axes.map((axis) =>
    [axis, [...field.cells].reduce((least, cell) => Math.min(least, field.lattice.lane(cell, axis)), Infinity)]));
  lowest.set(field, lanes);
  return lanes;
}

/** `row 3 · column 6`, or `row 2 · / strip 4 · \ strip 1` where lines run in three directions. */
export function cellWords(field: Field, cell: Cell): string {
  const names: Record<string, string> = KINDS[field.grid.kind].lines;
  const first = firstLanes(field);
  const count = (axis: string) => field.lattice.lane(cell, axis) - (first[axis] ?? 0) + 1;
  if (field.block) {
    const [along, across] = field.lattice.axes as [string, string];
    return `${names[along]} ${count(along)} · clue ${count(across)} from the grid`;
  }
  if (!field.cells.has(cell)) return "beside the grid";
  return field.lattice.axes.map((axis) => `${names[axis]} ${count(axis)}`).join(" · ");
}

export function paintWords(paint: Paint): string {
  if (typeof paint === "object") return "split" in paint ? `${paintWords(paint.split[0])} and ${paintWords(paint.split[1])}` : `${paintWords(paint.ink)} ${PATTERNS[paint.pattern]}`;
  if (paint === "auto") return "automatic";
  return STANDARD.find((entry) => entry.ink === paint)?.name.toLowerCase() ?? paint;
}

/** Colours by their hue in degrees, each up to where the next one begins. */
const HUES: readonly [until: number, name: string][] = [
  [14, "red"], [44, "orange"], [68, "yellow"], [160, "green"], [195, "teal"], [250, "blue"], [290, "purple"], [340, "pink"], [360, "red"],
];
/** What people would call a colour: `dark blue`. */
function inkWords(ink: string): string {
  const [r, g, b] = [1, 3, 5].map((at) => parseInt(ink.slice(at, at + 2), 16) / 255) as [number, number, number];
  const [most, least] = [Math.max(r, g, b), Math.min(r, g, b)];
  const [light, range] = [(most + least) / 2, most - least];
  const shade = light < 0.35 ? "dark " : light > 0.75 ? "light " : "";
  if (range < 0.12) return light < 0.15 ? "black" : light > 0.95 ? "white" : `${shade}grey`;
  const sixth = most === r ? (g - b) / range : most === g ? 2 + (b - r) / range : 4 + (r - g) / range;
  const [, name] = HUES.find(([until]) => ((sixth + 6) % 6) * 60 <= until)!;
  return name === "orange" && light < 0.45 ? `${light < 0.25 ? "dark " : ""}brown` : shade + name;
}
/** Nobody reads the code of a colour in a sentence. */
export const plainColours = (words: string): string => words.replace(/#[0-9a-f]{6}(?:[0-9a-f]{2})?/g, inkWords);

const PATTERNS = { hatch: "hatch", cross: "cross-hatch", dots: "dots" } as const;

const SOLID = { solid: "", dashed: "dashed ", dotted: "dotted ", blank: "blank " } as const;

/** The way something faces, in degrees clockwise from up: `top`, `upper right` and so on. */
export const facingWords = (facing: number): string => wayWords([Math.sin((facing * Math.PI) / 180), -Math.cos((facing * Math.PI) / 180)]);

/** Where a tool is. For one that traces, a cell stands for its centre and a side for its middle. */
export function placeWords(field: Field, place: Place, traces: boolean): string {
  const read = readPlace(place);
  const { lattice } = field;
  if (read?.kind === "cell") return traces ? `centre of ${cellWords(field, place)}` : cellWords(field, place);
  if (read?.kind === "free") return "off the grid";
  const cells = read?.kind === "corner" ? lattice.cells(place) : read?.kind === "side" ? lattice.beside(place)
    : read?.kind === "part" || read?.kind === "spot" ? [read.cell] : [];
  const cell = cells.find((other) => field.cells.has(other)) ?? cells[0];
  if (!cell || !read) return "";
  if (!field.cells.has(cell)) return cellWords(field, cell);
  const centre = centreOf(lattice, cell);
  const way = (at: Point) => wayWords(subtract(at, centre));
  if (read.kind === "corner") return `${way(lattice.point(place, cell))} corner of ${cellWords(field, cell)}`;
  if (read.kind === "side") {
    const [a, b] = lattice.ends(place);
    return `${way(middle(lattice.point(a, cell), lattice.point(b, cell)))} side of ${cellWords(field, cell)}`;
  }
  if (read.kind === "spot") return `${way(spokeEnd(outlineOf(lattice, cell), read.spoke))} spot of ${cellWords(field, cell)}`;
  if (read.kind !== "part") return "";
  const spokes = slicesFrom(read.first, read.last, slicesOf(lattice, cell)).slice(1);
  return `${way(spokeEnd(outlineOf(lattice, cell), spokes[spokes.length >> 1] ?? read.first))} piece of ${cellWords(field, cell)}`;
}

/** What a text says, or for a clue without a number the paint that shows it: `“12”`, `navy without a number`. */
export const textWords = ({ text, look: { backingPaint = "#ffffff" } }: TextMark): string =>
  (text ? `“${text.replace(/\n/g, " ")}”` : `${paintWords(backingPaint)} without a number`);

/** A symbol's name: `open dot`, `“A”` or `block`. */
export function shapeWords({ shape, open }: SymbolLook): string {
  const name = typeof shape === "string" ? shape : "character" in shape ? `“${shape.character}”` : "block";
  return open ? `open ${name}` : name;
}

/** A border's look: `dashed red`, or `blank`. */
export const borderWords = ({ dash, ink }: BorderLook): string => (dash === "blank" ? "blank" : `${SOLID[dash]}${paintWords(ink)}`);

/** A line's look: `dashed red line with bulb`, or `grey line with ring over 2 and arrow`. */
export function lineWords({ dash, ink, ends }: LineLook, over?: number): string {
  const shapes = [...new Set(ends.filter((end) => end !== "none"))].map((end) => (over && covers(end) ? `${end} over ${over}` : end));
  return `${SOLID[dash]}${paintWords(ink)} line${shapes.length ? ` with ${shapes.join(" and ")}` : ""}`;
}

/** An area's look: `dashed black cage`, `navy region`, `teal patch`. */
export function areaWords({ outline, ink, wash }: AreaLook): string {
  if (outline === "none") return `${wash ? paintWords(wash) : "plain"} patch`;
  const kind = outline === "sides" ? "region" : "cage";
  return `${outline === "dashes" ? "dashed " : ""}${paintWords(ink)} ${kind}${wash ? ` on ${paintWords(wash)}` : ""}`;
}

/** How often a colour is used: `14 marks and 1 paper`. */
export const usesWords = ({ marks, papers, choices }: Uses): string =>
  new Intl.ListFormat("en").format([
    ...(marks || !(papers || choices) ? [`${marks} ${plural("mark", marks)}`] : []),
    ...(papers ? [`${papers} ${plural("paper", papers)}`] : []),
    ...(choices ? [`${choices} answer ${plural("choice", choices)}`] : []),
  ]);

/** What a tool with these settings draws, for a name to begin with: `Dashed red line with bulb`. */
export function toolWords(using: Using): string {
  const words = (): string => {
    switch (using.tool) {
      case "fill": return `${paintWords(using.settings.paint)} cell`;
      case "border": return `${borderWords(using.settings)} border`;
      case "line": return lineWords(using.settings, using.settings.over);
      case "area": return areaWords(using.settings);
      case "symbol": return shapeWords(using.settings);
      case "text": {
        const { ink, weight, backing, backingPaint, runsOn } = using.settings;
        const text = `${runsOn ? "long " : ""}${weight === 700 ? "bold " : ""}${ink === "auto" ? "" : `${paintWords(ink)} `}text`;
        if (!backing) return text;
        return backing === "halo" || backing === "ring" ? `${text} in a ${backing}` : `${text} on ${paintWords(backingPaint ?? "#ffffff")}`;
      }
    }
  };
  // Auto is no colour that a name has to say.
  const [first = "", ...rest] = words().replace(/\bautomatic /, "");
  return first.toUpperCase() + rest.join("");
}

/** What the words are where a place has nothing of the sort that a tool draws. */
const NOTHING: Record<DrawingToolId, string> = { text: "no text", symbol: "no symbol", fill: "empty", border: "no border", line: "no line", area: "no area" };

/** What is there of the sort that the tool draws. In End what Start has there counts as well, and is said to be Start's. */
export function contentWords(document: DesignDocument, drawing: Drawing, field: Field, place: Place, tool: DrawingToolId, traces: boolean): string {
  const own = wordsOn(document, drawing, field, place, tool, traces);
  if (own !== null || drawing === "start") return own ?? NOTHING[tool];
  const given = wordsOn(document, "start", field, place, tool, traces);
  return given === null ? NOTHING[tool] : `${given} of Start`;
}

/** The marks of one drawing there in words, null without any, and nothing where the tool has nothing to say. */
function wordsOn(document: DesignDocument, drawing: Drawing, field: Field, place: Place, tool: DrawingToolId, traces: boolean): string | null {
  const marks = document.marks(drawing);
  const kind = readPlace(place)?.kind;
  if (tool === "text") {
    if (kind === "free") return "";
    const texts = document.at(drawing, "text", place).map((key) => textWords(marks.get(key) as TextMark));
    return texts.length ? texts.join(" and ") : null;
  }
  if (tool === "symbol") {
    if (kind === "free") return "";
    const symbols = document.at(drawing, "symbol", place).map((key) => shapeWords((marks.get(key) as SymbolMark).look));
    return symbols.length ? symbols.join(" and ") : null;
  }
  if (tool === "area") {
    const here = areaKeys(marks).map((key) => marks.get(key) as AreaMark).filter((area) => area.cells.includes(place));
    return here.length ? here.map((area) => areaWords(area.look)).join(" and ") : null;
  }
  if (tool === "line") {
    if (kind === "free") return "";
    const lines = lineKeys(marks).map((key) => marks.get(key) as LineMark).filter((line) => isOnLine(line, place));
    return lines.length ? lines.map((line) => lineWords(line.look, line.over)).join(" and ") : null;
  }
  if (kind === "side") {
    const border = (one: Place) => marks.get(keyOf("border", one)) as BorderMark | undefined;
    const look = (mark: BorderMark) => borderWords(mark.look);
    const whole = border(place);
    if (whole) return `${look(whole)} border`;
    const halves = [border(halfName(place, 0)), border(halfName(place, 1))].filter((half) => half !== undefined);
    if (!halves.length) return null;
    return halves.length === 1 ? `${look(halves[0]!)} border on one half` : `${halves.map(look).join(" and ")} halves`;
  }
  if (traces || (kind !== "cell" && kind !== "part")) return "";
  // The paint of a clue that fills its slot is what the tool changes there.
  const clueKey = document.at(drawing, "text", place).findLast((key) => fillsPlace(key, marks.get(key) as TextMark));
  const clue = clueKey && (marks.get(clueKey) as TextMark);
  if (clue) return clue.text ? `${paintWords(paintOf(clue).look.paint)} with ${textWords(clue)}` : textWords(clue);
  const fill: FillMark | undefined = fillAt((key) => marks.get(key), field.lattice, place);
  return fill ? paintWords(fill.look.paint) : null;
}

const CLOCK = new Intl.DateTimeFormat("en-GB", { hour: "2-digit", minute: "2-digit" });
const DAY = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "long", year: "numeric" });

/** When something was, as a person would say it at another moment. */
export function whenWords(then: number, now: number): string {
  const minutes = Math.floor((now - then) / 60_000);
  if (minutes < 1) return "just now";
  if (minutes < 60) return minutes === 1 ? "a minute ago" : `${minutes} minutes ago`;
  const [day, today, yesterday] = [new Date(then), new Date(now), new Date(now)].map((date) => new Date(date.getFullYear(), date.getMonth(), date.getDate()));
  yesterday!.setDate(yesterday!.getDate() - 1);
  if (day!.getTime() === today!.getTime()) return `today, ${CLOCK.format(then)}`;
  return day!.getTime() === yesterday!.getTime() ? `yesterday, ${CLOCK.format(then)}` : DAY.format(then);
}
