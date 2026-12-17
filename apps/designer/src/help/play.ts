import type { FillMark } from "../document/design";
import { DesignDocument } from "../document/document";
import { newDesign } from "../document/newDesign";
import type { Field } from "../geometry/fields";
import type { Point } from "../geometry/names";
import { gridShapes } from "../sheet/gridShapes";
import { markShapes } from "../sheet/markShapes";
import type { Shape } from "../sheet/shapes";
import { fillTool } from "../tools/fill";
import { NO_KEYS, type DrawingTool, type ToolId } from "../tools/tool";
import type { Button, Moment, Row } from "./rows";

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
}

export const LOOK = { dots: false, lines: "dotted", frame: "thin", paper: "#f4efe3" } as const;

/** Carries out a row and gives the picture of each of its moments, and the design as it is at the end. */
export function play(tool: ToolId, row: Row): { pictures: Picture[]; document: DesignDocument; field: Field } {
  const document = new DesignDocument(newDesign(row.grid, LOOK));
  const field = document.fields.list[0]!;
  document.edit((draft) => {
    for (const [line, at, paint] of row.painted ?? []) {
      const mark: FillMark = { look: { paint } };
      draft.set("start", `fill|${field.lattice.cell(line, at)}`, mark);
    }
  });
  const drawing: DrawingTool | null = tool === "fill" ? fillTool({ paint: row.paint ?? "auto" }) : null;
  const pictures = new Map<Moment, Picture>();
  let moved: Point = [0, 0];
  let zoom = 1;

  const take = (moment: Moment, way: readonly Point[], button: Button | null, keys: readonly string[] = []) => {
    pictures.set(moment, {
      shapes: draw(document),
      moved,
      zoom,
      // The wheel turns while the hand stays where it is.
      way: button === "wheel" ? [] : way.slice(-2),
      gone: button === "wheel" ? [] : way.slice(0, -1),
      pointer: button === "wheel" ? way[0]! : way.at(-1)!,
      button,
      keys,
    });
  };
  for (const moment of row.frames) if (moment === "before") take(moment, [row.moves[0]!.way[0]!], null);

  row.moves.forEach((move, index) => {
    const draft = document.begin();
    const keys = { ...NO_KEYS, erase: move.button === "right" };
    const stroke = drawing?.start({ document, drawing: "start", field }, draft, move.way[0]!, keys);
    move.way.forEach((point, i) => {
      if (i > 0) stroke?.move(point);
      const before = move.way[i - 1];
      if (!drawing && before) moved = [moved[0] + point[0] - before[0], moved[1] + point[1] - before[1]];
      if (!drawing && move.keys?.includes("Ctrl")) [moved, zoom] = [[0, 0], 1.5];
      const moment = row.frames.find((frame) => typeof frame === "object" && frame.move === index && frame.point === i);
      if (moment) take(moment, move.way.slice(0, i + 1), move.button, move.keys);
    });
    draft.commit();
  });
  return { pictures: row.frames.map((moment) => pictures.get(moment)!), document, field };
}

function draw(document: DesignDocument): Shape[] {
  const printed = document.fields.list.map(gridShapes);
  const marks = [...document.marks("start")].flatMap(([key, mark]) => markShapes(document.fields, key, mark)?.shapes ?? []);
  return [...printed.flatMap((grid) => grid.paper), ...marks, ...printed.flatMap((grid) => [...grid.printed.values()].flat())];
}
