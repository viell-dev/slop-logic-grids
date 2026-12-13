<script setup lang="ts">
import { computed, h, nextTick, onBeforeUnmount, ref, shallowRef, useId, watch, type FunctionalComponent } from "vue";
import { chainsOf, countsOf, runsOf, tileRunsOf, type Answer, type Color, type Puzzle } from "../engine";
import { answerView, type AnswerDifference, type Attempt } from "../model/answers";
import {
  applyRunStroke,
  describeLine,
  effectiveRunStroke,
  runColors,
  runReport,
  toolColor,
  toolForColor,
  type LineReport,
  type LineState,
  type RunAxis,
  type RunStroke,
  type RunTool,
} from "../model/runLines";
import "./board-runs.css";
import { applyTileStroke, tileReport, type TileLineReport, type TileStroke } from "../model/tileLines";
import {
  BACKGROUND,
  describeTileLine,
  effectiveTileStroke,
  fixedTileMap,
  tileClueEntries,
  tileShape,
  tileStrokeFrom,
  tileValueText,
  type TileShape,
} from "./boardTiles";
import "./board-tiles.css";
import {
  PAINTS,
  applyRegionStroke,
  isPaint,
  readRegions,
  type Paint,
  type RegionStroke,
  type RegionTool,
} from "../model/regions";
import "./board-regions.css";
import "./board-areas.css";
import "./board-shapes.css";
import BoardCanvas from "./BoardCanvas.vue";
import BoardChains from "./BoardChains.vue";
import BoardCounts from "./BoardCounts.vue";
import { chainsThrough } from "./chainClues";
import { countsThrough, marginLabels, pathStarts } from "./countClues";
import { wantsCanvas } from "./boardZoom";
import { describeShape, normalizeCells, shapeBounds, shapeKey, shapeKeyMap, type ShapeKeyEntry } from "../model/shapes";
import {
  CellTrace,
  SideTrace,
  borderIntent,
  editableSides,
  effectiveStroke,
  isPaintTool,
  paintValue,
  strokeBoard,
  type GridPoint,
} from "./regionStrokes";
import {
  cellColumn,
  cellCount,
  cellName,
  cellRow,
  columnName,
  edgeName,
  holeSet,
  internalEdges,
  makeEdge,
  neighbor,
  type CellColor,
  type Direction,
  type EdgeRef,
  type EdgeState,
  type Relation,
} from "../model/geometry";
import {
  RELATION_TEXT,
  answerModeOf,
  areaClueMap,
  asksBorders,
  asksColors,
  colorClueMap,
  differenceClueMap,
  differenceText,
  edgeClueMap,
  relationClueMap,
} from "../model/puzzle";
import type { BoardMode, CellAction, EdgeAction } from "./types";

const props = withDefaults(
  defineProps<{
    puzzle: Puzzle;
    mode: BoardMode;
    label: string;
    attempt?: Attempt;
    solution?: Answer;
    difference?: AnswerDifference;
    coordinates?: boolean;
    describedBy?: string;
    /** What a tap, drag, or Space does while playing a borders-only puzzle. */
    regionTool?: RegionTool;
    /** What a tap, drag, Space, or Enter does to cells while playing a puzzle with run clues. */
    runTool?: RunTool;
    /**
     * The value a tap, drag, Space, or Enter writes while playing a puzzle with tiles: a tile ID,
     * `.` for background, or `null` to erase. Without one, taps only move focus.
     */
    tileTool?: string | null;
    /** The letter of a shape in the key whose clue cells stand out, or `null` for none. */
    shapeHighlight?: string | null;
    /** The position of the count clue picked out from the key, or `null` for none. */
    countHighlight?: number | null;
    /** The position of the path condition picked out from the key, or `null` for none. */
    chainHighlight?: number | null;
  }>(),
  {
    coordinates: true,
    attempt: undefined,
    solution: undefined,
    difference: undefined,
    describedBy: undefined,
    regionTool: "border",
    runTool: "ink",
    tileTool: undefined,
    shapeHighlight: null,
    countHighlight: null,
    chainHighlight: null,
  },
);

/**
 * While playing a borders-only puzzle, every edit to paint or drawn borders arrives as one `stroke`,
 * whether it came from a drag, a tap, or a key, narrowed to the marks it changes. A stroke on one
 * cell or side also arrives when it changes nothing, so the parent can say why; a longer one that
 * changes nothing does not. `strokeStart` comes when a pointer gesture first changes a mark, and
 * `strokeEnd` closes that preview on release, cancellation, or loss of pointer capture, before any
 * `stroke`. `cell` and `edge` still report actions that no stroke can express, such as a tap on a
 * fixed side or inside a cell with a border tool, so the parent can explain them. The other modes
 * keep using `cell` and `edge` for every action.
 *
 * While playing a puzzle with run clues, every change to cell colors arrives as one `runStroke` in
 * the same way, with `strokeStart` and `strokeEnd` around a pointer gesture. A tap, Space, Enter, B
 * or Y on a cell that already holds what the tool writes erases it, and a drag that starts there
 * erases that value along its path. Sides keep using `edge` when players also draw borders. While
 * designing, cells and sides keep their `cell` and `edge` events, and choosing a row or column clue
 * by pointer or keyboard sends `editRun` with its zero-based index. While designing, A on a cell
 * sends the `area` action, which opens its area size whatever the cell tool, and G on a side sends
 * the `difference` action, which opens its size difference whatever the side tool. S on a cell sends
 * the `shape` action, which opens its cell shape whatever the cell tool. In Design and Play, I on a
 * cell sends `inspect`, which only shows the cell's shape and count clues and never changes a mark.
 * While designing, C on a cell sends the `count` action, which starts a count clue there, and P sends
 * the `chain` action, which starts a path condition there. Choosing a
 * row or column count's label beside the board sends `countLabel` with the clue's position.
 *
 * While playing a puzzle with tiles, every change to cell values arrives as one `tileStroke` in the
 * same way, with `strokeStart` and `strokeEnd` around a pointer gesture. The stroke writes the
 * `tileTool` value; the right mouse button writes background, and Delete or Backspace erases. A
 * tap, Space or Enter on a cell that already holds the value erases it, and a drag that starts there
 * erases only that value along its path. Fixed cells and holes never change. Choosing
 * a run beside the board, by pointer or keyboard, sends `pickTile` with its tile and marks nothing.
 * While designing, tile clues and cells use `editRun` and `cell` as for run clues.
 */
const emit = defineEmits<{
  cell: [id: number, action: CellAction];
  edge: [edge: EdgeRef, action: EdgeAction];
  stroke: [stroke: RegionStroke];
  runStroke: [stroke: RunStroke];
  tileStroke: [stroke: TileStroke];
  pickTile: [value: string];
  editRun: [axis: RunAxis, index: number];
  inspect: [id: number];
  countLabel: [index: number];
  strokeStart: [];
  strokeEnd: [];
}>();

const SIZE = 100;
/** How far a side's hit area reaches into its cells, and the larger reach when cells take no answer. */
const EDGE_REACH = 27;
const EDGE_REACH_BORDERS_ONLY = 42;
/** How far a side's own markers move along the line when a color relation takes the middle. */
const MARKER_SHIFT = 30;
/** The distance between the rivets on a fixed border of a region board. */
const RIVET_SPACING = 27;
const SIDE_KEYS: Readonly<Record<string, EdgeAction>> = {
  " ": "primary",
  enter: "primary",
  b: "border",
  o: "open",
  delete: "clear",
  backspace: "clear",
};
// Relation and difference clues are only placed while designing; in play the letters have no meaning.
const DESIGN_SIDE_KEYS: Readonly<Record<string, EdgeAction>> = {
  ...SIDE_KEYS,
  s: "same",
  d: "different",
  g: "difference",
};
const uid = useId();
const hatchId = `hatch-${uid}`;
const cellsClipId = `cells-${uid}`;

const margin = computed(() => (props.coordinates ? 46 : 12));
const interactive = computed(() => props.mode !== "view");
const answerMode = computed(() => answerModeOf(props.puzzle));
const colorsOn = computed(() => asksColors(answerMode.value));
const bordersOn = computed(() => asksBorders(answerMode.value));

// ----- Run clues: the margins that hold them and the grid's place beside them -----

/** The space left of the row clues and above the column clues. */
const CLUE_OUTER = 6;
/** The space between a clue and the grid. */
const CLUE_GAP = 12;
/** How far a clue's tray stays inside its row or column, so neighboring trays read as separate. */
const TRAY_INSET = 9;
/** The tray's padding before its status mark, and after its last number. */
const TRAY_START = 6;
const TRAY_END = 14;
/** Room for the satisfied or impossible mark at the outer end of a tray. */
const STATUS_SLOT = 34;
/** The distance between numbers of a row clue, and between numbers of a column clue. */
const CLUE_STEP_X = 30;
const CLUE_STEP_Y = 40;
/**
 * The smallest scale, in CSS pixels per board unit, at which clues stay readable and cells easy to
 * tap. A narrower screen scrolls the board sideways instead of shrinking it further.
 */
const MIN_RUN_SCALE = 0.27;

/** The run clues while the puzzle has them; colors then read as ink and background. */
const runs = computed(() => (colorsOn.value ? runsOf(props.puzzle) : null));
const runsOn = computed(() => runs.value !== null);
const runPlay = computed(() => runsOn.value && props.mode === "play");
/** The tiles while the puzzle has them, which replace the two colors and their clues. */
const tiles = computed(() => (colorsOn.value ? tileRunsOf(props.puzzle) : null));
const tilesOn = computed(() => tiles.value !== null);
const tilePlay = computed(() => tilesOn.value && props.mode === "play");
/** Either kind of row and column clue, which share the margins, trays and line feedback. */
const linesOn = computed(() => runsOn.value || tilesOn.value);
/** Authors and players see each line's state; a finished answer only shows its clues. */
const runStatusShown = computed(() => props.mode !== "view");

/**
 * A tile run shows its tile beside its length. In a row clue the tile comes first; in a column clue
 * it sits to the left of the length, so a column's tray keeps the width of its column.
 */
const TILE_STEP_X = 70;
const TILE_STEP_Y = 46;
const TILE_CLUE_SIZE = 36;
const stepX = computed(() => (tilesOn.value ? TILE_STEP_X : CLUE_STEP_X));
const stepY = computed(() => (tilesOn.value ? TILE_STEP_Y : CLUE_STEP_Y));
const clueLines = computed(() => runs.value ?? tiles.value);
/**
 * Size multi-digit labels in board units. System fonts vary enough that a pair of digits can
 * crowd the next run in a row or cover the tile beside it in a column's 82-unit tray.
 */
const DIGIT_WIDTH = 20;
/** Extra space before a number of several digits, so `12 12` never reads as `1212`. */
const NUMBER_GAP = 16;

const mostRuns = (lines: readonly (readonly unknown[] | null)[] | undefined): number =>
  Math.max(1, ...(lines ?? []).map((line) => line?.length ?? 0));

/** The texts of a run or tile clue's entries, as its tray shows them. */
function entryTexts(line: AnyLineClue): string[] {
  if (line === null) return ["–"];
  if (line.length === 0) return ["0"];
  return line.map((entry) => String(typeof entry === "number" ? entry : entry[0]));
}

/** The room one entry of a row clue takes across the tray. */
function entryWidth(text: string): number {
  const extra = Math.max(0, text.length - 1);
  return stepX.value + extra * DIGIT_WIDTH + (extra > 0 ? NUMBER_GAP : 0);
}

const widestRow = computed(() =>
  Math.max(
    stepX.value,
    ...(clueLines.value?.rows ?? []).map((line: AnyLineClue) =>
      entryTexts(line).reduce((sum, text) => sum + entryWidth(text), 0),
    ),
  ),
);
const rowTrayWidth = computed(
  () => TRAY_START + (runStatusShown.value ? STATUS_SLOT : 0) + widestRow.value + TRAY_END,
);
const columnTrayHeight = computed(
  () => TRAY_START + (runStatusShown.value ? STATUS_SLOT : 0) + mostRuns(clueLines.value?.columns) * stepY.value + TRAY_END,
);
/** Count clues, which only exist while players color cells, and the labels of rows and columns. */
const counts = computed(() => (colorsOn.value ? countsOf(props.puzzle) : []));
const countMargins = computed(() => marginLabels(counts.value, props.countHighlight));
const starts = computed(() => pathStarts(counts.value));
/** Path conditions, which like counts only exist while players color cells, and where they start. */
const chains = computed(() => (colorsOn.value ? chainsOf(props.puzzle) : []));
const chainStarts = computed(() => new Set(chains.value.map((clue) => clue.cells[0]!)));
/** Margins for row and column count labels, outside the coordinates and run clues. */
const countBand = computed(() => countMargins.value.band);
/** The grid's top-left corner. Run clues take the left and top margins and move coordinates opposite. */
const originX = computed(
  () => countBand.value.left + (linesOn.value ? CLUE_OUTER + rowTrayWidth.value + CLUE_GAP : margin.value),
);
const originY = computed(
  () => countBand.value.top + (linesOn.value ? CLUE_OUTER + columnTrayHeight.value + CLUE_GAP : margin.value),
);
const gridRight = computed(() => originX.value + props.puzzle.width * SIZE);
const gridBottom = computed(() => originY.value + props.puzzle.height * SIZE);
const viewWidth = computed(() => gridRight.value + margin.value + countBand.value.right);
const viewHeight = computed(() => gridBottom.value + margin.value + countBand.value.bottom);
/**
 * A large board you work on gets a canvas that fits it or zooms in and scrolls, with its own view
 * controls. Smaller boards keep the shell's sizing, and finished answers and comparisons only shrink.
 */
