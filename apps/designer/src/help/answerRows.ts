import { DesignDocument } from "../document/document";
import { newDesign } from "../document/newDesign";
import type { Point } from "../geometry/names";
import { Game } from "../play/game";
import { propose, type Write } from "../play/proposal";
import { answerSelection } from "../sheet/answerSelection";
import { pictureOf } from "../sheet/picture";
import { LOOK, type Picture } from "./play";

type Move = "click" | "drag" | "type" | "erase" | "extend" | "backspace";
interface Row { caption: string; says: string; moves: Move[] }

/** The sample uses the solver's keys on a fresh pair of cells. No example is taken from the solution. */
export function answerRows(write: Write) {
  const key = write.choices.find((c) => c.trim())!;
  const rows: Row[] = [
    { caption: "Select a cell and type", says: `Click the first cell. Type ${key} to write it there.`, moves: ["click", "type"] },
    { caption: "Drag to write in several cells", says: `Drag across both cells. Type ${key} to write in both.`, moves: ["drag", "type"] },
    { caption: "Shift and arrows add cells", says: "Click the first cell. Shift and the right arrow select the second too.", moves: ["click", "extend"] },
    write.long
      ? { caption: "Keep typing for a longer answer", says: `Type ${key} twice in one cell. Backspace removes the last character.`, moves: ["click", "type", "type", "backspace"] }
      : { caption: "The same character again clears it", says: `Type ${key} in the selected cell. Type it again to clear the cell.`, moves: ["click", "type", "type"] },
    { caption: "The right button erases", says: "Write in both cells. Drag the right button across them to clear them.", moves: ["drag", "type", "erase"] },
  ];
  return rows.map(({ caption, says, moves }) => {
    const design = new DesignDocument(newDesign({ kind: "square", columns: 2, rows: 1 }, LOOK));
    const game = new Game(design, {
      ...propose(design), write: { ...write, grids: ["g1"], given: new Map(), skip: new Set() },
    });
    const field = game.sheet.fields.list[0]!;
    const start: Point = [0.5, 0.5];
    const end: Point = [1.5, 0.5];
    const pictures = moves.map((move): Picture => {
      const drag = move === "drag" || move === "erase";
      if (move === "type") game.type(key);
      else if (move === "backspace") game.clear(true);
      else if (move === "extend") game.arrow("ArrowRight", true);
      else {
        const action = game.drag(field, start, move === "erase", false)!;
        if (drag) action.move(end);
        action.finish();
      }
      return {
        shapes: [...pictureOf(game.sheet, ["start", "end"]), ...answerSelection(game)],
        moved: [0, 0], zoom: 1, way: drag ? [start, end] : [], gone: [], pointer: drag ? end : move === "click" ? start : [1.95, 1.15],
        button: move === "erase" ? "right" : drag || move === "click" ? "left" : null,
        keys: move === "extend" ? ["Shift", "→"] : [], typed: move === "type" ? [key] : move === "backspace" ? ["Bksp"] : [],
        pipette: false, look: undefined, drawing: null,
      };
    });
    return { caption, says, pictures, marks: game.marks, selected: game.selected };
  });
}
