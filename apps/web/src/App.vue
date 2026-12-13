<script setup lang="ts">
import { computed, nextTick, onActivated, onBeforeUnmount, onDeactivated, ref, shallowRef, watch } from "vue";
import {
  MAX_CHAINS,
  MAX_COUNTS,
  tileRunsOf,
  type ChainClue,
  type CountClue,
  type Puzzle,
  type PuzzleDocument,
  type RegionShape,
  type TileLine,
  type TileRuns,
} from "./engine";
import AnalysisPanel from "./components/AnalysisPanel.vue";
import AppHeader from "./components/AppHeader.vue";
import AppIcon from "./components/AppIcon.vue";
import WrittenHints from "./components/WrittenHints.vue";
import { withAuthorHints } from "./model/writtenHints";
import AreaClueDialog from "./components/AreaClueDialog.vue";
import BoardLegend from "./components/BoardLegend.vue";
import BoardView from "./components/BoardView.vue";
import ChainClueDialog from "./components/ChainClueDialog.vue";
import ChainKey from "./components/ChainKey.vue";
import ClueNav from "./components/ClueNav.vue";
import { bringBoardIntoView, revealEntryBesideBoard, showBoardFromEntry, type ClueKind } from "./components/clueNav";
import { chainShort, chainsThrough } from "./components/chainClues";
import ConfirmDialog from "./components/ConfirmDialog.vue";
import CountClueDialog from "./components/CountClueDialog.vue";
import CountKey from "./components/CountKey.vue";
import { countShort, countsThrough } from "./components/countClues";
import DifferenceClueDialog from "./components/DifferenceClueDialog.vue";
import PlayPanel from "./components/PlayPanel.vue";
import PlayRules from "./components/PlayRules.vue";
import RegionToolbar from "./components/RegionToolbar.vue";
import { paintName, regionToolForKey, regionToolInfo } from "./components/regionTools";
import RulesPanel from "./components/RulesPanel.vue";
import PictureEditor from "./components/PictureEditor.vue";
import RunCluesDialog from "./components/RunCluesDialog.vue";
import RunToolbar from "./components/RunToolbar.vue";
import { runToolForKey } from "./components/runTools";
import ShapeEditor, { type ShapePreset } from "./components/ShapeEditor.vue";
import ShapeKey from "./components/ShapeKey.vue";
import TileCluesDialog from "./components/TileCluesDialog.vue";
import TilePaletteDialog from "./components/TilePaletteDialog.vue";
import TileToolbar from "./components/TileToolbar.vue";
import { BACKGROUND, sameTileLine, valueLabel, valueName } from "./components/tileClues";
import { cycleTileValue, tileToolForKey, tileToolName, validTileValue, type TileTool } from "./components/tileTools";
import ToolPalette from "./components/ToolPalette.vue";
import { cellToolAvailable, sideToolAvailable, sideToolsFor, toolForKey } from "./components/tools";
import type { CellAction, CellTool, EdgeAction, SideTool } from "./components/types";
import { useEngineTask } from "./composables/useEngineTask";
import { useHistory } from "./composables/useHistory";
import { usePlayHistory, type PlayStep } from "./composables/usePlayHistory";
import {
  attemptToAnswer,
  emptyAttempt,
  isAttemptEmpty,
  markCounts,
  sanitizeAttempt,
  withAttemptBorder,
  withAttemptColor,
  type Attempt,
} from "./model/answers";
import { workedExample } from "./model/example";
import { downloadPuzzle } from "./model/files";
import { resizeLosses, resizeMarks } from "./model/resize";
import {
  MAX_TITLE_LENGTH,
  cellName,
  edgeName,
  holeSet,
  remapCell,
  scalarLength,
  type AnswerMode,
  type CellColor,
  type EdgeRef,
  type EdgeState,
  type Rules,
  type RunLine,
} from "./model/geometry";
import {
  MAX_AREA_SIZE,
  MAX_DIFFERENCE,
  MIN_AREA_SIZE,
  MIN_DIFFERENCE,
  activeCount,
  answerModeOf,
  areaClue,
  asksBorders,
  asksColors,
  blankPuzzle,
  blanksAreBackground,
  chainsOf,
  clonePuzzle,
  cluedCount,
  colorClue,
  countsOf,
  defaultTileRuns,
  differenceClue,
  edgeClue,
  modeChangeLosses,
  puzzleKey,
  regionShapeOf,
  RELATION_TEXT,
  relationClue,
  runsOf,
  shapeClue,
  tileClue,
  tileModeLosses,
  withAnswerMode,
  withAreaClue,
  withChainClue,
  withColorClue,
  withCountClue,
  withDifferenceClue,
  withEdgeClue,
  withHoleToggled,
  withRegionShape,
  withRelationClue,
  withRules,
  withRunInk,
  withRunLines,
  withRunsEnabled,
  withShapeClue,
  withSideCleared,
  withSize,
  withTileClue,
  withTileLines,
  withTileRuns,
  withTitle,
} from "./model/puzzle";
import { describeShape, shapeKey, shapeKeyMap } from "./model/shapes";
import { applyRegionStroke, readRegions, type RegionStroke, type RegionTool } from "./model/regions";
import {
  allLines,
  clueOf,
  colorWord,
  lineName,
  sameLine,
  withBlanksAsBackground,
  type LineRef,
} from "./model/runClues";
import {
  allRunsSatisfied,
  applyRunStroke,
  toolForColor,
  type RunAxis,
  type RunStroke,
  type RunTool,
} from "./model/runLines";
import { loadDraft, saveDraft, type Mode, type SaveResult } from "./model/storage";
import { allTileRunsSatisfied, applyTileStroke, tileClueText, tileLineClue, type TileStroke } from "./model/tileLines";

const emit = defineEmits<{ switch: []; open: [puzzle: PuzzleDocument] }>();

interface Notice {
  id: number;
  tone: "error" | "info";
  title: string;
  text: string;
}

// ----- Startup: restore the local draft, or begin with the worked example -----
const loaded = loadDraft();
const notices = ref<Notice[]>([]);
let noticeId = 0;
function notify(tone: Notice["tone"], title: string, text: string): void {
  noticeId += 1;
  notices.value = [...notices.value.filter((notice) => notice.title !== title), { id: noticeId, tone, title, text }];
}
function dismiss(id: number): void {
  notices.value = notices.value.filter((notice) => notice.id !== id);
}
if (loaded.kind === "unreadable") {
  notify(
    "error",
    "The saved draft could not be read.",
    `A copy was kept in this browser's storage and the worked example was opened instead. (${loaded.message})`,
  );
}

const history = useHistory(
  loaded.kind === "loaded" ? loaded.draft.puzzle : workedExample(),
  (a, b) => puzzleKey(a) === puzzleKey(b),
);
const puzzle = history.present;
const key = computed(() => puzzleKey(puzzle.value));
const mode = ref<Mode>(loaded.kind === "loaded" ? loaded.draft.mode : "design");
const attempt = shallowRef<Attempt>(loaded.kind === "loaded" ? loaded.draft.attempt : emptyAttempt());
const clearedAttempt = shallowRef<Attempt | null>(null);
const answerMode = computed(() => answerModeOf(puzzle.value));
// In borders mode the cell tools cut cells or edit area sizes, and none is on until chosen, so a
// missed side is harmless by default.
const cellChoice = ref<CellTool>("blue");
const sideChoice = ref<SideTool>("edge");
const regionCellChoice = ref<CellTool | null>(null);
watch([mode, answerMode], () => {
  regionCellChoice.value = null;
});
// Tile runs replace the two color clues with fixed tiles, and drop same and different sides.
const tiles = computed(() => tileRunsOf(puzzle.value));
const tileMode = computed(() => tiles.value !== null && asksColors(answerMode.value));
watch([answerMode, tileMode], ([next, tilesOn]) => {
  if (!cellToolAvailable(cellChoice.value, next, tilesOn)) cellChoice.value = tilesOn ? "tile" : "blue";
});
const cellTool = computed<CellTool | null>({
  get: () => (asksColors(answerMode.value) ? cellChoice.value : regionCellChoice.value),
  set: (value) => {
    if (!asksColors(answerMode.value)) regionCellChoice.value = value;
    else if (value !== null) cellChoice.value = value;
  },
});
const sideTool = computed<SideTool>({
  get: () =>
    sideToolAvailable(sideChoice.value, answerMode.value, tileMode.value)
      ? sideChoice.value
      : sideToolsFor(answerMode.value, tileMode.value)[0]!.value,
  set: (value) => {
    sideChoice.value = value;
  },
});
const analysis = useEngineTask();
const checking = useEngineTask();
const uncolored = ref<number[] | null>(null);

// Borders-only play: paint or draw regions, one undoable stroke at a time, recognized as solved
// by an unasked check once the marks describe one partition.
const regionPlay = computed(() => mode.value === "play" && answerMode.value === "borders");
const regionTool = ref<RegionTool>("border");
// Run play: mark cells ink or background, one undoable stroke at a time. With a clue on every line
// of a colors-only puzzle, blanks are background, so a finished picture is recognized unasked.
const runs = computed(() => runsOf(puzzle.value));
const runPlay = computed(() => mode.value === "play" && runs.value !== null && asksColors(answerMode.value));
const runTool = ref<RunTool>("ink");
const runAuto = computed(() => runPlay.value && blanksAreBackground(puzzle.value));
// Tile play: place tiles or background one undoable stroke at a time. With a clue on every line,
// blanks are background, so finished tiles (and borders, in Both) are recognized unasked.
const tilePlay = computed(() => mode.value === "play" && tileMode.value);
const tileAuto = computed(() => tilePlay.value && blanksAreBackground(puzzle.value));
/** The play tool: a tile letter, background, or `null` for the eraser. It starts at the first tile. */
const tileTool = ref<TileTool>("");
/** The tile or background that the design tool fixes. */
const tileChoice = ref<string>("");
// A palette edit or undo can remove the chosen tile; fall back to the first one.
watch(
  tiles,
  (next) => {
    if (next === null) return;
    tileChoice.value = validTileValue(next, tileChoice.value);
    if (tileTool.value !== null) tileTool.value = validTileValue(next, tileTool.value);
  },
  { immediate: true },
);
/** Play where marks change one undoable stroke at a time. */
const strokePlay = computed(() => regionPlay.value || runPlay.value || tilePlay.value);
/** Play where a finished answer is recognized without asking. */
const autoPlay = computed(() => regionPlay.value || runAuto.value || tileAuto.value);
const playHistory = usePlayHistory();
const autoChecking = useEngineTask();
/** Why the last explicit check could not read the regions. */
const regionProblem = ref<string | null>(null);
/** How many blank cells the last explicit check read as background. */
const checkFilled = ref(0);
/** The marks a check last found correct. Marks are immutable, so identity means unchanged. */
const solvedAttempt = shallowRef<Attempt | null>(null);
/** A gesture on the board has begun and not yet been committed; earlier feedback is hidden. */
const stroking = ref(false);
const solved = computed(() => autoPlay.value && !stroking.value && solvedAttempt.value === attempt.value);
const announcement = ref("");
const board = ref<InstanceType<typeof BoardView> | null>(null);

function announce(message: string): void {
  // Clearing first makes repeated identical messages audible.
  announcement.value = "";
  window.requestAnimationFrame(() => {
    announcement.value = message;
  });
}

// ----- Stale-result protection: any change to the puzzle or the marks invalidates results -----
// A cell ID depends on the board width. Never reuse play marks on a different board.
// The history holds immutable puzzle snapshots, so undo also restores the associated marks.
const marks = new WeakMap<Puzzle, Attempt>();
// The author's working picture belongs to a design snapshot, never to a file or a player's marks.
const drawings = new WeakMap<Puzzle, readonly number[]>();
if (loaded.kind === "loaded" && loaded.draft.drawing) drawings.set(puzzle.value, loaded.draft.drawing);
watch(puzzle, (next, previous) => {
  marks.set(previous, attempt.value);
  attempt.value = marks.get(next) ?? emptyAttempt();
  clearedAttempt.value = null;
  playHistory.clear();
  solvedAttempt.value = null;
  analysis.invalidate();
  discardChecks();
}, { flush: "sync" });
// Synchronous, so a check started right after an edit is never discarded as stale.
watch(attempt, () => {
  stroking.value = false;
  discardChecks();
  if (!isAttemptEmpty(attempt.value)) clearedAttempt.value = null;
}, { flush: "sync" });