const canvasOn = computed(() => wantsCanvas(props.puzzle.width, props.puzzle.height, interactive.value));
/** A board with long clues keeps a readable size and scrolls on narrow screens; witnesses only shrink. */
const runScroll = computed(
  () => !canvasOn.value && interactive.value && (linesOn.value || countMargins.value.labels.length > 0),
);
/** In play, sides only take input when players draw borders; otherwise they just carry clues. */
const sidesTakeInput = computed(() => props.mode === "design" || (props.mode === "play" && bordersOn.value));
const edgeReach = computed(() =>
  props.mode === "play" && !colorsOn.value ? EDGE_REACH_BORDERS_ONLY : EDGE_REACH,
);
/**
 * Players of a borders-only puzzle may also paint cells to show regions. There, taps, drags, and
 * keys edit with the chosen region tool, and the board draws paint, implied boundaries, and drawn
 * borders distinctly.
 */
const regionsOn = computed(() => props.mode === "play" && answerMode.value === "borders");
const paintTool = computed(() => isPaintTool(props.regionTool));

/** The stroke a pointer is making, shown on the board until it is released or cancelled. */
const preview = shallowRef<RegionStroke | null>(null);
const runPreview = shallowRef<RunStroke | null>(null);
const tilePreview = shallowRef<TileStroke | null>(null);
const shownAttempt = computed<Attempt | undefined>(() => {
  const attempt = props.attempt;
  if (attempt === undefined) return attempt;
  if (runPreview.value !== null && runPlay.value) return applyRunStroke(props.puzzle, attempt, runPreview.value);
  if (tilePreview.value !== null && tilePlay.value) return applyTileStroke(props.puzzle, attempt, tilePreview.value);
  if (preview.value === null || !regionsOn.value) return attempt;
  return applyRegionStroke(props.puzzle, attempt, preview.value);
});
const implied = computed<ReadonlySet<string>>(() =>
  regionsOn.value && shownAttempt.value !== undefined ? readRegions(props.puzzle, shownAttempt.value).implied : new Set(),
);

function cellX(id: number): number {
  return originX.value + cellColumn(props.puzzle.width, id) * SIZE;
}
function cellY(id: number): number {
  return originY.value + cellRow(props.puzzle.width, id) * SIZE;
}

const holes = computed(() => holeSet(props.puzzle));
const givenColors = computed(() => colorClueMap(props.puzzle));
const givenEdges = computed(() => edgeClueMap(props.puzzle));
const relations = computed(() => relationClueMap(props.puzzle));
/** Size differences compare regions, so like area clues they only show while players divide the board. */
const sizeDifferences = computed(() =>
  bordersOn.value ? differenceClueMap(props.puzzle) : new Map<string, number>(),
);
/** Area clues only mean something while players divide the board, as the file format requires. */
const areaClues = computed(() => (bordersOn.value ? areaClueMap(props.puzzle) : new Map<number, number>()));
/** Shape clues by cell, each with the letter that links it to the shape key. */
const shapeClues = computed(() =>
  bordersOn.value ? shapeKeyMap(shapeKey(props.puzzle)) : new Map<number, ShapeKeyEntry>(),
);
const solutionView = computed(() => (props.solution ? answerView(props.solution) : null));
const fixedTiles = computed(() => (tiles.value === null ? new Map<number, string>() : fixedTileMap(tiles.value)));
const differentCells = computed(() => new Set(props.difference?.cells ?? []));
const differentEdges = computed(() => new Set(props.difference?.edges.map((edge) => edge.key) ?? []));

interface CellView {
  id: number;
  key: string;
  x: number;
  y: number;
  hole: boolean;
  color: CellColor | null;
  /** The player's paint in a borders-only puzzle, which only groups cells. */
  paint: Paint | null;
  /** What the color means while the puzzle has run clues: ink, background, or `null` when blank. */
  run: "ink" | "background" | null;
  /** The tile value shown while the puzzle has tiles, or `null` when undecided. */
  tile: string | null;
  /** How that value draws, or `null` without one. */
  tileShape: TileShape | null;
  /** The cell's fill class. */
  fill: string;
  given: boolean;
  /** The number and its position for a cell with an area clue. */
  areaTag: AreaTag | null;
  /** The letter and small drawing for a cell with a shape clue. */
  shapeBadge: ShapeBadge | null;
  /** A path count or a shape reserves the bottom of the cell, even before a color is placed. */
  hasBadge: boolean;
  /** Whether the cell's shape is the one picked out from the key. */
  shapeLit: boolean;
  /** Where the cell's color, run or paint mark sits, and how large it is. */
  slot: MarkSlot;
  differs: boolean;
  label: string;
  /** The clues of the row and column that meet at the cell, which describe it while runs are on. */
  describedBy: string | undefined;
}

interface Point {
  x: number;
  y: number;
}

/** Keep the number between the side clues, with room for a cell mark below it. */
interface AreaTag {
  text: string;
  x: number;
  y: number;
  width: number;
  cx: number;
  cy: number;
}

const AREA_INSET = 22;
const AREA_HEIGHT = 30;

/**
 * A shape clue: its key letter beside a small drawing of the shape, in a badge along the bottom of
 * the cell. A shape too large to draw legibly that small shows its letter alone; the key below the
 * board shows every shape in full.
 */
interface ShapeBadge {
  letter: string;
  x: number;
  y: number;
  width: number;
  /** The drawing's filled cells and outline, or empty when the badge is compact. */
  cells: string;
  outline: string;
  letterX: number;
}

// Keep the outer strip on all four sides free for differences, relations and links.
const BADGE_TOP = 54;
const BADGE_HEIGHT = 25;
const BADGE_MAX_WIDTH = 52;
const FIGURE_INSET = 6;
const FIGURE_GAP = 4;
/** The room for the drawing inside the badge, and the smallest cell that still reads as a shape. */
const FIGURE_HEIGHT = 17;
const FIGURE_MAX_UNIT = 9;
const FIGURE_MIN_UNIT = 5;

/** How far the drawing reaches above the side under the cell; a side's hit area stops short of it. */
const BADGE_CLEARANCE = SIZE - BADGE_TOP - BADGE_HEIGHT;

function shapeBadge(left: number, top: number, entry: ShapeKeyEntry, compact: boolean): ShapeBadge {
  if (compact) {
    // Keep the letter beside the count. The shape key has the full drawing.
    return { letter: entry.letter, x: left + 22, y: top + BADGE_TOP, width: 26, cells: "", outline: "", letterX: left + 35 };
  }
  const cells = normalizeCells(entry.shape.cells);
  const bounds = shapeBounds(cells);
  const letterWidth = 8 + entry.letter.length * 13;
  const available = BADGE_MAX_WIDTH - letterWidth - FIGURE_INSET - FIGURE_GAP;
  const unit = Math.min(FIGURE_MAX_UNIT, available / bounds.width, FIGURE_HEIGHT / bounds.height);
  const y = top + BADGE_TOP;
  if (unit < FIGURE_MIN_UNIT) {
    const width = letterWidth + 12;
    const x = left + (SIZE - width) / 2;
    return { letter: entry.letter, x, y, width, cells: "", outline: "", letterX: x + width / 2 };
  }
  const figureWidth = bounds.width * unit;
  const figureHeight = bounds.height * unit;
  const width = FIGURE_INSET + figureWidth + FIGURE_GAP + letterWidth;
  const x = left + (SIZE - width) / 2;
  const fx = x + FIGURE_INSET;
  const fy = y + (BADGE_HEIGHT - figureHeight) / 2;
  const filled = new Set(cells.map(([cx, cy]) => `${cx},${cy}`));
  const has = (cx: number, cy: number): boolean => filled.has(`${cx},${cy}`);
  const fills: string[] = [];
  const rims: string[] = [];
  for (const [cx, cy] of cells) {
    const px = fx + cx * unit;
    const py = fy + cy * unit;
    fills.push(`M${px} ${py}h${unit}v${unit}h${-unit}Z`);
    if (!has(cx, cy - 1)) rims.push(`M${px} ${py}h${unit}`);
    if (!has(cx, cy + 1)) rims.push(`M${px} ${py + unit}h${unit}`);
    if (!has(cx - 1, cy)) rims.push(`M${px} ${py}v${unit}`);
    if (!has(cx + 1, cy)) rims.push(`M${px + unit} ${py}v${unit}`);
  }
  return {
    letter: entry.letter,
    x,
    y,
    width,
    cells: fills.join(""),
    outline: rims.join(""),
    letterX: fx + figureWidth + FIGURE_GAP + letterWidth / 2,
  };
}

/** Where a cell's color glyph, run cross or paint initial goes, clear of its number and shape. */
interface MarkSlot {
  x: number;
  y: number;
  /** The size relative to a mark in an otherwise empty cell. */
  scale: number;
}

function markSlot(left: number, top: number, area: boolean, shape: boolean): MarkSlot {
  if (area && shape) return { x: left + 68, y: top + 35, scale: 0.46 };
  if (shape) return { x: left + SIZE / 2, y: top + 36, scale: 0.72 };
  if (area) return { x: left + SIZE / 2, y: top + 68, scale: 0.75 };
  return { x: left + SIZE / 2, y: top + SIZE / 2, scale: 1 };
}

function areaTag(left: number, top: number, size: number): AreaTag {
  const text = String(size);
  const width = 17 + text.length * 14;
  const x = left + (SIZE - width) / 2;
  const y = top + AREA_INSET;
  return { text, x, y, width, cx: x + width / 2, cy: y + AREA_HEIGHT / 2 };
}

/**
 * A size difference: a number in a badge whose points reach across the side into both cells, so it
 * reads as comparing them. Sharing the side with another mark moves it away from the middle.
 */
interface DifferenceBadge {
  text: string;
  /** The center of the number. */
  x: number;
  y: number;
  path: string;
}

/** Offset for a difference badge sharing a side with another mark. */
const DIFFERENCE_SHIFT = 20;
/** The badge's body holds the number; its points reach this much further across the side. */
const DIFFERENCE_BODY = 22;
const DIFFERENCE_POINT = 6;

function differenceBadge(center: Point, vertical: boolean, difference: number): DifferenceBadge {
  const text = String(difference);
  const halfWidth = (text.length > 1 ? 30 : DIFFERENCE_BODY) / 2;
  const halfHeight = DIFFERENCE_BODY / 2;
  const { x, y } = center;
  // A vertical side compares the cells to its left and right, so the points face sideways.
  const path = vertical
    ? `M${x - halfWidth} ${y - halfHeight}H${x + halfWidth}L${x + halfWidth + DIFFERENCE_POINT} ${y}` +
      `L${x + halfWidth} ${y + halfHeight}H${x - halfWidth}L${x - halfWidth - DIFFERENCE_POINT} ${y}Z`
    : `M${x - halfWidth} ${y - halfHeight}L${x} ${y - halfHeight - DIFFERENCE_POINT}L${x + halfWidth} ${y - halfHeight}` +
      `V${y + halfHeight}L${x} ${y + halfHeight + DIFFERENCE_POINT}L${x - halfWidth} ${y + halfHeight}Z`;
  return { text, x, y, path };
}

interface EdgeView {
  edge: EdgeRef;
  key: string;
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  /** The middle of the side. */
  mx: number;
  my: number;
  /** Where a relation clue sits: the middle, or before it when the side also has a size difference. */
  relationAt: Point;
  /** The fixed-side markers and solution comparison mark share space with the side's clues. */
  rivets: Point[];
  link: Point;
  diffMark: Point;
  state: EdgeState | null;
  given: boolean;
  /** Paint differs on the two sides and nothing else marks the side, so the paint implies a border. */
  implied: boolean;
  /** Both cells carry the same paint across an open side, so the area shows as one surface. */
  joined: boolean;
  relation: Relation | null;
  difference: DifferenceBadge | null;
  differs: boolean;
  hit: string;
  label: string;
  /** Whether the side is a keyboard target, and whether it also takes pointer input. */
  target: boolean;
  pointer: boolean;
}

const listNumbers = (numbers: readonly number[]): string =>
  numbers.length <= 1 ? String(numbers[0] ?? "") : `${numbers.slice(0, -1).join(", ")} and ${numbers.at(-1)}`;

