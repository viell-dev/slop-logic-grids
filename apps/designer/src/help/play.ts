import type { BorderLook, FillLook, Mark } from "../document/design";
import { DesignDocument } from "../document/document";
import { newDesign } from "../document/newDesign";
import { toSheet, type Field } from "../geometry/fields";
import type { Point } from "../geometry/names";
import { caretPicture } from "../sheet/caret";
import { nearestText } from "../sheet/markShapes";
import { pictureOf } from "../sheet/picture";
import type { Shape } from "../sheet/shapes";
import { borderTool } from "../tools/border";
import { fillTool } from "../tools/fill";
import { headingOf } from "../tools/places";
import { textTool, type TextSettings, type TextTool } from "../tools/text";
import { NO_KEYS, type DrawingTool, type Ground, type Keys } from "../tools/tool";
import type { ToolId } from "../tools/toolbox";
import { TextPress, Typing } from "../tools/typing";
import type { Button, Moment, Move, Row } from "./rows";

export interface Picture {
  /** The sheet at that moment, and how far it has been moved and zoomed. */
  shapes: Shape[];
  moved: Point;
  zoom: number;
  /** The ways of the hand in this move: the one it is on, and the ones before it. */
  way: Point[];
  gone: Point[];
  pointer: Point;
  button: Button | null;
  keys: readonly string[];
  /** The keys typed since the picture before, as their caps say: characters together, named keys apart. */
  typed: readonly string[];
}

export const LOOK = { dots: false, lines: "dotted", frame: "thin", paper: "#f4efe3" } as const;

/** Keys that have a name, and what their caps say. A space is shown among the characters it was typed between. */
const NAMED: Readonly<Record<string, string>> = {
  Enter: "Enter", Tab: "Tab", Space: "␣", Escape: "Esc", Backspace: "Bksp", Delete: "Del",
  ArrowLeft: "←", ArrowRight: "→", ArrowUp: "↑", ArrowDown: "↓",
};

/** Carries out a row and gives the picture of each of its moments, and the design as it is at the end. */
export function play(tool: ToolId, row: Row): { pictures: Picture[]; document: DesignDocument; field: Field } {
  const document = new DesignDocument(newDesign(row.grid, LOOK));
  const field = document.fields.list[0]!;
  document.edit((draft) => {
    for (const [key, value] of Object.entries(row.before ?? {})) {
      draft.set("start", key.replace("|", `|${field.id}/`), ("text" in value ? value : { look: value }) as Mark);
    }
  });
  const ground: Ground = { document, drawing: "start", field };
  const drawing = toolWith(tool, row.look);
  const typing = tool === "text" ? new Typing(document, row.look as TextSettings) : null;
  const pictures = new Map<Moment, Picture>();
  let moved: Point = [0, 0];
  let zoom = 1;
  let typed: string[] = [];

  const shapes = (): Shape[] => {
    const caret = typing?.caret;
    if (!caret || typing!.away) return pictureOf(document);
    const heading = headingOf(caret.field.lattice, caret.way);
    const size = (row.look as TextSettings).size;
    return [...pictureOf(document), ...caretPicture(document, "start", { ...caret, heading }, typing!.text !== "", size).shapes];
  };
  const take = (moment: Moment, way: readonly Point[], button: Button | null, keys: readonly string[] = []) => {
    pictures.set(moment, {
      shapes: shapes(),
      moved,
      zoom,
      // The wheel turns while the hand stays where it is.
      way: button === "wheel" ? [] : way.slice(-2),
      gone: button === "wheel" ? [] : way.slice(0, -1),
      pointer: button === "wheel" ? way[0]! : way.at(-1)!,
      button: button === "none" ? null : button,
      keys,
      typed: caps(typed),
    });
    typed = [];
  };
  for (const moment of row.frames) if (moment === "before") take(moment, [row.moves[0]!.way[0]!], null);

  row.moves.forEach((move, index) => {
    const keys = keysOf(move);
    const reach = (i: number) => {
      const moment = row.frames.find((frame) => typeof frame === "object" && "point" in frame && frame.move === index && frame.point === i);
      if (moment) take(moment, move.way.slice(0, i + 1), move.button, move.keys);
    };
    if (typing) typeWith(typing, drawing as TextTool, ground, move, keys, 1000 * (index + 1), reach);
    else {
      const draft = document.begin();
      const stroke = drawing?.start(ground, draft, move.way[0]!, keys);
      move.way.forEach((point, i) => {
        if (i > 0) stroke?.move(point);
        const before = move.way[i - 1];
        if (!drawing && before) moved = [moved[0] + point[0] - before[0], moved[1] + point[1] - before[1]];
        if (!drawing && move.keys?.includes("Ctrl")) [moved, zoom] = [[0, 0], 1.5];
        reach(i);
      });
      draft.commit();
    }
    move.typed?.forEach((name, k) => {
      if (typing) typeKey(typing, name);
      typed.push(name);
      const moment = row.frames.find((frame) => typeof frame === "object" && "key" in frame && frame.move === index && frame.key === k);
      if (moment) take(moment, [move.way.at(-1)!], "none");
    });
  });
  return { pictures: row.frames.map((moment) => pictures.get(moment)!), document, field };
}

