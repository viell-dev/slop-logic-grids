import { DesignDocument } from "../document/document";
import { newDesign } from "../document/newDesign";
import type { Point } from "../geometry/names";
import { Game } from "../play/game";
import type { Pen } from "../play/paths";
import { propose } from "../play/proposal";
import { answerSelection } from "../sheet/answerSelection";
import { pictureOf } from "../sheet/picture";
import { LOOK, type Picture } from "./play";

interface Move { way: Point[]; right?: boolean; shift?: boolean; hold?: boolean }

/** A held move leaves its draft open for the next picture. The hand can show a turn and its reversal in one drag. */
export function pathRows(pen: Pen, choice: number) {
  const trace = pen.name === "Trace";
  const apart = !trace && pen.choices[Math.max(0, choice - 1)]?.apart;
  const a: Point = trace ? [0, 1] : [0.5, 0.5];
  const b: Point = trace ? [1, 1] : [1.5, 0.5];
  const c: Point = trace ? [2, 1] : [2.5, 0.5];
  const turn: Point = trace ? [1, 2] : [1.5, 1.5];
  const side: Point = trace ? [0.5, 1] : [1, 0.5];
  const draw: Move = { way: [a, c] };
  const cross: Move = { way: [side], right: true };
  const rows: { caption: string; says: string; moves: Move[] }[] = [
    {
      caption: trace ? "Drag along the sides" : "Drag through cells",
      says: trace ? "A click draws nothing. Drag from one corner to another." : "A click draws nothing. Drag from the first cell to the last.",
      moves: [{ way: [a] }, draw],
    },
    {
      caption: "Take back a turn",
      says: "Keep holding the button. Drag back to the turn, then go straight on.",
      moves: [{ way: [a, b, turn], hold: true }, { way: [turn, b], hold: true }, { way: [b, c] }],
    },
    {
      caption: apart ? "Draw the whole line again to erase it" : "Start along the line to erase",
      says: apart ? "Each drag stays separate, even where two lines meet. Retrace the first line." : "The first step decides. Drag back along part of the line in a new stroke.",
      moves: apart ? [draw, { way: [b, turn] }, { way: [c, a] }] : [draw, { way: [c, b] }],
    },
    {
      caption: "Right button marks ✕ or clears it",
      says: "Right-click a side, then click it again with the same button. A right drag marks several.",
      moves: [cross, cross, { way: [a, c], right: true }],
    },
    {
      caption: "An answer replaces a ✕",
      says: "Draw through the cross. A right click puts the cross back and removes that step.",
      moves: [cross, draw, cross],
    },
  ];
  if (trace) rows.push({
    caption: "Hold Shift for cuts",
    says: "Drag from a corner through the centre. Shift also draws half a side at a time.",
    moves: [{ way: [[0, 0], [1, 1]], shift: true }, { way: [[1, 1], [1.5, 1]], shift: true }],
  });

  return rows.map(({ caption, says, moves }) => {
    const design = new DesignDocument(newDesign({ kind: "square", columns: 3, rows: 2 }, { ...LOOK, dots: trace }));
    const game = new Game(design, {
      ...propose(design), pens: [{ ...pen, grids: ["g1"], given: new Map() }],
    });
    game.pick(choice || 1);
    const field = game.sheet.fields.list[0]!;
    let drag: ReturnType<Game["drag"]> = null;
    const pictures = moves.map(({ way, right, shift, hold }): Picture => {
      drag ??= game.drag(field, way[0]!, !!right, !!shift)!;
      for (const point of way.slice(1)) drag.move(point);
      if (!hold) {
        drag.finish();
        drag = null;
      }
      return {
        shapes: [...pictureOf(game.sheet, ["start", "end"]), ...answerSelection(game)],
        moved: [0, 0], zoom: 1, way: way.length === 1 ? [] : way, gone: [], pointer: way.at(-1)!,
        button: right ? "right" : "left", keys: shift ? ["Shift"] : [], typed: [],
        pipette: false, look: undefined, drawing: null,
      };
    });
    return { caption, says, pictures, marks: game.marks, crosses: game.sheet.crosses };
  });
}