const cells = computed<CellView[]>(() => {
  const width = props.puzzle.width;
  const result: CellView[] = [];
  for (let id = 0; id < cellCount(props.puzzle); id += 1) {
    const hole = holes.value.has(id);
    const given = givenColors.value.get(id) ?? null;
    let color: CellColor | null = given;
    if (!hole && color === null) {
      // A run stroke in progress shows on the board; other modes have no color preview.
      if (props.mode === "play") color = (runPlay.value ? shownAttempt.value : props.attempt)?.colors.get(id) ?? null;
      if (props.mode === "view") color = solutionView.value?.colors.get(id) ?? null;
    }
    const paint = !hole && regionsOn.value ? (shownAttempt.value?.paint.get(id) ?? null) : null;
    const ink = runs.value?.ink ?? null;
    const run = ink === null || hole || color === null ? null : color === ink ? "ink" : "background";
    const fixedTile = hole ? null : (fixedTiles.value.get(id) ?? null);
    let tile = fixedTile;
    if (tiles.value !== null && !hole && tile === null) {
      // A tile stroke in progress shows on the board.
      if (props.mode === "play") tile = shownAttempt.value?.tiles?.get(id) ?? null;
      if (props.mode === "view") tile = solutionView.value?.tiles?.get(id) ?? null;
    }
    const name = cellName(width, id);
    const area = hole ? null : (areaClues.value.get(id) ?? null);
    const shape = hole ? null : (shapeClues.value.get(id) ?? null);
    const pathStart = starts.value.has(id);
    const hasBadge = shape !== null || pathStart || chainStarts.value.has(id);
    let label: string;
    if (hole) label = props.mode === "design" ? `Cell ${name}: cut out` : `Cell ${name}: hole`;
    else if (tiles.value !== null) {
      if (props.mode === "design") label = `Cell ${name}: ${fixedTile === null ? "no fixed tile" : `fixed ${tileValueText(fixedTile)}`}`;
      else label = `Cell ${name}: ${tileValueText(tile)}${fixedTile !== null ? ", fixed" : ""}`;
    } else if (props.mode === "design") {
      const role = ink === null || given === null ? "" : given === ink ? ", ink" : ", background";
      const regionClue = area !== null && shape !== null ? "area and shape clues" : area !== null ? "area clue" : "shape clue";
      const none = area === null && shape === null ? "no clue" : colorsOn.value ? "no color clue" : regionClue;
      label = `Cell ${name}: ${given === null ? none : `${given} clue${role}`}`;
    } else if (paint !== null) label = `Cell ${name}: painted ${paint}`;
    else if (!colorsOn.value) label = `Cell ${name}: no color needed`;
    else if (ink !== null) label = `Cell ${name}: ${run ?? "blank"}${given !== null ? ", fixed" : ""}`;
    else if (color === null) label = `Cell ${name}: uncolored`;
    else label = `Cell ${name}: ${color}${given !== null ? ", fixed" : ""}`;
    if (area !== null) label += `; its region has ${area === 1 ? "1 cell" : `${area} cells`}`;
    if (shape !== null) label += `; its region is shape ${shape.letter}, ${describeShape(shape.shape.cells)}`;
    if (!hole && counts.value.length > 0) {
      const through = countsThrough(props.puzzle, counts.value, id).map((index) => index + 1);
      if (through.length > 0) label += `; in count ${through.length === 1 ? "clue" : "clues"} ${listNumbers(through)}`;
    }
    if (!hole && chains.value.length > 0) {
      const through = chainsThrough(chains.value, id).map((index) => index + 1);
      if (through.length > 0) label += `; in path ${through.length === 1 ? "condition" : "conditions"} ${listNumbers(through)}`;
    }
    let fill: string;
    if (tiles.value !== null) fill = "board__cell--tile-undecided";
    else if (ink !== null) fill = `board__cell--${run ?? "blank"}`;
    else fill = color === null ? "board__cell--empty" : `board__cell--${color}`;
    const row = cellRow(width, id);
    const column = cellColumn(width, id);
    result.push({
      id,
      key: `c${id}`,
      x: cellX(id),
      y: cellY(id),
      hole,
      color,
      paint,
      run,
      tile,
      tileShape: tiles.value === null || tile === null ? null : tileShape(tiles.value, tile, cellX(id), cellY(id), SIZE),
      fill,
      given: given !== null || fixedTile !== null,
      areaTag: area === null ? null : areaTag(cellX(id), cellY(id), area),
      shapeBadge: shape === null ? null : shapeBadge(cellX(id), cellY(id), shape, pathStart || chainStarts.value.has(id)),
      hasBadge,
      shapeLit: shape !== null && shape.letter === props.shapeHighlight,
      slot: markSlot(cellX(id), cellY(id), area !== null, hasBadge),
      differs: differentCells.value.has(id),
      label,
      describedBy: ink === null && tiles.value === null ? undefined : `${clueDomId("row", row)} ${clueDomId("column", column)}`,
    });
  }
  return result;
});

const edges = computed<EdgeView[]>(() =>
  internalEdges(props.puzzle).map((edge) => {
    const given = givenEdges.value.get(edge.key) ?? null;
    const relation = relations.value.get(edge.key) ?? null;
    const difference = sizeDifferences.value.get(edge.key) ?? null;
    const reach = edgeReach.value;
    let state: EdgeState | null = given;
    if (state === null && props.mode === "play") state = shownAttempt.value?.borders.has(edge.key) ? "border" : null;
    if (state === null && props.mode === "view") state = solutionView.value?.edges.get(edge.key) ?? null;
    const isImplied = implied.value.has(edge.key);
    const paints = shownAttempt.value?.paint;
    const firstPaint = regionsOn.value ? (paints?.get(edge.a) ?? null) : null;
    const joined = firstPaint !== null && state !== "border" && paints?.get(edge.b) === firstPaint;
    let x1: number;
    let y1: number;
    let x2: number;
    let y2: number;
    let hit: string;
    if (edge.vertical) {
      x1 = x2 = cellX(edge.b);
      y1 = cellY(edge.a);
      y2 = y1 + SIZE;
      const mid = y1 + SIZE / 2;
      hit = `${x1},${y1} ${x1 + reach},${mid} ${x1},${y2} ${x1 - reach},${mid}`;
    } else {
      y1 = y2 = cellY(edge.b);
      x1 = cellX(edge.a);
      x2 = x1 + SIZE;
      const mid = x1 + SIZE / 2;
      // Stop short of a number or shape so a tap on it edits the cell. Region strokes use their own tools.
      const below = !regionsOn.value && areaClues.value.has(edge.b) ? AREA_INSET : reach;
      const badgeAbove = shapeClues.value.has(edge.a) || starts.value.has(edge.a) || chainStarts.value.has(edge.a);
      const above = !regionsOn.value && badgeAbove ? BADGE_CLEARANCE : reach;
      hit = `${x1},${y1} ${mid},${y1 - above} ${x2},${y1} ${mid},${y1 + below}`;
    }
    const name = edgeName(props.puzzle.width, edge.a, edge.b);
    const relationText = relation === null ? null : RELATION_TEXT[relation];
    const clues = [relationText, difference === null ? null : differenceText(difference)].filter((part) => part !== null);
    let status: string;
    if (props.mode === "design") {
      status = [...(given === null ? [] : [`fixed ${given}`]), ...clues].join("; ") || "no clue";
    } else if (!bordersOn.value) {
      status = clues.join("; ") || "no clue";
    } else {
      const answer =
        given !== null ? `${given}, fixed` : state === "border" ? "border" : isImplied ? "implied border" : "open";
      status = [answer, ...clues].join("; ");
    }
    const target = interactive.value && (sidesTakeInput.value || relation !== null || difference !== null);
    // A paint tool works on whole cells, so sides leave pointer input to the cells under them.
    const pointer = target && sidesTakeInput.value && !(regionsOn.value && paintTool.value);
    const mx = (x1 + x2) / 2;
    const my = (y1 + y2) / 2;
    const along = (offset: number): Point =>
      edge.vertical ? { x: mx, y: my + offset } : { x: mx + offset, y: my };
    const shift = relation === null ? 0 : MARKER_SHIFT;
    const differs = differentEdges.value.has(edge.key);
    // A fixed link and the diamond comparing two solutions never appear together.
    // Reserve the same end of the side for either one, opposite the number.
    const crowded = difference !== null && relation !== null && (given === "open" || differs);
    let numberAt = along(0);
    let rivets: Point[];
    let link: Point;
    let relationAt = along(0);
    if (difference !== null) {
      if (crowded) {
        // Keep clear of the perpendicular links and badges at both corners.
        relationAt = along(difference >= 10 ? -5 : -4);
        numberAt = along(difference >= 10 ? 24 : 21);
      } else if (relation !== null || given !== null || differs) {
        relationAt = along(-12);
        numberAt = along(DIFFERENCE_SHIFT);
      }
      rivets = relation === null ? [along(-30), along(-6)] : [along(-36), along(42)];
      link = along(relation === null ? -14 : -27);
    } else {
      // A region board draws every border black, so a fixed one carries a row of rivets to stand out.
      rivets = regionsOn.value
        ? [along(-RIVET_SPACING), along(0), along(RIVET_SPACING)]
        : shift === 0
          ? [along(0)]
          : [along(-shift), along(shift)];
      link = along(-shift);
    }
    return {
      edge,
      key: `e${edge.key}`,
      x1,
      y1,
      x2,
      y2,
      mx,
      my,
      relationAt,
      rivets,
      link,
      diffMark: difference === null ? along(shift) : along(crowded ? -32 : -20),
      state,
      given: given !== null,
      implied: isImplied,
      joined,
      relation,
      difference: difference === null ? null : differenceBadge(numberAt, edge.vertical, difference),
      differs,
      hit,
      label: `Side ${name}: ${status}`,
      target,
      pointer,
    };
  }),
);

function linkTransform(view: EdgeView): string {
  const rotate = view.edge.vertical ? " rotate(90)" : "";
  // The backing on a run board extends past the link. Leave the corner pin visible.
  const scale = view.difference && (view.relation || linesOn.value) ? " scale(0.65)" : "";
  return `translate(${view.link.x} ${view.link.y})${rotate}${scale}`;
}

type RelationView = EdgeView & { relation: Relation };
const relationViews = computed(() => edges.value.filter((view): view is RelationView => view.relation !== null));
type DifferenceView = EdgeView & { difference: DifferenceBadge };
const differenceViews = computed(() =>
  edges.value.filter((view): view is DifferenceView => view.difference !== null),
);
const edgeTargets = computed(() => edges.value.filter((view) => view.target));
const borderViews = computed(() => edges.value.filter((view) => view.state === "border"));

/**
 * One shape per paint, so cells of the same paint fill as one surface without hairlines where they
 * meet. A paint may cover several separate areas.
 */
const paintAreas = computed(() => {
  if (!regionsOn.value) return [];
  const parts = new Map<Paint, string[]>();
  for (const cell of cells.value) {
    if (cell.paint === null) continue;
    const list = parts.get(cell.paint) ?? [];
    list.push(`M${cell.x} ${cell.y}h${SIZE}v${SIZE}h${-SIZE}Z`);
    parts.set(cell.paint, list);
  }
  return PAINTS.filter((paint) => parts.has(paint)).map((paint) => ({ paint, d: parts.get(paint)!.join("") }));
});

/** The outer boundary of the active cells, including the rims of cut-out holes. */
const outline = computed(() => {
  const { width, height } = props.puzzle;
  const parts: string[] = [];
  const outside = (id: number | null) => id === null || holes.value.has(id);
  for (const cell of cells.value) {
    if (cell.hole) continue;
    const { x, y, id } = cell;
    if (outside(neighbor(width, height, id, "up"))) parts.push(`M${x} ${y}H${x + SIZE}`);
    if (outside(neighbor(width, height, id, "down"))) parts.push(`M${x} ${y + SIZE}H${x + SIZE}`);
    if (outside(neighbor(width, height, id, "left"))) parts.push(`M${x} ${y}V${y + SIZE}`);
    if (outside(neighbor(width, height, id, "right"))) parts.push(`M${x + SIZE} ${y}V${y + SIZE}`);
  }
  return parts.join("");
});

/** Every active cell as one shape, which keeps region borders off the rim and out of holes. */
const activeArea = computed(() =>
  cells.value
    .filter((cell) => !cell.hole)
    .map((cell) => `M${cell.x} ${cell.y}h${SIZE}v${SIZE}h${-SIZE}Z`)
    .join(""),
);

/** Column letters go above the grid and row numbers to its left, or opposite run clues. */
const columns = computed(() => {
  const y = linesOn.value ? gridBottom.value + 34 : countBand.value.top + margin.value - 16;
  return Array.from({ length: props.puzzle.width }, (_, column) => ({
    name: columnName(column),
    x: originX.value + column * SIZE + SIZE / 2,
    y,
  }));
});
const rows = computed(() => {
  const x = linesOn.value ? gridRight.value + 22 : countBand.value.left + margin.value - 18;
  return Array.from({ length: props.puzzle.height }, (_, row) => ({
    name: String(row + 1),
    x,
    y: originY.value + row * SIZE + SIZE / 2,
  }));
});

// ----- Run clues and line feedback -----

/** One row or column of either kind of clue, as its tray reads it. */
type AnyLineReport = LineReport | TileLineReport;
/** The clue of one row or column: run lengths, or tile runs. */
type AnyLineClue = LineReport["clue"] | TileLineReport["clue"];

/** Every row and column judged from the marks this board shows: givens, then play marks or an answer. */
const report = computed<{ rows: readonly AnyLineReport[]; columns: readonly AnyLineReport[] } | null>(() => {
  if (tilesOn.value) {
    const marks =
      props.mode === "play" ? shownAttempt.value?.tiles : props.mode === "view" ? solutionView.value?.tiles : undefined;
    return tileReport(props.puzzle, marks);
  }
  if (!runsOn.value) return null;
  const marks =
    props.mode === "play" ? shownAttempt.value?.colors : props.mode === "view" ? solutionView.value?.colors : undefined;
  return runReport(props.puzzle, runColors(props.puzzle, marks));
});

function clueDomId(axis: RunAxis, index: number): string {
  return `${uid}-run-${axis}-${index}`;
}

type LineRef = { axis: RunAxis; index: number };
/** A run of a tile clue, which players choose to pick its tile. Counted from the start of the clue. */
type EntryRef = LineRef & { entry: number };

/** The row and column that meet at a cell, both marked while either one is in view. */
interface Highlight {
  row: number | null;
  column: number | null;
}

/** The cell or clue under a mouse or pen, and the cell under a finger or pointer while it draws. */
const hoverCell = ref<number | null>(null);
const hoverLine = ref<LineRef | null>(null);
const gestureCell = ref<number | null>(null);
/** Whether a board element has focus, so the active cell stays marked after a tap or key. */
const hasFocus = ref(false);