/**
 * Stops checks of earlier marks and hides their feedback. Where a finished answer is recognized
 * again without asking, an edit clears the verdict outright; elsewhere it reads as outdated until
 * the player checks again.
 */
function discardChecks(): void {
  if (autoPlay.value) checking.clear();
  else checking.invalidate();
  autoChecking.clear();
  uncolored.value = null;
  regionProblem.value = null;
  checkFilled.value = 0;
}

// Observe each result separately. When Undo changes the marks and clears both checks, the second
// one can still hold the previous answer's verdict while the first one is being cleared.
for (const task of [checking, autoChecking]) {
  watch(task.state, (state) => {
    if (state.phase === "done" && state.response.status === "valid") solvedAttempt.value = attempt.value;
  }, { flush: "sync" });
}

// ----- Local draft persistence -----
const saveState = ref<SaveResult>({ ok: true });
watch(
  [puzzle, attempt, mode],
  () => {
    saveState.value = loaded.kind === "protected"
      ? { ok: false, message: loaded.message }
      : saveDraft({
          puzzle: puzzle.value,
          attempt: attempt.value,
          mode: mode.value,
          drawing: drawings.get(puzzle.value),
        });
  },
  { immediate: true },
);

// ----- Design edits -----
function commit(next: Puzzle, label: string, mergeKey?: string): void {
  const drawing = drawings.get(puzzle.value);
  if (drawing && JSON.stringify(runsOf(next)) === JSON.stringify(runs.value)) drawings.set(next, drawing);
  marks.set(next, sanitizeAttempt(next, attempt.value));
  if (history.commit(next, label, mergeKey)) announce(label);
}

function replaceBoard(next: Puzzle, label: string): void {
  history.replace(next, label);
  announce(label);
}

function designCell(id: number, action: CellAction): void {
  const p = puzzle.value;
  const name = cellName(p.width, id);
  const hole = holeSet(p).has(id);
  const tool = cellTool.value;
  const effective = action === "primary" ? (tool === "erase" ? "clear" : tool) : action;
  if (effective === null) {
    announce("Select a line to edit a side, or turn on Cut / restore or Area size to edit cells.");
    return;
  }
  if (effective === "area") {
    editArea(id);
    return;
  }
  if (effective === "shape") {
    editShapeClue(id);
    return;
  }
  if (effective === "count") {
    addCount(id);
    return;
  }
  if (effective === "chain") {
    addChain(id);
    return;
  }
  if ((effective === "blue" || effective === "yellow") && !asksColors(answerMode.value)) {
    announce("This puzzle asks for regions, so cells take no color clues.");
    return;
  }
  if ((effective === "blue" || effective === "yellow") && tileMode.value) {
    announce("This puzzle uses tiles. Choose Fixed tile and a tile, then select the cell.");
    return;
  }
  if (effective === "tile") {
    designTile(id);
    return;
  }

  if (effective === "hole") {
    const result = withHoleToggled(p, id);
    if (result.ok) commitWithClueLoss(result.puzzle, hole ? `Restore ${name}` : `Cut out ${name}`);
    else announce(result.message);
    return;
  }
  if (effective === "clear") {
    // Erasing takes the kind of clue the chosen tool places, so a color, an area size and a shape on
    // the same cell are removed separately. Without colors or a region tool, every clue goes.
    const area = areaClue(p, id);
    const shape = shapeClue(p, id);
    if (hole) announce(`${name} is cut out. Use Cut / restore to bring it back.`);
    else if (tool === "shape") {
      if (shape === null) announce(`${name} has no shape`);
      else commit(withShapeClue(p, id, null), `Remove shape from ${name}`);
    } else if (tool === "area") {
      if (area === null) announce(`${name} has no area size`);
      else commit(withAreaClue(p, id, null), `Remove area size ${area} from ${name}`);
    } else if (!asksColors(answerMode.value)) {
      if (area === null && shape === null) announce(`${name} has no clue`);
      else {
        const label = shape === null
          ? `Remove area size ${area} from ${name}`
          : area === null
            ? `Remove shape from ${name}`
            : `Remove area size ${area} and shape from ${name}`;
        commit(withShapeClue(withAreaClue(p, id, null), id, null), label);
      }
    } else if (tileMode.value) {
      const given = tileClue(p, id);
      if (given === null) announce(`${name} has no ${area === null && shape === null ? "clue" : "fixed tile"}`);
      else commit(withTileClue(p, id, null), `Clear ${name}`);
    } else if (colorClue(p, id) === null) {
      announce(`${name} has no ${area === null && shape === null ? "clue" : "color clue"}`);
    } else commit(withColorClue(p, id, null), `Clear ${name}`);
    return;
  }
  if (effective === "blue" || effective === "yellow") {
    const color: CellColor = effective;
    let base = p;
    if (hole) {
      const restored = withHoleToggled(p, id);
      if (!restored.ok) return;
      base = restored.puzzle;
    }
    const same = colorClue(base, id) === color;
    const word = colorWord(p, color);
    commit(
      withColorClue(base, id, same ? null : color),
      hole ? `Restore ${name} as ${word}` : same ? `Clear ${name}` : `Set ${name} ${word}`,
    );
  }
}

/** Fixes the chosen tile or background on a cell, restoring a cut cell; the same value again clears it. */
function designTile(id: number): void {
  const p = puzzle.value;
  const runs = tiles.value;
  if (runs === null) return;
  const name = cellName(p.width, id);
  const value = tileChoice.value;
  const hole = holeSet(p).has(id);
  let base = p;
  if (hole) {
    const restored = withHoleToggled(p, id);
    if (!restored.ok) {
      announce(restored.message);
      return;
    }
    base = restored.puzzle;
  }
  const same = !hole && tileClue(p, id) === value;
  commit(
    withTileClue(base, id, same ? null : value),
    hole ? `Restore ${name} as ${valueName(value)}` : same ? `Clear ${name}` : `Fix ${name} as ${valueName(value)}`,
  );
}

/** What a click or Space does with each side tool; the border tool cycles border, open, and none. */
const SIDE_TOOL_ACTIONS = {
  edge: "cycle",
  same: "same",
  different: "different",
  clear: "clear",
  difference: "difference",
} as const;

function designEdge(edge: EdgeRef, action: EdgeAction): void {
  const p = puzzle.value;
  const { a, b } = edge;
  const name = edgeName(p.width, a, b);
  const resolved = action === "primary" ? SIDE_TOOL_ACTIONS[sideTool.value] : action;
  const currentEdge = edgeClue(p, a, b);
  const currentRelation = relationClue(p, a, b);
  const currentDifference = differenceClue(p, a, b);

  if (resolved === "clear") {
    if (currentEdge === null && currentRelation === null && currentDifference === null) announce(`Side ${name} has no clue`);
    else commit(withSideCleared(p, a, b), `Clear side ${name}`);
    return;
  }
  if (resolved === "difference") {
    editDifference(edge);
    return;
  }
  if (resolved === "same" || resolved === "different") {
    if (tileMode.value) {
      announce("Same and different color clues are not used with tiles.");
      return;
    }
    if (!asksColors(answerMode.value)) {
      announce("Same and different color clues need a puzzle where players color cells.");
      return;
    }
    const next = currentRelation === resolved ? null : resolved;
    commit(
      withRelationClue(p, a, b, next),
      next === null
        ? `Remove the ${RELATION_TEXT[resolved]} clue from side ${name}`
        : `Mark side ${name} ${RELATION_TEXT[next]}`,
    );
    return;
  }
  if (!asksBorders(answerMode.value)) {
    announce("Fixed borders and open sides need a puzzle where players draw borders.");
    return;
  }
  let next: EdgeState | null;
  if (resolved === "cycle") next = currentEdge === null ? "border" : currentEdge === "border" ? "open" : null;
  else next = currentEdge === resolved ? null : resolved;
  commit(
    withEdgeClue(p, a, b, next),
    next !== null
      ? `Fix side ${name} ${next}`
      : currentRelation === null && currentDifference === null
        ? `Clear side ${name}`
        : `Remove the fixed ${currentEdge} clue from side ${name}`,
  );
}

const pendingResize = shallowRef<{ width: number; height: number; losses: string[] } | null>(null);

function resize(width: number, height: number): void {
  const losses = resizeLosses(puzzle.value, attempt.value, width, height);
  const outside = drawings.get(puzzle.value)?.some((id) => remapCell(puzzle.value.width, width, height, id) === null);
  if (outside) losses.push("Ink outside the new board in your working picture");
  if (losses.length) pendingResize.value = { width, height, losses };
  else applyResize(width, height);
}

function applyResize(width: number, height: number): void {
  pendingResize.value = null;
  const next = withSize(puzzle.value, width, height);
  const lost = clueLoss(next);
  marks.set(next, resizeMarks(puzzle.value, attempt.value, width, height));
  const drawing = drawings.get(puzzle.value);
  if (drawing) {
    const mapped = drawing.map((id) => remapCell(puzzle.value.width, width, height, id));
    drawings.set(next, mapped.filter((id) => id !== null));
  }
  replaceBoard(next, `Resize board to ${width} × ${height}${clueLossLabel(lost)}`);
  noteClueLoss(lost);
}

/** The count clues and path conditions an edit removed whole because their cells left the board. */
interface ClueLoss {
  counts: number;
  chains: number;
}

function clueLoss(next: Puzzle): ClueLoss {
  return {
    counts: countsOf(puzzle.value).length - countsOf(next).length,
    chains: chainsOf(puzzle.value).length - chainsOf(next).length,
  };
}

function clueLossWords(lost: ClueLoss): string {
  const parts: string[] = [];
  if (lost.counts > 0) parts.push(plural(lost.counts, "count clue"));
  if (lost.chains > 0) parts.push(plural(lost.chains, "path condition"));
  return parts.join(" and ");
}

/** Names the clues an edit removed, for its undo label. */
function clueLossLabel(lost: ClueLoss): string {
  const words = clueLossWords(lost);
  return words === "" ? "" : ` (removes ${words})`;
}

/** Tells the author that a cut or resize removed clues whole and that undo brings them back. */
function noteClueLoss(lost: ClueLoss): void {
  const total = lost.counts + lost.chains;
  if (total === 0) return;
  // Only a count can be on a row or column; path conditions always follow a path.
  const what = total === 1
    ? lost.counts > 0 ? "Its path or line" : "Its path"
    : lost.counts > 0 ? "Their paths or lines" : "Their paths";
  notify("info", `${clueLossWords(lost)} removed.`, `${what} lost cells. Undo brings ${total === 1 ? "it" : "them"} back.`);
}

/** Commits an edit that may drop count clues or path conditions, saying so in its label and a notice. */
function commitWithClueLoss(next: Puzzle, label: string): void {
  const lost = clueLoss(next);
  commit(next, `${label}${clueLossLabel(lost)}`);
  noteClueLoss(lost);
}
function setRules(rules: Partial<Rules>): void {
  const label =
    rules.alternate !== undefined
      ? `Turn alternating colors ${rules.alternate ? "on" : "off"}`
      : rules.regionSize === null
        ? "Turn region size off"
        : `Set region size ${rules.regionSize}`;
  commit(withRules(puzzle.value, rules), label);
}

// ----- Region shape: drawn in its own dialog, and committed as one step once it is a valid shape -----
const regionShape = computed(() => regionShapeOf(puzzle.value));
const editingShape = ref(false);

function editShape(): void {
  if (!asksBorders(answerMode.value)) return;
  editingShape.value = true;
}

function saveShape(shape: RegionShape): void {
  editingShape.value = false;
  const label = `${regionShape.value === null ? "Set" : "Change"} region shape (${plural(shape.cells.length, "cell")})`;
  const next = withRegionShape(puzzle.value, shape);
  if (puzzleKey(next) === key.value) announce("Region shape unchanged");
  else commit(next, label);
}

