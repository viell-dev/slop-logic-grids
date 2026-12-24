import { kindOf, omitMarks, type AreaMark, type BorderLook, type Ink, type Key, type LineMark, type Mark } from "../document/design";
import { copyOf, fitted, readCopy } from "../document/copying";
import { DesignDocument, type Drawing } from "../document/document";
import { fillsOn } from "../document/fills";
import { SHEET } from "../document/inks";
import { newDesign, newGrid } from "../document/newDesign";
import { gridsOf } from "../document/placing";
import { sliceAt } from "../document/pieces";
import { toField, toSheet, type Field } from "../geometry/fields";
import type { Point } from "../geometry/names";
import { mean, outlineOf } from "../geometry/shape";
import { paperOf } from "../sheet/gridShapes";
import { inkAt } from "../sheet/paintShapes";
import { caretPicture, type NextText } from "../sheet/caret";
import { caretShapes, gripShapes, tagShapes } from "../sheet/overlay";
import { nearestText } from "../sheet/markShapes";
import { pictureOf } from "../sheet/picture";
import { sceneOf } from "../sheet/scene";
import { boxShapes, coveredBy, outlineShapes } from "../sheet/selected";
import type { Shape } from "../sheet/shapes";
import { UNIT } from "../sheet/units";
import { borderTool } from "../tools/border";
import { fillTool, turnedOn, type FillSettings, type FillTool } from "../tools/fill";
import { ERASES_ALL, Erasing, type Erases } from "../tools/eraser";
import { areaTool, LABEL, labelKey, labelPlace, labelSettings, type AreaSettings, type AreaTool } from "../tools/area";
import { lineTool, type LineSettings } from "../tools/line";
import { symbolTool, type SymbolSettings, type SymbolTool } from "../tools/symbol";
import { ClueStroke } from "../tools/clues";
import { gridTool, gripsOf, isTab, sameGrip } from "../tools/grid";
import { firstWay, headingOf } from "../tools/places";
import { paintedWith, PICTURE_START, toolsets, withColours } from "../tools/readyMade";
import { recolour } from "../tools/recolour";
import { Selecting, type SelectPress } from "../tools/select";
import { likeIt, lookOf } from "../tools/settingsOf";
import { MoveStroke, onTag } from "../tools/tags";
import { textTool, type TextSettings, type TextTool } from "../tools/text";
import { NO_KEYS, type Ground, type Keys, type PointerTool } from "../tools/tool";
import type { Settings, ToolId } from "../tools/toolbox";
import { ARROWS, TextPress, Typing } from "../tools/typing";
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
  /** Whether the hand holds the pipette, and the look the tool has then, which the pipette changes. */
  pipette: boolean;
  look: Row["look"];
  /** The drawing that is drawn on, for a row that is about Start and End. */
  drawing: Drawing | null;
  leftOut?: boolean;
}

export const LOOK = { dots: false, lines: "dotted", frame: "thin", paper: "#f4efe3" } as const;

/** Keys that have a name, and what their caps say. `Switch` is the X that goes to the other drawing. A space is shown among the characters it was typed between. */
const NAMED: Readonly<Record<string, string>> = {
  Switch: "X", Enter: "Enter", Tab: "Tab", Space: "␣", Escape: "Esc", Backspace: "Bksp", Delete: "Del",
  ArrowLeft: "←", ArrowRight: "→", ArrowUp: "↑", ArrowDown: "↓", PageUp: "PgUp", PageDown: "PgDn",
};

/** How near the hand has to come to something thin for Select to take it, as on the sheet at 100%. */
const REACH = 4 / UNIT;

/** The size of a pixel in the cells of a grid, as help draws it. */
export const pixelOf = ({ unit }: Field): number => 1 / (UNIT * unit);

/**
 * Carries out a row and gives the picture of each of its moments, the design as it is at the end, and the grids and clue
 * blocks as they lay at first.
 */
