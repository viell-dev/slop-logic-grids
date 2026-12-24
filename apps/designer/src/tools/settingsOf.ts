/**
 * A mark the way round: the settings with which a tool would draw it, which the panel shows for what is selected, and the
 * mark as it is with some of these settings changed. Only its look and the way it faces change. Where it is, what it says
 * and what it lies above stay.
 */
import { kindOf, placeOf, type AreaMark, type BorderMark, type FillMark, type Key, type LineMark, type Mark, type SymbolMark, type TextMark } from "../document/design";
import { FACING, facingOf, isSplit, SQUARE } from "../document/splits";
import { shapeKind } from "../document/symbols";
import type { Fields } from "../geometry/fields";
import { readPlace, type Point } from "../geometry/names";
import { outlineOf } from "../geometry/shape";
import { placeOfMark } from "../sheet/markShapes";
import { stopOf } from "../strokes/lineStops";
import { areaLook } from "./area";
import { fillMark, turnedOn } from "./fill";
import { lineMark } from "./line";
import type { Lands } from "./places";
import { symbolMark, turnStep } from "./symbol";
import { textMark } from "./text";
import type { DrawingToolId, Settings, Using } from "./toolbox";

/** What a paint of two colours is split on: the cell that the mark is in, or a square where it is in none. */
function outlineUnder(fields: Fields, key: Key, mark: Mark): readonly Point[] {
  const place = ("at" in mark && mark.at) || placeOf(key);
  const read = readPlace(place);
  const field = fields.of(place);
  const outline = field && read && "cell" in read ? outlineOf(field.lattice, read.cell) : [];
  return outline.length ? outline : SQUARE;
}

/** A turn as the panels have it, from -180 to 180 degrees. */
const aroundZero = (turn = 0): number => (turn > 180 ? turn - 360 : turn);

/** The settings with which a tool draws a mark that looks like this one. What no mark tells, such as where a tool lands, is left plain. */
export function settingsOf(fields: Fields, key: Key, mark: Mark): Using {
  const facing = () => facingOf(outlineUnder(fields, key, mark), (mark as FillMark | TextMark).from ?? 0);
  const tool = kindOf(key);
  switch (tool) {
    case "fill": {
      const { look: { paint } } = mark as FillMark;
      return { tool, settings: { paint, facing: isSplit(paint) ? facing() : FACING } };
    }
    case "border": return { tool, settings: { ...(mark as BorderMark).look } };
    case "text": {
      const { look, turn } = mark as TextMark;
      const faces = isSplit(look.backingPaint) ? { facing: facing() } : {};
      return { tool, settings: { ...look, lands: "auto", turn: aroundZero(turn), single: false, continues: false, ...faces } };
    }
    case "symbol": {
      const { look, turn } = mark as SymbolMark;
      return { tool, settings: { ...look, line: look.line ?? "cut", lands: "auto", turn: aroundZero(turn), aims: false } };
    }
    case "line": {
      const { look, over } = mark as LineMark;
      return { tool, settings: { ...look, through: "auto", ...(over ? { over } : {}) } };
    }
    case "area": return { tool, settings: { ...(mark as AreaMark).look, label: false } };
  }
}

/** Which sorts of place a tool lands on with a setting. On a spot it also lands with Shift. */
const LANDS: Readonly<Record<string, readonly Lands[]>> = { cell: ["cell", "piece"], part: ["piece"], spot: ["spot", "cell"], side: ["side"], corner: ["corner"] };

/**
 * The settings with which a tool goes on drawing marks like this one, turned as it is. What the mark does not tell stays
 * as the tool has it: whether typing continues, whether a label follows, and where marks land, as long as this one could
 * have been put there with it.
 */
export function likeIt(fields: Fields, key: Key, mark: Mark, now: Settings): Using {
  const using = settingsOf(fields, key, mark);
  const lands = (setting: Lands): Lands => {
    const kind = readPlace(placeOfMark(key, mark))?.kind ?? "free";
    return kind === "free" || LANDS[kind]?.includes(setting) ? setting : "auto";
  };
  switch (using.tool) {
    case "fill": return { tool: "fill", settings: { ...using.settings, facing: isSplit(using.settings.paint) ? using.settings.facing : now.fill.facing } };
    case "border": return using;
    case "text": {
      const { text } = mark as TextMark;
      const { text: { lands: where, single, continues } } = now;
      return { tool: "text", settings: { ...using.settings, lands: lands(where), single: single && [...text].length < 2, continues } };
    }
    case "symbol": {
      // An arrow that aimed would not face as this one does.
      const aims = now.symbol.aims && !shapeKind(using.settings.shape)?.aims;
      return { tool: "symbol", settings: { ...using.settings, lands: lands(now.symbol.lands), aims } };
    }
    case "line": {
      const { through } = now.line;
      const fits = through !== "auto" && (mark as LineMark).runs.flat().every((stop) => stopOf(stop) === through);
      return { tool: "line", settings: { ...using.settings, through: fits ? through : "auto" } };
    }
    case "area": return { tool: "area", settings: { ...using.settings, label: now.area.label } };
  }
}

