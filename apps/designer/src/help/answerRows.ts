import { DesignDocument } from "../document/document";
import { newDesign } from "../document/newDesign";
import { keyOf } from "../document/design";
import { SQUARE } from "../document/splits";
import { spokeName, type Point } from "../geometry/names";
import { toSheet } from "../geometry/fields";
import { centreOf } from "../geometry/shape";
import { KEYS, type Brush } from "../play/brushes";
import { fillMark } from "../tools/fill";
import { Game } from "../play/game";
import { keypadFor, propose, type Write } from "../play/proposal";
import { answerSelection } from "../sheet/answerSelection";
import { pictureOf } from "../sheet/picture";
import { LOOK, type Picture } from "./play";

type Move = "click" | "drag" | "type" | "erase" | "extend" | "backspace" | "corner" | "centre" | "space" | "colour" | "cross" | "remove" | "match";
interface Row { caption: string; says: string; moves: Move[]; answer?: true }

/** The sample uses the solver's keys on a fresh pair of cells. No example is taken from the solution. */
export function answerRows(write: Write) {
  const key = write.choices.find((c) => c.trim())!;
  const shortcut = keypadFor(write.choices).shortcuts.get(key);
  const stroke = shortcut ?? key;
  const rows: Row[] = [
    { caption: shortcut ? `Press ${shortcut} for ${key}` : "Select a cell and type", says: `Click the first cell. Press ${stroke} to write ${key} there.`, moves: ["click", "type"] },
    { caption: "Set Several cells to Answer", says: `Set Several cells to Answer. Drag across both cells. Press ${stroke} to write in both.`, moves: ["drag", "type"], answer: true },
    { caption: "Shift and arrows add cells", says: "Click the first cell. Shift and the right arrow select the second too.", moves: ["click", "extend"] },
    write.long
      ? { caption: "Keep typing for a longer answer", says: `Press ${stroke} twice in one cell. Backspace removes the last character.`, moves: ["click", "type", "type", "backspace"] }
      : { caption: "The same character again clears it", says: `Press ${stroke} in the selected cell. Press it again to clear the cell.`, moves: ["click", "type", "type"] },
    { caption: "The right button erases", says: "Write in both cells. Drag the right button across them to clear them.", moves: ["drag", "type", "erase"], answer: true },
    { caption: "Drag, then hold Shift and type for corner notes", says: `Drag across both cells. Hold Shift and press ${stroke}. Repeat to remove the notes.`, moves: ["drag", "corner", "corner"], answer: true },
    { caption: "Space cycles modes, Shift+Space goes back", says: `From Answer, press Space twice and press ${stroke} for a centre note.`, moves: ["click", "space", "space", "type"] },
    { caption: "Hold Shift or Ctrl while typing or clicking a key", says: "Shift writes a corner note, Ctrl a centre note. An answer hides both notes.", moves: ["click", "corner", "centre", "type"] },
    { caption: "Choose Colour to tint cells", says: "Select two cells and pick the first colour. Pick it again to clear.", moves: ["drag", "colour", "colour"] },
    { caption: "Right-click a clue to cross it out", says: "Click again with the right button to bring it back.", moves: ["cross", "cross"] },
    { caption: "Click a selected cell or blank paper to clear the selection", says: "Select both cells. Click the first to clear the selection.", moves: ["drag", "click"] },
    { caption: "Shift-drag from a selected cell to remove cells", says: "Select both cells. Hold Shift and drag over them again. Start outside the selection to add cells instead.", moves: ["drag", "remove"] },
    { caption: "Highlight matches in answers and notes", says: `Turn on matching. Write a corner note, then click the given ${key} to find it.`, moves: ["match", "corner", "click"] },
  ];
  return rows.map(({ caption, says, moves, answer }) => {
    const design = new DesignDocument(newDesign({ kind: "square", columns: 2, rows: 1 }, LOOK));
    const given = new Map<string, string>();
    if (moves.includes("cross") || moves.includes("match")) {
      const cell = design.fields.list[0]!.lattice.cell(0, 0);
      given.set(cell, key);
      design.edit((draft) => draft.set("start", keyOf("text", cell), {
        text: key, look: { ink: "auto", weight: 400, face: "sans", size: 0.6 },
      }));
    }
    const game = new Game(design, {
      ...propose(design), write: { ...write, grids: ["g1"], given, skip: new Set() },
    });
    const field = game.sheet.fields.list[0]!;
    if (answer) game.setMultipleMode("Answer");
    game.guides.helpers.matching = moves.includes("match");
    const start: Point = [0.5, 0.5];
    const end: Point = [1.5, 0.5];
    const pictures = moves.map((move): Picture => {
      const drag = move === "drag" || move === "erase" || move === "remove";
      const click = move === "click" || move === "match";
      const from = move === "match" ? end : start;
      const right = move === "erase" || move === "cross";
      if (move === "type") game.type(key);
      else if (move === "space") game.cycle();
      else if (move === "corner" || move === "centre") game.type(key, move === "corner" ? "Corner" : "Centre");
      else if (move === "colour") {
        game.setMode("Colour");
        game.type("1");
      }
      else if (move === "backspace") game.clear(true);
      else if (move === "extend") game.arrow("ArrowRight", true);
      else {
        const action = game.drag(field, from, right, move === "remove")!;
        if (drag) action.move(end);
        action.finish();
      }
      return {
        shapes: [...pictureOf(game.sheet, ["start", "end"]), ...answerSelection(game)],
        moved: [0, 0], zoom: 1, way: drag ? [start, end] : [], gone: [], pointer: drag ? end : click || right ? from : [1.95, 1.15],
        button: right ? "right" : drag || click ? "left" : null,
        keys: move === "extend" ? ["Shift", "→"] : move === "corner" || move === "remove" ? ["Shift"] : move === "centre" ? ["Ctrl"] : [],
        typed: move === "space" ? ["Space"] : move === "colour" ? ["1"] : move === "backspace" ? ["Bksp"]
          : ["type", "corner", "centre"].includes(move) ? [stroke] : [],
        pipette: false, look: undefined, drawing: null,
      };
    });
    return { caption, says, pictures, marks: game.marks, selected: game.selected };
  });
}