function cancelShape(): void {
  editingShape.value = false;
  announce("Region shape unchanged");
}

function removeShape(): void {
  if (regionShape.value === null) return;
  commit(withRegionShape(puzzle.value, null), "Remove region shape");
}

// ----- Area sizes: each cell's clue is added, changed or removed in its own small dialog -----
const editingArea = shallowRef<{ id: number; name: string; size: number | null } | null>(null);

function editArea(id: number): void {
  const p = puzzle.value;
  const name = cellName(p.width, id);
  if (mode.value !== "design") return;
  if (!asksBorders(answerMode.value)) {
    announce("Area sizes describe regions, so they need a puzzle where players draw borders.");
    return;
  }
  if (holeSet(p).has(id)) {
    announce(`${name} is cut out. Use Cut / restore to bring it back.`);
    return;
  }
  editingArea.value = { id, name, size: areaClue(p, id) };
}

function saveArea(size: number): void {
  const editing = editingArea.value;
  editingArea.value = null;
  if (editing === null) return;
  if (editing.size === size) {
    announce(`Area size at ${editing.name} unchanged`);
    return;
  }
  commit(
    withAreaClue(puzzle.value, editing.id, size),
    editing.size === null
      ? `Set area size ${size} at ${editing.name}`
      : `Change area size at ${editing.name} from ${editing.size} to ${size}`,
  );
}

function removeArea(): void {
  const editing = editingArea.value;
  editingArea.value = null;
  if (editing === null || editing.size === null) return;
  commit(withAreaClue(puzzle.value, editing.id, null), `Remove area size ${editing.size} from ${editing.name}`);
}

function cancelArea(): void {
  const editing = editingArea.value;
  editingArea.value = null;
  if (editing !== null) announce(`Area size at ${editing.name} unchanged`);
}

// ----- Cell shapes: each cell's shape is drawn in the shape dialog, apart from the region shape rule -----
const editingShapeClue = shallowRef<{ id: number; name: string; shape: RegionShape | null; area: number | null } | null>(
  null,
);
/** The shapes already in the puzzle, which an author can start a cell's drawing from. */
const shapePresets = computed<ShapePreset[]>(() => {
  const presets: ShapePreset[] = [];
  if (regionShape.value !== null) presets.push({ label: "Region shape", shape: regionShape.value });
  for (const entry of shapeKey(puzzle.value)) presets.push({ label: `Shape ${entry.letter}`, shape: entry.shape });
  return presets;
});
/** The size a cell's shape should have, and what asks for it, for the dialog to point out. */
const shapeClueTarget = computed(() => {
  const editing = editingShapeClue.value;
  if (editing === null) return { size: null, source: undefined };
  if (editing.area !== null) return { size: editing.area, source: `The area size at ${editing.name}` };
  const size = puzzle.value.rules.regionSize;
  if (size !== null) return { size, source: "The region size rule" };
  const shape = regionShape.value;
  if (shape !== null) return { size: shape.cells.length, source: "The region shape" };
  return { size: null, source: undefined };
});

function editShapeClue(id: number): void {
  const p = puzzle.value;
  const name = cellName(p.width, id);
  if (mode.value !== "design") return;
  if (!asksBorders(answerMode.value)) {
    announce("Cell shapes describe regions, so they need a puzzle where players draw borders.");
    return;
  }
  if (holeSet(p).has(id)) {
    announce(`${name} is cut out. Use Cut / restore to bring it back.`);
    return;
  }
  editingShapeClue.value = { id, name, shape: shapeClue(p, id), area: areaClue(p, id) };
}

function saveShapeClue(shape: RegionShape): void {
  const editing = editingShapeClue.value;
  editingShapeClue.value = null;
  if (editing === null) return;
  const next = withShapeClue(puzzle.value, editing.id, shape);
  if (puzzleKey(next) === key.value) {
    announce(`Shape at ${editing.name} unchanged`);
    return;
  }
  const cells = plural(shape.cells.length, "cell");
  commit(next, `${editing.shape === null ? "Set" : "Change"} shape at ${editing.name} (${cells})`);
}

function removeShapeClue(): void {
  const editing = editingShapeClue.value;
  editingShapeClue.value = null;
  if (editing === null || editing.shape === null) return;
  commit(withShapeClue(puzzle.value, editing.id, null), `Remove shape from ${editing.name}`);
}

function cancelShapeClue(): void {
  const editing = editingShapeClue.value;
  editingShapeClue.value = null;
  if (editing !== null) announce(`Shape at ${editing.name} unchanged`);
}

/** The shape whose clue cells stand out on the board. Showing a shape never changes a mark. */
const shapeHighlight = ref<string | null>(null);
watch(puzzle, () => {
  // An edit or import can give the same letter to a different shape.
  shapeHighlight.value = null;
});

/** Show in the shape key: picks the shape out, or stops, and brings the board into view. */
function showShape(letter: string | null): void {
  shapeHighlight.value = letter;
  if (letter === null) return;
  void nextTick(() => showBoardFromEntry({ kind: "shape", id: letter }));
  announce(`Showing shape ${letter} on the board`);
}

/** Stop in the row below the board: nothing of that kind is picked out any more. */
function clearHighlight(kind: ClueKind): void {
  const stopped =
    kind === "shape"
      ? shapeHighlight.value === null ? null : `shape ${shapeHighlight.value}`
      : kind === "count"
        ? countHighlight.value === null ? null : `count #${countHighlight.value + 1}`
        : chainHighlight.value === null ? null : `path condition #${chainHighlight.value + 1}`;
  if (kind === "shape") shapeHighlight.value = null;
  else if (kind === "count") countHighlight.value = null;
  else chainHighlight.value = null;
  if (stopped !== null) announce(`Stopped showing ${stopped}`);
}

/** Return from a key or the settings to the last cell, side or clue used on the board. */
function returnToBoard(): void {
  void board.value?.focus().then(bringBoardIntoView);
}

/**
 * I on a cell: reads its shape clue and the count clues and path conditions through it aloud, picks
 * one of them out on the board and brings its key entry into view when the board can stay in view
 * too; the row below the board leads to the entry otherwise. Pressing I again on the same cell moves
 * on to the next count or condition through it, counts first. Nothing here changes a mark.
 */
function inspectCell(id: number): void {
  const p = puzzle.value;
  const name = cellName(p.width, id);
  const colorsOn = asksColors(answerMode.value);
  const entry = asksBorders(answerMode.value) ? shapeKeyMap(shapeKey(p)).get(id) : undefined;
  const countIndices = colorsOn ? countsThrough(p, counts.value, id) : [];
  const chainIndices = colorsOn ? chainsThrough(chains.value, id) : [];
  if (entry === undefined && countIndices.length === 0 && chainIndices.length === 0) {
    const kinds = [
      ...(asksBorders(answerMode.value) ? ["shape"] : []),
      ...(colorsOn ? ["count"] : []),
    ];
    const none = `no ${kinds.join(" or ")} clue${colorsOn && chains.value.length > 0 ? " or path condition" : ""}`;
    announce(`${name} has ${none}`);
    return;
  }
  const parts: string[] = [];
  if (entry !== undefined) {
    shapeHighlight.value = entry.letter;
    parts.push(`its region is shape ${entry.letter}, ${describeShape(entry.shape.cells)}. Turns are allowed, flips are not.`);
    const letter = entry.letter;
    void nextTick(() => revealEntryBesideBoard({ kind: "shape", id: letter }));
  }
  const items = [
    ...countIndices.map((index) => ({ kind: "count" as const, index })),
    ...chainIndices.map((index) => ({ kind: "chain" as const, index })),
  ];
  if (items.length > 0) {
    const at = items.findIndex((item) =>
      item.kind === "count" ? item.index === countHighlight.value : item.index === chainHighlight.value,
    );
    const shown = items[(at + 1) % items.length]!;
    countHighlight.value = shown.kind === "count" ? shown.index : null;
    chainHighlight.value = shown.kind === "chain" ? shown.index : null;
    if (countIndices.length > 0) {
      const list = countIndices.map((index) => `#${index + 1}, ${countShort(p, counts.value[index]!, runInk.value)}`).join("; ");
      parts.push(`${plural(countIndices.length, "count")} through it: ${list}.`);
    }
    if (chainIndices.length > 0) {
      const list = chainIndices.map((index) => `#${index + 1}, ${chainShort(p.width, chains.value[index]!)}`).join("; ");
      parts.push(`${plural(chainIndices.length, "path condition")} through it: ${list}.`);
    }
    parts.push(
      `Showing ${shown.kind === "count" ? "count" : "path condition"} #${shown.index + 1}${items.length > 1 ? "; press I again for the next" : ""}.`,
    );
    void nextTick(() => revealEntryBesideBoard({ kind: shown.kind, id: shown.index }));
  }
  announce(`${name}: ${parts.join(" ")}`);
}

// ----- Count clues: each is added, changed or removed in its own dialog, with its own board -----
const counts = computed(() => countsOf(puzzle.value));
const runInk = computed(() => runs.value?.ink ?? null);
/** The clue being edited, by position, or a new one with an optional starting cell. */
const editingCount = shallowRef<{ index: number | null; start: number | null } | null>(null);

function addCount(start: number | null = null): void {
  if (mode.value !== "design") return;
  if (!asksColors(answerMode.value)) {
    announce("Color counts need a puzzle where players color cells. Choose Colors or Both to use them.");
    return;
  }
  if (tiles.value !== null) {
    announce("Color counts are not used with tiles.");
    return;
  }
  if (counts.value.length >= MAX_COUNTS) {
    announce(`A puzzle can have at most ${MAX_COUNTS} count clues. Remove one to add another.`);
    return;
  }
  if (start !== null && holeSet(puzzle.value).has(start)) {
    announce(`${cellName(puzzle.value.width, start)} is cut out, so a count path cannot start there.`);
    return;
  }
  editingCount.value = { index: null, start };
}

function editCount(index: number): void {
  if (mode.value !== "design" || counts.value[index] === undefined) return;
  editingCount.value = { index, start: null };
}

function saveCount(clue: CountClue): void {
  const editing = editingCount.value;
  editingCount.value = null;
  if (editing === null) return;
  const index = editing.index ?? counts.value.length;
  const next = withCountClue(puzzle.value, index, clue);
  const what = countShort(puzzle.value, clue, runInk.value);
  if (puzzleKey(next) === key.value) {
    announce(editing.index === null ? "Count not added" : `Count #${index + 1} unchanged`);
    return;
  }
  commit(next, editing.index === null ? `Add count ${what}` : `Change count #${index + 1} to ${what}`);
  countHighlight.value = index;
}

function removeCount(index: number): void {
  const clue = counts.value[index];
  if (mode.value !== "design" || clue === undefined) return;
  if (editingCount.value !== null) editingCount.value = null;
  commit(withCountClue(puzzle.value, index, null), `Remove count #${index + 1}, ${countShort(puzzle.value, clue, runInk.value)}`);
}

function removeEditedCount(): void {
  const editing = editingCount.value;
  editingCount.value = null;
  if (editing?.index !== null && editing?.index !== undefined) removeCount(editing.index);
}

function cancelCount(): void {
  const editing = editingCount.value;
  editingCount.value = null;
  if (editing !== null) announce(editing.index === null ? "Count not added" : `Count #${editing.index + 1} unchanged`);
}

/** The count clue picked out on the board and in the key. Showing a count never changes a mark. */
const countHighlight = ref<number | null>(null);
watch(puzzle, () => {
  // An edit can renumber the clues, so the highlight would point at another one.
  countHighlight.value = null;
}, { flush: "sync" });

/** A count label beside the board was chosen: authors edit the clue, players pick it out. */
function onCountLabel(index: number): void {
  if (mode.value === "design") editCount(index);
  else showCount(countHighlight.value === index ? null : index);
}

function showCount(index: number | null, fromKey = false): void {
  countHighlight.value = index;
  if (index === null) return;
  chainHighlight.value = null;
  // The key can run for several screens. Bring the highlight into view; from a key entry that
  // cannot stay in view, focus moves to the way back to it.
  if (fromKey) void nextTick(() => showBoardFromEntry({ kind: "count", id: index }));
  else bringBoardIntoView();
  const clue = counts.value[index];
  if (clue !== undefined) announce(`Showing count #${index + 1}: ${countShort(puzzle.value, clue, runInk.value)}`);
}

