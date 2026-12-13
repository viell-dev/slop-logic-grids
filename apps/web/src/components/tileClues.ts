import {
  MAX_INKS,
  MAX_RUN_LENGTH,
  MAX_RUNS_PER_LINE,
  MAX_TILES,
  TILE_BACKGROUND as BACKGROUND,
  type Tile,
  type TileInk,
  type TileKind,
  type TileLine,
  type TileRun,
  type TileRuns,
} from "../engine";

// Authoring and naming tiles: how an author types tile clues, how tiles read aloud, and what the
// palette editor needs to protect values in use. Line feedback and warnings live in the model.

export { BACKGROUND, MAX_INKS, MAX_TILES };
const TILE_LETTERS = "ABCDEFGHIJKLMNOPQRSTUVWXYZ";

export const TILE_KINDS: readonly { value: TileKind; label: string; symbol: string }[] = [
  { value: "solid", label: "Solid", symbol: "■" },
  { value: "rising", label: "Split /", symbol: "/" },
  { value: "falling", label: "Split \\", symbol: "\\" },
];

export function isHexColor(value: string): boolean {
  return /^#[0-9a-fA-F]{6}$/u.test(value);
}

export function inkById(runs: Pick<TileRuns, "inks">, id: number): TileInk | undefined {
  return runs.inks.find((ink) => ink.id === id);
}

/** How a cell value reads in a sentence: `tile A` or `background`. */
export function valueName(value: string): string {
  return value === BACKGROUND ? "background" : `tile ${value}`;
}

/** How a cell value reads as a label: `Tile A` or `Background`. */
export function valueLabel(value: string): string {
  return value === BACKGROUND ? "Background" : `Tile ${value}`;
}

/** The inks a tile uses, so an ink in use is never removed from under it. */
export function tileInks(tile: Tile): number[] {
  return tile.kind === "solid" ? [tile.ink] : [tile.top, tile.bottom];
}

/**
 * A tile's look in words, which also tells apart tiles with identical colors: `solid ink 1`, or
 * `split /, ink 2 upper left and ink 3 lower right`.
 */
export function describeTile(tile: Tile): string {
  if (tile.kind === "solid") return `solid ink ${tile.ink}`;
  return tile.kind === "rising"
    ? `split /, ink ${tile.top} upper left and ink ${tile.bottom} lower right`
    : `split \\, ink ${tile.top} upper right and ink ${tile.bottom} lower left`;
}

/** The text a clue is edited as: empty for no clue, 0 for background only, otherwise `1A 2W`. */
export function tileLineText(line: TileLine): string {
  if (line === null) return "";
  return line.length === 0 ? "0" : line.map(([length, tile]) => `${length}${tile}`).join(" ");
}

export type ParsedTileLine = { ok: true; line: TileLine } | { ok: false; message: string };

/**
 * Reads what an author typed for one line. An empty field means no clue and a lone 0 means only
 * background. Each run is a length and a tile letter, such as `2A`; a letter on its own is a run of
 * one. Runs may be separated by spaces or commas or written together, as in `1A1B`. Letters are read
 * in either case. A letter that names no tile in `tiles` is refused, so every saved reference is
 * valid; a well-formed clue that cannot fit is kept for the author to analyze.
 */
export function parseTileLine(text: string, tiles: ReadonlySet<string>): ParsedTileLine {
  const trimmed = text.trim();
  if (trimmed === "") return { ok: true, line: null };
  if (/^0+$/u.test(trimmed)) return { ok: true, line: [] };
  const example = tiles.values().next().value ?? "A";
  const runs: TileRun[] = [];
  for (const token of trimmed.split(/[\s,;]+/u)) {
    if (token === "") continue;
    const pattern = /(\d*)([^\d])/guy;
    let consumed = 0;
    for (const match of token.matchAll(pattern)) {
      consumed += match[0].length;
      const digits = match[1] ?? "";
      const letter = match[2] ?? "";
      if (letter === BACKGROUND) {
        return { ok: false, message: "Background is not a run. Leave a gap between runs instead." };
      }
      if (!/^[a-zA-Z]$/.test(letter)) {
        return { ok: false, message: `“${token}” needs a length and a tile letter, such as 2${example}.` };
      }
      const symbol = letter.toUpperCase();
      if (!tiles.has(symbol)) return { ok: false, message: `There is no tile ${symbol} in the palette.` };
      const length = digits === "" ? 1 : Number(digits);
      if (length === 0) return { ok: false, message: "Type 0 on its own for a line with only background." };
      if (length > MAX_RUN_LENGTH) return { ok: false, message: `A run is at most ${MAX_RUN_LENGTH} cells long.` };
      runs.push([length, symbol]);
    }
    if (consumed !== token.length) {
      const rest = token.slice(consumed);
      return { ok: false, message: `Add a tile letter after ${rest}, such as ${rest}${example}.` };
    }
  }
  if (runs.length === 0) return { ok: false, message: "Give a tile letter, type 0 or leave the field empty." };
  if (runs.length > MAX_RUNS_PER_LINE) return { ok: false, message: `A line takes at most ${MAX_RUNS_PER_LINE} runs.` };
  return { ok: true, line: runs };
}

