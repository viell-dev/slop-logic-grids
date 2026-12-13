import { decodePuzzle, formatPuzzle, type Puzzle } from "../engine";
import { normalizePuzzle } from "./puzzle";

/** Puzzle files are small; anything far larger is not a puzzle and is rejected before parsing. */
export const MAX_FILE_BYTES = 256 * 1024;

export function puzzleFileName(puzzle: Puzzle): string {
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
export function puzzleFileText(puzzle: Puzzle): string {
  return formatPuzzle(decodePuzzle(normalizePuzzle(puzzle)));
}

export function parsePuzzleText(text: string): Puzzle {
  let value: unknown;
  try {
    value = JSON.parse(text) as unknown;
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error);
    throw new Error(`The file is not valid JSON (${detail}).`);
  }
  try {
    return normalizePuzzle(decodePuzzle(value));
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error);
    throw new Error(`The file is not a Logic Grids puzzle: ${detail}`);
  }
}

export async function readPuzzleFile(file: File): Promise<Puzzle> {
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

export function downloadPuzzle(puzzle: Puzzle): string {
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