// ----- Path conditions: each is added, changed or removed in its own dialog, with its own board -----
const chains = computed(() => chainsOf(puzzle.value));
/** The condition being edited, by position, or a new one with an optional starting cell. */
const editingChain = shallowRef<{ index: number | null; start: number | null } | null>(null);

function addChain(start: number | null = null): void {
  if (mode.value !== "design") return;
  if (!asksColors(answerMode.value)) {
    announce("Path conditions compare colors, so they need a puzzle where players color cells. Choose Colors or Both to use them.");
    return;
  }
  if (tiles.value !== null) {
    announce("Path conditions are not used with tiles.");
    return;
  }
  if (chains.value.length >= MAX_CHAINS) {
    announce(`A puzzle can have at most ${MAX_CHAINS} path conditions. Remove one to add another.`);
    return;
  }
  if (start !== null && holeSet(puzzle.value).has(start)) {
    announce(`${cellName(puzzle.value.width, start)} is cut out, so a path cannot start there.`);
    return;
  }
  editingChain.value = { index: null, start };
}

function editChain(index: number): void {
  if (mode.value !== "design" || chains.value[index] === undefined) return;
  editingChain.value = { index, start: null };
}

function saveChain(clue: ChainClue): void {
  const editing = editingChain.value;
  editingChain.value = null;
  if (editing === null) return;
  const index = editing.index ?? chains.value.length;
  const next = withChainClue(puzzle.value, index, clue);
  const what = chainShort(puzzle.value.width, clue);
  if (puzzleKey(next) === key.value) {
    announce(editing.index === null ? "Path condition not added" : `Path condition #${index + 1} unchanged`);
    return;
  }
  commit(next, editing.index === null ? `Add path condition ${what}` : `Change path condition #${index + 1} to ${what}`);
  showChain(index, false);
}

function removeChain(index: number): void {
  const clue = chains.value[index];
  if (mode.value !== "design" || clue === undefined) return;
  if (editingChain.value !== null) editingChain.value = null;
  commit(withChainClue(puzzle.value, index, null), `Remove path condition #${index + 1}, ${chainShort(puzzle.value.width, clue)}`);
}

function removeEditedChain(): void {
  const editing = editingChain.value;
  editingChain.value = null;
  if (editing?.index !== null && editing?.index !== undefined) removeChain(editing.index);
}

function cancelChain(): void {
  const editing = editingChain.value;
  editingChain.value = null;
  if (editing !== null) announce(editing.index === null ? "Path condition not added" : `Path condition #${editing.index + 1} unchanged`);
}

/** The path condition picked out on the board and in the key. Showing one never changes a mark. */
const chainHighlight = ref<number | null>(null);
watch(puzzle, () => {
  // An edit can renumber the conditions, so the highlight would point at another one.
  chainHighlight.value = null;
}, { flush: "sync" });

function showChain(index: number | null, speak = true, fromKey = false): void {
  chainHighlight.value = index;
  if (index === null) return;
  countHighlight.value = null;
  // The key can run for several screens. Bring the highlight into view; from a key entry that
  // cannot stay in view, focus moves to the way back to it.
  if (fromKey) void nextTick(() => showBoardFromEntry({ kind: "chain", id: index }));
  else bringBoardIntoView();
  const clue = chains.value[index];
  if (speak && clue !== undefined) announce(`Showing path condition #${index + 1}: ${chainShort(puzzle.value.width, clue)}`);
}

// ----- Size differences: each side's clue is added, changed or removed in its own small dialog -----
const editingDifference = shallowRef<{
  a: number;
  b: number;
  name: string;
  difference: number | null;
  fixed: EdgeState | null;
} | null>(null);

function editDifference(edge: EdgeRef): void {
  const p = puzzle.value;
  if (mode.value !== "design") return;
  if (!asksBorders(answerMode.value)) {
    announce("Area differences compare regions, so they need a puzzle where players draw borders.");
    return;
  }
  editingDifference.value = {
    a: edge.a,
    b: edge.b,
    name: edgeName(p.width, edge.a, edge.b),
    difference: differenceClue(p, edge.a, edge.b),
    fixed: edgeClue(p, edge.a, edge.b),
  };
}

function saveDifference(difference: number): void {
  const editing = editingDifference.value;
  editingDifference.value = null;
  if (editing === null) return;
  if (editing.difference === difference) {
    announce(`Area difference on ${editing.name} unchanged`);
    return;
  }
  commit(
    withDifferenceClue(puzzle.value, editing.a, editing.b, difference),
    editing.difference === null
      ? `Set area difference ${difference} on ${editing.name}`
      : `Change area difference on ${editing.name} from ${editing.difference} to ${difference}`,
  );
}

function removeDifference(): void {
  const editing = editingDifference.value;
  editingDifference.value = null;
  if (editing === null || editing.difference === null) return;
  commit(
    withDifferenceClue(puzzle.value, editing.a, editing.b, null),
    `Remove area difference ${editing.difference} from ${editing.name}`,
  );
}

function cancelDifference(): void {
  const editing = editingDifference.value;
  editingDifference.value = null;
  if (editing !== null) announce(`Area difference on ${editing.name} unchanged`);
}

// ----- Row and column runs: every clue is edited in one dialog and saved as one step -----
const editingRuns = shallowRef<LineRef | null>(null);
const editingPicture = ref(false);

function savePicture(rows: RunLine[], columns: RunLine[], drawing: number[]): void {
  editingPicture.value = false;
  const next = withRunLines(puzzle.value, rows, columns);
  const previous = drawings.get(puzzle.value);
  // Two drawings can give exactly the same runs. Undo still needs to restore the previous drawing.
  if (previous?.length === drawing.length && previous.every((id, i) => id === drawing[i]) &&
      puzzleKey(next) === key.value) return;
  drawings.set(next, drawing);
  marks.set(next, attempt.value);
  replaceBoard(next, "Generate clues from picture");
}

function setRuns(enabled: boolean): void {
  const clues = runs.value === null ? 0 : cluedCount(runs.value);
  const label = enabled
    ? "Turn row and column runs on"
    : `Turn row and column runs off${clues > 0 ? ` (${plural(clues, "clue")})` : ""}`;
  commit(withRunsEnabled(puzzle.value, enabled), label);
}

function setRunInk(ink: CellColor): void {
  commit(withRunInk(puzzle.value, ink), `Store ink as ${ink}`);
}
// The chosen color clue keeps its role when ink changes color, including through undo.
watch(
  () => runs.value?.ink,
  (next, previous) => {
    if (next === undefined || previous === undefined || next === previous) return;
    if (cellChoice.value === "blue" || cellChoice.value === "yellow") cellChoice.value = cellChoice.value === "blue" ? "yellow" : "blue";
  },
);

function editRuns(line: LineRef = { axis: "row", index: 0 }): void {
  if (runs.value === null || mode.value !== "design") return;
  editingRuns.value = line;
}

/** A clue beside the board was chosen while designing. */
function onEditRun(axis: RunAxis, index: number): void {
  if (tileMode.value) editTileClues({ axis, index });
  else editRuns({ axis, index });
}

function runClueLabel(line: LineRef, clue: RunLine): string {
  const name = lineName(line);
  if (clue === null) return `Remove the clue from ${name}`;
  return clue.length === 0 ? `Mark ${name} with no ink` : `Set ${name} runs to ${clue.join(" ")}`;
}

function saveRuns(rows: RunLine[], columns: RunLine[]): void {
  editingRuns.value = null;
  const before = runs.value;
  if (before === null) return;
  const after = (line: LineRef): RunLine => (line.axis === "row" ? rows : columns)[line.index] ?? null;
  const changed = allLines(puzzle.value).filter((line) => !sameLine(clueOf(before, line), after(line)));
  const [first] = changed;
  if (first === undefined) {
    announce("Run clues unchanged");
    return;
  }
  const label = changed.length === 1 ? runClueLabel(first, after(first)) : `Change ${plural(changed.length, "run clue")}`;
  commit(withRunLines(puzzle.value, rows, columns), label);
}

function cancelRuns(): void {
  editingRuns.value = null;
  announce("Run clues unchanged");
}

// ----- Tiles: the palette and the clues are each edited in a dialog and saved as one step -----
const pendingTiles = shallowRef<{ enabled: boolean; losses: string[] } | null>(null);
const editingPalette = ref(false);
const editingTiles = shallowRef<LineRef | null>(null);

/** Turning tiles on or off replaces a whole layer of clues, so anything it removes is confirmed first. */
function requestTiles(enabled: boolean): void {
  if (enabled === (tiles.value !== null)) return;
  const losses = tileModeLosses(puzzle.value, enabled, markCounts(attempt.value));
  if (losses.length === 0) applyTiles(enabled);
  else pendingTiles.value = { enabled, losses };
}

function applyTiles(enabled: boolean): void {
  pendingTiles.value = null;
  const p = puzzle.value;
  commit(
    withTileRuns(p, enabled ? defaultTileRuns(p.width, p.height) : null),
    `Turn multicolor tiles ${enabled ? "on" : "off"}`,
  );
}

function cancelTiles(): void {
  pendingTiles.value = null;
  announce("Tiles unchanged");
}

function editPalette(): void {
  if (tiles.value === null || mode.value !== "design") return;
  editingPalette.value = true;
}

/** Names what a palette edit changed, for its undo label. */
function paletteLabel(before: TileRuns, after: TileRuns): string {
  const parts: string[] = [];
  if (before.background !== after.background) parts.push("change the background");
  const inksBefore = new Map(before.inks.map((ink) => [ink.id, ink]));
  const inksAfter = new Map(after.inks.map((ink) => [ink.id, ink]));
  for (const [id, ink] of inksAfter) {
    const old = inksBefore.get(id);
    if (old === undefined) parts.push(`add ink ${id}`);
    else if (old.color !== ink.color) parts.push(`recolor ink ${id}`);
  }
  for (const id of inksBefore.keys()) if (!inksAfter.has(id)) parts.push(`remove ink ${id}`);
  const tilesBefore = new Map(before.tiles.map((tile) => [tile.id, tile]));
  const tilesAfter = new Map(after.tiles.map((tile) => [tile.id, tile]));
  for (const [id, tile] of tilesAfter) {
    const old = tilesBefore.get(id);
    if (old === undefined) parts.push(`add tile ${id}`);
    else if (JSON.stringify(old) !== JSON.stringify(tile)) parts.push(`change tile ${id}`);
  }
  for (const id of tilesBefore.keys()) if (!tilesAfter.has(id)) parts.push(`remove tile ${id}`);
  const [first] = parts;
  if (parts.length === 1 && first !== undefined) return first.charAt(0).toUpperCase() + first.slice(1);
  return `Change the tile palette (${plural(parts.length, "change")})`;
}

function savePalette(next: TileRuns): void {
  editingPalette.value = false;
  const before = tiles.value;
  if (before === null) return;
  const updated = withTileRuns(puzzle.value, { ...before, background: next.background, inks: next.inks, tiles: next.tiles });
  if (puzzleKey(updated) === key.value) announce("Tile palette unchanged");
  else commit(updated, paletteLabel(before, next));
}

function cancelPalette(): void {
  editingPalette.value = false;
  announce("Tile palette unchanged");
}

function editTileClues(line: LineRef = { axis: "row", index: 0 }): void {
  if (tiles.value === null || mode.value !== "design") return;
  editingTiles.value = line;
}

function tileClueLabel(line: LineRef, clue: TileLine): string {
  const name = lineName(line);
  if (clue === null) return `Remove the clue from ${name}`;
  return clue.length === 0 ? `Mark ${name} with only background` : `Set ${name} tiles to ${tileClueText(clue)}`;
}

