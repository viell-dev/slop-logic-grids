import { DesignDocument } from "../document/document";
import { newDesign } from "../document/newDesign";
import { keyOf } from "../document/design";
import { SQUARE } from "../document/splits";
import type { Point } from "../geometry/names";
import { KEYS, type Brush } from "../play/brushes";
import { fillMark } from "../tools/fill";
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

type Gesture = "click" | "drag" | "back" | "right" | "clue" | "next" | "empty" | "second";

/** Run each row on a new sheet. The first cell of the pipette row is a printed clue, outside the answer places. */
export function brushRows(brush: Brush) {
  const shade = brush.name === "Shade";
  const noun = shade ? "colour" : "symbol";
  const rows: { caption: string; says: string; moves: Gesture[] }[] = [
    { caption: "Click or drag", says: "Click to answer in one place. Drag from the second place to cover both.", moves: ["click", "back"] },
    { caption: "Start on the same " + noun + " to erase", says: "Drag twice across both places. The second drag clears them.", moves: ["drag", "drag"] },
    { caption: "Right button marks ✕ or clears it", says: "Drag the right button to replace the answers with crosses. Do it again to clear them.", moves: ["drag", "right", "right"] },
    { caption: "An answer replaces a ✕", says: "Mark both places with the right button. Click to answer in the first.", moves: ["right", "click"] },
  ];
  if (brush.choices.length > 1) rows.push(
    { caption: "Click a clue to take its " + noun, says: "Click the printed clue. Click the next place to use what you picked.", moves: ["clue", "second"] },
    { caption: "Pick by key, then 0 for Empty", says: "Press 2 and click to draw. Press 0 and drag to clear the answer.", moves: ["next", "click", "empty", "drag"] },
  );
  return rows.map(({ caption, says, moves }) => {
    const design = newDesign({ kind: "square", columns: 2, rows: 1 }, LOOK);
    const land = brush.lands.has("cell") ? "cell" : brush.lands.has("side") ? "side" : brush.lands.has("corner") ? "corner"
      : brush.lands.has("spot") ? "spot" : "cell";
    const first: Point = land === "corner" ? [0, 0] : land === "side" ? [0.5, 0] : land === "spot" ? [0.5, 0.2] : [0.5, 0.5];
    const second: Point = [first[0] + 1, first[1]];
    const document = new DesignDocument(design);
    const field = document.fields.list[0]!;
    const skip = new Set<string>();
    if (moves.includes("clue")) {
      const choice = brush.choices[1]!;
      const cell = field.lattice.cell(0, 0);
      skip.add(cell);
      document.edit((draft) => draft.set("start", keyOf(shade ? "fill" : "symbol", cell), "paint" in choice ? fillMark(choice, SQUARE) : choice));
    }
    const game = new Game(document, {
      ...propose(document), brushes: [{ ...brush, grids: [field.id], lands: new Set([land]), given: new Map(), skip }],
    });
    const pictures = moves.map((move): Picture => {
      const drag = move === "drag" || move === "right" || move === "back";
      const key = move === "next" ? KEYS[2] : move === "empty" ? KEYS[0] : undefined;
      const at: Point = move === "clue" ? [0.5, 0.5] : move === "second" || move === "back" ? second : first;
      const to = move === "back" ? first : second;
      if (key) game.type(key);
      else {
        const action = game.drag(field, at, move === "right", false);
        if (drag) action?.move(to);
        action?.finish();
      }
      return {
        shapes: [...pictureOf(game.sheet, ["start", "end"]), ...answerSelection(game)],
        moved: [0, 0], zoom: 1, way: drag ? [at, to] : [], gone: [], pointer: drag ? to : key ? [1.95, 1.15] : at,
        button: key ? null : move === "right" ? "right" : "left", keys: key ? [key] : [], typed: [],
        pipette: move === "clue", look: undefined, drawing: null,
      };
    });
    return { caption, says, pictures, marks: game.marks, crosses: game.sheet.crosses };
  });
}