export function play(tool: ToolId, row: Row): { pictures: Picture[]; document: DesignDocument; field: Field; before: readonly Field[] } {
  const design = newDesign(row.grid, LOOK, row.clues);
  if (row.second) design.grids.set("g2", { ...newGrid(row.second.grid, LOOK), name: "Grid 2", unit: row.second.unit, at: row.second.at });
  const document = new DesignDocument(design);
  const before = document.fields.list;
  const field = before[0]!;
  const put = (drawing: Drawing, marks: Row["before"] = {}) => document.edit((draft) => {
    for (const [key, value] of Object.entries(marks)) {
      if ("runs" in value) {
        // A line is named by its number, which the design gives out, and its stops are on the grid.
        const runs = value.runs.map((run) => run.map((stop) => `${field.id}/${stop}`));
        draft.set(drawing, `line|#${document.nextNumber()}`, { ...value, runs } satisfies LineMark);
      } else if ("cells" in value) {
        const cells = value.cells.map((cell) => `${field.id}/${cell}`);
        draft.set(drawing, `area|#${document.nextNumber()}`, { ...value, cells } satisfies AreaMark);
      } else draft.set(drawing, key.replace(/\|(?=(\.?))/, (_, block) => `|${field.id}${block ? "" : "/"}`), ("text" in value ? value : { look: value }) as Mark);
    }
  }, drawing);
  put("start", row.before);
  put("end", row.solution);
  let ground: Ground = { document, drawing: row.drawing ?? "start", field };
  // R changes the settings that a row starts with, so the tool works on a copy of them.
  const settings = row.look && { ...row.look };
  const hand = toolWith(tool, settings);
  /** Text's typing, or the label of the area that Area has just drawn. */
  let typing = tool === "text" ? new Typing(document, row.look as TextSettings, ground.drawing) : null;
  /** The area whose label the caret waits for. */
  let labelled: Key | null = null;
  const next: NextText = tool === "area" ? LABEL : (row.look as TextSettings | undefined) ?? { size: 0 };
  /** What Select has taken, what it has copied, and a press of it that is held. */
  let selecting = tool === "select" ? new Selecting(document, ground.drawing) : null;
  const erasing = tool === "eraser" ? new Erasing(document, (row.look as Erases | undefined) ?? ERASES_ALL) : null;
  let copied = "";
  let pressed: SelectPress | null = null;
  /** A press of Text that is held, which shows where letting go puts the caret. */
  const held: { press: TextPress | null } = { press: null };
  const pictures = new Map<Moment, Picture>();
  let moved: Point = [0, 0];
  let zoom = 1;
  let typed: string[] = [];
  /** The drag of Grid that pulls clues out or pushes them in, while it lasts. */
  let pulled: ClueStroke | null = null;
  /** The grid that Grid shapes. */
  let chosen = field.id;

  /** Gives the tool other settings, as a ready-made tool and Copy a look do. It holds on to the ones it has, so they change in place. */
  const setAll = (wanted: object) => {
    const changed = settings as Record<string, unknown>;
    for (const key of Object.keys(changed)) delete changed[key];
    Object.assign(changed, structuredClone(wanted));
  };

  /** The design as it shows at that moment: Start, and over it End while End is drawn on. */
  const picture = () => pictureOf(document, ground.drawing === "end" ? ["start", "end"] : ["start"]);
  const shapes = (): Shape[] => {
    if (selecting && !typing?.caret) {
      const around = coveredBy(sceneOf(document, [ground.drawing]), ground.drawing, selecting.keys).flatMap((one) => outlineShapes(one, 1 / UNIT));
      return [...picture(), ...around, ...(pressed?.box ? boxShapes(pressed.box, 1 / UNIT) : [])];
    }
    // Grid shows its grips, where the grid is at that moment, and which lines the clues describe that are being pulled.
    if (tool === "grid" && row.second) return [...picture(), ...gridsOf(document).flatMap((one) => tagShapes(one, pixelOf(one), one.id === chosen, false))];
    if (tool === "grid") {
      const shaped = document.fields.get(field.id)!;
      const grips = gripsOf(shaped).filter((grip) => row.tabs || !isTab(grip));
      return [...picture(), ...gripShapes(shaped, grips, 1 / UNIT, grips.find((grip) => pulled && sameGrip(grip, pulled.grip)) ?? null, true)];
    }
    const lands = held.press?.lands;
    if (lands) {
      const way = headingOf(field.lattice, lands.way ?? typing?.caret?.way ?? firstWay(field.lattice));
      return [...picture(), ...caretShapes(field, lands.place, way, null)];
    }
    const caret = typing?.caret;
    if (!caret) return picture();
    const heading = labelled || selecting ? null : headingOf(caret.field.lattice, caret.way);
    return [...picture(), ...caretPicture(document, ground.drawing, { ...caret, heading }, typing!.behind, next).shapes];
  };
  const take = (moment: Moment, way: readonly Point[], button: Button | null, keys: readonly string[] = [], pipette = false) => {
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
      pipette,
      look: settings && { ...settings },
      drawing: row.drawing ? ground.drawing : null,
      ...(document.play.leftOut?.length && { leftOut: true }),
    });
    typed = [];
  };
  for (const moment of row.frames) if (moment === "before") take(moment, [row.moves[0]!.way[0]!], null);

  row.moves.forEach((move, index) => {
    if (move.switches) {
      typing?.end();
      ground = { ...ground, drawing: move.switches };
      if (tool === "text") typing = new Typing(document, settings as TextSettings, ground.drawing);
      typed.push("Switch");
    }
    if (move.picks !== undefined && settings) {
      // A number takes up a ready-made tool of the row's toolset, as on the sheet.
      const painted = paintedWith(document.marks("start"));
      const toolset = toolsets(withColours(PICTURE_START, painted, painted)).find(({ name }) => name === row.toolset)!;
      setAll(toolset.tools[(move.picks + 9) % 10]!.settings);
      typed.push(String(move.picks));
    }
    if (move.everywhere && settings && "paint" in settings) {
      const [from, to] = [settings.paint as Ink, move.everywhere];
      document.edit((draft) => recolour(document, draft, from, to));
      settings.paint = to;
    }
    const keys = keysOf(move);
    const reach = (i: number) => {
      const moment = row.frames.find((frame) => typeof frame === "object" && "point" in frame && frame.move === index && frame.point === i);
      if (moment) take(moment, move.way.slice(0, i + 1), move.button, holdsAt(move, i) ? move.keys : []);
    };
    if (move.pipette) {
      // The rows that use it are Fill's, whose paint takes the colour.
      if (settings && "paint" in settings) settings.paint = colourUnder(document, field, move.way[0]!);
      const moment = row.frames.find((frame) => typeof frame === "object" && "point" in frame && frame.move === index && frame.point === 0);
      if (moment) take(moment, move.way, move.button, [], true);
    } else if (move.keys?.includes("I")) {
      const [top] = (selecting ?? new Selecting(document)).at(toSheet(field, move.way[0]!), REACH).under as [Key];
      const mark = document.get("start", top)!;
      if (selecting) {
        selecting.restyle(lookOf(document.fields, top, mark), kindOf(top));
        selecting.settle();
      } else setAll(likeIt(document.fields, top, mark, { [tool]: settings } as unknown as Settings).settings);
      reach(0);
    } else if (selecting) {
      const at = (i: number) => toSheet(field, move.way[i]!);
      const held = { shift: keys.shift, alt: keys.alt };
      if (move.button === "double") {
        // Two clicks, and then the double click, as the sheet hears them.
        for (let click = 0; click < 2; click++) selecting.press(at(0), REACH, held).release();
        typing = selecting.open(at(0), REACH)?.typing ?? null;
        reach(0);
      } else if (move.button === "none") {
        if (move.shares) selecting.share(move.shares);
        if (move.omit) {
          const settings = omitMarks(document.play, selecting.keys, true);
          document.edit((draft) => draft.set("play", "settings", settings), null);
        }
        if (move.carries) {
          ground = { ...ground, drawing: ground.drawing === "start" ? "end" : "start" };
          const there = new Selecting(document, ground.drawing);
          selecting.moveTo(there);
          selecting = there;
        }
        move.way.forEach((_, i) => reach(i));
      } else {
        pressed = selecting.press(at(0), REACH, held);
        move.way.forEach((_, i) => {
          const held = (key: "Alt" | "Ctrl") => holdsAt(move, i) && (move.keys?.includes(key) ?? false);
          if (i > 0) pressed!.move(at(i), { alt: held("Alt"), ctrl: held("Ctrl") });
          if (i === move.way.length - 1) {
            pressed!.release();
            pressed = null;
          }
          reach(i);
        });
      }
      if (move.sets) {
        selecting.restyle(move.sets);
        selecting.settle();
      }
    } else if (erasing) {
      const press = erasing.press(toSheet(field, move.way[0]!), REACH);
      move.way.forEach((point, i) => {
        if (i > 0) press.move(toSheet(field, point));
        if (i === move.way.length - 1) press.release();
        reach(i);
      });
    } else if (tool === "text" && typing) typeWith(typing, hand as TextTool, { ...ground, field: document.fields.at(move.way[0]!)! }, move, keys, held, reach);
    else if (move.button === "none") move.way.forEach((_, i) => reach(i));
    else {
      // A press while the caret waits for a label writes it, and a click does no more.
      const ends = tool === "area" && typing?.caret != null;
      if (tool === "area") typing?.end();
      const draft = document.begin(ground.drawing);
      // A move of Grid starts on the grid that the one before it has left.
      const named = row.second && tool === "grid" ? gridsOf(document).find((one) => onTag(one, toField(one, move.way[0]!), pixelOf(one))) : undefined;
      const own = (point: Point) => (named ? toField(named, point) : point);
      const stroke = named
        ? new MoveStroke(draft, { ...ground, field: named }, own(move.way[0]!))
        : hand?.start({ ...ground, field: (tool === "grid" ? document.fields.get(field.id) : document.fields.at(move.way[0]!))! }, draft, move.way[0]!, keys);
      chosen = named?.id ?? chosen;
      pulled = stroke instanceof ClueStroke ? stroke : null;
      move.way.forEach((point, i) => {
        // Shift and Alt count from where they are pressed, as on the sheet.
        const held = (key: string) => holdsAt(move, i) && (move.keys?.includes(key) ?? false);
        if (i > 0) stroke?.move(own(point), held("Shift"), held("Alt"));
        const before = move.way[i - 1];
        if (!hand && before) moved = [moved[0] + point[0] - before[0], moved[1] + point[1] - before[1]];
        if (!hand && move.keys?.includes("Ctrl")) [moved, zoom] = [[0, 0], 1.5];
        reach(i);
      });
      if (ends && move.way.length === 1) draft.drop();
      else draft.commit();
      const begun = tool === "area" && (settings as AreaSettings).label ? (hand as AreaTool).begun : null;
      const area = begun === null ? undefined : (document.get("start", begun) as AreaMark | undefined);
      const place = area && labelPlace(field.lattice, area);
      if (place && !(ends && move.way.length === 1)) {
        typing = new Typing(document, labelSettings(settings as AreaSettings));
        typing.start(field, place);
        labelled = begun;
      }
    }
    move.typed?.forEach((name, k) => {
      if (typing) typeKey(typing, name, (key, shift) => labelled !== null && labelKey(typing!, document, labelled, key, shift));
      else if (selecting && name === "Ctrl+C") copied = copyOf(document, "start", selecting.keys);
      else if (selecting && name === "Ctrl+V") selecting.paste(fitted(readCopy(copied)!, document.fields, field).marks, toSheet(field, move.way.at(-1)!), REACH);
      else if (selecting) selectKey(selecting, name);
      if (tool === "symbol" && (name === "R" || name === `${SHIFT}R`)) turn(hand as SymbolTool, settings as SymbolSettings, ground, move, name !== "R");
      if (tool === "fill" && (name === "R" || name === `${SHIFT}R`)) turnSplit(hand as FillTool, settings as FillSettings, ground, move, name !== "R");
      typed.push(name);
      const moment = row.frames.find((frame) => typeof frame === "object" && "key" in frame && frame.move === index && frame.key === k);
      if (moment) take(moment, [move.way.at(-1)!], "none");
    });
  });
  return { pictures: row.frames.map((moment) => pictures.get(moment)!), document, field, before };
}

