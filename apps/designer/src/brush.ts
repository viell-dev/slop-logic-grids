/**
 * Pointer strokes for the tools that work a cell at a time: Grid changes which cells the grid has, Region groups
 * cells, and Diagonal draws a line across each cell. Positions are in cell units from the top-left corner of the core
 * rectangle, and the cell under a position is its floor on both axes. The layout's gap only spreads cells apart on
 * screen and does not change these coordinates.
 *
 * A brush never changes the layout or drawing it was given. It works out a preview of the whole stroke from those
 * originals every time, so a parent can show each preview as the pointer moves and keep the last one as a single undo
 * step.
 */

import type { Point } from "./canvasView";
import { MAX_ADDED_CELLS, MAX_LABEL_OFFSET, parseEdge, parseFace } from "./document";
import type { Diagonal, Drawing, Layout, Region } from "./document";
import { hasCell } from "./grid";

export type BrushOptions = {
  tool: "grid" | "region" | "diagonal";
  cols: number;
  rows: number;
  layout: Layout;
  drawing: Drawing;
  /** The colour of a new region or diagonal. */
  color: string;
  /** The width of a new diagonal. */
  width: number;
  direction: Diagonal["direction"];
  /** Whether Shift was held at the press. It changes what the stroke does, as `createBrush` describes. */
  shift: boolean;
  /** The index of the selected region in `drawing.regions`, if any. */
  selectedRegion: number | null;
};

/**
 * What a stroke has made of the originals so far. Anything the stroke has not changed is the original object itself,
 * so comparing `layout` and `drawing` by identity tells whether there is something to keep. With an `error` the
 * stroke changes nothing at all, and the message says why.
 */
export type BrushPreview = { layout: Layout; drawing: Drawing; selectedRegion: number | null; error?: string };

export type Brush = { move(point: Point): void; preview(): BrushPreview };

/** A stroke for one tool, fed the cells the pointer is over. */
type Stroke = {
  /** Takes the next cell the pointer is over, the first being the pressed one. Says whether the preview changed. */
  visit(x: number, y: number): boolean;
  preview(): BrushPreview;
};

/** Longest gap between the positions examined along one pointer movement. */
const STEP = 0.05;
/**
 * Positions are pulled this close to the origin. It is one cell past the furthest a cell can be, so a position out
 * there still lands on a cell that is out of reach.
 */
const LIMIT = MAX_LABEL_OFFSET + 1;

const TOO_FAR = `Cells can be added at most ${MAX_LABEL_OFFSET} cells from the grid's top-left corner.`;
const TOO_MANY = `The grid can have at most ${MAX_ADDED_CELLS} cells outside its columns and rows.`;

const clamp = (value: number, min: number, max: number): number => Math.min(max, Math.max(min, value));

/** Colours match whatever their letter case. */
const sameColour = (a: string, b: string): boolean => a.toLowerCase() === b.toLowerCase();

/** Whether a cell coordinate is one the document format can hold. */
const inReach = (position: number): boolean => position >= -MAX_LABEL_OFFSET && position < MAX_LABEL_OFFSET;

/**
 * Starts a stroke over the layout and drawing in the options. Call `move` at pointer down, for every later pointer
 * position including each coalesced one, and at release. Call `preview` whenever the result is wanted, typically once
 * per pointer event. A fast movement is followed along the straight line from the previous position, so no cell on
 * the way is skipped. To cancel a stroke, discard the brush.
 *
 * Grid changes only the layout. Pressing where there is no cell makes the whole drag add cells, and pressing a cell
 * makes it remove them; cells of the other kind are passed over. Without Shift the stroke acts on every cell the
 * pointer crosses. With Shift it acts on the rectangle between the pressed cell and the cell under the pointer, and
 * follows the pointer as that rectangle shrinks or grows. A stroke that would add a cell further away than the format
 * allows, or more cells outside the core rectangle than it allows, reports an error instead and changes nothing: a
 * rectangle recovers when the pointer comes back, a freehand stroke stays in error. The drawing is left alone, so
 * marks on removed cells remain until `trimDrawing` takes them away.
 *
 * Diagonal stamps the cells the grid has. The stroke starts at the first such cell under the pointer. If that cell
 * already has a diagonal of the options' direction and colour, whatever its width, the whole drag clears the diagonal
 * from every cell it crosses; otherwise the whole drag draws the options' diagonal on every cell it crosses,
 * replacing others.
 *
 * Region starts at the first cell under the pointer that the grid has. Without Shift, starting on a cell in no region
 * begins a new region of the options' colour, and starting on a region selects it; either way the drag then takes in
 * every cell it crosses that is in no region. With Shift, starting on a region takes the cells the drag crosses out
 * of that region, and a region left with no cells is removed and deselected; starting on a cell in no region adds the
 * crossed cells to the selected region, which need not touch them, or begins a new region when none is selected. A
 * stroke never touches the cells of any other region, so regions cannot overlap.
 */
