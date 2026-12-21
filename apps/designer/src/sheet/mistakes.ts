import { kindOf, type AnswerKind } from "../document/design";
import { toSheet } from "../geometry/fields";
import type { Place } from "../geometry/names";
import { outlinesOf } from "../geometry/outline";
import { pointOf } from "../geometry/shape";
import { WALL } from "../play/divide";
import { extraDivision } from "../play/division";
import type { Game } from "../play/game";
import { extraMarks } from "../play/proposal";
import { bodiesOf, pieceOf, type Cover } from "./bodies";
import { borderLines } from "./borderShapes";
import { sceneOf } from "./scene";
import { covered, outlineShapes, type Covered } from "./selected";
import { group } from "./shapes";
import { UNIT } from "./units";

const RED = "#d61636";
const PINK = "#ffd1df";

/** Keep the actual marks visible inside their outlines, even on red paint and across shared letters. */
export function mistakeCovers(game: Game) {
  const covers: { tool: AnswerKind | "area"; body: Covered }[] = [];
  const { sheet, marks, proposal } = game;
  if (!proposal.ready || !game.guides.helpers.mistakes) return covers;
  const scene = sceneOf(sheet, ["start", "end"], true);
  const byTool = new Map<AnswerKind, Cover[]>();
  function add(name: AnswerKind, ...bodies: Cover[]) {
    if (!byTool.has(name)) byTool.set(name, []);
    byTool.get(name)!.push(...bodies);
  }
  function border(part: Place, width: number): Cover {
    const field = sheet.fields.of(part)!;
    return { strokes: { runs: borderLines(field, part), width: width * field.unit } };
  }
  for (const key of extraMarks(proposal, marks, game.editing)) {
    const kind = kindOf(key);
    add(kind === "text" ? "Write" : kind === "fill" ? "Shade" : "Place", ...bodiesOf(scene, "end", key, marks.get(key)!));
  }
  if (proposal.pens.length) for (const item of proposal.extraPaths(marks)) {
    if ("part" in item) add("Trace", border(item.part, item.width));
    else {
      const field = sheet.fields.of(item.run[0]!)!;
      const points = item.run.map((cell) => toSheet(field, pointOf(field.lattice, cell)));
      add("Connect", { strokes: { runs: [points], width: item.width * field.unit } });
    }
  }
  if (proposal.division) {
    const extra = extraDivision(sheet.fields, proposal.division, marks, sheet.walls);
    for (const part of extra.borders) add("Divide", border(part, WALL.width));
    for (const area of extra.areas) {
      const field = sheet.fields.of(area[0]!)!;
      const whole = area.filter((place) => field.cells.has(place));
      const loops = outlinesOf(field.lattice, whole).map((loop) => loop.map(({ point }) => toSheet(field, point)));
      const pieces = area.flatMap((place) => field.cells.has(place) ? [] : pieceOf(field, place));
      covers.push({ tool: "area", body: covered([{ loops }, ...pieces]) });
    }
  }
  for (const [tool, bodies] of byTool) covers.push({ tool, body: covered(bodies) });
  return covers;
}

/** Zoom changes the width of the outline on paper without comparing again. */
export function mistakeShapes(covers: ReturnType<typeof mistakeCovers>, zoom: number) {
  return covers.map(({ body, tool }) =>
    group(outlineShapes(body, 1 / (UNIT * zoom), false, RED, PINK), { "data-mistake": tool }));
}
