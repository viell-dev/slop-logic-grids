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
import { MAX_ADDED_CELLS, MAX_LABEL_OFFSET, parseSheetEdge, parseSheetFace } from "./document";
import type { Diagonal, Drawing, Layout, Region } from "./document";
import { hasCell, isDrawable } from "./grid";

export type BrushOptions = {
  tool: "grid" | "region" | "diagonal";
  cols: number;
  rows: number;
  layout: Layout;
  drawing: Drawing;
  /** The colour of a new region or diagonal. A region's can be `auto` as well as a colour. */
  color: string;
  /** The width of a new diagonal. */
  width: number;
  direction: Diagonal["direction"];
  /** Whether Shift was held at the press. It changes what the stroke does, as `createBrush` describes. */
  shift: boolean;
  /** The index of the selected region in `drawing.regions`, if any. */
  selectedRegion: number | null;
  /**
   * Whether Region and Diagonal work on the blank sheet around the grid as well as on the grid's cells. Grid strokes
   * are the same either way.
   */
  sheet?: boolean;
  /** Whether a Region press without Shift begins a new region even on a cell that is already in one. */
  newRegion?: boolean;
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
 * Diagonal and Region work on the cells the grid has and pass over every other place. With `sheet` they work on
 * every cell `isDrawable` accepts instead, which adds the blank sheet around the grid, so only a hole cut in the grid
 * and places out of the sheet's reach are passed over. A cell below means one the stroke works on.
 *
 * Diagonal starts at the first cell under the pointer. If that cell already has a diagonal of the options' direction
 * and colour, whatever its width, the whole drag clears the diagonal from every cell it crosses; otherwise the whole
 * drag draws the options' diagonal on every cell it crosses, replacing others.
 *
 * Region starts at the first cell under the pointer. Without Shift, starting on a cell in no region begins a new
 * region of the options' colour, and starting on a region selects it, unless `newRegion` asks for a new region there
 * too. The drag then gives that region every cell it crosses, taking each out of the region that held it, whatever
 * the colours. A region that loses cells shrinks and one left with none is removed, which moves the regions after it
 * down an index; the preview's selection is the dragged region's index after that. Stepping back onto the cell
 * crossed just before takes the newest cell off the stroke, which returns it to the region it came from, as backing
 * up a fill does. With Shift, starting on a region takes the cells the drag crosses out of that region, they stay out
 * when the drag doubles back, and a region left with no cells is removed and deselected. Starting with Shift on a
 * cell in no region adds to the selected region, which need not touch the pressed cell, or begins a new region when
 * none is selected; the drag then behaves as one without Shift does. No stroke leaves a cell in two regions.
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

/** Whether Region and Diagonal work on a cell: any the sheet can hold marks on when asked, else only the grid's. */
function worksOn({ cols, rows, layout, sheet }: BrushOptions, x: number, y: number): boolean {
  return sheet ? isDrawable(x, y, cols, rows, layout) : hasCell(x, y, cols, rows, layout);
}

function diagonalStroke(options: BrushOptions, original: BrushPreview): Stroke {
  const { drawing, color, width, direction } = options;
  const touched = new Set<string>();
  /** The touched cells whose diagonal the stroke changes. */
  const edited: string[] = [];
  let clearing: boolean | null = null;

  return {
    visit(x, y) {
      const key = `${x},${y}`;
      if (!worksOn(options, x, y) || touched.has(key)) return false;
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
  const { drawing, color, shift, selectedRegion } = options;
  const owners = new Map<string, number>();
  for (const [index, region] of drawing.regions.entries()) {
    for (const key of region.cells) owners.set(key, index);
  }
  /** The index of the region the stroke edits, which is one past the last for a new region. */
  let target: number | null = null;
  let subtracting = false;
  /** The cells a subtracting stroke has taken out of its region. */
  const taken = new Set<string>();
  /** The cells any other stroke runs over, oldest first. A cell is listed again where the stroke crosses itself. */
  const path: string[] = [];

  return {
    visit(x, y) {
      if (!worksOn(options, x, y)) return false;
      const key = `${x},${y}`;
      const owner = owners.get(key);
      if (target === null) {
        const fresh = drawing.regions.length;
        if (shift) {
          const selected = selectedRegion !== null && drawing.regions[selectedRegion] !== undefined;
          target = owner ?? (selected ? selectedRegion : fresh);
          subtracting = owner !== undefined;
        } else {
          target = owner === undefined || options.newRegion ? fresh : owner;
        }
      }
      if (subtracting) {
        if (owner !== target || taken.has(key)) return false;
        taken.add(key);
        return true;
      }
      // Coming back to the newest cell, which only crossing a place the stroke passes over allows, changes nothing.
      if (path.at(-1) === key) return false;
      // The cell crossed just before is a step back, which takes the newest cell off the stroke.
      if (path.at(-2) === key) path.pop();
      else path.push(key);
      return true;
    },
    preview() {
      if (target === null) return original;
      const region = drawing.regions[target];

      if (subtracting && region !== undefined) {
        const left = region.cells.filter((key) => !taken.has(key));
        const regions =
          left.length > 0
            ? drawing.regions.with(target, { ...region, cells: left })
            : drawing.regions.toSpliced(target, 1);
        return { ...original, drawing: { ...drawing, regions }, selectedRegion: left.length > 0 ? target : null };
      }

      const crossed = new Set(path);
      /** The crossed cells the region does not have yet, in the order the stroke first reached them. */
      const gained = [...crossed].filter((key) => owners.get(key) !== target);
      if (gained.length === 0) return target === selectedRegion ? original : { ...original, selectedRegion: target };

      // Every other region gives up the cells the stroke crossed. One that keeps all its cells stays the same object.
      const regions: Region[] = [];
      let selected = 0;
      for (const [index, other] of drawing.regions.entries()) {
        if (index === target) {
          selected = regions.length;
          regions.push({ ...other, cells: [...other.cells, ...gained] });
          continue;
        }
        const left = other.cells.filter((key) => !crossed.has(key));
        if (left.length === other.cells.length) regions.push(other);
        else if (left.length > 0) regions.push({ ...other, cells: left });
      }
      if (region === undefined) {
        selected = regions.length;
        regions.push({ cells: gained, color });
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
 * The drawing without the marks a grid of this shape leaves no place for. Marks can sit anywhere on the sheet, beside
 * the grid as well as on it, so reshaping the grid somewhere else leaves them alone. What goes is fills, diagonals and
 * region members on a hole in the grid or out of the sheet's reach, regions left with no cells, and borders with no
 * such place on either side. These are the bounds a file is checked against, so a trimmed drawing can be saved.
 *
 * `previousLayout` is the layout the same columns and rows had before a change, and with it the marks on the cells
 * that change cut out of the grid go as well. That matters for an added cell, which becomes blank sheet rather than a
 * hole and would otherwise keep its marks. A cut cell loses its fill, diagonal and region membership, and each of its
 * borders unless the grid still has a cell on the other side. Borders that touch no cut cell stay, wherever they are.
 * Labels and lines are placed freely, so all of them stay.
 *
 * Returns the drawing itself when nothing has to go, which makes comparing the result with the argument the test for
 * whether changing the grid would lose marks. Parts that lose nothing keep their identity too. Removing a region
 * moves the regions after it down one index, so a selected region index does not survive a trim.
 */
export function trimDrawing(
  drawing: Drawing,
  cols: number,
  rows: number,
  layout: Layout,
  previousLayout?: Layout,
): Drawing {
  const active = (x: number, y: number): boolean => hasCell(x, y, cols, rows, layout);
  /** Whether the change took this cell out of the grid: the grid had it before and does not now. */
  const cut = (x: number, y: number): boolean =>
    previousLayout !== undefined && hasCell(x, y, cols, rows, previousLayout) && !active(x, y);

  const face = (key: string): boolean => {
    const cell = parseSheetFace(key, cols, rows, layout);
    return cell !== null && !cut(cell.x, cell.y);
  };
  const edge = (key: string): boolean => {
    const line = parseSheetEdge(key, cols, rows, layout);
    if (line === null) return false;
    // An edge runs along the top or the left of the cell it is keyed by, with the other cell above or to the left.
    const horizontal = line.y1 === line.y2;
    const otherX = horizontal ? line.x1 : line.x1 - 1;
    const otherY = horizontal ? line.y1 - 1 : line.y1;
    if (!cut(line.x1, line.y1) && !cut(otherX, otherY)) return true;
    return active(line.x1, line.y1) || active(otherX, otherY);
  };

  const fills = keep(drawing.fills, face);
  const borders = keep(drawing.borders, edge);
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