/**
 * What marks of the same kind change to look like this one. The way a symbol or a text is turned is no part of its look, so
 * that an arrow which takes the look of another still points where it did. Two colours face as they do here.
 */
export function lookOf(fields: Fields, key: Key, mark: Mark): Partial<Settings[DrawingToolId]> {
  const { tool, settings } = settingsOf(fields, key, mark);
  switch (tool) {
    case "fill": return isSplit(settings.paint) ? settings : { paint: settings.paint };
    case "border": return settings;
    case "text": {
      const { ink, size, weight, face, backing, backingPaint, runsOn, facing } = settings;
      return { ink, size, weight, face, backing, backingPaint, runsOn, ...(facing === undefined ? {} : { facing }) } as Partial<Settings["text"]>;
    }
    case "symbol": {
      const { shape, ink, size, open, line } = settings;
      return { shape, ink, size, open, line } as Partial<Settings["symbol"]>;
    }
    case "line": {
      const { ink, width, dash, ends, apart } = settings;
      return { ink, width, dash, ends, apart } as Partial<Settings["line"]>;
    }
    case "area": {
      const { outline, ink, width, round, wash } = settings;
      return { outline, ink, width, round, wash } as Partial<Settings["area"]>;
    }
  }
}

/** Whether a setting would leave nothing to see of a mark: a clue without a number is nothing more than the paint of its place. */
export const wouldHide = (mark: Mark, patch: Partial<Settings[DrawingToolId]>): boolean =>
  "text" in mark && !mark.text && "backing" in patch && patch.backing !== "place";

/** A mark with some settings changed. One that the change would hide keeps its backing. */
export function withSettings<Id extends DrawingToolId>(fields: Fields, key: Key, mark: Mark, patch: Partial<Settings[Id]>): Mark {
  const { tool, settings } = settingsOf(fields, key, mark);
  // A text keeps the number of degrees it has, which a file may count all the way round.
  const turn = tool === "text" ? { turn: (mark as TextMark).turn ?? 0 } : {};
  const changed = { ...settings, ...turn, ...patch, ...(wouldHide(mark, patch) ? { backing: "place" } : {}) };
  const { look: _look, turn: _turn, from: _from, over: _over, ...kept } = mark as TextMark & LineMark;
  return { ...kept, ...drawn(tool, changed as Settings[DrawingToolId], mark, outlineUnder(fields, key, mark)) } as Mark;
}

/**
 * What R changes about a mark: a symbol goes round by one step of its place, and two colours to the next split of their
 * cell. Null for a mark that R does not turn.
 */
export function turned(fields: Fields, key: Key, mark: Mark, back: boolean): Partial<Settings[DrawingToolId]> | null {
  const { settings } = settingsOf(fields, key, mark);
  if (kindOf(key) === "symbol") {
    const place = placeOfMark(key, mark);
    const step = turnStep(fields.of(place) ?? fields.list[0]!, place);
    return { turn: ((((settings as Settings["symbol"]).turn + (back ? -step : step) + 180 + 360) % 360) - 180) };
  }
  const { facing } = settings as Settings["fill"];
  const { paint = (settings as Settings["text"]).backingPaint } = settings as Partial<Settings["fill"]>;
  return isSplit(paint) ? { facing: turnedOn({ paint, facing: facing ?? FACING }, outlineUnder(fields, key, mark), back) } : null;
}

/** The look of the next mark of a tool, and the way it faces. */
function drawn(tool: DrawingToolId, settings: Settings[DrawingToolId], mark: Mark, outline: readonly Point[]): Partial<Mark> {
  switch (tool) {
    case "fill": return fillMark(settings as Settings["fill"], outline);
    case "border": return { look: { ...(settings as Settings["border"]) } };
    case "text": return textMark(settings as Settings["text"], (mark as TextMark).text, outline);
    case "symbol": return symbolMark(settings as Settings["symbol"]);
    case "line": return { ...lineMark(settings as Settings["line"]), runs: (mark as LineMark).runs };
    case "area": return { look: areaLook(settings as Settings["area"]) };
  }
}