export function createBrush(options: BrushOptions): Brush {
  const original: BrushPreview = {
    layout: options.layout,
    drawing: options.drawing,
    selectedRegion: options.selectedRegion,
  };
  let stroke: Stroke;
  if (options.tool === "diagonal") stroke = diagonalStroke(options, original);
  else if (options.tool === "region") stroke = regionStroke(options, original);
  else stroke = options.shift ? gridRectangle(options, original) : gridStroke(options, original);

  let last: Point | null = null;
  let cellX = Number.NaN;
  let cellY = Number.NaN;
  /** The newest preview, kept until the stroke changes so that asking again returns the same object. */
  let shown: BrushPreview | null = null;

  function enter(x: number, y: number): void {
    if (x === cellX && y === cellY) return;
    cellX = x;
    cellY = y;
    if (stroke.visit(x, y)) shown = null;
  }

  return {
    move(point: Point): void {
      if (Number.isNaN(point.x) || Number.isNaN(point.y)) return;
      // No cell lies beyond the limit, and a bounded position keeps the walk below short wherever the pointer goes.
      const to = { x: clamp(point.x, -LIMIT, LIMIT), y: clamp(point.y, -LIMIT, LIMIT) };
      const from = last ?? to;
      const steps = Math.ceil(Math.max(Math.abs(to.x - from.x), Math.abs(to.y - from.y)) / STEP);
      for (let step = 1; step < steps; step++) {
        const t = step / steps;
        enter(Math.floor(from.x + (to.x - from.x) * t), Math.floor(from.y + (to.y - from.y) * t));
      }
      enter(Math.floor(to.x), Math.floor(to.y));
      last = to;
    },
    preview(): BrushPreview {
      shown ??= stroke.preview();
      return shown;
    },
  };
}

/**
 * The layout with cells switched on or off. `inside` and `outside` name cells in and out of the core rectangle that
 * are all currently off when adding and on when removing. A list that does not change stays the same array.
 */
function switchCells(layout: Layout, adding: boolean, inside: readonly string[], outside: readonly string[]): Layout {
  if (inside.length + outside.length === 0) return layout;
  const without = (keys: string[], gone: readonly string[]): string[] => {
    if (gone.length === 0) return keys;
    const leaving = new Set(gone);
    return keys.filter((key) => !leaving.has(key));
  };
  const withMore = (keys: string[], more: readonly string[]): string[] =>
    more.length === 0 ? keys : [...keys, ...more];
  return adding
    ? { ...layout, added: withMore(layout.added, outside), removed: without(layout.removed, inside) }
    : { ...layout, added: without(layout.added, outside), removed: withMore(layout.removed, inside) };
}

function gridStroke({ cols, rows, layout }: BrushOptions, original: BrushPreview): Stroke {
  const touched = new Set<string>();
  const inside: string[] = [];
  const outside: string[] = [];
  let adding: boolean | null = null;
  let error: string | undefined;

  return {
    visit(x, y) {
      if (error !== undefined) return false;
      const active = hasCell(x, y, cols, rows, layout);
      adding ??= !active;
      const key = `${x},${y}`;
      if (active === adding || touched.has(key)) return false;
      const core = hasCell(x, y, cols, rows);
      if (adding && !core) {
        if (!inReach(x) || !inReach(y)) error = TOO_FAR;
        else if (layout.added.length + outside.length >= MAX_ADDED_CELLS) error = TOO_MANY;
        if (error !== undefined) return true;
      }
      touched.add(key);
      (core ? inside : outside).push(key);
      return true;
    },
    preview() {
      if (error !== undefined) return { ...original, error };
      return adding === null ? original : { ...original, layout: switchCells(layout, adding, inside, outside) };
    },
  };
}