type Gesture = "click" | "drag" | "back" | "return" | "right" | "clue" | "next" | "empty" | "second";

/** Run each row on a new sheet. The first cell of the pipette row is a printed clue, outside the answer places. */
export function brushRows(brush: Brush, withClues = false) {
  const shade = brush.name === "Shade";
  const noun = shade ? "colour" : "symbol";
  const rows: { caption: string; says: string; moves: Gesture[] }[] = [
    { caption: "Click or drag", says: "Click to answer in one place. Drag from the second place to cover both.", moves: ["click", "back"] },
    { caption: "Start on the same " + noun + " to erase", says: "Drag twice across both places. The second drag clears them.", moves: ["drag", "drag"] },
    { caption: "Right button marks ✕ or clears it", says: "Drag the right button to replace the answers with crosses. Do it again to clear them.", moves: ["drag", "right", "right"] },
    { caption: "An answer replaces a ✕", says: "Mark both places with the right button. Click to answer in the first.", moves: ["right", "click"] },
  ];
  if (shade) rows.push({
    caption: "Going back keeps the colour",
    says: "Drag over both cells and back to the first. Both stay shaded. Undo removes the whole stroke.",
    moves: ["return"],
  });
  if (brush.choices.length > 1) rows.push(
    { caption: "Click a clue to take its " + noun, says: "Click the printed clue. Click the next place to use what you picked.", moves: ["clue", "second"] },
    { caption: "Pick by key, then 0 for Empty", says: "Press 2 and click to draw. Press 0 and drag to clear the answer.", moves: ["next", "click", "empty", "drag"] },
  );
  const examples = rows.map(({ caption, says, moves }) => {
    const design = newDesign({ kind: "square", columns: 2, rows: 1 }, LOOK);
    const land = brush.lands.has("cell") ? "cell" : brush.lands.has("side") ? "side" : brush.lands.has("corner") ? "corner"
      : brush.lands.has("spot") ? "spot" : "piece";
    const first: Point = land === "corner" ? [0, 0] : land === "side" ? [0.5, 0] : land === "spot" || land === "piece" ? [0.5, 0.2] : [0.5, 0.5];
    const second: Point = [first[0] + 1, first[1]];
    const document = new DesignDocument(design);
    const field = document.fields.list[0]!;
    const skip = new Set<string>();
    if (land === "piece") document.edit((draft) => {
      for (const cell of field.cells) for (const spoke of [3, 7]) {
        draft.set("start", keyOf("border", spokeName(cell, spoke)), { look: { ink: "auto", width: 0.05, dash: "solid" } });
      }
    });
    if (moves.includes("clue")) {
      const choice = brush.choices[1]!;
      const cell = field.lattice.cell(0, 0);
      skip.add(cell);
      document.edit((draft) => draft.set("start", keyOf(shade ? "fill" : "symbol", cell), "paint" in choice ? fillMark(choice, SQUARE) : choice));
    }
    const game = new Game(document, {
      ...propose(document), brushes: [{ ...brush, grids: [field.id], lands: new Set([land]), given: new Map(), partial: new Set(), skip }],
    });
    const pictures = moves.map((move): Picture => {
      const drag = move === "drag" || move === "right" || move === "back" || move === "return";
      const key = move === "next" ? KEYS[2] : move === "empty" ? KEYS[0] : undefined;
      const at: Point = move === "clue" ? [0.5, 0.5] : move === "second" || move === "back" ? second : first;
      const to = move === "back" ? first : second;
      if (key) game.type(key);
      else {
        const action = game.drag(field, at, move === "right", false);
        if (drag) action?.move(to);
        if (move === "return") action?.move(at);
        action?.finish();
      }
      return {
        shapes: [...pictureOf(game.sheet, ["start", "end"]), ...answerSelection(game)],
        moved: [0, 0], zoom: 1, way: move === "return" ? [at, to, at] : drag ? [at, to] : [], gone: [],
        pointer: move === "return" ? at : drag ? to : key ? [1.95, 1.15] : at,
        button: key ? null : move === "right" ? "right" : "left", keys: key ? [key] : [], typed: [],
        pipette: move === "clue", look: undefined, drawing: null,
      };
    });
    return { caption, says, pictures, marks: game.marks, crosses: game.sheet.crosses };
  });
  return withClues ? [...examples, crossedClue(brush)] : examples;
}