const keysOf = (move: Move): Keys => {
  const held = (key: string) => move.keys?.includes(key) ?? false;
  return { ...NO_KEYS, erase: move.button === "right", shift: held("Shift"), alt: held("Alt"), ctrl: held("Ctrl") };
};

/**
 * A move of Text, as the sheet takes it: the hand points, the right button erases, and the left one presses on the place
 * it has come to, which a click there then turns or a drag picks.
 */
function typeWith(typing: Typing, tool: TextTool, ground: Ground, move: Move, keys: Keys, time: number, reach: (i: number) => void): void {
  const { field } = ground;
  const [first] = move.way as [Point];
  if (move.button === "none") {
    return move.way.forEach((point, i) => {
      typing.point(field, tool.aim(ground, point, keys));
      reach(i);
    });
  }
  if (move.button === "right") {
    typing.end();
    const draft = ground.document.begin();
    const stroke = tool.start(ground, draft, first, keys);
    move.way.forEach((point, i) => {
      if (i > 0) stroke.move(point);
      reach(i);
    });
    return draft.commit();
  }
  const place = tool.aim(ground, first, keys);
  // The hand comes to the place before it presses.
  typing.point(field, place);
  if (move.button === "double") {
    // Two clicks, and then the double click, as the sheet hears them.
    for (const after of [0, 100]) new TextPress(typing, tool, ground, first, keys).release(false, time + after);
    if (place !== null) typing.edit(field, place, nearestText(ground.document, "start", place, toSheet(field, first)));
    return reach(0);
  }
  const press = new TextPress(typing, tool, ground, first, keys);
  move.way.forEach((point, i) => {
    if (i > 0) press.move(point);
    if (i === move.way.length - 1) press.release(move.way.length > 1, time);
    reach(i);
  });
}

/** Before the name of a key, holds Shift for that key. */
const SHIFT = "Shift+";
/** What a key's cap says, or nothing for a character. */
const capOf = (name: string): string | undefined =>
  name.startsWith(SHIFT) ? `Shift ${capOf(name.slice(SHIFT.length)) ?? name.slice(SHIFT.length)}` : NAMED[name];

/** A key as the hidden field of the sheet takes it: typing uses it, or it is a character of the text. */
function typeKey(typing: Typing, typed: string): void {
  const shift = typed.startsWith(SHIFT);
  const name = shift ? typed.slice(SHIFT.length) : typed;
  const key = name === "Space" ? " " : name;
  if (typing.key(key, shift) || (name in NAMED && name !== "Space")) return;
  if (typing.single) typing.type(key);
  else typing.show(typing.text + key);
}

/** Characters typed one after another share a cap. */
function caps(typed: readonly string[]): string[] {
  const shown: string[] = [];
  let run = "";
  for (const name of typed) {
    const cap = capOf(name);
    if (cap === undefined || name === "Space") {
      run += cap ?? name;
      continue;
    }
    if (run) shown.push(run);
    run = "";
    shown.push(cap);
  }
  return run ? [...shown, run] : shown;
}

/** The tool with one look, or null for the hand, which draws nothing. */
function toolWith(tool: ToolId, look: Row["look"]): DrawingTool | null {
  if (tool === "fill") return fillTool(look as FillLook);
  if (tool === "text") return textTool(look as TextSettings);
  return tool === "border" ? borderTool(look as BorderLook) : null;
}