/** One entry of a tray: a run length, with its tile and where players pick it on a tile board. */
interface ClueNumber {
  key: string;
  text: string;
  x: number;
  y: number;
  tile: TileShape | null;
  /** The tile's letter, drawn over its swatch. */
  letter: Point | null;
  /** The entry's own target while players can pick its tile. */
  pick: { x: number; y: number; width: number; height: number; domKey: string; label: string } | null;
}

interface ClueView {
  axis: RunAxis;
  index: number;
  key: string;
  domId: string;
  testId: string;
  /** How the line stands, and the state its tray shows. */
  state: LineState;
  shown: LineState;
  label: string;
  tray: { x: number; y: number; width: number; height: number };
  numbers: ClueNumber[];
  /** The middle of the status mark at the outer end of the tray. */
  mark: Point;
  highlighted: boolean;
}

/**
 * The state a tray shows. Authors see impossible clues, since the puzzle then has no answer, but
 * satisfied lines mean nothing before play. A finished answer shows its clues plainly.
 */
function shownState(state: LineState): LineState {
  if (state === "unclued") return state;
  if (props.mode === "view") return "open";
  if (props.mode === "design" && state === "satisfied") return "open";
  return state;
}

function isTileLine(line: AnyLineReport): line is TileLineReport {
  return tilesOn.value;
}

function clueView(line: AnyLineReport, highlighted: boolean): ClueView {
  const tileRuns = tiles.value;
  const entries = isTileLine(line)
    ? tileClueEntries(line.clue)
    : (line.clue === null ? ["–"] : line.clue.length === 0 ? ["0"] : line.clue.map(String)).map((text) => ({
        text,
        tile: null,
      }));
  const count = entries.length;
  const row = line.axis === "row";
  const stepAcross = stepX.value;
  const stepDown = stepY.value;
  const lineStart = row ? originY.value + line.index * SIZE : originX.value + line.index * SIZE;
  const tray = row
    ? { x: countBand.value.left + CLUE_OUTER, y: lineStart + TRAY_INSET, width: rowTrayWidth.value, height: SIZE - TRAY_INSET * 2 }
    : { x: lineStart + TRAY_INSET, y: countBand.value.top + CLUE_OUTER, width: SIZE - TRAY_INSET * 2, height: columnTrayHeight.value };
  const middle = lineStart + SIZE / 2;
  // Numbers end at the grid side of the tray, so the last run sits next to the board. In a row
  // each entry is as wide as its digits need, measured back from that end.
  const ends: number[] = [];
  let end = tray.x + tray.width - TRAY_END;
  for (let position = count - 1; position >= 0; position -= 1) {
    ends[position] = end;
    end -= entryWidth(entries[position]!.text);
  }
  const numbers = entries.map(({ text, tile }, position): ClueNumber => {
    const fromEnd = count - 1 - position;
    const across = row ? entryWidth(text) : stepAcross;
    const start = ends[position]! - across;
    const centerX = row ? start + across / 2 : middle;
    const centerY = row ? middle : tray.y + tray.height - TRAY_END - stepDown / 2 - fromEnd * stepDown;
    const key = `${position}`;
    if (tile === null || tileRuns === null) return { key, text, x: centerX, y: centerY, tile: null, letter: null, pick: null };
    // The tile, then its length: side by side in both margins. A longer number keeps its right
    // edge where a single digit ends; in a column the tile moves aside a little to make room.
    const half = TILE_CLUE_SIZE / 2;
    const extra = Math.max(0, text.length - 1);
    const swatchX = row ? start + 2 : middle - 38 - extra * 2;
    const shape = tileShape(tileRuns, tile, swatchX, centerY - half, TILE_CLUE_SIZE);
    const pick = tilePlay.value
      ? {
          x: row ? start : tray.x,
          y: row ? tray.y : centerY - stepDown / 2,
          width: row ? across : tray.width,
          height: row ? tray.height : stepDown,
          domKey: entryKey({ axis: line.axis, index: line.index, entry: position }),
          label: `${line.name} run ${position + 1} of ${count}: ${text} ${tileValueText(tile)}. Pick tile ${tile}`,
        }
      : null;
    return {
      key,
      text,
      x: row ? ends[position]! - 16 - (extra * DIGIT_WIDTH) / 2 : middle + 20,
      y: centerY,
      tile: shape,
      letter: { x: swatchX + half, y: centerY },
      pick,
    };
  });
  const mark = row
    ? { x: tray.x + TRAY_START + STATUS_SLOT / 2, y: middle }
    : { x: middle, y: tray.y + TRAY_START + STATUS_SLOT / 2 };
  return {
    axis: line.axis,
    index: line.index,
    key: `r-${line.axis}-${line.index}`,
    domId: clueDomId(line.axis, line.index),
    testId: `run-${line.axis}-${line.index}`,
    state: line.state,
    shown: shownState(line.state),
    label: isTileLine(line) ? describeTileLine(line, props.mode) : describeLine(line as LineReport, props.mode),
    tray,
    numbers,
    mark,
    highlighted,
  };
}

const clueViews = computed<ClueView[]>(() => {
  const lines = report.value;
  if (lines === null) return [];
  const { row, column } = highlight.value;
  return [
    ...lines.rows.map((line) => clueView(line, line.index === row)),
    ...lines.columns.map((line) => clueView(line, line.index === column)),
  ];
});

/** Bands across the highlighted row and column of the grid. */
const highlightBands = computed(() => {
  const { row, column } = highlight.value;
  const { width, height } = props.puzzle;
  const bands: { key: string; x: number; y: number; width: number; height: number }[] = [];
  if (row !== null) bands.push({ key: "row", x: originX.value, y: originY.value + row * SIZE, width: width * SIZE, height: SIZE });
  if (column !== null) {
    bands.push({ key: "column", x: originX.value + column * SIZE, y: originY.value, width: SIZE, height: height * SIZE });
  }
  return bands;
});

/** The letter chip of a positive tile, in the cell's lower right corner clear of shape badges and pins. */
const TILE_CHIP = { x: 76, y: 74, size: 22 };

/** The rim of a tile in a clue tray, which keeps it apart from a tray of the same color. */
function outlineOf(number: ClueNumber): string {
  const letter = number.letter;
  if (letter === null) return "";
  const half = TILE_CLUE_SIZE / 2;
  return `M${letter.x - half} ${letter.y - half}h${TILE_CLUE_SIZE}v${TILE_CLUE_SIZE}h${-TILE_CLUE_SIZE}Z`;
}

/** Paths for the satisfied tick and the impossible exclamation mark, centered on a point. */
function tickPath({ x, y }: Point): string {
  return `M${x - 10} ${y + 1}l7 7l13 -15`;
}
function exclamationPath({ x, y }: Point): string {
  return `M${x} ${y - 8.5}v9`;
}


/** On boards with numbered sides, leave room for a link above and to the left of the cell. */
function pinPath(cell: CellView): string {
  if (chains.value.length > 0) return `M${cell.x + 17} ${cell.y + 17}h13l-13 13Z`;
  return sizeDifferences.value.size > 0
    ? `M${cell.x + 17} ${cell.y + 17}h16l-16 16Z`
    : `M${cell.x + 7} ${cell.y + 7}h22l-22 22Z`;
}

function glyphPath(color: CellColor, cell: CellView): string {
  const { x: cx, y: cy, scale } = cell.slot;
  if (color === "blue") {
    const r = 15 * scale + (scale < 1 ? 1 : 0);
    return `M${cx - r} ${cy}a${r} ${r} 0 1 0 ${r * 2} 0a${r} ${r} 0 1 0 ${-r * 2} 0Z`;
  }
  const d = 18 * scale;
  return `M${cx} ${cy - d}L${cx + d} ${cy}L${cx} ${cy + d}L${cx - d} ${cy}Z`;
}

/** Upright = or ≠, drawn as strokes so it needs no font. */
function relationGlyph(relation: Relation, cx: number, cy: number): string {
  const bars = `M${cx - 6.5} ${cy - 3.5}h13M${cx - 6.5} ${cy + 3.5}h13`;
  return relation === "same" ? bars : `${bars}M${cx + 3} ${cy - 8.5}L${cx - 3} ${cy + 8.5}`;
}

// Roving focus: exactly one board element is in the tab order. While designing a puzzle with run
// clues, the clues join it: Left from the first column reaches the row's clue and Up from the top row
// reaches the column's clue.
// While playing a puzzle with tiles, each run of a tile clue joins it instead, so players can pick
// its tile: Left from the first column reaches the nearest run of the row's clue.
type Target =
  | { kind: "cell"; id: number }
  | { kind: "edge"; a: number; b: number }
  | { kind: "clue"; axis: RunAxis; index: number }
  | ({ kind: "entry" } & EntryRef);
const current = ref<Target>({ kind: "cell", id: 0 });
const root = ref<SVGSVGElement | null>(null);
const canvas = ref<InstanceType<typeof BoardCanvas> | null>(null);
const focusVisible = ref(false);
/** Authors choose a clue to edit it; players only read clues. */
const cluesFocusable = computed(() => linesOn.value && props.mode === "design");

const highlight = computed<Highlight>(() => {
  const none = { row: null, column: null };
  if (!linesOn.value || !interactive.value) return none;
  const width = props.puzzle.width;
  const ofCell = (id: number): Highlight => ({ row: cellRow(width, id), column: cellColumn(width, id) });
  const ofLine = (line: LineRef): Highlight =>
    line.axis === "row" ? { row: line.index, column: null } : { row: null, column: line.index };
  if (gestureCell.value !== null) return ofCell(gestureCell.value);
  if (hoverCell.value !== null) return ofCell(hoverCell.value);
  if (hoverLine.value !== null) return ofLine(hoverLine.value);
  if (!hasFocus.value) return none;
  const target = current.value;
  if (target.kind === "cell") return ofCell(target.id);
  if (target.kind === "clue" || target.kind === "entry") return ofLine(target);
  return none;
});

function cellFocusable(id: number): boolean {
  return id >= 0 && id < cellCount(props.puzzle) && (props.mode === "design" || !holes.value.has(id));
}

/** Whether the side between two cells exists and can hold keyboard focus. */
function edgeExists(a: number, b: number): boolean {
  return edges.value.some((view) => view.target && view.edge.a === Math.min(a, b) && view.edge.b === Math.max(a, b));
}

function clueExists(axis: RunAxis, index: number): boolean {
  return cluesFocusable.value && index >= 0 && index < (axis === "row" ? props.puzzle.height : props.puzzle.width);
}

/** The tile runs of a row or column clue, empty without one. */
function lineTileRuns(axis: RunAxis, index: number): readonly (readonly [number, string])[] {
  const lines = axis === "row" ? tiles.value?.rows : tiles.value?.columns;
  return lines?.[index] ?? [];
}

function entryExists(ref: EntryRef): boolean {
  return tilePlay.value && ref.entry >= 0 && ref.entry < lineTileRuns(ref.axis, ref.index).length;
}

function entryKey(ref: EntryRef): string {
  return `t-${ref.axis}-${ref.index}-${ref.entry}`;
}

/** The run of a line's clue nearest the grid, which keyboard focus reaches from the line's first cell. */
function nearestEntry(axis: RunAxis, index: number): Target | null {
  const count = lineTileRuns(axis, index).length;
  return tilePlay.value && count > 0 ? { kind: "entry", axis, index, entry: count - 1 } : null;
}

function targetValid(target: Target): boolean {
  if (target.kind === "cell") return cellFocusable(target.id);
  if (target.kind === "clue") return clueExists(target.axis, target.index);
  if (target.kind === "entry") return entryExists(target);
  return edgeExists(target.a, target.b);
}

function firstTarget(): Target {
  const first = cells.value.find((cell) => cellFocusable(cell.id));
  return { kind: "cell", id: first?.id ?? 0 };
}

watch(
  () => [props.puzzle, props.mode] as const,
  () => {
    if (!targetValid(current.value)) current.value = firstTarget();
  },
  { immediate: true },
);

function targetKey(target: Target): string {
  if (target.kind === "clue") return `r-${target.axis}-${target.index}`;
  if (target.kind === "entry") return entryKey(target);
  return target.kind === "cell" ? `c${target.id}` : `e${target.a}-${target.b}`;
}

/** The first focusable cell of a row or column, read from its clue's side of the grid. */
function firstCellOf(line: LineRef): number | null {
  const { width, height } = props.puzzle;
  const count = line.axis === "row" ? width : height;
  for (let step = 0; step < count; step += 1) {
    const id = line.axis === "row" ? line.index * width + step : step * width + line.index;
    if (cellFocusable(id)) return id;
  }
  return null;
}

/** Moves between clues along their margin, or from a clue into its line. */
function moveFromClue(target: LineRef, direction: Direction): void {
  const into = target.axis === "row" ? "right" : "down";
  if (direction === into) {
    const id = firstCellOf(target);
    if (id !== null) void focusTarget({ kind: "cell", id });
    return;
  }
  const [back, forward] = target.axis === "row" ? (["up", "down"] as const) : (["left", "right"] as const);
  const step = direction === back ? -1 : direction === forward ? 1 : 0;
  if (step === 0) return;
  const index = target.index + step;
  if (clueExists(target.axis, index)) void focusTarget({ kind: "clue", axis: target.axis, index });
}

/**
 * Moves between the runs of a tile clue, into its line after the last run, or to the nearest
 * clued row or column beside it, keeping the same distance from the grid.
 */