function saveTileClues(rows: TileLine[], columns: TileLine[]): void {
  editingTiles.value = null;
  const before = tiles.value;
  if (before === null) return;
  const after = (line: LineRef): TileLine => (line.axis === "row" ? rows : columns)[line.index] ?? null;
  const changed = allLines(puzzle.value).filter(
    (line) => !sameTileLine(tileLineClue(before, line.axis, line.index), after(line)),
  );
  const [first] = changed;
  if (first === undefined) {
    announce("Tile clues unchanged");
    return;
  }
  const label = changed.length === 1 ? tileClueLabel(first, after(first)) : `Change ${plural(changed.length, "tile clue")}`;
  commit(withTileLines(puzzle.value, rows, columns), label);
}

function cancelTileClues(): void {
  editingTiles.value = null;
  announce("Tile clues unchanged");
}

function setTitle(event: Event): void {
  const input = event.target as HTMLInputElement;
  const next = withTitle(puzzle.value, input.value);
  if (next.title !== input.value) input.value = next.title;
  commit(next, "Rename puzzle", "title");
}
function startBlank(): void {
  replaceBoard(blankPuzzle(puzzle.value.width, puzzle.value.height, answerMode.value), "Start a blank board");
}

function startExample(): void {
  replaceBoard(workedExample(), "Open the worked example");
}

// ----- Answer mode: switching away from a kind of answer removes its clues, after a warning -----
const MODE_NAMES: Record<AnswerMode, string> = { colors: "colors only", borders: "borders only", both: "colors and borders" };
const MODE_INTROS: Record<AnswerMode, string> = {
  colors: "Players will only color cells, so this puzzle loses:",
  borders: "Players will divide the board into regions, so this puzzle loses:",
  both: "Players will color cells instead of painting regions, so this puzzle loses:",
};
const pendingMode = shallowRef<{ mode: AnswerMode; losses: string[] } | null>(null);

function requestAnswerMode(next: AnswerMode): void {
  if (next === answerMode.value) return;
  const losses = modeChangeLosses(puzzle.value, next, markCounts(attempt.value));
  if (losses.length === 0) applyAnswerMode(next);
  else pendingMode.value = { mode: next, losses };
}

function applyAnswerMode(next: AnswerMode): void {
  pendingMode.value = null;
  commit(withAnswerMode(puzzle.value, next), `Switch to ${MODE_NAMES[next]}`);
}

function cancelAnswerMode(): void {
  pendingMode.value = null;
  announce("Answer mode unchanged");
}
function undo(): void {
  const label = history.undo();
  announce(label === null ? "Nothing to undo" : `Undid: ${label}`);
}
function redo(): void {
  const label = history.redo();
  announce(label === null ? "Nothing to redo" : `Redid: ${label}`);
}

function analyze(): void {
  // The worker receives a plain clone, never the reactive state.
  void analysis.run({ op: "solve", puzzle: clonePuzzle(puzzle.value) }, key.value);
}

// ----- Play -----
function playCell(id: number, action: CellAction): void {
  const p = puzzle.value;
  const name = cellName(p.width, id);
  if (holeSet(p).has(id)) return;
  if (!asksColors(answerMode.value)) {
    // Region strokes arrive separately; a cell action here is one the chosen tool cannot do.
    const tool = regionToolInfo(regionTool.value);
    announce(
      tool.kind === "paint" || tool.value === "erase-paint"
        ? `${tool.label} works on cells. Press Space or Enter on a cell to use it.`
        : `${tool.label} works on the lines between cells. Choose a paint to fill cells.`,
    );
    return;
  }
  if (tilePlay.value) {
    // Tile strokes arrive separately; these are the cell actions that map onto one.
    if (action === "primary") onTileStroke({ cells: [id], value: tileTool.value });
    else if (action === "clear") onTileStroke({ cells: [id], value: null });
    else announce(`${name}: choose a tile in the toolbar or in a clue beside the board, then select the cell.`);
    return;
  }
  const given = colorClue(p, id);
  if (given !== null) {
    announce(`${name} is a fixed ${given} clue`);
    return;
  }
  const current = attempt.value.colors.get(id) ?? null;
  let next: CellColor | null;
  if (action === "primary") next = current === null ? "blue" : current === "blue" ? "yellow" : null;
  else if (action === "blue" || action === "yellow") next = current === action ? null : action;
  else if (action === "clear") next = null;
  else return;
  attempt.value = withAttemptColor(attempt.value, id, next);
  announce(`${name} ${next ?? "uncolored"}`);
}

function playEdge(edge: EdgeRef, action: EdgeAction): void {
  const p = puzzle.value;
  const name = edgeName(p.width, edge.a, edge.b);
  if (!asksBorders(answerMode.value)) {
    const relation = relationClue(p, edge.a, edge.b);
    announce(
      relation === null
        ? "This puzzle asks only for colors. Select a cell to color it."
        : `Side ${name}: fixed clue, ${RELATION_TEXT[relation]}`,
    );
    return;
  }
  const given = edgeClue(p, edge.a, edge.b);
  if (given !== null) {
    announce(`Side ${name} is fixed ${given}`);
    return;
  }
  if (answerMode.value === "borders") {
    // Region strokes arrive separately; a side action here is one the chosen tool cannot do.
    const tool = regionToolInfo(regionTool.value);
    announce(
      tool.kind === "draw" || tool.value === "erase-border"
        ? `${tool.label} works on the lines between cells. Press Space or Enter on a side to use it.`
        : `${tool.label} works on cells. Choose Border to draw on the lines.`,
    );
    return;
  }
  if (action === "same" || action === "different" || action === "difference") return;
  const before = attempt.value;
  const current = before.borders.has(edge.key);
  const next = action === "primary" ? !current : action === "border";
  const after = withAttemptBorder(before, edge.key, next);
  // In run play every change of the marks is one step that undo can take back.
  if ((runPlay.value || tilePlay.value) && current !== next) recordMarks(before, after, `${next ? "Draw" : "Erase"} border ${name}`);
  else {
    attempt.value = after;
    announce(`Side ${name} ${next ? "border" : "open"}`);
  }
}

/** Names what a committed run stroke changed, for the announcement and the undo button. */
function runStrokeLabel(stroke: RunStroke, before: Attempt, after: Attempt): string {
  const cells = stroke.cells.filter((id) => before.colors.get(id) !== after.colors.get(id));
  const what = cells.length === 1 ? cellName(puzzle.value.width, cells[0]!) : plural(cells.length, "cell");
  if (stroke.tool === "ink") return `Ink ${what}`;
  return stroke.tool === "background" ? `Mark ${what} background` : `Erase ${what}`;
}

/** Why a run stroke on one cell left the marks as they were, or `null` for a longer gesture. */
function runUnchangedReason(stroke: RunStroke): string | null {
  const p = puzzle.value;
  const [id] = stroke.cells;
  const current = runs.value;
  if (stroke.cells.length !== 1 || id === undefined || current === null || holeSet(p).has(id)) return null;
  const name = cellName(p.width, id);
  const given = colorClue(p, id);
  if (given !== null) return `${name} is fixed ${toolForColor(current, given)}`;
  const mark = attempt.value.colors.get(id);
  return `${name} is already ${mark === undefined ? "undecided" : toolForColor(current, mark)}`;
}

/** Commits one run gesture as one undoable step and checks the result when blanks are background. */
function onRunStroke(stroke: RunStroke): void {
  stroking.value = false;
  if (!runPlay.value) return;
  const before = attempt.value;
  const after = applyRunStroke(puzzle.value, before, stroke);
  if (after === before) {
    const reason = runUnchangedReason(stroke);
    if (reason !== null) announce(reason);
    return;
  }
  recordMarks(before, after, runStrokeLabel(stroke, before, after));
}

/** Names what a committed tile stroke changed, for the announcement and the undo button. */
function tileStrokeLabel(stroke: TileStroke, before: Attempt, after: Attempt): string {
  const cells = stroke.cells.filter((id) => before.tiles.get(id) !== after.tiles.get(id));
  const what = cells.length === 1 ? cellName(puzzle.value.width, cells[0]!) : plural(cells.length, "cell");
  if (stroke.value === null) return `Erase ${what}`;
  return stroke.value === BACKGROUND ? `Mark ${what} background` : `Place tile ${stroke.value} on ${what}`;
}

/** Why a tile stroke on one cell left the marks as they were, or `null` for a longer gesture. */
function tileUnchangedReason(stroke: TileStroke): string | null {
  const p = puzzle.value;
  const [id] = stroke.cells;
  const runs = tiles.value;
  if (stroke.cells.length !== 1 || id === undefined || runs === null || holeSet(p).has(id)) return null;
  const name = cellName(p.width, id);
  const given = tileClue(p, id);
  if (given !== null) return `${name} is fixed ${valueName(given)}`;
  const mark = attempt.value.tiles.get(id);
  return `${name} is already ${mark === undefined ? "undecided" : valueName(mark)}`;
}

/** Commits one tile gesture as one undoable step and checks the result when blanks are background. */
function onTileStroke(stroke: TileStroke): void {
  stroking.value = false;
  if (!tilePlay.value) return;
  const before = attempt.value;
  const after = applyTileStroke(puzzle.value, before, stroke);
  if (after === before) {
    const reason = tileUnchangedReason(stroke);
    if (reason !== null) announce(reason);
    return;
  }
  recordMarks(before, after, tileStrokeLabel(stroke, before, after));
}

/** A tile in a clue beside the board was chosen while playing: it becomes the tool, no cell changes. */
function onPickTile(value: string): void {
  if (!tilePlay.value) return;
  tileTool.value = value;
  announce(`Tool: ${tileToolName(value)}`);
}

/** Makes a play edit one undoable step, announces it, and checks it if it may finish the puzzle. */
function recordMarks(before: Attempt, after: Attempt, label: string): void {
  attempt.value = after;
  playHistory.record({ before, after, label, kind: "stroke" });
  announce(label);
  autoCheck();
}

const plural = (count: number, noun: string): string => `${count} ${noun}${count === 1 ? "" : "s"}`;

/** Names what a committed stroke changed, for the announcement and the undo button. */
function strokeLabel(stroke: RegionStroke, before: Attempt, after: Attempt): string {
  const width = puzzle.value.width;
  if (stroke.kind === "paint") {
    const cells = stroke.cells.filter((id) => before.paint.get(id) !== after.paint.get(id));
    const what = cells.length === 1 ? cellName(width, cells[0]!) : plural(cells.length, "cell");
    return stroke.value === null ? `Erase paint from ${what}` : `Paint ${what} ${paintName(stroke.value)}`;
  }
  const edges = stroke.edges.filter((edge) => before.borders.has(edge) !== after.borders.has(edge));
  const verb = stroke.value ? "Draw" : "Erase";
  if (edges.length !== 1) return `${verb} ${plural(edges.length, "border")}`;
  const [a, b] = edges[0]!.split("-").map(Number);
  return `${verb} border ${edgeName(width, a ?? 0, b ?? 0)}`;
}

/** Why a single-mark stroke left the marks as they were, or `null` for a longer gesture. */
function unchangedReason(stroke: RegionStroke): string | null {
  const p = puzzle.value;
  if (stroke.kind === "paint") {
    const [id] = stroke.cells;
    if (stroke.cells.length !== 1 || id === undefined) return null;
    const paint = attempt.value.paint.get(id);
    return `${cellName(p.width, id)} is ${paint === undefined ? "not painted" : `already ${paintName(paint)}`}`;
  }
  const [key] = stroke.edges;
  if (stroke.edges.length !== 1 || key === undefined) return null;
  const [a, b] = key.split("-").map(Number);
  const name = edgeName(p.width, a ?? 0, b ?? 0);
  const given = edgeClue(p, a ?? 0, b ?? 0);
  if (given !== null) return `Side ${name} is fixed ${given}`;
  return `Side ${name} is already ${attempt.value.borders.has(key) ? "a border" : "open"}`;
}

function onStrokeStart(): void {
  stroking.value = true;
  discardChecks();
}

/** Commits one gesture as one undoable step and checks the result when it can be read. */
function onStroke(stroke: RegionStroke): void {
  stroking.value = false;
  if (!regionPlay.value) return;
  const before = attempt.value;
  const after = applyRegionStroke(puzzle.value, before, stroke);
  if (after === before) {
    const reason = unchangedReason(stroke);
    if (reason !== null) announce(reason);
    return;
  }
  recordMarks(before, after, strokeLabel(stroke, before, after));
}