/** The cell a well-formed key names. Any other key gives coordinates that compare false with everything. */
function cellOf(key: string): { x: number; y: number } {
  const comma = key.indexOf(",");
  return { x: Number(key.slice(0, comma)), y: Number(key.slice(comma + 1)) };
}

/** How many of the whole numbers from `low` to `high` are also from 0 to `size - 1`. */
const overlap = (low: number, high: number, size: number): number =>
  Math.max(0, Math.min(high, size - 1) - Math.max(low, 0) + 1);

function gridRectangle({ cols, rows, layout }: BrushOptions, original: BrushPreview): Stroke {
  let press: { x: number; y: number } | null = null;
  let at = { x: 0, y: 0 };
  let adding = false;

  return {
    visit(x, y) {
      if (press === null) {
        press = { x, y };
        adding = !hasCell(x, y, cols, rows, layout);
      }
      at = { x, y };
      return true;
    },
    preview() {
      if (press === null) return original;
      const left = Math.min(press.x, at.x);
      const right = Math.max(press.x, at.x);
      const top = Math.min(press.y, at.y);
      const bottom = Math.max(press.y, at.y);
      const within = (key: string): boolean => {
        const cell = cellOf(key);
        return cell.x >= left && cell.x <= right && cell.y >= top && cell.y <= bottom;
      };
      const inside: string[] = [];
      const outside: string[] = [];

      if (!adding) {
        // Only cells the grid has can go, so look through those rather than a rectangle of any size.
        for (let y = Math.max(top, 0); y <= Math.min(bottom, rows - 1); y++) {
          for (let x = Math.max(left, 0); x <= Math.min(right, cols - 1); x++) {
            if (hasCell(x, y, cols, rows, layout)) inside.push(`${x},${y}`);
          }
        }
        for (const key of layout.added) if (within(key)) outside.push(key);
        return { ...original, layout: switchCells(layout, false, inside, outside) };
      }

      if (![left, right, top, bottom].every(inReach)) return { ...original, error: TOO_FAR };
      // Count before listing anything: the rectangle can cover millions of cells.
      let fresh = (right - left + 1) * (bottom - top + 1) - overlap(left, right, cols) * overlap(top, bottom, rows);
      for (const key of new Set(layout.added)) if (within(key)) fresh--;
      if (layout.added.length + fresh > MAX_ADDED_CELLS) return { ...original, error: TOO_MANY };
      for (const key of layout.removed) if (within(key)) inside.push(key);
      for (let y = top; y <= bottom; y++) {
        for (let x = left; x <= right; x++) {
          if (!hasCell(x, y, cols, rows) && !hasCell(x, y, cols, rows, layout)) outside.push(`${x},${y}`);
        }
      }
      return { ...original, layout: switchCells(layout, true, inside, outside) };
    },
  };
}

function diagonalStroke(options: BrushOptions, original: BrushPreview): Stroke {
  const { cols, rows, layout, drawing, color, width, direction } = options;
  const touched = new Set<string>();
  /** The touched cells whose diagonal the stroke changes. */
  const edited: string[] = [];
  let clearing: boolean | null = null;

  return {
    visit(x, y) {
      const key = `${x},${y}`;
      if (!hasCell(x, y, cols, rows, layout) || touched.has(key)) return false;
      touched.add(key);
      const held = drawing.diagonals[key];
      const matches = held !== undefined && held.direction === direction && sameColour(held.color, color);
      clearing ??= matches;
      if (clearing ? held === undefined : matches && held.width === width) return false;
      edited.push(key);
      return true;
    },
    preview() {
      if (edited.length === 0) return original;
      const diagonals = { ...drawing.diagonals };
      for (const key of edited) {
        if (clearing) delete diagonals[key];
        else diagonals[key] = { direction, color, width };
      }
      return { ...original, drawing: { ...drawing, diagonals } };
    },
  };
}