function moveFromEntry(target: EntryRef, direction: Direction): void {
  const row = target.axis === "row";
  const [back, forward] = row ? (["left", "right"] as const) : (["up", "down"] as const);
  const count = lineTileRuns(target.axis, target.index).length;
  if (direction === forward) {
    if (target.entry + 1 < count) void focusTarget({ kind: "entry", ...target, entry: target.entry + 1 });
    else {
      const id = firstCellOf(target);
      if (id !== null) void focusTarget({ kind: "cell", id });
    }
    return;
  }
  if (direction === back) {
    if (target.entry > 0) void focusTarget({ kind: "entry", ...target, entry: target.entry - 1 });
    return;
  }
  const step = direction === (row ? "up" : "left") ? -1 : 1;
  const lines = row ? props.puzzle.height : props.puzzle.width;
  const fromEnd = count - 1 - target.entry;
  for (let index = target.index + step; index >= 0 && index < lines; index += step) {
    const others = lineTileRuns(target.axis, index).length;
    if (others === 0) continue;
    void focusTarget({ kind: "entry", axis: target.axis, index, entry: Math.max(0, others - 1 - fromEnd) });
    return;
  }
}

const currentKey = computed(() => targetKey(current.value));

async function focusTarget(target: Target): Promise<void> {
  current.value = target;
  await nextTick();
  const element = root.value?.querySelector<SVGElement>(`[data-key="${targetKey(target)}"]`);
  // On a canvas the focus handler scrolls just enough to show the target and its neighbors.
  element?.focus({ preventScroll: canvasOn.value });
}

function jumpToCell(point: Point): void {
  const { width, height } = props.puzzle;
  const column = Math.max(0, Math.min(width - 1, Math.floor((point.x - originX.value) / SIZE)));
  const row = Math.max(0, Math.min(height - 1, Math.floor((point.y - originY.value) / SIZE)));
  const id = row * width + column;
  hoverCell.value = null;
  hoverLine.value = null;
  if (cellFocusable(id)) void focusTarget({ kind: "cell", id });
}

function move(direction: Direction, toEdge: boolean): void {
  const { width, height } = props.puzzle;
  const target = current.value;
  if (target.kind === "clue") {
    if (!toEdge) moveFromClue(target, direction);
    return;
  }
  if (target.kind === "entry") {
    if (!toEdge) moveFromEntry(target, direction);
    return;
  }
  if (target.kind === "cell") {
    if (toEdge) {
      const next = neighbor(width, height, target.id, direction);
      if (next !== null && edgeExists(target.id, next)) {
        const edge = makeEdge(width, target.id, next);
        void focusTarget({ kind: "edge", a: edge.a, b: edge.b });
      }
      return;
    }
    let next = neighbor(width, height, target.id, direction);
    while (next !== null && !cellFocusable(next)) next = neighbor(width, height, next, direction);
    if (next !== null) void focusTarget({ kind: "cell", id: next });
    else if (direction === "left" && clueExists("row", cellRow(width, target.id))) {
      void focusTarget({ kind: "clue", axis: "row", index: cellRow(width, target.id) });
    } else if (direction === "up" && clueExists("column", cellColumn(width, target.id))) {
      void focusTarget({ kind: "clue", axis: "column", index: cellColumn(width, target.id) });
    } else if (direction === "left" || direction === "up") {
      const entry = direction === "left" ? nearestEntry("row", cellRow(width, target.id)) : nearestEntry("column", cellColumn(width, target.id));
      if (entry !== null) void focusTarget(entry);
    }
    return;
  }
  const edge = makeEdge(width, target.a, target.b);
  const across = edge.vertical ? (["left", "right"] as const) : (["up", "down"] as const);
  if (direction === across[0]) return void focusTarget({ kind: "cell", id: edge.a });
  if (direction === across[1]) return void focusTarget({ kind: "cell", id: edge.b });
  const a = neighbor(width, height, edge.a, direction);
  const b = neighbor(width, height, edge.b, direction);
  if (a !== null && b !== null && edgeExists(a, b)) void focusTarget({ kind: "edge", a, b });
}

const ARROWS: Record<string, Direction> = { ArrowUp: "up", ArrowDown: "down", ArrowLeft: "left", ArrowRight: "right" };

function onKeydown(event: KeyboardEvent): void {
  if (!interactive.value) return;
  if (event.key === "Escape" && gesture !== null) {
    event.preventDefault();
    cancelGesture();
    return;
  }
  const direction = ARROWS[event.key];
  if (direction !== undefined) {
    event.preventDefault();
    move(direction, event.shiftKey);
    return;
  }
  if (event.ctrlKey || event.metaKey || event.altKey) return;
  const key = event.key.toLowerCase();
  const target = current.value;
  if (target.kind === "clue") {
    if (key !== " " && key !== "enter") return;
    event.preventDefault();
    emit("editRun", target.axis, target.index);
    return;
  }
  if (target.kind === "entry") {
    if (key !== " " && key !== "enter") return;
    event.preventDefault();
    pickEntry(target);
    return;
  }
  if (target.kind === "cell") {
    if (key === "i") {
      // Inspecting reads the clue and never changes a mark, so it works with any tool.
      event.preventDefault();
      emit("inspect", target.id);
      return;
    }
    if (tilePlay.value) {
      activateTileKey(event, target.id, key);
      return;
    }
    const action: CellAction | null =
      key === " " || key === "enter"
        ? "primary"
        : key === "b"
          ? "blue"
          : key === "y"
            ? "yellow"
            : key === "delete" || key === "backspace"
              ? "clear"
              : key === "x" && props.mode === "design"
                ? "hole"
                : key === "a" && props.mode === "design"
                  ? "area"
                  : key === "s" && props.mode === "design"
                    ? "shape"
                    : key === "c" && props.mode === "design"
                      ? "count"
                      : key === "p" && props.mode === "design"
                        ? "chain"
                        : null;
    if (action === null) return;
    event.preventDefault();
    if (runPlay.value) activateRunKey(target.id, action);
    else if (regionsOn.value && action === "primary") activateCell(target.id);
    else if (regionsOn.value && action === "clear") commitStroke({ kind: "paint", cells: [target.id], value: null });
    else emit("cell", target.id, action);
  } else {
    const action = (props.mode === "design" ? DESIGN_SIDE_KEYS : SIDE_KEYS)[key] ?? null;
    if (action === null) return;
    event.preventDefault();
    const edge = makeEdge(props.puzzle.width, target.a, target.b);
    if (regionsOn.value) activateEdge(edge, action);
    else emit("edge", edge, action);
  }
}

function onFocus(target: Target, event: FocusEvent): void {
  current.value = target;
  hasFocus.value = true;
  const element = event.target as Element | null;
  focusVisible.value = element?.matches(":focus-visible") ?? false;
  // Keyboard focus may leave the visible part of a zoomed canvas. A tap or click is already in view.
  if (canvasOn.value && focusVisible.value) canvas.value?.reveal(focusRing.value);
}

function onBlur(): void {
  focusVisible.value = false;
  hasFocus.value = false;
}

function clickCell(id: number, event: MouseEvent): void {
  current.value = { kind: "cell", id };
  if (tilePlay.value) {
    if (!clickRepeatsPointer(event)) activateTileCell(id, props.tileTool);
  } else if (runPlay.value) {
    if (!clickRepeatsPointer(event)) activateRunCell(id, props.runTool);
  } else if (!regionsOn.value) emit("cell", id, "primary");
  else if (!clickRepeatsPointer(event)) activateCell(id);
}

function clickClue(line: LineRef): void {
  current.value = { kind: "clue", axis: line.axis, index: line.index };
  emit("editRun", line.axis, line.index);
}

/** Picks the tile of one run beside the board, which marks no cell. */
function pickEntry(ref: EntryRef): void {
  current.value = { kind: "entry", axis: ref.axis, index: ref.index, entry: ref.entry };
  const tile = lineTileRuns(ref.axis, ref.index)[ref.entry]?.[1];
  if (tile !== undefined) emit("pickTile", tile);
}

// ----- Tile edits: one stroke per drag, tap, or key -----

function tileMarkOf(id: number): string | null {
  return props.attempt?.tiles?.get(id) ?? null;
}

/**
 * Reports a tile stroke narrowed to the cells it changes. A stroke on a single cell is reported even
 * when it changes nothing, such as on a fixed tile, so the parent can say why; a longer one that
 * changes nothing is dropped. Returns whether a stroke was reported.
 */
function commitTileStroke(stroke: TileStroke): boolean {
  const tileRuns = tiles.value;
  if (props.attempt === undefined || tileRuns === null) return false;
  const effective = effectiveTileStroke(props.puzzle, tileRuns, props.attempt.tiles, stroke);
  if (effective === null && stroke.cells.length !== 1) return false;
  emit("tileStroke", effective ?? stroke);
  return true;
}

/** A tap, click, Space, or Enter with a value; on a cell that already holds it, the value is erased. */
function activateTileCell(id: number, tool: string | null | undefined): void {
  if (tool === undefined) return;
  const { value } = tileStrokeFrom(tool, tileMarkOf(id), fixedTiles.value.has(id));
  commitTileStroke({ cells: [id], value });
}

/**
 * Space or Enter writes the tool and Delete or Backspace erases. Other keys, such as those that
 * choose a tool, are left to the parent.
 */
function activateTileKey(event: KeyboardEvent, id: number, key: string): void {
  if (key === " " || key === "enter") activateTileCell(id, props.tileTool);
  else if (key === "delete" || key === "backspace") commitTileStroke({ cells: [id], value: null });
  else return;
  event.preventDefault();
}

// ----- Run edits: one stroke per drag, tap, or key -----

/**
 * The tool a stroke uses from a cell, and the value it erases instead: a tool that would write what
 * the cell already holds clears it, and a drag from there clears only that value.
 */
function runToolFrom(tool: RunTool, id: number): { tool: RunTool; only: Color | null } {
  const runsNow = runs.value;
  const color = props.attempt?.colors.get(id) ?? null;
  if (runsNow === null || tool === "erase" || givenColors.value.has(id) || color === null) return { tool, only: null };
  return color === toolColor(runsNow, tool) ? { tool: "erase", only: color } : { tool, only: null };
}

/**
 * Reports a run stroke narrowed to the cells it changes. A stroke on a single cell is reported even
 * when it changes nothing, such as on a fixed color, so the parent can say why; a longer one that
 * changes nothing is dropped. Returns whether a stroke was reported.
 */
function commitRunStroke(stroke: RunStroke): boolean {
  if (props.attempt === undefined) return false;
  const effective = effectiveRunStroke(props.puzzle, props.attempt, stroke);
  if (effective === null && stroke.cells.length !== 1) return false;
  emit("runStroke", effective ?? stroke);
  return true;
}

/** A tap, click, Space, or Enter with a tool, or B or Y for the tool that writes that color. */
function activateRunCell(id: number, tool: RunTool): void {
  commitRunStroke({ cells: [id], tool: runToolFrom(tool, id).tool });
}

function activateRunKey(id: number, action: CellAction): void {
  const runsNow = runs.value;
  if (runsNow === null || action === "hole" || action === "area" || action === "shape" || action === "count" || action === "chain") return;
  if (action === "clear") commitRunStroke({ cells: [id], tool: "erase" });
  else activateRunCell(id, action === "primary" ? props.runTool : toolForColor(runsNow, action));
}

function clickEdge(edge: EdgeRef, event: MouseEvent): void {
  current.value = { kind: "edge", a: edge.a, b: edge.b };
  if (!regionsOn.value) emit("edge", edge, "primary");
  else if (!clickRepeatsPointer(event)) activateEdge(edge, "primary");
}

// ----- Region edits: one stroke per drag, tap, or key -----

/** How far a pointer moves before a press counts as a drag rather than a tap, in CSS pixels. */
const TAP_SLOP = 6;
/** How long after a pointer is released its click is taken as part of the gesture. */
const CLICK_GUARD_MS = 800;

const strokeShape = computed(() => strokeBoard(props.puzzle));

interface GestureStart {
  pointerId: number;
  /** The element holding the pointer capture, so the gesture continues outside the board. */
  capture: Element | null;
  startX: number;
  startY: number;
  moved: boolean;
  /** Whether `strokeStart` was sent, which happens once the gesture first changes a mark. */
  started: boolean;
  startCell: number | null;
  startSide: EdgeRef | null;
}
type RegionGesture = GestureStart &
  (
    | { kind: "paint"; trace: CellTrace; value: Paint | null }
    | {
        kind: "border";
        trace: SideTrace;
        tool: "border" | "erase-border";
        /** Whether the gesture draws or erases, decided by the first side it may change. */
        value: boolean | null;
      }
  );
type RunGesture = GestureStart & {
  kind: "run";
  trace: CellTrace;
  tool: RunTool;
  /** The only value an erasing drag clears, when it began on a cell that already held it. */
  only: Color | null;
};
type TileGesture = GestureStart & {
  kind: "tile";
  trace: CellTrace;
  value: string | null;
  /** The only value an erasing drag clears, when it began on a cell that already held it. */
  only: string | null;
};
type Gesture = RegionGesture | RunGesture | TileGesture;

let gesture: Gesture | null = null;
let clickGuardUntil = 0;

/**
 * A right-button drag applies background, so the context menu that follows it stays closed. Some
 * systems open it on release and aim it at the page rather than the board, so a listener on the
 * window catches the next one and goes away soon after the drag.
 */
let menuBlocker: ((event: Event) => void) | null = null;

function releaseMenuBlock(): void {
  if (menuBlocker !== null) window.removeEventListener("contextmenu", menuBlocker, true);
  menuBlocker = null;
}