/**
 * Checks the marks unasked once they can be read as a whole answer: in region play once they
 * describe one partition and the player has shown a boundary, and in a fully clued run puzzle once
 * the ink matches every clue, with the blanks read as background. Only success is reported: an
 * unfinished answer is not called wrong after every stroke. The engine decides; nothing is solved.
 */
function autoCheck(): void {
  if (isAttemptEmpty(attempt.value) || solvedAttempt.value === attempt.value) return;
  if (regionPlay.value) {
    const reading = readRegions(puzzle.value, attempt.value);
    if (reading.problem !== null || !reading.autoCheck) return;
    void autoChecking.run({ op: "check", puzzle: clonePuzzle(puzzle.value), answer: reading.answer }, key.value);
  } else if (runAuto.value) {
    if (!allRunsSatisfied(puzzle.value, attempt.value)) return;
    const built = attemptToAnswer(puzzle.value, withBlanksAsBackground(puzzle.value, attempt.value).attempt);
    if (!built.complete) return;
    void autoChecking.run({ op: "check", puzzle: clonePuzzle(puzzle.value), answer: built.answer }, key.value);
  } else if (tileAuto.value) {
    // In Both the drawn borders are part of the answer; the engine decides whether they pass too.
    if (!allTileRunsSatisfied(puzzle.value, attempt.value)) return;
    const built = attemptToAnswer(puzzle.value, attempt.value, true);
    if (!built.complete) return;
    void autoChecking.run({ op: "check", puzzle: clonePuzzle(puzzle.value), answer: built.answer }, key.value);
  }
}

/** Moves to the marks before or after a step. Only reverting or repeating a stroke counts as an edit. */
function travel(step: PlayStep, marks: Attempt, verb: "Undid" | "Redid"): void {
  attempt.value = marks;
  // Clearing again offers the marks back, just as Reset does; so does undoing their return.
  if (step.kind === "reset" && verb === "Redid") clearedAttempt.value = step.before;
  if (step.kind === "restore" && verb === "Undid") clearedAttempt.value = step.after;
  announce(`${verb}: ${step.label}`);
  if (step.kind === "stroke") autoCheck();
}

function undoStroke(): void {
  const step = playHistory.undo();
  if (step === null) announce("Nothing to undo");
  else travel(step, step.before, "Undid");
}

function redoStroke(): void {
  const step = playHistory.redo();
  if (step === null) announce("Nothing to redo");
  else travel(step, step.after, "Redid");
}

function checkAnswer(): void {
  checking.clear();
  autoChecking.clear();
  regionProblem.value = null;
  checkFilled.value = 0;
  if (answerMode.value === "borders") {
    const reading = readRegions(puzzle.value, attempt.value);
    if (reading.problem !== null) {
      regionProblem.value = reading.problem;
      return;
    }
    void checking.run({ op: "check", puzzle: clonePuzzle(puzzle.value), answer: reading.answer }, key.value);
    return;
  }
  let built = attemptToAnswer(puzzle.value, attempt.value);
  if (!built.complete && tileAuto.value) {
    // Test the tiles as placed, with every blank read as background, never filled by search.
    const missing = built.uncolored.length;
    built = attemptToAnswer(puzzle.value, attempt.value, true);
    checkFilled.value = missing;
  } else if (!built.complete && runAuto.value) {
    // Test the picture as drawn. A missing run will fail the check, never be filled by search.
    const completed = withBlanksAsBackground(puzzle.value, attempt.value);
    built = attemptToAnswer(puzzle.value, completed.attempt);
    checkFilled.value = completed.filled;
  }
  if (!built.complete) {
    uncolored.value = built.uncolored;
    return;
  }
  uncolored.value = null;
  void checking.run({ op: "check", puzzle: clonePuzzle(puzzle.value), answer: built.answer }, key.value);
}

function resetAttempt(): void {
  if (isAttemptEmpty(attempt.value)) {
    announce("There are no marks to clear");
    return;
  }
  const previous = attempt.value;
  const cleared = emptyAttempt();
  attempt.value = cleared;
  clearedAttempt.value = previous;
  // Marks brought back are not announced as solved again; the player can check them.
  solvedAttempt.value = null;
  if (strokePlay.value) playHistory.record({ before: previous, after: cleared, label: "Clear all marks", kind: "reset" });
  announce("Marks cleared");
}

function restoreAttempt(): void {
  if (clearedAttempt.value === null) return;
  const last = playHistory.last.value;
  if (strokePlay.value && last?.kind === "reset" && last.after === attempt.value && last.before === clearedAttempt.value) {
    // Bringing marks back right after clearing them is the same as undoing the reset.
    playHistory.undo();
    attempt.value = last.before;
  } else {
    const before = attempt.value;
    const restored = sanitizeAttempt(puzzle.value, clearedAttempt.value);
    attempt.value = restored;
    if (strokePlay.value) playHistory.record({ before, after: restored, label: "Bring back cleared marks", kind: "restore" });
  }
  clearedAttempt.value = null;
  announce("Marks restored");
}

function setMode(next: Mode): void {
  if (mode.value === next) return;
  mode.value = next;
  stroking.value = false;
  checking.clear();
  autoChecking.clear();
  solvedAttempt.value = null;
  uncolored.value = null;
  regionProblem.value = null;
  checkFilled.value = 0;
  announce(next === "play" ? "Play mode. Givens are locked." : "Design mode");
}

function onCell(id: number, action: CellAction): void {
  if (mode.value === "design") designCell(id, action);
  else playCell(id, action);
}
function onEdge(edge: EdgeRef, action: EdgeAction): void {
  if (mode.value === "design") designEdge(edge, action);
  else playEdge(edge, action);
}

// ----- Files -----
function exportFile(): void {
  try {
    const name = downloadPuzzle(puzzle.value);
    announce(`Saved ${name}`);
    notify("info", "Puzzle file saved.", `“${name}” went to your downloads. Anyone can open it here to play.`);
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error);
    notify("error", "The puzzle file could not be created.", detail);
  }
}

function openPuzzle(opened: Puzzle): void {
  replaceBoard(opened, `Open “${opened.title}”`);
  checking.clear();
  setMode("play");
  notices.value = notices.value.filter((notice) => notice.tone === "error" && !notice.title.startsWith("Could not open"));
  notify("info", `Opened “${opened.title}”.`, "You are in play mode. Switch to Design to edit or undo the import.");
}

function openError(message: string, name: string): void {
  notify("error", `Could not open “${name}”.`, message);
}

function startPuzzle(next: Puzzle): void {
  setMode("design");
  replaceBoard(next, `Start “${next.title || "Untitled puzzle"}”`);
  notices.value = notices.value.filter((notice) => notice.tone === "error");
  void nextTick(() => board.value?.focus());
}

defineExpose({ openPuzzle, startPuzzle });

// ----- Global shortcuts -----
function isTyping(target: EventTarget | null): boolean {
  return target instanceof HTMLElement && (target.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName));
}
/** A play tool is a radio button, which takes no typing, so shortcuts still apply while it has focus. */
function isChoice(target: EventTarget | null): boolean {
  return target instanceof HTMLInputElement && target.type === "radio";
}

/** Undo, redo and tool digits while playing with strokes, in region or run play. */
function onStrokeKeydown(event: KeyboardEvent, modifier: boolean): void {
  if (event.altKey || event.defaultPrevented) return;
  if (modifier) {
    const letter = event.key.toLowerCase();
    if (letter === "z" && !event.shiftKey) {
      event.preventDefault();
      undoStroke();
    } else if ((letter === "z" && event.shiftKey) || letter === "y") {
      event.preventDefault();
      redoStroke();
    }
    return;
  }
  if (tilePlay.value) {
    const runs = tiles.value;
    const chosen = runs === null || event.shiftKey ? undefined : tileToolForKey(runs, event.key);
    if (chosen === undefined) return;
    event.preventDefault();
    tileTool.value = chosen.value;
    announce(`Tool: ${chosen.label}`);
    return;
  }
  if (runPlay.value) {
    const chosen = runToolForKey(event.key);
    if (chosen === null) return;
    event.preventDefault();
    runTool.value = chosen.value;
    announce(`Tool: ${chosen.label}`);
    return;
  }
  const chosen = regionToolForKey(event.key);
  if (chosen === null) return;
  event.preventDefault();
  regionTool.value = chosen.value;
  announce(`Tool: ${chosen.label}`);
}

function onGlobalKeydown(event: KeyboardEvent): void {
  // While a dialog is open, its own controls have the keyboard.
  if (document.querySelector("dialog[open]")) return;
  const modifier = event.ctrlKey || event.metaKey;
  if (strokePlay.value) {
    if (!isTyping(event.target) || isChoice(event.target)) onStrokeKeydown(event, modifier);
    return;
  }
  if (isTyping(event.target)) return;
  if (mode.value === "design" && modifier && !event.altKey) {
    const letter = event.key.toLowerCase();
    if (letter === "z" && !event.shiftKey) {
      event.preventDefault();
      undo();
    } else if ((letter === "z" && event.shiftKey) || letter === "y") {
      event.preventDefault();
      redo();
    }
    return;
  }
  if (mode.value === "design" && !modifier && !event.altKey) {
    const palette = tiles.value;
    if (tileMode.value && palette !== null && (event.key === "[" || event.key === "]")) {
      event.preventDefault();
      tileChoice.value = cycleTileValue(palette, tileChoice.value, event.key === "]" ? 1 : -1);
      cellTool.value = "tile";
      announce(`Fixed tile: ${valueLabel(tileChoice.value)}`);
      return;
    }
    const chosen = toolForKey(event.key, runs.value?.ink ?? null, tileMode.value);
    if (chosen === null) return;
    event.preventDefault();
    const availableWith = (withTiles: boolean): boolean =>
      chosen.group === "cell"
        ? cellToolAvailable(chosen.tool.value, answerMode.value, withTiles)
        : sideToolAvailable(chosen.tool.value, answerMode.value, withTiles);
    if (!availableWith(tileMode.value)) {
      announce(
        tileMode.value && availableWith(false)
          ? `${chosen.tool.label} is not used with tiles`
          : `${chosen.tool.label} is not used when players answer with ${MODE_NAMES[answerMode.value]}`,
      );
      return;
    }
    if (chosen.group === "cell") cellTool.value = chosen.tool.value;
    else sideTool.value = chosen.tool.value;
    announce(`${chosen.group === "cell" ? "Cell" : "Side"} tool: ${chosen.tool.label}`);
  }
}

// ----- Layout -----
// Matches the single-column breakpoint in styles.css. Wide screens show the controls atop the side panel.
const wideQuery = window.matchMedia("(min-width: 961px)");
const wideLayout = ref(wideQuery.matches);
const dock = ref<HTMLElement | null>(null);
const details = ref<HTMLElement | null>(null);
const references = ref<HTMLElement | null>(null);
function onLayoutChange(event: MediaQueryListEvent): void {
  // Moving an element between layouts drops focus. Keep the same control visible and focused.
  const active = document.activeElement;
  wideLayout.value = event.matches;
  if (!(active instanceof HTMLElement)) return;
  if (dock.value?.contains(active) || references.value?.contains(active) || details.value?.contains(active)) {
    void nextTick(() => {
      const target = active.isConnected ? active : dock.value?.querySelector("button");
      target?.focus({ preventScroll: true });
      target?.scrollIntoView({ block: "nearest", inline: "nearest" });
    });
  }
}
onActivated(() => {
  wideLayout.value = wideQuery.matches;
  wideQuery.addEventListener("change", onLayoutChange);
  window.addEventListener("keydown", onGlobalKeydown);
});
function detach(): void {
  wideQuery.removeEventListener("change", onLayoutChange);
  window.removeEventListener("keydown", onGlobalKeydown);
}
onBeforeUnmount(detach);
onDeactivated(() => {
  detach();
  for (const task of [analysis, checking, autoChecking]) {
    if (task.state.value.phase === "running") task.cancel();
  }
});

