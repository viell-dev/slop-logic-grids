import { decodeDocument, formatDocument, isDigitPuzzle, type PuzzleDocument } from "../engine";
import { normalizePuzzle } from "./puzzle";

/** Puzzle files are small; anything far larger is not a puzzle and is rejected before parsing. */
export const MAX_FILE_BYTES = 256 * 1024;

export function puzzleFileName(puzzle: PuzzleDocument): string {
  const slug = puzzle.title
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60);
  return `${slug || "puzzle"}.logic-grid.json`;
}

/** Serializes exactly the document format, validated by the same decoder that reads files. */
export function puzzleFileText(puzzle: PuzzleDocument): string {
  return formatDocument(decodeDocument(isDigitPuzzle(puzzle) ? puzzle : normalizePuzzle(puzzle)));
}

export function parsePuzzleText(text: string): PuzzleDocument {
  let value: unknown;
  try {
    value = JSON.parse(text) as unknown;
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error);
    throw new Error(`The file is not valid JSON (${detail}).`);
  }
  try {
    const puzzle = decodeDocument(value);
    return isDigitPuzzle(puzzle) ? puzzle : normalizePuzzle(puzzle);
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error);
    throw new Error(`The file is not a Logic Grids puzzle: ${detail}`);
  }
}

export async function readPuzzleFile(file: File): Promise<PuzzleDocument> {
  if (file.size > MAX_FILE_BYTES) {
    throw new Error(`The file is ${Math.ceil(file.size / 1024)} KB; puzzle files are at most ${MAX_FILE_BYTES / 1024} KB.`);
  }
  let text: string;
  try {
    text = await file.text();
  } catch {
    throw new Error("The browser could not read the file.");
  }
  return parsePuzzleText(text);
}

export function downloadPuzzle(puzzle: PuzzleDocument): string {
  const name = puzzleFileName(puzzle);
  const blob = new Blob([puzzleFileText(puzzle)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  link.rel = "noopener";
  document.body.append(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  return name;
}