function blockNextMenu(): void {
  releaseMenuBlock();
  const blocker = (event: Event): void => {
    event.preventDefault();
    releaseMenuBlock();
  };
  menuBlocker = blocker;
  window.addEventListener("contextmenu", blocker, true);
}

/** Lets the blocker lapse once the menu that a release may open has had time to arrive. */
function expireMenuBlock(): void {
  const blocker = menuBlocker;
  if (blocker === null) return;
  window.setTimeout(() => {
    if (menuBlocker === blocker) releaseMenuBlock();
  }, CLICK_GUARD_MS);
}

onBeforeUnmount(releaseMenuBlock);

/**
 * A pointer press also produces a click once released. The pointer handlers already acted on it, so
 * only a click with no pointer gesture before it, such as one from assistive technology, acts.
 */
function clickRepeatsPointer(event: MouseEvent): boolean {
  return event.detail > 0 && performance.now() < clickGuardUntil;
}

/**
 * Reports a stroke narrowed to the marks it changes. A stroke on a single cell or side is reported
 * even when it changes nothing, so the parent can say why; a longer one that changes nothing is
 * dropped. Returns whether a stroke was reported.
 */
function commitStroke(stroke: RegionStroke): boolean {
  if (props.attempt === undefined) return false;
  const effective = effectiveStroke(props.puzzle, props.attempt, stroke);
  const targets = stroke.kind === "paint" ? stroke.cells.length : stroke.edges.length;
  if (effective === null && targets !== 1) return false;
  emit("stroke", effective ?? stroke);
  return true;
}

/** A tap, Space, or Enter on a cell: paint tools apply to it; border tools explain where to tap. */
function activateCell(id: number): void {
  const tool = props.regionTool;
  if (isPaintTool(tool)) commitStroke({ kind: "paint", cells: [id], value: paintValue(tool) });
  else emit("cell", id, "primary");
}

/** A tap or key on a side, which only ever holds a border. Fixed sides go to the parent to explain. */
function activateEdge(edge: EdgeRef, action: EdgeAction): void {
  if (givenEdges.value.has(edge.key) || action === "same" || action === "different") {
    emit("edge", edge, action);
    return;
  }
  const drawn = props.attempt?.borders.has(edge.key) ?? false;
  const value = action === "border" ? true : action === "primary" ? props.regionTool !== "erase-border" && !drawn : false;
  commitStroke({ kind: "border", edges: [edge.key], value });
}

/** The pointer position in cell widths from the grid's top-left corner. */
function gridPoint(event: PointerEvent): GridPoint | null {
  const matrix = root.value?.getScreenCTM();
  if (matrix === null || matrix === undefined) return null;
  const point = new DOMPoint(event.clientX, event.clientY).matrixTransform(matrix.inverse());
  return { x: (point.x - originX.value) / SIZE, y: (point.y - originY.value) / SIZE };
}

/** The cell under a grid point, holes included, or `null` outside the grid. */
function cellUnder(point: GridPoint): number | null {
  const { width, height } = props.puzzle;
  const column = Math.floor(point.x);
  const row = Math.floor(point.y);
  if (!Number.isFinite(column) || !Number.isFinite(row)) return null;
  return column >= 0 && row >= 0 && column < width && row < height ? row * width + column : null;
}

/** The clue whose margin holds a grid point, or `null` over the grid or elsewhere. */
function clueUnder(point: GridPoint): LineRef | null {
  const { width, height } = props.puzzle;
  if (point.x < 0 && point.y >= 0 && point.y < height) return { axis: "row", index: Math.floor(point.y) };
  if (point.y < 0 && point.x >= 0 && point.x < width) return { axis: "column", index: Math.floor(point.x) };
  return null;
}

function gestureStroke(active: RegionGesture): RegionStroke | null {
  if (active.kind === "paint") return { kind: "paint", cells: [...active.trace.cells], value: active.value };
  if (active.value === null && props.attempt !== undefined) {
    active.value = borderIntent(active.tool, active.trace.sides, props.puzzle, props.attempt);
  }
  if (active.value === null) return null;
  return { kind: "border", edges: editableSides(active.trace.sides, props.puzzle), value: active.value };
}

function showPreview(active: RegionGesture): void {
  const stroke = gestureStroke(active);
  preview.value = stroke;
  if (active.started || stroke === null || props.attempt === undefined) return;
  if (effectiveStroke(props.puzzle, props.attempt, stroke) === null) return;
  active.started = true;
  emit("strokeStart");
}

/** The cells a run gesture covered; an erasing drag keeps only those holding the value it clears. */
function runGestureStroke(active: RunGesture): RunStroke {
  const colors = props.attempt?.colors;
  const cells = active.trace.cells.filter((id) => active.only === null || colors?.get(id) === active.only);
  return { cells, tool: active.tool };
}

function showRunPreview(active: RunGesture): void {
  const stroke = runGestureStroke(active);
  runPreview.value = stroke;
  if (active.started || props.attempt === undefined) return;
  if (effectiveRunStroke(props.puzzle, props.attempt, stroke) === null) return;
  active.started = true;
  emit("strokeStart");
}

/** The cells a tile gesture covered; an erasing drag keeps only those holding the value it clears. */
function tileGestureStroke(active: TileGesture): TileStroke {
  const cells = active.trace.cells.filter((id) => active.only === null || tileMarkOf(id) === active.only);
  return { cells, value: active.value };
}

function showTilePreview(active: TileGesture): void {
  const stroke = tileGestureStroke(active);
  tilePreview.value = stroke;
  const tileRuns = tiles.value;
  if (active.started || props.attempt === undefined || tileRuns === null) return;
  if (effectiveTileStroke(props.puzzle, tileRuns, props.attempt.tiles, stroke) === null) return;
  active.started = true;
  emit("strokeStart");
}

function endGesture(active: Gesture): void {
  gesture = null;
  preview.value = null;
  runPreview.value = null;
  tilePreview.value = null;
  gestureCell.value = null;
  if (active.kind === "run" || active.kind === "tile") expireMenuBlock();
  if (active.started) emit("strokeEnd");
  try {
    if (active.capture?.hasPointerCapture(active.pointerId)) active.capture.releasePointerCapture(active.pointerId);
  } catch {
    // The pointer is already gone, which releases the capture anyway.
  }
}

/** Drops the gesture in progress and shows the board as it was before it began. */
function cancelGesture(): void {
  if (gesture !== null) endGesture(gesture);
}

/**
 * Starts a run stroke on the cell under a press. Presses on a side's own target in a puzzle with
 * borders stay with the side, and presses outside the active cells start nothing. The right mouse
 * button applies background, as in other picture puzzles.
 */
function startRunGesture(event: PointerEvent): void {
  const mouse = event.pointerType === "mouse";
  if (!event.isPrimary || (mouse && event.button !== 0 && event.button !== 2)) return;
  if (event.target instanceof Element && event.target.classList.contains("board__hit--edge")) return;
  const point = gridPoint(event);
  if (point === null) return;
  const shape = strokeShape.value;
  const startCell = shape.cellAt(point);
  if (startCell === null) return;
  const secondary = mouse && event.button === 2;
  if (secondary) blockNextMenu();
  const capture = event.target instanceof Element ? event.target : null;
  // A finger's touch start is cancelled to keep the page still, which also skips the focus a tap
  // would give, so the cell takes it here and its row and column stay marked after the tap.
  if (!mouse && capture instanceof SVGElement) capture.focus({ preventScroll: true });
  const { tool, only } = runToolFrom(secondary ? "background" : props.runTool, startCell);
  const active: RunGesture = {
    pointerId: event.pointerId,
    capture,
    startX: event.clientX,
    startY: event.clientY,
    moved: false,
    started: false,
    startCell,
    startSide: null,
    kind: "run",
    trace: new CellTrace(shape, point),
    tool,
    only,
  };
  gesture = active;
  current.value = { kind: "cell", id: startCell };
  gestureCell.value = startCell;
  try {
    capture?.setPointerCapture(event.pointerId);
  } catch {
    // Without capture the gesture still follows the pointer while it stays over the board.
  }
  showRunPreview(active);
}

function finishRunGesture(active: RunGesture, event: PointerEvent): void {
  onPointerMove(event);
  const stroke = runGestureStroke(active);
  endGesture(active);
  commitRunStroke(stroke);
}

/**
 * Starts a tile stroke on the cell under a press, as a run stroke does. The right mouse button
 * applies background. Without a tile tool a left press only moves focus.
 */
function startTileGesture(event: PointerEvent): void {
  const mouse = event.pointerType === "mouse";
  if (!event.isPrimary || (mouse && event.button !== 0 && event.button !== 2)) return;
  if (event.target instanceof Element && event.target.classList.contains("board__hit--edge")) return;
  const point = gridPoint(event);
  if (point === null) return;
  const shape = strokeShape.value;
  const startCell = shape.cellAt(point);
  if (startCell === null) return;
  const secondary = mouse && event.button === 2;
  if (secondary) blockNextMenu();
  const capture = event.target instanceof Element ? event.target : null;
  // As for runs, a cancelled touch start skips the focus a tap would give, so the cell takes it here.
  if (!mouse && capture instanceof SVGElement) capture.focus({ preventScroll: true });
  current.value = { kind: "cell", id: startCell };
  const tool = secondary ? BACKGROUND : props.tileTool;
  if (tool === undefined) return;
  const { value, only } = tileStrokeFrom(tool, tileMarkOf(startCell), fixedTiles.value.has(startCell));
  const active: TileGesture = {
    pointerId: event.pointerId,
    capture,
    startX: event.clientX,
    startY: event.clientY,
    moved: false,
    started: false,
    startCell,
    startSide: null,
    kind: "tile",
    trace: new CellTrace(shape, point),
    value,
    only,
  };
  gesture = active;
  gestureCell.value = startCell;
  try {
    capture?.setPointerCapture(event.pointerId);
  } catch {
    // Without capture the gesture still follows the pointer while it stays over the board.
  }
  showTilePreview(active);
}

function finishTileGesture(active: TileGesture, event: PointerEvent): void {
  onPointerMove(event);
  const stroke = tileGestureStroke(active);
  endGesture(active);
  commitTileStroke(stroke);
}

/**
 * Keeps the page from scrolling or zooming while a finger draws on the cells of a board with run
 * clues. Browsers do not apply `touch-action` to the parts of an SVG, so the touch that starts on a
 * cell is cancelled instead; one that starts on the clues or a side still scrolls the page.
 */
function onTouchStart(event: TouchEvent): void {
  if (!(runPlay.value || tilePlay.value) || !event.cancelable) return;
  if (event.target instanceof Element && event.target.classList.contains("board__hit--cell")) event.preventDefault();
}

function onPointerDown(event: PointerEvent): void {
  if (gesture !== null && (regionsOn.value || runPlay.value || tilePlay.value)) {
    // A second finger means a pinch or a mistake, not a drawing.
    if (event.pointerId !== gesture.pointerId) cancelGesture();
    return;
  }
  if (tilePlay.value && props.attempt !== undefined) {
    startTileGesture(event);
    return;
  }
  if (runPlay.value && props.attempt !== undefined) {
    startRunGesture(event);
    return;
  }
  if (!regionsOn.value || props.attempt === undefined) return;
  if (!event.isPrimary || (event.pointerType === "mouse" && event.button !== 0)) return;
  const point = gridPoint(event);
  if (point === null) return;
  const shape = strokeShape.value;
  const tool = props.regionTool;
  const capture = event.target instanceof Element ? event.target : null;
  const start = {
    pointerId: event.pointerId,
    capture,
    startX: event.clientX,
    startY: event.clientY,
    moved: false,
    started: false,
  };
  if (isPaintTool(tool)) {
    const startCell = shape.cellAt(point);
    const trace = new CellTrace(shape, point);
    gesture = { ...start, startCell, startSide: null, kind: "paint", trace, value: paintValue(tool) };
    if (startCell !== null) current.value = { kind: "cell", id: startCell };
  } else {
    const startSide = shape.sideAt(point, edgeReach.value / SIZE);
    const startCell = startSide === null ? shape.cellAt(point) : null;
    const trace = new SideTrace(shape, point, startSide);
    gesture = { ...start, startCell, startSide, kind: "border", tool, trace, value: null };
    if (startSide !== null) current.value = { kind: "edge", a: startSide.a, b: startSide.b };
    else if (startCell !== null) current.value = { kind: "cell", id: startCell };
  }
  try {
    capture?.setPointerCapture(event.pointerId);
  } catch {
    // Without capture the gesture still follows the pointer while it stays over the board.
  }
  showPreview(gesture);
}

/** Follows a mouse or pen over a board with run clues, so the lines under it stand out. */
function trackHover(event: PointerEvent): void {
  if (!linesOn.value || !interactive.value || event.pointerType === "touch" || gesture !== null) return;
  const point = gridPoint(event);
  const cell = point === null ? null : cellUnder(point);
  hoverCell.value = cell;
  hoverLine.value = point === null || cell !== null ? null : clueUnder(point);
}

function onPointerLeave(event: PointerEvent): void {
  if (event.pointerType === "touch") return;
  hoverCell.value = null;
  hoverLine.value = null;
}

function onPointerMove(event: PointerEvent): void {
  const active = gesture;
  if (active === null) {
    trackHover(event);
    return;
  }
  if (event.pointerId !== active.pointerId) return;
  if (!active.moved) {
    // Small jitter during a tap must not reach a neighboring cell or side.
    if (Math.hypot(event.clientX - active.startX, event.clientY - active.startY) <= TAP_SLOP) return;
    active.moved = true;
  }
  const point = gridPoint(event);
  if (point === null) return;
  if (active.kind === "run" || active.kind === "tile") {
    const under = strokeShape.value.cellAt(point);
    if (under !== null) gestureCell.value = under;
    if (!active.trace.moveTo(point)) return;
    if (active.kind === "run") showRunPreview(active);
    else showTilePreview(active);
    return;
  }
  if (active.trace.moveTo(point)) showPreview(active);
}