/** Follows the link below the controls to the rules or settings, and moves focus there for keyboard users. */
function showDetails(event: MouseEvent): void {
  event.preventDefault();
  details.value?.scrollIntoView({ block: "start" });
  details.value?.focus({ preventScroll: true });
}

const titleLength = computed(() => scalarLength(puzzle.value.title));
/** What I does on a cell, which depends on the clues the puzzle can have. */
const inspectHelp = computed(() => {
  const shapes = asksBorders(answerMode.value);
  const colors = asksColors(answerMode.value);
  const countsToo = colors && (counts.value.length > 0 || mode.value === "design");
  const chainsToo = colors && (chains.value.length > 0 || mode.value === "design");
  const lines = countsToo && chainsToo ? "counts and path conditions" : chainsToo ? "path conditions" : "counts";
  if (shapes && (countsToo || chainsToo)) return `On a cell: read its shape and ${lines} and show them in the keys`;
  if (countsToo || chainsToo) return `On a cell: read the ${lines} through it and show them on the board, again for the next`;
  return "On a cell: read its shape and show it in the key";
});
const boardLabel = computed(
  () =>
    `${mode.value === "design" ? "Design board" : "Play board"}, ${plural(puzzle.value.width, "column")} by ${plural(puzzle.value.height, "row")}`,
);
</script>