/** Show how a solver sets a tick without filling in a single cell. */
function crossedClue(brush: Brush) {
  const design = newDesign({ kind: "square", columns: 1, rows: 1 }, LOOK);
  const grid = design.grids.get("g1")!;
  if (grid.kind !== "clues") Object.assign(grid, { at: [1.15, 0.1], unit: 0.8 });
  design.grids.set("left", {
    kind: "clues", name: "Clues", of: "g1", axis: "x", end: "start", depth: 1, slot: 1, gap: 0.4,
    shifts: false, look: { lines: "none", frame: "none" },
  });
  const document = new DesignDocument(design);
  const block = document.fields.get("left")!;
  const cell = block.lattice.cell(0, 0);
  const choice = brush.choices[0]!;
  document.edit((draft) => draft.set("start", keyOf("paint" in choice ? "fill" : "symbol", cell),
    "paint" in choice ? fillMark(choice, SQUARE) : choice));
  const game = new Game(document, { ...propose(document), brushes: [{ ...brush, grids: ["g1"] }] });
  const at = centreOf(block.lattice, cell);
  const pictures = [false, true, true].map((click): Picture => {
    if (click) game.drag(block, at, true, false)!.finish();
    return {
      shapes: [...pictureOf(game.sheet, ["start", "end"]), ...answerSelection(game)],
      moved: [0, 0], zoom: 1, way: [], gone: [], pointer: toSheet(block, at), button: click ? "right" : null,
      keys: [], typed: [], pipette: false, look: undefined, drawing: null,
    };
  });
  return {
    caption: "Right-click the last clue for a tick",
    says: "Cross out every clue in a stack. Right-click a clue again to bring it back and remove the tick.",
    pictures, marks: game.marks, crosses: game.sheet.crosses,
  };
}