/** A key of Select: an arrow moves what is selected, Page Up and Page Down change its order, Delete takes it away, and R turns it. */
function selectKey(selecting: Selecting, name: string): void {
  const way = ARROWS[name];
  if (way) selecting.nudge(way, false);
  else if (name === "PageUp" || name === "PageDown") selecting.arrange(name === "PageUp" ? 1 : -1);
  else if (name === "Delete") selecting.remove();
  else if (name === "R" || name === `${SHIFT}R`) selecting.turn(name !== "R");
}

/** R turns the next symbol one step on the place under the hand, as the sheet does. */
function turn(tool: SymbolTool, settings: SymbolSettings, ground: Ground, move: Move, back: boolean): void {
  const step = tool.step(ground, tool.aim(ground, move.way.at(-1)!, keysOf(move)));
  settings.turn = ((((settings.turn + (back ? -step : step) + 180) % 360) + 360) % 360) - 180;
}

/** R turns two colours to the next split of the cell under the hand, as the sheet does. */
function turnSplit(tool: FillTool, settings: FillSettings, ground: Ground, move: Move, back: boolean): void {
  const place = tool.aim(ground, move.way.at(-1)!, keysOf(move)) ?? [...ground.field.cells][0]!;
  settings.facing = turnedOn(settings, tool.outline(ground, place), back);
}