function onPointerUp(event: PointerEvent): void {
  // Even when Escape or lost capture already discarded the stroke, releasing on the
  // starting cell can still generate a click. Keyboard and assistive clicks have detail 0.
  if (runPlay.value || tilePlay.value || regionsOn.value) clickGuardUntil = performance.now() + CLICK_GUARD_MS;
  if (gesture?.kind === "run") {
    if (event.pointerId === gesture.pointerId) finishRunGesture(gesture, event);
    return;
  }
  if (gesture?.kind === "tile") {
    if (event.pointerId === gesture.pointerId) finishTileGesture(gesture, event);
    return;
  }
  if (!regionsOn.value) return;
  const active = gesture;
  if (active === null || event.pointerId !== active.pointerId) return;
  onPointerMove(event);
  const stroke = gestureStroke(active);
  endGesture(active);
  if (stroke !== null && commitStroke(stroke)) return;
  if (active.moved || active.kind !== "border") return;
  // A tap that changed nothing: let the parent explain a fixed side or a tap inside a cell.
  if (active.startSide !== null && givenEdges.value.has(active.startSide.key)) emit("edge", active.startSide, "primary");
  else if (active.startSide === null && active.startCell !== null) emit("cell", active.startCell, "primary");
}

function onPointerCancel(event: PointerEvent): void {
  if (gesture !== null && event.pointerId === gesture.pointerId) cancelGesture();
}

function onContextMenu(event: Event): void {
  // A long press must not open a menu in the middle of a stroke.
  if (gesture !== null) event.preventDefault();
}

watch(
  () => [props.puzzle, props.mode, regionsOn.value, runPlay.value, tilePlay.value] as const,
  () => cancelGesture(),
);

watch(linesOn, (on) => {
  if (on) return;
  hoverCell.value = null;
  hoverLine.value = null;
});

const focusRing = computed(() => {
  const target = current.value;
  if (target.kind === "entry") {
    const key = entryKey(target);
    const pick = clueViews.value.flatMap((view) => view.numbers).find((number) => number.pick?.domKey === key)?.pick;
    if (pick === undefined || pick === null) return { x: 0, y: 0, width: 0, height: 0 };
    return { x: pick.x + 2, y: pick.y + 2, width: pick.width - 4, height: pick.height - 4 };
  }
  if (target.kind === "clue") {
    const tray = clueViews.value.find((view) => view.axis === target.axis && view.index === target.index)?.tray;
    if (tray === undefined) return { x: 0, y: 0, width: 0, height: 0 };
    return { x: tray.x - 4, y: tray.y - 4, width: tray.width + 8, height: tray.height + 8 };
  }
  if (target.kind === "cell") {
    const x = cellX(target.id);
    const y = cellY(target.id);
    return { x: x + 6, y: y + 6, width: SIZE - 12, height: SIZE - 12 };
  }
  const edge = makeEdge(props.puzzle.width, target.a, target.b);
  const x = cellX(edge.b);
  const y = cellY(edge.b);
  return edge.vertical
    ? { x: x - 15, y: y + 8, width: 30, height: SIZE - 16 }
    : { x: x + 8, y: y - 15, width: SIZE - 16, height: 30 };
});

/** The background mark: a light cross that reads as "not ink" without competing with the ink. */
function crossPath(cell: CellView): string {
  const { x: cx, y: cy, scale } = cell.slot;
  const r = 13 * Math.max(scale, 0.6);
  return `M${cx - r} ${cy - r}l${2 * r} ${2 * r}m0 ${-2 * r}l${-2 * r} ${2 * r}`;
}

/** The board's footprint in cells, clue margins included, which the shell sizes the board and itself by. */
const footprint = computed(() => ({ "--board-w": viewWidth.value / SIZE, "--board-h": viewHeight.value / SIZE }));

const boardStyle = computed(() => {
  const style: Record<string, string | number> = { ...footprint.value };
  if (regionsOn.value && isPaint(props.regionTool)) style["--tool-paint"] = `var(--paint-${props.regionTool})`;
  if (runScroll.value) style.minInlineSize = `${Math.ceil(viewWidth.value * MIN_RUN_SCALE)}px`;
  return style;
});

/** A large board goes on its canvas; wide clue margins on a smaller one stay inside a scroller. */
const BoardSurround: FunctionalComponent<{ canvas: boolean; scroll: boolean }> = (surround, { slots }) => {
  if (surround.canvas) {
    return h(
      BoardCanvas,
      {
        ref: canvas,
        view: { width: viewWidth.value, height: viewHeight.value },
        grid: { x: originX.value, y: originY.value, width: props.puzzle.width * SIZE, height: props.puzzle.height * SIZE },
        drawing: `${uid}-drawing`,
        onJump: jumpToCell,
        lines: linesOn.value ? clueViews.value.filter((clue) => clue.highlighted).map((clue) => clue.label) : null,
        unit: SIZE,
        resetKey: `${props.puzzle.width}x${props.puzzle.height}`,
      },
      { default: slots.default },
    );
  }
  return surround.scroll ? h("div", { class: "board-runs-scroll" }, slots.default?.()) : slots.default?.();
};
BoardSurround.props = { canvas: { type: Boolean, required: true }, scroll: { type: Boolean, required: true } };

// A cell has two badge slots. A shape always occupies the left one. When all three kinds
// meet, inspecting a condition temporarily gives it the count's place on the right.
const countBadgeStarts = computed(() => {
  const selected = props.chainHighlight === null ? undefined : chains.value[props.chainHighlight];
  const cell = selected?.cells[0];
  if (cell === undefined || !shapeClues.value.has(cell) || !starts.value.has(cell)) return starts.value;
  const visible = new Map(starts.value);
  visible.delete(cell);
  return visible;
});
const leftSlots = computed(() => new Set([...shapeClues.value.keys(), ...chainStarts.value]));

const countProps = computed(() => ({
  puzzle: props.puzzle,
  counts: counts.value,
  labels: countMargins.value.labels,
  starts: countBadgeStarts.value,
  leftSlots: leftSlots.value,
  badgeY: BADGE_TOP + BADGE_HEIGHT / 2,
  ink: runs.value?.ink ?? null,
  originX: originX.value,
  originY: originY.value,
  size: SIZE,
  rightStart: gridRight.value + margin.value,
  bottomStart: gridBottom.value + margin.value,
  leftEnd: countBand.value.left,
  topEnd: countBand.value.top,
  highlight: props.countHighlight,
  interactive: interactive.value,
}));

/** What both path condition layers need, including the colors a player sees for local feedback. */
const chainProps = computed(() => {
  const occupied = new Map<string, number>();
  for (const view of edges.value) {
    const marks = Number(view.relation !== null) + Number(view.difference !== null) + Number(view.given);
    // Keep comparison diamonds and links with a backing clear, even on a run board.
    const full = view.differs || (runsOn.value && view.given && view.state === "open");
    occupied.set(view.edge.key, full ? 2 : marks);
  }
  const attempt = runPlay.value ? shownAttempt.value : props.attempt;
  const colorOf =
    props.mode === "play" && attempt !== undefined
      ? (cell: number) => givenColors.value.get(cell) ?? attempt.colors.get(cell) ?? null
      : null;
  return {
    puzzle: props.puzzle,
    chains: chains.value,
    counts: counts.value,
    occupied,
    originX: originX.value,
    originY: originY.value,
    size: SIZE,
    highlight: props.chainHighlight,
    colorOf,
    badgeY: BADGE_TOP + BADGE_HEIGHT / 2,
    shapes: shapeClues.value,
    countStarts: countBadgeStarts.value,
  };
});

defineExpose({
  focus: () => focusTarget(targetValid(current.value) ? current.value : firstTarget()),
  footprint,
});
</script>

