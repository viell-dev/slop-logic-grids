import { DesignDocument } from "../document/document";
import { newDesign } from "../document/newDesign";
import type { Point } from "../geometry/names";
import { Game } from "../play/game";
import { directionHelp, type Pen } from "../play/paths";
import { propose } from "../play/proposal";
import { answerSelection } from "../sheet/answerSelection";
import { pictureOf } from "../sheet/picture";
import { LOOK, type Picture } from "./play";

interface Move { way: Point[]; right?: boolean; shift?: boolean; hold?: boolean }
interface Row { caption: string; says: string; moves: Move[] }

const halfSides = (): Row => ({
  caption: "Hold Shift for half sides",
  says: "Drag from a corner to the middle of a side. Stay on the sides of the cells.",
  moves: [{ way: [[1, 1], [1.5, 1]], shift: true }, { way: [[1.5, 1], [2, 1]], shift: true }],
});

export function divideRows(sidesOnly = false) {
  const top: Move = { way: [[0.5, 0.5], [2.5, 0.5]] };
  const below: Move = { way: [[0.5, 1.5], [1.5, 1.5]] };
  const edge: Move = { way: [[0, 1], [3, 1]] };
  const cross: Move = { way: [[0.5, 1]], right: true };
  return picturesFor([
    {
      caption: "Start at a corner to draw a border",
      says: "Drag along a side. Start along the border again to erase it.",
      moves: [edge, { way: [[3, 1], [2, 1]] }],
    },
    {
      caption: "Start inside to paint",
      says: "Two painted areas make a border where they meet. An empty cell makes none. Draw the rest by hand.",
      moves: [top, below, { way: [[2, 1], [3, 1]] }],
    },
    {
      caption: "Grow into another area to take cells",
      says: "Start in an area and drag out of it. The border moves.",
      moves: [top, below, { way: [[0.5, 1.5], [0.5, 0.5]] }],
    },
    {
      caption: "Right-click inside to clear paint",
      says: "Hold the right button to clear more than one cell.",
      moves: [top, { way: [[0.5, 0.5], [1.5, 0.5]], right: true }],
    },
    {
      caption: "Right-click a side to mark ✕",
      says: "The cross goes when a border appears, even one made by painting.",
      moves: [cross, top, below],
    },
    sidesOnly ? halfSides() : {
      caption: "Hold Shift for cuts",
      says: "A cut through a cell is always drawn. Hold Shift to draw through the centre or along half a side.",
      moves: [{ way: [[0, 0], [1, 1]], shift: true }, { way: [[1, 1], [1.5, 1]], shift: true }],
    },
  ]);
}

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
  const rows: Row[] = [
    {
      caption: trace ? "Drag along the sides" : "Drag through cells",
      says: trace ? "A click draws nothing. Drag from one corner to another."
        : directionHelp(pen, choice) || "A click draws nothing. Drag from the first cell to the last.",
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
  if (trace) rows.push(pen.sidesOnly ? halfSides() : {
    caption: "Hold Shift for cuts",
    says: "Drag from a corner through the centre. Shift also draws half a side at a time.",
    moves: [{ way: [[0, 0], [1, 1]], shift: true }, { way: [[1, 1], [1.5, 1]], shift: true }],
  });

  return picturesFor(rows, pen, choice);
}

function picturesFor(rows: Row[], pen?: Pen, choice = 0) {
  return rows.map(({ caption, says, moves }) => {
    const design = new DesignDocument(newDesign({ kind: "square", columns: 3, rows: 2 }, { ...LOOK, dots: pen?.name === "Trace" }));
    if (!pen) design.edit((draft) => {
      draft.set("end", "area|#1", { look: { outline: "sides", width: 0.05, ink: "auto" }, cells: [...design.fields.list[0]!.cells] });
    }, "end");
    const game = new Game(design, pen ? {
      ...propose(design), pens: [{ ...pen, grids: ["g1"], given: new Map(), ...(pen.name === "Connect" && { skip: new Set<string>() }) }],
    } : propose(design));
    if (pen) game.pick(choice || 1);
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
    return { caption, says, pictures, marks: game.marks, crosses: game.sheet.crosses, walls: game.sheet.walls };
  });
}