/**
 * What the pipette takes at a point of the grid in help: the fill on top there, one half of two colours, or the paper.
 * On the sheet it takes whatever is drawn on top. The rows of help point only at fills and paper.
 */
function colourUnder(document: DesignDocument, field: Field, at: Point): Ink {
  const { lattice } = field;
  const cell = lattice.cellAt(at);
  if (!cell) return SHEET;
  const outline = outlineOf(lattice, cell);
  const count = 2 * outline.length;
  const slice = sliceAt(outline, mean(outline), at);
  const marks = document.marks("start");
  const fill = fillsOn((key) => marks.get(key), cell, count)[slice];
  if (!fill) return paperOf(field, cell) ?? SHEET;
  const { paint } = fill.look;
  return typeof paint === "string" ? paint : "pattern" in paint ? paint.ink : inkAt(fill, slice, count);
}

/** Whether the keys of a move are held at a point of its way. */
const holdsAt = ({ holds }: Move, point: number): boolean => !holds || (point >= holds.from && point < (holds.until ?? Infinity));

/** The keys held where a move starts. */
const keysOf = (move: Move): Keys => {
  const held = (key: string) => holdsAt(move, 0) && (move.keys?.includes(key) ?? false);
  return { ...NO_KEYS, erase: move.button === "right", shift: held("Shift"), alt: held("Alt"), ctrl: held("Ctrl") };
};