<template>
  <BoardSurround :canvas="canvasOn" :scroll="runScroll">
  <svg
    ref="root"
    class="board"
    :class="[
      `board--${mode}`,
      regionsOn && ['board--regions', paintTool ? 'board--tool-paint' : 'board--tool-border'],
      linesOn && 'board--runs',
      tilesOn && 'board--tiles',
      (runPlay || tilePlay) && 'board--runs-play',
    ]"
    :style="boardStyle"
    :viewBox="`0 0 ${viewWidth} ${viewHeight}`"
    :role="interactive ? 'group' : 'img'"
    :aria-label="label"
    :aria-describedby="describedBy"
    @keydown="onKeydown"
    @pointerdown="onPointerDown"
    @pointermove="onPointerMove"
    @pointerup="onPointerUp"
    @pointercancel="onPointerCancel"
    @pointerleave="onPointerLeave"
    @touchstart="onTouchStart"
    @lostpointercapture="onPointerCancel"
    @contextmenu="onContextMenu"
  >
    <defs>
      <pattern :id="hatchId" width="14" height="14" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
        <rect width="14" height="14" class="board__hole-fill" />
        <line x1="0" y1="0" x2="0" y2="14" class="board__hole-hatch" />
      </pattern>
      <clipPath v-if="regionsOn" :id="cellsClipId">
        <path :d="activeArea" />
      </clipPath>
    </defs>

    <g v-if="coordinates" class="board__coords" aria-hidden="true">
      <text v-for="column in columns" :key="`col-${column.name}`" :x="column.x" :y="column.y" text-anchor="middle">
        {{ column.name }}
      </text>
      <text v-for="row in rows" :key="`row-${row.name}`" :x="row.x" :y="row.y" dominant-baseline="central" text-anchor="middle">
        {{ row.name }}
      </text>
    </g>

    <!-- Run clues: numbers in reading order, ending next to the grid, with each line's state. -->
    <g v-if="linesOn" class="board__runs" aria-hidden="true">
      <g
        v-for="clue in clueViews"
        :key="`tray-${clue.key}`"
        class="board__run-clue"
        :class="[`board__run-clue--${clue.shown}`, `board__run-clue--${clue.axis}`, { 'is-highlighted': clue.highlighted }]"
      >
        <rect class="board__run-tray" :x="clue.tray.x" :y="clue.tray.y" :width="clue.tray.width" :height="clue.tray.height" rx="14" />
        <template v-for="number in clue.numbers" :key="number.key">
          <g v-if="number.tile" class="board__tile-clue" :data-tile="number.tile.value">
            <path
              v-for="(piece, index) in number.tile.pieces"
              :key="index"
              class="board__tile-clue-piece"
              :d="piece.d"
              :style="{ fill: piece.color }"
            />
            <path v-if="number.tile.divider" class="board__tile-divider board__tile-mark" :d="number.tile.divider" :style="{ stroke: number.tile.mark }" />
            <path class="board__tile-clue-rim" :d="outlineOf(number)" />
            <text
              v-if="number.letter"
              class="board__tile-clue-letter board__tile-mark"
              :x="number.letter.x"
              :y="number.letter.y + 1"
              :style="{ fill: number.tile.mark, stroke: number.tile.markEdge }"
            >{{ number.tile.value }}</text>
          </g>
          <text
            class="board__run-number"
            :x="number.x"
            :y="number.y"
            :textLength="number.text.length > 1 ? number.text.length * DIGIT_WIDTH : undefined"
            lengthAdjust="spacingAndGlyphs"
          >{{ number.text }}</text>
        </template>
        <template v-if="runStatusShown">
          <path v-if="clue.shown === 'satisfied'" class="board__run-tick" :d="tickPath(clue.mark)" />
          <g v-else-if="clue.shown === 'impossible'" class="board__run-alert">
            <circle :cx="clue.mark.x" :cy="clue.mark.y" r="14" />
            <path :d="exclamationPath(clue.mark)" />
            <circle class="board__run-alert-dot" :cx="clue.mark.x" :cy="clue.mark.y + 7.5" r="2.6" />
          </g>
        </template>
      </g>
    </g>

    <BoardCounts
      v-if="countMargins.labels.length > 0"
      layer="margins"
      v-bind="countProps"
      @choose="emit('countLabel', $event)"
    />

    <g :id="`${uid}-drawing`" :class="{ 'legend--runs': linesOn }" aria-hidden="true">
      <template v-for="cell in cells" :key="`fill-${cell.key}`">
        <rect
          v-if="cell.hole"
          class="board__hole"
          :x="cell.x + 3"
          :y="cell.y + 3"
          :width="SIZE - 6"
          :height="SIZE - 6"
          rx="8"
          :fill="`url(#${hatchId})`"
        />
        <template v-else>
          <rect class="board__cell" :class="cell.fill" :x="cell.x" :y="cell.y" :width="SIZE" :height="SIZE" />
          <template v-if="cell.tileShape">
            <path
              v-for="(piece, index) in cell.tileShape.pieces"
              :key="index"
              class="board__tile-piece"
              :d="piece.d"
              :style="{ fill: piece.color }"
            />
          </template>
        </template>
      </template>
      <path
        v-for="area in paintAreas"
        :key="`paint-${area.paint}`"
        class="board__paint"
        :class="`board__paint--${area.paint}`"
        :d="area.d"
      />

      <template v-for="view in edges" :key="`line-${view.key}`">
        <line
          v-if="view.implied"
          class="board__seam"
          :x1="view.x1"
          :y1="view.y1"
          :x2="view.x2"
          :y2="view.y2"
        />
        <line
          v-else-if="view.state !== 'border' && !view.joined"
          class="board__grid"
          :class="{ 'board__grid--free': mode === 'design' && view.state === null, 'board__grid--open': view.state === 'open' }"
          :x1="view.x1"
          :y1="view.y1"
          :x2="view.x2"
          :y2="view.y2"
        />
      </template>

      <!-- The row and column that meet at the active cell, under the marks so they stay readable. -->
      <rect
        v-for="band in highlightBands"
        :key="`band-${band.key}`"
        class="board__run-band"
        :x="band.x"
        :y="band.y"
        :width="band.width"
        :height="band.height"
      />

      <path v-if="!regionsOn" class="board__outline" :d="outline" />

      <!-- Region borders stay inside the cells, so their rounded ends never cover the rim or a hole. -->
      <g :clip-path="regionsOn ? `url(#${cellsClipId})` : undefined">
        <!-- A light casing keeps the black region borders visible against dark paper and every paint. -->
        <template v-if="regionsOn">
          <line
            v-for="view in borderViews"
            :key="`casing-${view.key}`"
            class="board__border-casing"
            :x1="view.x1"
            :y1="view.y1"
            :x2="view.x2"
            :y2="view.y2"
          />
        </template>
        <!-- Borders cross black ink and white background alike, so they get a light casing too. -->
        <template v-else-if="linesOn">
          <line
            v-for="view in borderViews"
            :key="`casing-${view.key}`"
            class="board__run-casing"
            :x1="view.edge.vertical ? view.x1 : view.x1 + 2"
            :y1="view.edge.vertical ? view.y1 + 2 : view.y1"
            :x2="view.edge.vertical ? view.x2 : view.x2 - 2"
            :y2="view.edge.vertical ? view.y2 - 2 : view.y2"
          />
        </template>

        <template v-for="view in edges" :key="`state-${view.key}`">
          <g v-if="view.state === 'border'" :class="view.given ? 'board__border--given' : 'board__border--drawn'">
            <!-- Region borders run corner to corner so a traced divider reads as one line. -->
            <line
              class="board__border"
              :x1="view.edge.vertical || regionsOn ? view.x1 : view.x1 + 2"
              :y1="view.edge.vertical && !regionsOn ? view.y1 + 2 : view.y1"
              :x2="view.edge.vertical || regionsOn ? view.x2 : view.x2 - 2"
              :y2="view.edge.vertical && !regionsOn ? view.y2 - 2 : view.y2"
            />
            <template v-if="view.given">
              <circle v-for="(rivet, index) in view.rivets" :key="index" class="board__rivet" :cx="rivet.x" :cy="rivet.y" r="4.5" />
            </template>
          </g>
          <g
            v-else-if="view.state === 'open' && view.given"
            class="board__bridge"
            :transform="linkTransform(view)"
          >
            <rect v-if="linesOn" class="board__run-badge" x="-12" y="-21" width="24" height="42" rx="12" />
            <rect x="-7" y="-16" width="14" height="19" rx="7" />
            <rect x="-7" y="-3" width="14" height="19" rx="7" />
          </g>
        </template>
      </g>

      <!-- Count paths cross cells and sides under every other clue, so they hide none of them. -->
      <BoardCounts v-if="counts.length > 0" layer="paths" v-bind="countProps" />
      <BoardChains v-if="chains.length > 0" layer="paths" v-bind="chainProps" />

      <!-- On a region board the rim goes over the clipped border ends, so lines meet it cleanly. -->
      <path v-if="regionsOn" class="board__outline" :d="outline" />

      <g
        v-for="view in relationViews"
        :key="`relation-${view.key}`"
        class="board__relation"
        :class="`board__relation--${view.relation}`"
      >
        <circle :cx="view.relationAt.x" :cy="view.relationAt.y" :r="view.difference ? 11 : 13" />
        <path :d="relationGlyph(view.relation, view.relationAt.x, view.relationAt.y)" />
      </g>

      <!-- Over borders and paint, so a difference stays readable while players draw or erase. -->
      <g
        v-for="view in differenceViews"
        :key="`difference-${view.key}`"
        class="board__difference"
        data-testid="difference-badge"
        :data-side="view.edge.key"
        :data-difference="view.difference.text"
      >
        <path class="board__difference-badge" :d="view.difference.path" />
        <text class="board__difference-number" :x="view.difference.x" :y="view.difference.y + 1">{{ view.difference.text }}</text>
      </g>

      <template v-for="cell in cells" :key="`glyph-${cell.key}`">
        <text
          v-if="cell.paint"
          class="paint-initial"
          :style="cell.shapeBadge ? { fontSize: cell.areaTag ? '20px' : '26px' } : undefined"
          :x="cell.slot.x"
          :y="cell.slot.y"
        >{{ cell.paint.charAt(0).toUpperCase() }}</text>
        <template v-if="runsOn">
          <g v-if="cell.run" class="board__run-mark" :class="[`board__run-mark--${cell.run}`, cell.given ? 'is-given' : 'is-placed']">
            <path v-if="cell.run === 'background'" class="board__run-cross" :d="crossPath(cell)" />
            <path v-if="cell.given" class="board__pin" :d="pinPath(cell)" />
          </g>
        </template>
        <g
          v-else-if="cell.tileShape"
          class="board__tile-mark"
          :class="cell.given ? 'is-given' : 'is-placed'"
          data-testid="tile-mark"
          :data-cell="cell.id"
          :data-tile="cell.tile"
          :data-kind="cell.tileShape.kind"
        >
          <path v-if="cell.tileShape.divider" class="board__tile-divider" :d="cell.tileShape.divider" :style="{ stroke: cell.tileShape.mark }" />
          <path v-if="cell.tileShape.cross" class="board__tile-cross" :d="crossPath(cell)" :style="{ stroke: cell.tileShape.mark }" />
          <path
            v-if="cell.given"
            class="board__tile-pin"
            :d="pinPath(cell)"
            :style="{ fill: cell.tileShape.mark, stroke: cell.tileShape.markEdge }"
          />
          <template v-if="cell.tile !== BACKGROUND">
            <rect class="board__tile-chip" :x="cell.x + TILE_CHIP.x" :y="cell.y + TILE_CHIP.y" :width="TILE_CHIP.size" :height="TILE_CHIP.size" rx="6" />
            <text class="board__tile-letter" :x="cell.x + TILE_CHIP.x + TILE_CHIP.size / 2" :y="cell.y + TILE_CHIP.y + TILE_CHIP.size / 2 + 1">
              {{ cell.tileShape.kind === "missing" ? "?" : cell.tile }}
            </text>
          </template>
        </g>
        <g v-else-if="!cell.hole && cell.color" :class="[`board__glyph--${cell.color}`, cell.given ? 'is-given' : 'is-placed']">
          <path class="board__glyph" :d="glyphPath(cell.color, cell)" />
          <path v-if="cell.given" class="board__pin" :d="pinPath(cell)" />
        </g>
        <!-- Draw the number above the cell's marks, under the difference outline. -->
        <g
          v-if="cell.areaTag"
          class="board__area"
          :transform="cell.hasBadge
            ? `translate(${cell.x + 40} ${cell.y + 35}) scale(0.7) translate(${-cell.areaTag.cx} ${-cell.areaTag.cy})`
            : undefined"
          data-testid="area-tag"
          :data-cell="cell.id"
          :data-size="cell.areaTag.text"
        >
          <rect class="board__area-tag" :x="cell.areaTag.x" :y="cell.areaTag.y" :width="cell.areaTag.width" :height="AREA_HEIGHT" rx="9" />
          <text class="board__area-number" :x="cell.areaTag.cx" :y="cell.areaTag.cy + 1">{{ cell.areaTag.text }}</text>
        </g>
        <g
          v-if="cell.shapeBadge"
          class="board__shape"
          :class="{ 'is-lit': cell.shapeLit }"
          data-testid="shape-badge"
          :data-cell="cell.id"
          :data-letter="cell.shapeBadge.letter"
        >
          <rect
            class="board__shape-tag"
            :x="cell.shapeBadge.x"
            :y="cell.shapeBadge.y"
            :width="cell.shapeBadge.width"
            :height="BADGE_HEIGHT"
            rx="8"
          />
          <path v-if="cell.shapeBadge.cells" class="board__shape-cells" :d="cell.shapeBadge.cells" />
          <path v-if="cell.shapeBadge.outline" class="board__shape-outline" :d="cell.shapeBadge.outline" />
          <text
            class="board__shape-letter"
            :x="cell.shapeBadge.letterX"
            :y="cell.shapeBadge.y + BADGE_HEIGHT / 2 + 1"
            :style="starts.has(cell.id) && cell.shapeBadge.letter.length > 1 ? { fontSize: '13px' } : undefined"
          >
            {{ cell.shapeBadge.letter }}
          </text>
        </g>
        <rect
          v-if="cell.shapeLit"
          class="board__shape-ring"
          data-testid="shape-ring"
          :data-cell="cell.id"
          :x="cell.x + 4"
          :y="cell.y + 4"
          :width="SIZE - 8"
          :height="SIZE - 8"
          rx="12"
        />
        <rect
          v-if="cell.differs"
          class="board__diff-cell"
          :x="cell.x + 9"
          :y="cell.y + 9"
          :width="SIZE - 18"
          :height="SIZE - 18"
          rx="10"
        />
      </template>

      <BoardCounts v-if="counts.length > 0" layer="badges" v-bind="countProps" />
      <BoardChains v-if="chains.length > 0" layer="marks" v-bind="chainProps" />

      <template v-for="view in edges" :key="`diffmark-${view.key}`">
        <path
          v-if="view.differs"
          class="board__diff-mark"
          :d="`M${view.diffMark.x} ${view.diffMark.y - 14}l14 14l-14 14l-14 -14Z`"
        />
      </template>

      <g v-if="interactive && focusVisible" data-testid="focus-ring">
        <rect class="board__focus-halo" :x="focusRing.x" :y="focusRing.y" :width="focusRing.width" :height="focusRing.height" rx="12" />
        <rect class="board__focus" :x="focusRing.x" :y="focusRing.y" :width="focusRing.width" :height="focusRing.height" rx="12" />
      </g>
    </g>

    <g v-if="interactive" class="board__targets">
      <template v-for="cell in cells" :key="`hit-${cell.key}`">
        <rect
          v-if="cellFocusable(cell.id)"
          class="board__hit board__hit--cell"
          :data-key="cell.key"
          :x="cell.x"
          :y="cell.y"
          :width="SIZE"
          :height="SIZE"
          role="button"
          :aria-label="cell.label"
          :aria-describedby="cell.describedBy"
          :tabindex="currentKey === cell.key ? 0 : -1"
          @click="clickCell(cell.id, $event)"
          @focus="onFocus({ kind: 'cell', id: cell.id }, $event)"
          @blur="onBlur"
        />
      </template>
      <!-- Players pick a tile from a run beside the board; the tray around it stays passive. -->
      <template v-for="clue in clueViews" :key="`picks-${clue.key}`">
        <template v-for="number in clue.numbers" :key="number.key">
          <rect
            v-if="number.pick"
            class="board__hit board__hit--tile-run"
            :class="{ 'is-picked': number.tile?.value === tileTool }"
            :data-key="number.pick.domKey"
            :data-testid="`pick-${clue.axis}-${clue.index}-${number.key}`"
            :data-tile="number.tile?.value"
            :x="number.pick.x"
            :y="number.pick.y"
            :width="number.pick.width"
            :height="number.pick.height"
            rx="10"
            role="button"
            :aria-label="number.pick.label"
            :aria-pressed="number.tile?.value === tileTool ? 'true' : 'false'"
            :tabindex="currentKey === number.pick.domKey ? 0 : -1"
            @click="pickEntry({ axis: clue.axis, index: clue.index, entry: Number(number.key) })"
            @focus="onFocus({ kind: 'entry', axis: clue.axis, index: clue.index, entry: Number(number.key) }, $event)"
            @blur="onBlur"
          />
        </template>
      </template>
      <!-- Each clue names itself and its state. Authors choose one to edit it; players read them. -->
      <rect
        v-for="clue in clueViews"
        :id="clue.domId"
        :key="`hit-${clue.key}`"
        class="board__hit board__hit--clue"
        :class="{ 'is-passive': !cluesFocusable }"
        :data-key="clue.key"
        :data-testid="clue.testId"
        :data-state="clue.state"
        :data-highlighted="clue.highlighted ? 'true' : undefined"
        :x="clue.tray.x"
        :y="clue.tray.y"
        :width="clue.tray.width"
        :height="clue.tray.height"
        rx="14"
        :role="cluesFocusable ? 'button' : 'img'"
        :aria-label="clue.label"
        :tabindex="cluesFocusable ? (currentKey === clue.key ? 0 : -1) : undefined"
        @click="cluesFocusable && clickClue(clue)"
        @focus="onFocus({ kind: 'clue', axis: clue.axis, index: clue.index }, $event)"
        @blur="onBlur"
      />
      <polygon
        v-for="view in edgeTargets"
        :key="`hit-${view.key}`"
        class="board__hit board__hit--edge"
        :class="{ 'is-locked': mode === 'play' && (view.given || !bordersOn), 'is-passive': !view.pointer }"
        :data-key="view.key"
        :points="view.hit"
        role="button"
        :aria-label="view.label"
        :tabindex="currentKey === view.key ? 0 : -1"
        @click="clickEdge(view.edge, $event)"
        @focus="onFocus({ kind: 'edge', a: view.edge.a, b: view.edge.b }, $event)"
        @blur="onBlur"
      />
    </g>
  </svg>
  </BoardSurround>
</template>