<template>
  <a class="skip-link" href="#board" @click.prevent="board?.focus()">Skip to the board</a>
  <div class="app" :data-mode="mode" :style="board?.footprint">
    <AppHeader
      family="grid"
      :title="puzzle.title"
      :mode="mode"
      :save-state="saveState"
      @mode="setMode"
      @switch="emit('switch')"
      @open="emit('open', $event)"
      @open-error="openError"
      @save="exportFile"
    />

    <div class="notices" aria-live="polite">
      <div v-if="!saveState.ok" class="notice notice--error" role="alert" data-testid="save-error">
        <AppIcon name="alert" />
        <p>
          <strong>Your draft is not being saved.</strong> {{ saveState.message }} Use <em>Save file</em> to keep a
          copy before closing this page.
        </p>
      </div>
      <div
        v-for="notice in notices"
        :key="notice.id"
        class="notice"
        :class="`notice--${notice.tone}`"
        :role="notice.tone === 'error' ? 'alert' : undefined"
        :data-testid="`notice-${notice.tone}`"
      >
        <AppIcon :name="notice.tone === 'error' ? 'alert' : 'info'" />
        <p><strong>{{ notice.title }}</strong> {{ notice.text }}</p>
        <button type="button" class="icon-button icon-button--small" aria-label="Dismiss" @click="dismiss(notice.id)">
          <AppIcon name="close" />
        </button>
      </div>
    </div>

    <main class="workspace">
      <section
        id="board-stage"
        class="stage"
        :aria-labelledby="mode === 'play' ? 'puzzle-title' : undefined"
        :aria-label="mode === 'design' ? 'Puzzle editor' : undefined"
      >
        <div class="stage__head">
          <p class="eyebrow">
            {{ mode === "design" ? "Designing" : "Playing" }} · {{ puzzle.width }} × {{ puzzle.height }}
            <span v-if="solved" class="eyebrow__solved" data-testid="solved-badge">· <AppIcon name="check" /> Solved</span>
          </p>
          <h1 v-if="mode === 'play'" id="puzzle-title" class="puzzle-title">{{ puzzle.title || "Untitled puzzle" }}</h1>
          <div v-else class="title-field">
            <label for="title-input" class="visually-hidden">Puzzle title</label>
            <input
              id="title-input"
              class="puzzle-title puzzle-title--input"
              :value="puzzle.title"
              placeholder="Untitled puzzle"
              autocomplete="off"
              spellcheck="false"
              @input="setTitle"
            />
            <span class="title-field__count tabular" :class="{ 'is-near': titleLength > MAX_TITLE_LENGTH - 10 }" aria-hidden="true">
              {{ titleLength }}/{{ MAX_TITLE_LENGTH }}
            </span>
          </div>
        </div>

        <ToolPalette
          v-if="mode === 'design'"
          v-model:cell-tool="cellTool"
          v-model:side-tool="sideTool"
          v-model:tile-value="tileChoice"
          :answer-mode="answerMode"
          :ink="runs?.ink ?? null"
          :tiles="tileMode ? tiles : null"
          @draw-picture="editingPicture = true"
          :can-undo="history.canUndo.value"
          :can-redo="history.canRedo.value"
          :undo-label="history.undoLabel.value"
          :redo-label="history.redoLabel.value"
          @undo="undo"
          @redo="redo"
        />
        <RegionToolbar
          v-else-if="regionPlay"
          v-model:tool="regionTool"
          :can-undo="playHistory.canUndo.value"
          :can-redo="playHistory.canRedo.value"
          :undo-label="playHistory.undoLabel.value"
          :redo-label="playHistory.redoLabel.value"
          @undo="undoStroke"
          @redo="redoStroke"
        />
        <TileToolbar
          v-else-if="tilePlay && tiles"
          v-model:tool="tileTool"
          :runs="tiles"
          :borders="answerMode === 'both'"
          :can-undo="playHistory.canUndo.value"
          :can-redo="playHistory.canRedo.value"
          :undo-label="playHistory.undoLabel.value"
          :redo-label="playHistory.redoLabel.value"
          @undo="undoStroke"
          @redo="redoStroke"
        />
        <RunToolbar
          v-else-if="runPlay"
          v-model:tool="runTool"
          :borders="answerMode === 'both'"
          :can-undo="playHistory.canUndo.value"
          :can-redo="playHistory.canRedo.value"
          :undo-label="playHistory.undoLabel.value"
          :redo-label="playHistory.redoLabel.value"
          @undo="undoStroke"
          @redo="redoStroke"
        />
        <p v-else class="play-hint" data-testid="play-hint">
          <template v-if="asksColors(answerMode)">Tap a cell to cycle <strong>blue → yellow → blank</strong>.</template>
          <template v-if="answerMode === 'both'">{{ " " }}</template>
          <template v-if="asksBorders(answerMode)">Tap the line between two cells to draw or erase a border.</template>
        </p>

        <div id="board" class="board-frame" :class="{ 'is-solved': solved }">
          <BoardView
            ref="board"
            :puzzle="puzzle"
            :mode="mode"
            :attempt="attempt"
            :region-tool="regionPlay ? regionTool : undefined"
            :run-tool="runPlay ? runTool : undefined"
            :tile-tool="tilePlay ? tileTool : undefined"
            :shape-highlight="shapeHighlight"
            :count-highlight="countHighlight"
            :chain-highlight="chainHighlight"
            :label="boardLabel"
            described-by="keyboard-help"
            @cell="onCell"
            @edge="onEdge"
            @stroke-start="onStrokeStart"
            @stroke-end="stroking = false"
            @stroke="onStroke"
            @run-stroke="onRunStroke"
            @tile-stroke="onTileStroke"
            @pick-tile="onPickTile"
            @edit-run="onEditRun"
            @inspect="inspectCell"
            @count-label="onCountLabel"
          />
        </div>

        <!-- The turn's controls follow the board. On wide screens the same instance moves to the top of the side panel. -->
        <Teleport to="#board-controls-slot" defer :disabled="!wideLayout">
          <div ref="dock" class="dock" data-testid="board-controls">
            <AnalysisPanel
              v-if="mode === 'design'"
              :puzzle="puzzle"
              :state="analysis.state.value"
              :puzzle-key="key"
              @analyze="analyze"
              @cancel="analysis.cancel"
            />
            <PlayPanel
              v-else
              :puzzle="puzzle"
              :attempt="attempt"
              :state="checking.state.value"
              :uncolored="uncolored"
              :problem="regionProblem"
              :solved="solved"
              :filled="checkFilled"
              :can-restore="clearedAttempt !== null"
              @check="checkAnswer"
              @reset="resetAttempt"
              @restore="restoreAttempt"
            />
            <WrittenHints
              :puzzle="puzzle"
              :mode="mode"
              @save="commit(withAuthorHints(puzzle, $event), 'Edit author hints')"
            />
            <a v-if="!wideLayout" class="dock__more" href="#puzzle-details" data-testid="details-link" @click="showDetails">
              {{ mode === "design" ? "Board, answer and rule settings" : "Read the rules" }}
            </a>
          </div>
        </Teleport>
      </section>

      <!-- Keep the wide-screen controls ahead of potentially hundreds of key buttons in tab order. -->
      <aside
        id="puzzle-details"
        ref="details"
        class="panel"
        tabindex="-1"
        :aria-label="mode === 'design' ? 'Puzzle settings and analysis' : 'Play controls'"
      >
        <div id="board-controls-slot" class="dock-slot" />
        <button v-if="!wideLayout" type="button" class="button button--quiet panel__back" @click="returnToBoard">
          Back to board
        </button>
        <RulesPanel
          v-if="mode === 'design'"
          :puzzle="puzzle"
          @resize="resize"
          @rules="setRules"
          @answer-mode="requestAnswerMode"
          @blank="startBlank"
          @example="startExample"
          @edit-shape="editShape"
          @remove-shape="removeShape"
          @runs="setRuns"
          @run-ink="setRunInk"
          @edit-runs="editRuns()"
          @add-count="addCount()"
          @add-chain="addChain()"
          @tiles="requestTiles"
          @edit-palette="editPalette"
          @edit-tiles="editTileClues()"
        />
        <PlayRules v-else :puzzle="puzzle" />
      </aside>

      <!-- On narrow screens the keys follow the actions in both visual and keyboard order. -->
      <Teleport to="#board-stage" defer :disabled="wideLayout">
        <div ref="references" class="references">
          <ClueNav
            :puzzle="puzzle"
            :shape-highlight="shapeHighlight"
            :count-highlight="countHighlight"
            :chain-highlight="chainHighlight"
            @clear="clearHighlight"
          />

          <BoardLegend :mode="mode" :puzzle="puzzle" />

          <ShapeKey
            :puzzle="puzzle"
            :mode="mode"
            :highlight="shapeHighlight"
            @highlight="showShape"
            @edit="editShapeClue"
            @board="returnToBoard"
          />

          <CountKey
            :puzzle="puzzle"
            :mode="mode"
            :attempt="attempt"
            :highlight="countHighlight"
            @highlight="showCount($event, true)"
            @edit="editCount"
            @remove="removeCount"
            @board="returnToBoard"
          />

          <ChainKey
            :puzzle="puzzle"
            :mode="mode"
            :attempt="attempt"
            :highlight="chainHighlight"
            @highlight="showChain($event, true, true)"
            @edit="editChain"
            @remove="removeChain"
            @board="returnToBoard"
          />

          <details class="keyboard-help">
            <summary><AppIcon name="keyboard" /> Keyboard controls</summary>
            <dl v-if="mode === 'design' && tileMode" id="keyboard-help">
              <div><dt>Arrows</dt><dd>Move between cells</dd></div>
              <div v-if="asksBorders(answerMode)"><dt>Shift + Arrow</dt><dd>Select the side in that direction</dd></div>
              <div><dt>Space / Enter</dt><dd>Apply the cell or side tool</dd></div>
              <div><dt>[ / ]</dt><dd>Choose the previous or next fixed tile</dd></div>
              <div v-if="asksBorders(answerMode)"><dt>B / O</dt><dd>On a side: fix a border or keep it open</dd></div>
              <div><dt>X</dt><dd>Cut out or restore a cell</dd></div>
              <div v-if="asksBorders(answerMode)"><dt>A</dt><dd>Add, change or remove the cell's area size</dd></div>
              <div v-if="asksBorders(answerMode)"><dt>S</dt><dd>On a cell: add, change or remove its shape</dd></div>
              <div v-if="asksBorders(answerMode)"><dt>I</dt><dd>{{ inspectHelp }}</dd></div>
              <div v-if="asksBorders(answerMode)"><dt>G</dt><dd>On a side: add, change or remove its area difference</dd></div>
              <div><dt>Delete</dt><dd>Clear the cell's fixed tile{{ asksBorders(answerMode) ? ", or every clue on the side" : "" }}</dd></div>
              <div><dt>1 / 3 / 4</dt><dd>Choose Fixed tile, Cut / restore or Erase</dd></div>
              <div v-if="asksBorders(answerMode)"><dt>5 / 8 / 9 / 0 / H</dt><dd>Choose a side tool, Area size, Area difference or Cell shape</dd></div>
              <div><dt>Tile clues</dt><dd>Select a clue beside the board to edit every clue</dd></div>
              <div><dt>Ctrl + Z / Ctrl + Shift + Z</dt><dd>Undo / redo</dd></div>
            </dl>
            <dl v-else-if="mode === 'design'" id="keyboard-help">
              <div><dt>Arrows</dt><dd>Move between cells</dd></div>
              <div><dt>Shift + Arrow</dt><dd>Select the side in that direction</dd></div>
              <div><dt>Space / Enter</dt><dd>Apply the cell or side tool</dd></div>
              <div v-if="runs"><dt>B / Y</dt><dd>On a cell: fix it blue ({{ toolForColor(runs, "blue") }}) or yellow ({{ toolForColor(runs, "yellow") }})</dd></div>
              <div v-else-if="asksColors(answerMode)"><dt>B / Y</dt><dd>On a cell: fix it blue or yellow</dd></div>
              <div v-if="asksBorders(answerMode)"><dt>B / O</dt><dd>On a side: fix a border or keep it open</dd></div>
              <div v-if="asksColors(answerMode)"><dt>S / D</dt><dd>On a side: same or different colors</dd></div>
              <div><dt>X</dt><dd>Cut out or restore a cell</dd></div>
              <div v-if="asksBorders(answerMode)"><dt>A</dt><dd>Add, change or remove the cell's area size</dd></div>
              <div v-if="asksBorders(answerMode)"><dt>S</dt><dd>On a cell: add, change or remove its shape</dd></div>
              <div v-if="asksColors(answerMode)"><dt>C</dt><dd>On a cell: add a count clue with a path starting there</dd></div>
              <div v-if="asksColors(answerMode)"><dt>P</dt><dd>On a cell: add a path condition starting there</dd></div>
              <div v-if="asksBorders(answerMode) || counts.length > 0 || chains.length > 0"><dt>I</dt><dd>{{ inspectHelp }}</dd></div>
              <div v-if="asksBorders(answerMode)"><dt>G</dt><dd>On a side: add, change or remove its area difference</dd></div>
              <div v-if="asksColors(answerMode) && asksBorders(answerMode)">
                <dt>Delete</dt><dd>Clear the cell's color clue, or its area size with Area size chosen, or every clue on the side</dd>
              </div>
              <div v-else><dt>Delete</dt><dd>Clear the cell or every clue on the side</dd></div>
              <div><dt>1 – 4 / 5 – 8</dt><dd>Choose a cell tool / side tool</dd></div>
              <div v-if="asksBorders(answerMode)"><dt>9 / 0 / H</dt><dd>Choose Area size / Area difference / Cell shape</dd></div>
              <div v-if="runs"><dt>Run clues</dt><dd>Select a clue beside the board to edit every clue</dd></div>
              <div><dt>Ctrl + Z / Ctrl + Shift + Z</dt><dd>Undo / redo</dd></div>
            </dl>
            <dl v-else-if="tilePlay && tiles" id="keyboard-help">
              <div><dt>Arrows</dt><dd>Move between cells</dd></div>
              <div><dt>Space / Enter</dt><dd>Use the chosen tool on the cell</dd></div>
              <div><dt>Delete</dt><dd>Erase the cell</dd></div>
              <div><dt>1 – {{ Math.min(9, tiles.tiles.length) }}</dt><dd>Choose a tile, in palette order</dd></div>
              <div><dt>0 / E</dt><dd>Choose background / erase</dd></div>
              <div><dt>Clues</dt><dd>Select a tile in a clue beside the board to choose it</dd></div>
              <template v-if="answerMode === 'both'">
                <div><dt>I</dt><dd>{{ inspectHelp }}</dd></div>
                <div><dt>Shift + Arrow</dt><dd>Select the side in that direction</dd></div>
                <div><dt>Space / Enter</dt><dd>On a side: draw or erase a border</dd></div>
              </template>
              <div><dt>Ctrl + Z / Ctrl + Shift + Z</dt><dd>Undo / redo a stroke</dd></div>
            </dl>
            <dl v-else-if="runPlay && runs" id="keyboard-help">
              <div><dt>Arrows</dt><dd>Move between cells</dd></div>
              <div><dt>Space / Enter</dt><dd>Use the chosen tool on the cell</dd></div>
              <div><dt>Delete</dt><dd>Erase the cell</dd></div>
              <div><dt>B / Y</dt><dd>Mark the cell blue ({{ toolForColor(runs, "blue") }}) or yellow ({{ toolForColor(runs, "yellow") }})</dd></div>
              <div><dt>1 – 3</dt><dd>Choose ink, background, or erase</dd></div>
              <div v-if="answerMode !== 'both' && (counts.length > 0 || chains.length > 0)"><dt>I</dt><dd>{{ inspectHelp }}</dd></div>
              <template v-if="answerMode === 'both'">
                <div><dt>I</dt><dd>{{ inspectHelp }}</dd></div>
                <div><dt>Shift + Arrow</dt><dd>Select the side in that direction</dd></div>
                <div><dt>Space / Enter</dt><dd>On a side: draw or erase a border</dd></div>
              </template>
              <div><dt>Ctrl + Z / Ctrl + Shift + Z</dt><dd>Undo / redo a stroke</dd></div>
            </dl>
            <dl v-else-if="regionPlay" id="keyboard-help">
              <div><dt>Arrows</dt><dd>Move between cells</dd></div>
              <div><dt>Shift + Arrow</dt><dd>Select the side in that direction</dd></div>
              <div><dt>Space / Enter</dt><dd>Use the chosen tool on the cell or side</dd></div>
              <div><dt>1 – 7</dt><dd>Choose border, a paint, or an eraser</dd></div>
              <div><dt>I</dt><dd>On a cell: read its shape and show it in the key</dd></div>
              <div><dt>Ctrl + Z / Ctrl + Shift + Z</dt><dd>Undo / redo a stroke</dd></div>
            </dl>
            <dl v-else id="keyboard-help">
              <div><dt>Arrows</dt><dd>Move between cells</dd></div>
              <div v-if="asksBorders(answerMode)"><dt>Shift + Arrow</dt><dd>Select the side in that direction</dd></div>
              <div v-else><dt>Shift + Arrow</dt><dd>Read a same or different clue on a side</dd></div>
              <div v-if="asksColors(answerMode)"><dt>Space / Enter</dt><dd>On a cell: cycle its color</dd></div>
              <div v-if="asksBorders(answerMode)"><dt>Space / Enter</dt><dd>On a side: draw or erase a border</dd></div>
              <div v-if="asksColors(answerMode)"><dt>B / Y</dt><dd>On a cell: blue or yellow</dd></div>
              <div v-if="asksBorders(answerMode)"><dt>B / O</dt><dd>On a side: border or open</dd></div>
              <div v-if="asksBorders(answerMode) || counts.length > 0 || chains.length > 0"><dt>I</dt><dd>{{ inspectHelp }}</dd></div>
              <div><dt>Delete</dt><dd>Clear the cell or side</dd></div>
            </dl>
          </details>
        </div>
      </Teleport>
    </main>

    <footer class="footer">
      <p>Puzzles stay in this browser until you save a file. Nothing is uploaded.</p>
    </footer>

    <ConfirmDialog
      v-if="pendingResize"
      :title="`Resize to ${pendingResize.width} × ${pendingResize.height}?`"
      intro="Keeping the top left of the board will remove the following."
      :items="pendingResize.losses"
      note="Undo restores the original board and play marks."
      confirm-label="Resize and remove"
      @confirm="applyResize(pendingResize.width, pendingResize.height)"
      @cancel="pendingResize = null"
    />

    <ConfirmDialog
      v-if="pendingMode"
      :title="`Switch to ${MODE_NAMES[pendingMode.mode]}?`"
      :intro="MODE_INTROS[pendingMode.mode]"
      :items="pendingMode.losses"
      note="Undo brings them back."
      confirm-label="Switch and remove"
      @confirm="applyAnswerMode(pendingMode.mode)"
      @cancel="cancelAnswerMode"
    />

    <ConfirmDialog
      v-if="pendingTiles"
      :title="pendingTiles.enabled ? 'Turn multicolor tiles on?' : 'Turn multicolor tiles off?'"
      :intro="
        pendingTiles.enabled
          ? 'Tiles replace the two colors and their clues, so this puzzle loses:'
          : 'Cells go back to two colors, so this puzzle loses:'
      "
      :items="pendingTiles.losses"
      note="Undo brings them back."
      :confirm-label="pendingTiles.enabled ? 'Use tiles and remove' : 'Turn off and remove'"
      @confirm="applyTiles(pendingTiles.enabled)"
      @cancel="cancelTiles"
    />

    <TilePaletteDialog
      v-if="editingPalette && tiles"
      :runs="tiles"
      :marks="attempt.tiles"
      @save="savePalette"
      @cancel="cancelPalette"
    />

    <TileCluesDialog
      v-if="editingTiles && tiles"
      :puzzle="puzzle"
      :runs="tiles"
      :start="editingTiles"
      @save="saveTileClues"
      @cancel="cancelTileClues"
    />

    <AreaClueDialog
      v-if="editingArea"
      :cell="editingArea.name"
      :size="editingArea.size"
      :suggested="puzzle.rules.regionSize"
      :active="activeCount(puzzle)"
      :min="MIN_AREA_SIZE"
      :max="MAX_AREA_SIZE"
      @save="saveArea"
      @remove="removeArea"
      @cancel="cancelArea"
    />

    <DifferenceClueDialog
      v-if="editingDifference"
      :side="editingDifference.name"
      :difference="editingDifference.difference"
      :fixed="editingDifference.fixed"
      :region-size="puzzle.rules.regionSize ?? regionShape?.cells.length ?? null"
      :active="activeCount(puzzle)"
      :min="MIN_DIFFERENCE"
      :max="MAX_DIFFERENCE"
      @save="saveDifference"
      @remove="removeDifference"
      @cancel="cancelDifference"
    />

    <ShapeEditor
      v-if="editingShapeClue"
      :shape="editingShapeClue.shape"
      :region-size="shapeClueTarget.size"
      :size-source="shapeClueTarget.source"
      :title="`Shape at ${editingShapeClue.name}`"
      :meaning="`The region containing ${editingShapeClue.name} must match this shape, turned any way but never flipped over. ${editingShapeClue.name} can be any cell of it. Other regions are not affected.`"
      remove-hint="To remove this cell's shape instead, choose Remove."
      :removable="editingShapeClue.shape !== null"
      :presets="shapePresets"
      test-id="shape-clue-editor"
      @save="saveShapeClue"
      @remove="removeShapeClue"
      @cancel="cancelShapeClue"
    />

    <ChainClueDialog
      v-if="editingChain"
      :puzzle="puzzle"
      :index="editingChain.index"
      :start="editingChain.start"
      @save="saveChain"
      @remove="removeEditedChain"
      @cancel="cancelChain"
    />

    <CountClueDialog
      v-if="editingCount"
      :puzzle="puzzle"
      :index="editingCount.index"
      :start="editingCount.start"
      @save="saveCount"
      @remove="removeEditedCount"
      @cancel="cancelCount"
    />

    <PictureEditor
      v-if="editingPicture"
      :puzzle="puzzle"
      :drawing="drawings.get(puzzle) ?? null"
      @save="savePicture"
      @cancel="editingPicture = false"
    />
    <RunCluesDialog v-if="editingRuns" :puzzle="puzzle" :start="editingRuns" @save="saveRuns" @cancel="cancelRuns" />

    <ShapeEditor
      v-if="editingShape"
      :shape="regionShape"
      :region-size="puzzle.rules.regionSize"
      @save="saveShape"
      @cancel="cancelShape"
    />

    <p class="visually-hidden" role="status" aria-live="polite" data-testid="announcer">{{ announcement }}</p>
  </div>
</template>