/**
 * A move of Text, as the sheet takes it: the hand only moves, the right button erases, and the left one presses on a
 * place, which a click then puts the caret on, or a drag with Continue that sets the way too.
 */
function typeWith(typing: Typing, tool: TextTool, ground: Ground, move: Move, keys: Keys, held: { press: TextPress | null }, reach: (i: number) => void): void {
  const { field } = ground;
  const [first] = move.way as [Point];
  if (move.button === "none") return move.way.forEach((_, i) => reach(i));
  if (move.button === "right") {
    typing.end();
    const draft = ground.document.begin(ground.drawing);
    const stroke = tool.start(ground, draft, first, keys);
    move.way.forEach((point, i) => {
      if (i > 0) stroke.move(point);
      reach(i);
    });
    return draft.commit();
  }
  if (move.button === "double") {
    // Two clicks, and then the double click, as the sheet hears them.
    for (let click = 0; click < 2; click++) new TextPress(typing, tool, ground, first, keys).release();
    const place = tool.aim(ground, first, keys);
    if (place !== null) typing.edit(field, place, nearestText(ground.document, ground.drawing, place, toSheet(field, first)));
    return reach(0);
  }
  const press = (held.press = new TextPress(typing, tool, ground, first, keys));
  move.way.forEach((point, i) => {
    if (i > 0) press.move(point);
    if (i === move.way.length - 1) {
      press.release();
      held.press = null;
    }
    reach(i);
  });
}

/** Before the name of a key, holds Shift or Ctrl for that key. */
const SHIFT = "Shift+";
const CTRL = "Ctrl+";
/** What a key's cap says, or nothing for a character. */
const capOf = (name: string): string | undefined => {
  const held = [SHIFT, CTRL].find((key) => name.startsWith(key));
  return held ? `${held.slice(0, -1)} ${capOf(name.slice(held.length)) ?? name.slice(held.length)}` : NAMED[name];
};

/**
 * A key as the hidden field of the sheet takes it: the label of an area uses it, or typing does, or it is a character of
 * the text.
 */
function typeKey(typing: Typing, typed: string, label: (key: string, shift: boolean) => boolean): void {
  const shift = typed.startsWith(SHIFT);
  const name = shift ? typed.slice(SHIFT.length) : typed;
  const key = name === "Space" ? " " : name;
  if (label(key, shift) || typing.key(key, shift) || (name in NAMED && name !== "Space")) return;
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

/** The tool with one look, or null for the hand, which changes nothing. */
function toolWith(tool: ToolId, look: Row["look"]): PointerTool | null {
  if (tool === "grid") return gridTool();
  if (tool === "fill") return fillTool(look as FillSettings);
  if (tool === "text") return textTool(look as TextSettings);
  if (tool === "symbol") return symbolTool(look as SymbolSettings);
  if (tool === "line") return lineTool(look as LineSettings);
  if (tool === "area") return areaTool(look as AreaSettings);
  return tool === "border" ? borderTool(look as BorderLook) : null;
}