function regionStroke(options: BrushOptions, original: BrushPreview): Stroke {
  const { cols, rows, layout, drawing, color, shift, selectedRegion } = options;
  const owners = new Map<string, number>();
  for (const [index, region] of drawing.regions.entries()) {
    for (const key of region.cells) owners.set(key, index);
  }
  /** The index of the region the stroke edits, which is one past the last for a new region. */
  let target: number | null = null;
  let subtracting = false;
  /** The cells the stroke gives the region or takes from it, in the order it reached them. */
  const cells: string[] = [];
  const taken = new Set<string>();

  return {
    visit(x, y) {
      if (!hasCell(x, y, cols, rows, layout)) return false;
      const key = `${x},${y}`;
      const owner = owners.get(key);
      const starting = target === null;
      if (target === null) {
        const selected = selectedRegion !== null && drawing.regions[selectedRegion] !== undefined;
        if (owner !== undefined) target = owner;
        else target = shift && selected ? selectedRegion : drawing.regions.length;
        subtracting = shift && owner !== undefined;
      }
      const wanted = subtracting ? owner === target : owner === undefined;
      // The start alone can change the selection, so it always counts.
      if (!wanted || taken.has(key)) return starting;
      taken.add(key);
      cells.push(key);
      return true;
    },
    preview() {
      if (target === null) return original;
      if (cells.length === 0) return target === selectedRegion ? original : { ...original, selectedRegion: target };
      const region = drawing.regions[target];
      let regions: Region[];
      let selected: number | null = target;
      if (region === undefined) {
        regions = [...drawing.regions, { cells: [...cells], color }];
      } else if (!subtracting) {
        regions = drawing.regions.with(target, { ...region, cells: [...region.cells, ...cells] });
      } else {
        const left = region.cells.filter((key) => !taken.has(key));
        if (left.length > 0) {
          regions = drawing.regions.with(target, { ...region, cells: left });
        } else {
          regions = drawing.regions.toSpliced(target, 1);
          selected = null;
        }
      }
      return { ...original, drawing: { ...drawing, regions }, selectedRegion: selected };
    },
  };
}

/** The record without the entries whose key is not valid, or the record itself when every key is. */
function keep<T>(record: Record<string, T>, valid: (key: string) => boolean): Record<string, T> {
  const entries = Object.entries(record);
  const kept = entries.filter(([key]) => valid(key));
  return kept.length === entries.length ? record : Object.fromEntries(kept);
}

/**
 * The drawing without the marks a grid of this shape has no place for: fills, diagonals and region members on cells
 * the grid does not have, regions left with no cells, and borders with no cell on either side. Labels are placed
 * freely, so all of them stay. These are the bounds a file is checked against, so a trimmed drawing can be saved.
 *
 * Returns the drawing itself when nothing has to go, which makes comparing the result with the argument the test for
 * whether changing the grid would lose marks. Parts that lose nothing keep their identity too. Removing a region
 * moves the regions after it down one index, so a selected region index does not survive a trim.
 */
export function trimDrawing(drawing: Drawing, cols: number, rows: number, layout: Layout): Drawing {
  const face = (key: string): boolean => parseFace(key, cols, rows, layout) !== null;
  const fills = keep(drawing.fills, face);
  const borders = keep(drawing.borders, (key) => parseEdge(key, cols, rows, layout) !== null);
  const diagonals = keep(drawing.diagonals, face);

  let regions = drawing.regions;
  const trimmed: Region[] = [];
  for (const region of drawing.regions) {
    const cells = region.cells.filter(face);
    if (cells.length === region.cells.length && cells.length > 0) {
      trimmed.push(region);
      continue;
    }
    regions = trimmed;
    if (cells.length > 0) trimmed.push({ ...region, cells });
  }

  if (
    fills === drawing.fills &&
    borders === drawing.borders &&
    diagonals === drawing.diagonals &&
    regions === drawing.regions
  ) {
    return drawing;
  }
  return { ...drawing, fills, borders, regions, diagonals };
}