export function sameTileLine(first: TileLine, second: TileLine): boolean {
  if (first === null || second === null) return first === second;
  return (
    first.length === second.length &&
    first.every(([length, tile], index) => second[index]?.[0] === length && second[index]?.[1] === tile)
  );
}

/** How many cells a clue takes at the least: its runs, plus a gap between neighbors of one tile. */
export function tileClueSpan(line: readonly TileRun[]): number {
  let span = 0;
  line.forEach(([length, tile], index) => {
    span += length + (index > 0 && line[index - 1]![1] === tile ? 1 : 0);
  });
  return span;
}

/**
 * Whether the runs fit the stretches between holes in order. Neighboring runs of one tile need a
 * cell between them, or a hole; different tiles may touch. Placing each run as early as possible
 * never blocks a later one, so one pass decides it.
 */
export function tileClueFits(line: readonly TileRun[], segments: readonly number[]): boolean {
  let segment = 0;
  let used = 0;
  let previous: string | null = null;
  for (const [length, tile] of line) {
    for (;;) {
      const size = segments[segment];
      if (size === undefined) return false;
      const start = used === 0 ? 0 : used + (previous === tile ? 1 : 0);
      if (start + length <= size) {
        used = start + length;
        previous = tile;
        break;
      }
      segment += 1;
      used = 0;
      previous = null;
    }
  }
  return true;
}

/** Where each tile is used: in how many clues, how many fixed cells, and which of them. */
export interface TileUse {
  readonly clues: number;
  readonly fixed: number;
}

export function tileUses(runs: TileRuns): Map<string, TileUse> {
  const uses = new Map<string, { clues: number; fixed: number }>();
  const use = (id: string) => {
    let entry = uses.get(id);
    if (entry === undefined) {
      entry = { clues: 0, fixed: 0 };
      uses.set(id, entry);
    }
    return entry;
  };
  for (const line of [...runs.rows, ...runs.columns]) {
    for (const id of new Set((line ?? []).map(([, tile]) => tile))) use(id).clues += 1;
  }
  for (const [, value] of runs.fixed) if (value !== BACKGROUND) use(value).fixed += 1;
  return uses;
}

const plural = (count: number, noun: string): string => `${count} ${noun}${count === 1 ? "" : "s"}`;

/** Why a tile cannot be removed, or `null` when nothing in the puzzle refers to it. */
export function tileUseText(use: TileUse | undefined): string | null {
  if (use === undefined || (use.clues === 0 && use.fixed === 0)) return null;
  const parts: string[] = [];
  if (use.clues > 0) parts.push(plural(use.clues, "clue"));
  if (use.fixed > 0) parts.push(plural(use.fixed, "fixed cell"));
  return `Used in ${parts.join(" and ")}`;
}

/** The first free tile letter, or `null` when all 26 are taken. */
export function nextTileId(tiles: readonly Pick<Tile, "id">[]): string | null {
  const taken = new Set(tiles.map((tile) => tile.id));
  return [...TILE_LETTERS].find((letter) => !taken.has(letter)) ?? null;
}

/** The first free ink number, or `null` when all eight are taken. */
export function nextInkId(inks: readonly Pick<TileInk, "id">[]): number | null {
  const taken = new Set(inks.map((ink) => ink.id));
  for (let id = 1; id <= MAX_INKS; id += 1) if (!taken.has(id)) return id;
  return null;
}

/** Tiles that look identical once their inks are resolved, so the author can tell the letters matter. */
export function lookalikeTiles(runs: Pick<TileRuns, "inks" | "tiles">): string[][] {
  const color = (id: number): string => inkById(runs, id)?.color.toLowerCase() ?? `?${id}`;
  const groups = new Map<string, string[]>();
  for (const tile of runs.tiles) {
    let look: string;
    if (tile.kind === "solid") look = `solid ${color(tile.ink)}`;
    else if (color(tile.top) === color(tile.bottom)) look = `solid ${color(tile.top)}`;
    else look = `${tile.kind} ${color(tile.top)} ${color(tile.bottom)}`;
    groups.set(look, [...(groups.get(look) ?? []), tile.id]);
  }
  return [...groups.values()].filter((ids) => ids.length > 1);
}

/** The clues with every run of one tile given to another. Runs that become neighbors stay apart. */
export function replaceTileInLines(lines: readonly TileLine[], from: string, to: string): TileLine[] {
  return lines.map((line) =>
    line === null ? null : line.map(([length, tile]): TileRun => [length, tile === from ? to : tile]),
  );
}
