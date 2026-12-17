/** What follows a cell's cuts: texts and symbols on its parts move, fills keep their slices. */
import { describe, expect, it } from "vitest";
import { spokeName } from "../geometry/names";
import { slicesOf } from "../geometry/shape";
import { samples } from "../testing/kinds";
import { cutsSeen, writeBorder } from "./cuts";
import type { BorderMark, TextMark } from "./design";
import { DesignDocument, type Drawing } from "./document";
import { slicesAt } from "./fills";
import { piecesOf } from "./pieces";

const line: BorderMark = { look: { ink: "auto", width: 0.1, dash: "solid" } };
const written = (text: string): TextMark => ({ look: { ink: "auto", size: 0.6, weight: 400, face: "sans" }, text });

describe.each(samples())("Cuts on $name", (sample) => {
  const { field } = sample;
  const { lattice } = field;
  const cell = [...field.cells].sort()[0]!;
  const count = slicesOf(lattice, cell);
  const across = count / 2;

  const fresh = () => new DesignDocument(sample.document.toDesign());
  const cut = (document: DesignDocument, drawing: Drawing, spokes: readonly number[], mark: BorderMark | undefined) =>
    document.edit((draft) => {
      for (const spoke of spokes) writeBorder(document, draft, drawing, lattice, spokeName(cell, spoke), mark);
    }, drawing);
  const pieces = (document: DesignDocument, drawing: Drawing = "start") => piecesOf(lattice, cutsSeen(document, drawing), cell);
  const write = (document: DesignDocument, drawing: Drawing, texts: Record<string, string>) =>
    document.edit((draft) => Object.entries(texts).forEach(([place, text]) => draft.set(drawing, `text|${place}`, written(text))), drawing);
  const texts = (document: DesignDocument, drawing: Drawing = "start") => Object.fromEntries([...document.marks(drawing)]
    .filter(([key]) => key.startsWith("text|")).map(([key, mark]) => [key.slice("text|".length), (mark as TextMark).text]));

  it("moves the texts of the pieces to the cell when the cut goes, where both stay, and undo brings the pieces back", () => {
    const document = fresh();
    cut(document, "start", [0, across], line);
    const [first, second] = pieces(document);
    write(document, "start", { [first!]: "1", [second!]: "2" });
    cut(document, "start", [0], undefined);
    expect(texts(document)).toEqual({ [cell]: "1", [`${cell}~1`]: "2" });
    document.undo();
    expect(texts(document)).toEqual({ [first!]: "1", [second!]: "2" });
  });

  it("moves a text to the piece that now holds its first slice when a piece is cut again", () => {
    const document = fresh();
    cut(document, "start", [0, across], line);
    const [first, second] = pieces(document);
    write(document, "start", { [first!]: "1", [second!]: "2" });
    cut(document, "start", [1], line);
    const holding = pieces(document).find((piece) => slicesAt(lattice, piece).slices.includes(0))!;
    expect(texts(document)).toEqual({ [holding]: "1", [second!]: "2" });
  });

  it("leaves a text on a part alone while a single spoke divides nothing", () => {
    const document = fresh();
    const [wedge] = pieces(document).length === 1 ? [`${cell.replace("/f:", "/p:")},0-1`] : [];
    write(document, "start", { [wedge!]: "1" });
    cut(document, "start", [0], line);
    expect(texts(document)).toEqual({ [wedge!]: "1" });
  });

  it("moves only texts of End with a cut in End, and those of both with a cut in Start", () => {
    const document = fresh();
    cut(document, "start", [0, across], line);
    const [first] = pieces(document);
    write(document, "start", { [first!]: "S" });
    write(document, "end", { [first!]: "E" });
    const holding = (drawing: Drawing) => pieces(document, drawing).find((piece) => slicesAt(lattice, piece).slices.includes(0))!;
    cut(document, "end", [1], line);
    expect([texts(document), texts(document, "end")]).toEqual([{ [first!]: "S" }, { [holding("end")]: "E" }]);
    cut(document, "start", [0], undefined);
    expect([texts(document), texts(document, "end")]).toEqual([{ [cell]: "S" }, { [holding("end")]: "E" }]);
    expect(holding("end")).not.toBe(first);
  });
});
