<script setup lang="ts">
// The draft for grids with digits, including those with groups and run clues.
import { computed, nextTick, onActivated, onBeforeUnmount, onDeactivated, ref, shallowRef, watch } from "vue";
import AppHeader from "./components/AppHeader.vue";
import AppIcon from "./components/AppIcon.vue";
import WrittenHints from "./components/WrittenHints.vue";
import { withAuthorHints } from "./model/writtenHints";
import ConfirmDialog from "./components/ConfirmDialog.vue";
import { useEngineTask } from "./composables/useEngineTask";
import {
  decodeDigitPuzzle,
  MAX_DIGIT_GROUPS,
  MAX_TITLE_LENGTH,
  type CellDigit,
  type DigitPuzzle,
  type DigitShading,
  type HintStepResponse,
  type PuzzleDocument,
} from "./engine";
import { downloadPuzzle } from "./model/files";
import { cellName, scalarLength } from "./model/geometry";
import type { Mode, SaveResult } from "./model/storage";
import DigitAnalysis from "./digits/DigitAnalysis.vue";
import DigitBoard from "./digits/DigitBoard.vue";
import DigitDesignPanel from "./digits/DigitDesignPanel.vue";
import DigitGroupEditor from "./digits/DigitGroupEditor.vue";
import DigitGroupKey from "./digits/DigitGroupKey.vue";
import DigitPad from "./digits/DigitPad.vue";
import DigitPlayPanel from "./digits/DigitPlayPanel.vue";
import DigitRunEditor from "./digits/DigitRunEditor.vue";
import DigitRunSettings from "./digits/DigitRunSettings.vue";
import RuleProposalInput from "./digits/RuleProposalInput.vue";
import { hintLimit, useDigitHint } from "./digits/hint";
import {
  EMPTY_MARKS,
  isMarksEmpty,
  sanitizeMarks,
  shadeState,
  withEntry,
  withErased,
  withNotesCleared,
  withNotesToggled,
  withShadeCycled,
  type DigitMarks,
} from "./digits/marks";
import {
  clueSummary,
  hasIndependentShading,
  normalizeDigits,
  sameRuns,
  shadingOf,
  type ShadeAxis,
} from "./digits/shading";
import {
  answerFrom,
  blankDigitPuzzle,
  cellList,
  clashesOf,
  cloneDigitPuzzle,
  conflictCells,
  customGroupsAt,
  customGroupsOf,
  describeClash,
  digitKey,
  emptyCellsOf,
  givenMap,
  gridDropsGroups,
  nextInspectedGroup,
  rulesText,
  valuesOf,
  withBoxes,
  withCustomGroup,
  withDigitTitle,
  withGiven,
  withGrid,
  withoutCustomGroup,
  withShading,
  type DigitFeedback,
  type DigitSize,
} from "./digits/model";
import { loadDigitDraft, saveDigitDraft } from "./digits/storage";
import { useNotes } from "./digits/useNotes";
import { useHistory } from "./composables/useHistory";
import morningSquares from "../../../examples/morning-squares.logic-grid.json";

const emit = defineEmits<{ switch: []; open: [document: PuzzleDocument] }>();

interface Notice {
  id: number;
  tone: "error" | "info";
  title: string;
  text: string;
}

const notices = ref<Notice[]>([]);
let noticeId = 0;
function notify(tone: Notice["tone"], title: string, text: string): void {
  noticeId += 1;
  notices.value = [...notices.value.filter((notice) => notice.title !== title), { id: noticeId, tone, title, text }];
}
function dismiss(id: number): void {
  notices.value = notices.value.filter((notice) => notice.id !== id);
}

const announcement = ref("");
function announce(message: string): void {
  // Clearing first makes repeated identical messages audible.
  announcement.value = "";
  window.requestAnimationFrame(() => {
    announcement.value = message;
  });
}

// ----- Startup: the saved digit draft, or the example ready to play -----
const example = (): DigitPuzzle => decodeDigitPuzzle(morningSquares);
const loaded = loadDigitDraft();
if (loaded.kind === "unreadable") {
  notify(
    "error",
    "The saved digit grid could not be read.",
    `A copy was kept in this browser's storage and Morning squares was opened instead. (${loaded.message})`,
  );
}

const design = useHistory<DigitPuzzle>(
  loaded.kind === "loaded" ? loaded.draft.puzzle : example(),
  (a, b) => digitKey(a) === digitKey(b),
);
const puzzle = design.present;
const key = computed(() => digitKey(puzzle.value));
const mode = ref<Mode>(loaded.kind === "loaded" ? loaded.draft.mode : "play");
const play = useHistory<DigitMarks>(loaded.kind === "loaded" ? loaded.draft.marks : EMPTY_MARKS);
const marks = play.present;
const size = computed(() => puzzle.value.width * puzzle.value.height);

const selected = ref(0);
const { noteMode, addCells, noteSelection, clearPeerNotes, selectCell, selectNotes, singleNote, toggleAddCells } =
  useNotes(puzzle, marks, selected);
/** The custom group shown on the board, zero-based, or null. Showing one is not an edit. */
const highlightGroup = ref<number | null>(null);
const customGroups = computed(() => customGroupsOf(puzzle.value));
const board = ref<InstanceType<typeof DigitBoard> | null>(null);

const analysis = useEngineTask();
const checking = useEngineTask();
const autoChecking = useEngineTask();
/** One explained step at a time. Every edit, undo, mode change or departure clears it. */
const hint = useDigitHint({
  current: () => (mode.value === "play" ? { puzzle: puzzle.value, marks: marks.value } : null),
  place: placeHint,
});
const feedback = shallowRef<DigitFeedback | null>(null);
/** The marks a check last found correct. Marks are immutable, so identity means unchanged. */
const solvedMarks = shallowRef<DigitMarks | null>(null);
const solved = computed(() => mode.value === "play" && solvedMarks.value !== null && solvedMarks.value === marks.value);

// ----- Derived board state -----
const values = computed(() => (mode.value === "play" ? valuesOf(puzzle.value, marks.value.entries) : givenMap(puzzle.value)));
const clashes = computed(() => clashesOf(puzzle.value, values.value));
const conflicts = computed(() => conflictCells(clashes.value) as ReadonlySet<number>);
const clashText = computed(() => clashes.value.map((clash) => describeClash(puzzle.value, clash)));
const givenClashText = computed(() =>
  clashesOf(puzzle.value, givenMap(puzzle.value)).map((clash) => describeClash(puzzle.value, clash)),
);
const NO_ENTRIES: ReadonlyMap<number, number> = new Map();
const NO_NOTES: ReadonlyMap<number, readonly number[]> = new Map();
const boardEntries = computed(() => (mode.value === "play" ? marks.value.entries : NO_ENTRIES));
const boardNotes = computed(() => (mode.value === "play" ? marks.value.notes : NO_NOTES));
const filled = computed(() => values.value.size);

// ----- Run clues and shading -----
const shading = computed(() => shadingOf(puzzle.value));
/** Whether the player marks shading as an answer of its own, apart from the digits. */
const independent = computed(() => hasIndependentShading(puzzle.value));
/** In play, cell taps and Space cycle the shade mark instead of only selecting. */
const shadeTool = ref(false);
const boardShades = computed(() => (mode.value === "play" && independent.value ? marks.value.shades : undefined));
const unshadedCells = computed(() => {
  if (!independent.value) return [];
  const cells: number[] = [];
  for (let cell = 0; cell < size.value; cell += 1) if (!marks.value.shades.has(cell)) cells.push(cell);
  return cells;
});
const shadeProgress = computed(() =>
  mode.value === "play" && independent.value ? { decided: size.value - unshadedCells.value.length, total: size.value } : null,
);

// ----- Stale-result protection -----
// Each design snapshot keeps the marks played on it, so undoing a design edit restores them too.
const savedMarks = new WeakMap<DigitPuzzle, DigitMarks>();
watch(
  puzzle,
  (next, previous) => {
    savedMarks.set(previous, marks.value);
    play.reset(savedMarks.get(next) ?? EMPTY_MARKS);
    noteMode.value = false;
    if (selected.value >= next.width * next.height) selected.value = 0;
    // A highlight stays only while the same cells still form that group, so it never points at a
    // group an edit, undo or new puzzle has changed.
    const shown = highlightGroup.value;
    if (shown !== null) {
      const before = customGroupsOf(previous)[shown];
      const after = customGroupsOf(next)[shown];
      if (after === undefined || next.width !== previous.width || JSON.stringify(before) !== JSON.stringify(after)) {
        highlightGroup.value = null;
      }
    }
    if (!hasIndependentShading(next)) shadeTool.value = false;
    solvedMarks.value = null;
    analysis.invalidate();
    checking.clear();
    autoChecking.clear();
    hint.clear();
    feedback.value = null;
  },
  { flush: "sync" },
);
watch(
  marks,
  () => {
    checking.invalidate();
    autoChecking.clear();
    hint.clear();
    feedback.value = null;
  },
  { flush: "sync" },
);
for (const task of [checking, autoChecking]) {
  watch(
    task.state,
    (state) => {
      if (state.phase === "done" && state.response.status === "valid") solvedMarks.value = marks.value;
    },
    { flush: "sync" },
  );
}

// ----- Local draft persistence -----
const saveState = ref<SaveResult>({ ok: true });
watch(
  [puzzle, marks, mode],
  () => {
    saveState.value =
      loaded.kind === "protected"
        ? { ok: false, message: loaded.message }
        : saveDigitDraft({ puzzle: puzzle.value, marks: marks.value, mode: mode.value });
  },
  { immediate: true },
);

// ----- Design -----
function commitDesign(next: DigitPuzzle, label: string, mergeKey?: string): void {
  savedMarks.set(next, sanitizeMarks(next, marks.value));
  if (design.commit(next, label, mergeKey)) announce(label);
}

function replaceDesign(next: DigitPuzzle, label: string): void {
  highlightGroup.value = null;
  design.replace(next, label);
  announce(label);
}

const name = (cell: number): string => cellName(puzzle.value.width, cell);

function setGiven(digit: number | null): void {
  const cell = selected.value;
  const current = givenMap(puzzle.value).get(cell);
  if (digit === null && current === undefined) {
    announce(`${name(cell)} has no given`);
    return;
  }
  commitDesign(
    withGiven(puzzle.value, cell, digit),
    digit === null ? `Remove the given at ${name(cell)}` : `Give ${digit} at ${name(cell)}`,
  );
}

function setTitle(event: Event): void {
  const input = event.target as HTMLInputElement;
  const next = withDigitTitle(puzzle.value, input.value);
  if (next.title !== input.value) input.value = next.title;
  commitDesign(next, "Rename puzzle", "title");
}

function startBlank(boardSize: DigitSize): void {
  replaceDesign(blankDigitPuzzle(boardSize), `Start a blank ${boardSize} × ${boardSize} board`);
}

function startExample(): void {
  replaceDesign(example(), "Open Morning squares");
}

function setBoxes(enabled: boolean): void {
  commitDesign(withBoxes(puzzle.value, enabled), enabled ? "Use boxes" : "Remove boxes");
}

/** A pasted grid of another size waiting for the author to accept losing custom groups or run clues. */
const pendingGrid = shallowRef<{ size: DigitSize; givens: CellDigit[] } | null>(null);

function useGrid(boardSize: DigitSize, givens: CellDigit[]): void {
  if (gridDropsGroups(puzzle.value, boardSize)) {
    pendingGrid.value = { size: boardSize, givens };
    return;
  }
  applyGrid(boardSize, givens);
}

function applyGrid(boardSize: DigitSize, givens: CellDigit[]): void {
  pendingGrid.value = null;
  const resized = boardSize !== puzzle.value.width;
  const dropped = resized ? customGroups.value.length : 0;
  const droppedRuns = resized && shading.value !== null;
  const next = withGrid(puzzle.value, boardSize, givens);
  if (digitKey(next) === key.value) {
    announce("The pasted grid matches the current givens");
    return;
  }
  const losses = [...(dropped > 0 ? [plural(dropped, "custom group")] : []), ...(droppedRuns ? ["the run clues"] : [])];
  // A pasted grid is a different puzzle. In particular a change of width reuses cell IDs.
  replaceDesign(next, losses.length > 0 ? `Use a pasted grid and remove ${losses.join(" and ")}` : "Use a pasted grid");
}

function cancelGrid(): void {
  pendingGrid.value = null;
  announce("The pasted grid was not used. The design is unchanged.");
}

const pendingGridLosses = computed(() => [
  ...customGroups.value.map((cells, index) => `Group ${index + 1}: ${cellList(puzzle.value, cells)}`),
  ...(shading.value === null ? [] : [`Run clues (${clueSummary(shading.value).join(" · ") || "none"}) and the shading rule`]),
]);
const pendingGridConfirm = computed(() => {
  const groups = customGroups.value.length > 0;
  const runs = shading.value !== null;
  return `Use grid and remove ${groups && runs ? "groups and run clues" : runs ? "run clues" : "groups"}`;
});

// ----- Run clues -----
/** The run editor while open, and the line whose field it focuses first. */
const editingRuns = shallowRef<{ focusLine: { axis: ShadeAxis; index: number } | null } | null>(null);

function editRuns(focusLine: { axis: ShadeAxis; index: number } | null = null): void {
  if (mode.value !== "design") return;
  editingRuns.value = { focusLine };
}

function saveRuns(next: DigitShading): void {
  editingRuns.value = null;
  const current = shading.value;
  // An unchanged set of shaded digits keeps its file order, so reopening and saving changes nothing.
  let saved = next;
  if (saved.digits && current?.digits && sameRuns(normalizeDigits(saved.digits), normalizeDigits(current.digits))) {
    saved = { ...saved, digits: [...current.digits] };
  }
  const updated = withShading(puzzle.value, saved);
  if (digitKey(updated) === key.value) {
    announce("The run clues are unchanged");
    return;
  }
  commitDesign(updated, current === null ? "Add run clues" : "Change run clues");
}

function cancelRuns(): void {
  editingRuns.value = null;
  announce("The run clues are unchanged");
}

function removeRuns(): void {
  if (mode.value !== "design" || shading.value === null) return;
  commitDesign(withShading(puzzle.value, null), "Remove run clues");
}

// ----- Custom groups -----
const plural = (count: number, noun: string): string => `${count} ${noun}${count === 1 ? "" : "s"}`;
const canAddGroup = computed(() => customGroups.value.length < MAX_DIGIT_GROUPS);
/** The group open in the editor: its index, or null for a new one, and the cells it starts from. */
const editingGroup = shallowRef<{ index: number | null; cells: readonly number[] } | null>(null);

function addGroup(): void {
  if (!canAddGroup.value) {
    announce(`A puzzle holds at most ${MAX_DIGIT_GROUPS} custom groups`);
    return;
  }
  editingGroup.value = { index: null, cells: [] };
}

function editGroup(index: number): void {
  if (mode.value !== "design") return;
  const cells = customGroups.value[index];
  if (cells !== undefined) editingGroup.value = { index, cells };
}

function saveGroup(cells: number[]): void {
  const editing = editingGroup.value;
  editingGroup.value = null;
  if (editing === null) return;
  const index = editing.index ?? customGroups.value.length;
  const next = withCustomGroup(puzzle.value, cells, editing.index);
  if (digitKey(next) === key.value) {
    announce(`Group ${index + 1} is unchanged`);
    return;
  }
  const verb = editing.index === null ? "Add" : "Change";
  commitDesign(next, `${verb} Group ${index + 1} (${cellList(next, cells)})`);
}

function cancelGroup(): void {
  const editing = editingGroup.value;
  editingGroup.value = null;
  announce(editing?.index == null ? "No group was added" : `Group ${editing.index + 1} is unchanged`);
}

function removeGroup(index: number): void {
  if (mode.value !== "design" || customGroups.value[index] === undefined) return;
  // The key moves focus to the entry now in its place, or to the board once none is left.
  commitDesign(withoutCustomGroup(puzzle.value, index), `Remove Group ${index + 1}`);
}

function describeGroup(index: number): string {
  const cells = customGroups.value[index] ?? [];
  return `Group ${index + 1}: ${cellList(puzzle.value, cells)}`;
}

function frameInView(): void {
  const frame = document.getElementById("digit-board-frame");
  if (frame === null) return;
  const box = frame.getBoundingClientRect();
  if (box.top < 0 || box.bottom > window.innerHeight) frame.scrollIntoView({ block: "nearest" });
}

/** A shortcut to a key entry handles its own scroll. Only Show jumps to the board. */
function showGroup(index: number | null, destination: "board" | "key"): void {
  highlightGroup.value = index !== null && customGroups.value[index] !== undefined ? index : null;
  if (highlightGroup.value === null) {
    announce("No group is shown");
    return;
  }
  if (destination === "board") frameInView();
  announce(`Showing ${describeGroup(highlightGroup.value)}`);
}

/** The I key on a cell steps through the groups that contain it, then shows none. */
function inspectGroup(cell: number): void {
  const holding = customGroupsAt(puzzle.value, cell);
  const containing = holding.length;
  if (containing === 0) {
    highlightGroup.value = null;
    announce(`${name(cell)} is in no custom group`);
    return;
  }
  const next = nextInspectedGroup(puzzle.value, cell, highlightGroup.value);
  highlightGroup.value = next;
  if (next === null) {
    announce(`No group is shown. ${name(cell)} is in ${plural(containing, "custom group")}.`);
    return;
  }
  announce(`Showing ${describeGroup(next)}. Group ${holding.indexOf(next) + 1} of ${containing} containing ${name(cell)}.`);
}

function analyze(): void {
  void analysis.run({ op: "solve", puzzle: cloneDigitPuzzle(puzzle.value) }, key.value);
}

// ----- Play -----
function commitMarks(next: DigitMarks, label: string): void {
  if (!play.commit(next, label)) return;
  announce(label);
  autoCheck();
}

/**
 * A full grid without repeats, and with every cell's shade decided when shading is an answer of its
 * own, is checked by the engine at once, so success shows without asking.
 */
function autoCheck(): void {
  const current = values.value;
  if (clashes.value.length > 0) return;
  const answer = answerFrom(puzzle.value, current, marks.value.shades);
  if (answer === null) return;
  void autoChecking.run({ op: "check", puzzle: cloneDigitPuzzle(puzzle.value), answer }, key.value);
}

/** Apply one command to the entire selection, including mixed sets of existing notes. */
function editNotes(digit: number | null): void {
  const cells = noteSelection.value;
  if (!cells.length) {
    announce("Select an empty cell to take notes.");
    return;
  }
  const where = cells.length === 1 ? name(cells[0]!) : `${cells.length} cells`;
  if (digit === null) {
    const next = withNotesCleared(puzzle.value, marks.value, cells);
    if (next === marks.value) announce("There are no notes to clear in the selection.");
    else commitMarks(next, `Clear notes in ${where}`);
    return;
  }
  const next = withNotesToggled(puzzle.value, marks.value, cells, digit);
  const added = next.notes.get(cells[0]!)?.includes(digit);
  commitMarks(next, added ? `Add note ${digit} to ${where}` : `Remove note ${digit} from ${where}`);
}

function playDigit(digit: number): void {
  if (noteMode.value) return editNotes(digit);
  const cell = selected.value;
  const given = givenMap(puzzle.value).get(cell);
  if (given !== undefined) {
    announce(`${name(cell)} is a given ${given} and cannot change`);
    return;
  }
  if (marks.value.entries.get(cell) === digit) {
    announce(`${name(cell)} already holds ${digit}`);
    return;
  }
  commitMarks(withEntry(puzzle.value, marks.value, cell, digit, clearPeerNotes.value), `Enter ${digit} at ${name(cell)}`);
}

function playErase(): void {
  if (noteMode.value) return editNotes(null);
  const cell = selected.value;
  if (givenMap(puzzle.value).has(cell)) {
    announce(`${name(cell)} is a given and cannot change`);
    return;
  }
  const what = marks.value.entries.has(cell) ? "Erase" : marks.value.notes.has(cell) ? "Clear notes at" : null;
  if (what === null) {
    announce(`${name(cell)} is already empty`);
    return;
  }
  commitMarks(withErased(puzzle.value, marks.value, cell), `${what} ${name(cell)}`);
}

function onDigit(digit: number): void {
  if (mode.value === "design") setGiven(digit);
  else playDigit(digit);
}

function onErase(): void {
  if (mode.value === "design") setGiven(null);
  else playErase();
}

/** Steps a cell's shade mark: undecided, shaded, clear, then undecided again. */
function playShade(cell: number): void {
  if (mode.value !== "play" || !independent.value) return;
  const next = withShadeCycled(puzzle.value, marks.value, cell);
  if (next === marks.value) return;
  const state = shadeState(next, cell);
  const label = state === "shaded" ? `Shade ${name(cell)}` : state === "clear" ? `Mark ${name(cell)} clear` : `Unmark ${name(cell)}`;
  commitMarks(next, label);
}

function toggleShadeTool(): void {
  if (mode.value !== "play" || !independent.value) return;
  shadeTool.value = !shadeTool.value;
  if (shadeTool.value) noteMode.value = false;
  announce(
    shadeTool.value
      ? "Shade tool on: a tap or Space marks the cell shaded, then clear, then undecided"
      : "Shade tool off: a tap selects the cell",
  );
}

function toggleNotes(): void {
  if (mode.value !== "play") return;
  noteMode.value = !noteMode.value;
  if (noteMode.value) shadeTool.value = false;
  announce(noteMode.value ? "Notes on: digits add or remove pencil marks" : "Notes off: digits fill the cell");
}

/** The pad keeps keyboard and screen reader users on the board after each press. */
function fromPad(action: () => void): void {
  action();
  board.value?.focus();
}

function checkAnswer(): void {
  const current = values.value;
  const empty = emptyCellsOf(puzzle.value, current);
  const unshaded = unshadedCells.value;
  if (empty.length > 0 || clashes.value.length > 0 || unshaded.length > 0) {
    checking.clear();
    feedback.value = { empty: empty.map(name), clashes: clashText.value, unshaded: unshaded.map(name) };
    return;
  }
  feedback.value = null;
  const answer = answerFrom(puzzle.value, current, marks.value.shades);
  if (answer !== null) void checking.run({ op: "check", puzzle: cloneDigitPuzzle(puzzle.value), answer }, key.value);
}

/**
 * Fills the hinted cell like a manual entry: one history step that also takes any notes there, so
 * one Undo brings them back. Notes mode does not matter. The live hint region explains the step,
 * so the announcer stays quiet to avoid saying it twice.
 */
function placeHint(step: HintStepResponse): boolean {
  const cell = step.cell;
  if (mode.value !== "play" || givenMap(puzzle.value).has(cell) || marks.value.entries.has(cell)) return false;
  const next = withEntry(puzzle.value, marks.value, cell, step.digit, clearPeerNotes.value);
  if (next === marks.value) return false;
  selectCell(cell);
  if (!play.commit(next, `Hint: enter ${step.digit} at ${name(cell)}`)) return false;
  autoCheck();
  return true;
}

function askHint(): void {
  void hint.request();
}

function showHint(cell: number): void {
  selectCell(cell);
  focusBoard();
}

function resetMarks(): void {
  singleNote();
  if (isMarksEmpty(marks.value)) {
    announce("There are no marks to clear");
    return;
  }
  commitMarks(EMPTY_MARKS, independent.value ? "Clear every entry, note and shade" : "Clear every entry and note");
}

// ----- Undo, redo and modes -----
const history = computed(() => (mode.value === "design" ? design : play));

function undo(): void {
  const label = history.value.undo();
  announce(label === null ? "Nothing to undo" : `Undid: ${label}`);
  if (label !== null && mode.value === "play") autoCheck();
}

function redo(): void {
  const label = history.value.redo();
  announce(label === null ? "Nothing to redo" : `Redid: ${label}`);
  if (label !== null && mode.value === "play") autoCheck();
}

function setMode(next: Mode): void {
  if (mode.value === next) return;
  mode.value = next;
  noteMode.value = false;
  shadeTool.value = false;
  hint.clear();
  checking.clear();
  autoChecking.clear();
  feedback.value = null;
  solvedMarks.value = null;
  announce(next === "play" ? "Play mode. Givens are locked." : "Design mode");
}

// ----- Files -----
function exportFile(): void {
  try {
    const file = downloadPuzzle(cloneDigitPuzzle(puzzle.value));
    announce(`Saved ${file}`);
    notify("info", "Puzzle file saved.", `“${file}” went to your downloads. It contains only the design.`);
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error);
    notify("error", "The puzzle file could not be created.", detail);
  }
}

function onOpenError(message: string, file: string): void {
  notify("error", `Could not open “${file}”.`, message);
}

/**
 * Opens a digit puzzle to play with fresh marks. The previous design stays one undo step away in
 * Design, with its marks.
 */
function openPuzzle(opened: DigitPuzzle): void {
  // A fresh object never has marks attached, even when the same file is opened twice.
  replaceDesign(cloneDigitPuzzle(opened), `Open “${opened.title || "Untitled puzzle"}”`);
  setMode("play");
  shadeTool.value = false;
  checking.clear();
  selected.value = 0;
  notices.value = notices.value.filter((notice) => notice.tone === "error" && !notice.title.startsWith("Could not open"));
  notify("info", `Opened “${opened.title || "Untitled puzzle"}”.`, "You are in play mode. Switch to Design to edit or undo the import.");
}

function startPuzzle(next: DigitPuzzle): void {
  setMode("design");
  replaceDesign(cloneDigitPuzzle(next), `Start “${next.title || "Untitled puzzle"}”`);
  selected.value = 0;
  notices.value = notices.value.filter((notice) => notice.tone === "error");
  void nextTick(() => board.value?.focus());
}

defineExpose({ openPuzzle, startPuzzle });

// ----- Global shortcuts, active only while this app is shown -----
function isTyping(target: EventTarget | null): boolean {
  return target instanceof HTMLElement && (target.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName));
}

function onGlobalKeydown(event: KeyboardEvent): void {
  if (event.defaultPrevented || event.altKey || isTyping(event.target)) return;
  // A modal dialog owns the keyboard; undo must not change the puzzle behind it.
  if (editingGroup.value !== null || pendingGrid.value !== null || editingRuns.value !== null) return;
  if (!event.ctrlKey && !event.metaKey && !event.shiftKey && event.key.toLowerCase() === "s" && mode.value === "play" && independent.value) {
    event.preventDefault();
    toggleShadeTool();
    return;
  }
  if (!(event.ctrlKey || event.metaKey)) return;
  const letter = event.key.toLowerCase();
  if (letter === "z" && !event.shiftKey) {
    event.preventDefault();
    undo();
  } else if ((letter === "z" && event.shiftKey) || letter === "y") {
    event.preventDefault();
    redo();
  }
}

/** A hidden app must not keep searching, nor show a late verdict when it returns. */
function pauseWork(): void {
  window.removeEventListener("keydown", onGlobalKeydown);
  singleNote();
  analysis.cancel();
  hint.clear();
  if (checking.state.value.phase === "running") checking.clear();
  if (autoChecking.state.value.phase === "running") autoChecking.clear();
}
onActivated(() => window.addEventListener("keydown", onGlobalKeydown));
onDeactivated(pauseWork);
onBeforeUnmount(pauseWork);

// ----- Layout and labels -----
const titleLength = computed(() => scalarLength(puzzle.value.title));
const kindName = computed(() => {
  if (shading.value) return "Digits + runs";
  return puzzle.value.rules.boxes === null ? "Latin square" : "Sudoku";
});
const selectedName = computed(() => name(selected.value));
const noteGroups = computed(() => {
  const groups = ["row", "column"];
  if (puzzle.value.rules.boxes) groups.push("box");
  if (customGroups.value.length) groups.push("custom group");
  return new Intl.ListFormat("en", { type: "disjunction" }).format(groups);
});

function focusBoard(): void {
  void nextTick(() => board.value?.focus());
}
</script>

<template>
  <a class="skip-link" href="#digit-board-frame" @click.prevent="focusBoard">Skip to the board</a>
  <div class="app digit-app" :data-mode="mode" :style="board?.footprint">
    <AppHeader
      family="digits"
      :title="puzzle.title"
      :mode="mode"
      :save-state="saveState"
      @mode="setMode"
      @switch="emit('switch')"
      @open="emit('open', $event)"
      @open-error="onOpenError"
      @save="exportFile"
    />

    <div class="notices" aria-live="polite">
      <div v-if="!saveState.ok" class="notice notice--error" role="alert" data-testid="save-error">
        <AppIcon name="alert" />
        <p>
          <strong>Your draft is not being saved.</strong> {{ saveState.message }} Use <em>Save file</em> to keep a copy
          before closing this page.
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

    <main class="workspace digit-workspace">
      <section
        class="stage digit-stage"
        :aria-labelledby="mode === 'play' ? 'digit-puzzle-title' : undefined"
        :aria-label="mode === 'design' ? 'Puzzle editor' : undefined"
      >
        <div class="stage__head">
          <p class="eyebrow">
            {{ mode === "design" ? "Designing" : "Playing" }} · {{ kindName }} {{ puzzle.width }} × {{ puzzle.height }}
            <span v-if="solved" class="eyebrow__solved" data-testid="solved-badge">· <AppIcon name="check" /> Solved</span>
          </p>
          <h1 v-if="mode === 'play'" id="digit-puzzle-title" class="puzzle-title">{{ puzzle.title || "Untitled puzzle" }}</h1>
          <div v-else class="title-field">
            <label for="digit-title-input" class="visually-hidden">Puzzle title</label>
            <input
              id="digit-title-input"
              class="puzzle-title puzzle-title--input"
              :value="puzzle.title"
              placeholder="Untitled puzzle"
              autocomplete="off"
              spellcheck="false"
              data-testid="digit-title"
              @input="setTitle"
            />
            <span class="title-field__count tabular" :class="{ 'is-near': titleLength > MAX_TITLE_LENGTH - 10 }" aria-hidden="true">
              {{ titleLength }}/{{ MAX_TITLE_LENGTH }}
            </span>
          </div>
        </div>

        <div class="digit-toolbar" role="toolbar" :aria-label="mode === 'design' ? 'Design history' : 'Play history'">
          <button
            type="button"
            class="button button--quiet"
            data-testid="digit-undo"
            :disabled="!history.canUndo.value"
            :aria-label="history.undoLabel.value ? `Undo: ${history.undoLabel.value}` : 'Undo'"
            :title="history.undoLabel.value ? `Undo: ${history.undoLabel.value} (Ctrl+Z)` : 'Nothing to undo'"
            @click="undo"
          >
            <AppIcon name="undo" /> <span>Undo</span>
          </button>
          <button
            type="button"
            class="button button--quiet"
            data-testid="digit-redo"
            :disabled="!history.canRedo.value"
            :aria-label="history.redoLabel.value ? `Redo: ${history.redoLabel.value}` : 'Redo'"
            :title="history.redoLabel.value ? `Redo: ${history.redoLabel.value} (Ctrl+Shift+Z)` : 'Nothing to redo'"
            @click="redo"
          >
            <AppIcon name="redo" /> <span>Redo</span>
          </button>
          <p class="digit-toolbar__hint" data-testid="digit-instructions">
            <template v-if="mode === 'design'">Select a cell, then type or tap a digit to fix it as a given.</template>
            <template v-else-if="shadeTool && independent">
              Shade: tap a cell or press Space to mark it shaded, then clear, then undecided. Digits still go in {{ selectedName }}.
            </template>
            <template v-else-if="noteMode && addCells">Notes: tap to add or remove cells, then pick a digit.</template>
            <template v-else-if="noteMode">Notes: drag or use Add cells, then pick a digit.</template>
            <template v-else>Select a cell, then type or tap a digit.</template>
          </p>
        </div>

        <div id="digit-board-frame" class="board-frame digit-frame" :class="{ 'is-solved': solved }">
          <DigitBoard
            ref="board"
            :puzzle="puzzle"
            :entries="boardEntries"
            :notes="boardNotes"
            :selected="selected"
            :conflicts="conflicts"
            :mode="mode"
            :note-mode="noteMode"
            :note-selection="noteSelection"
            :add-cells="addCells"
            :highlight-group="highlightGroup"
            :hinted="mode === 'play' && hint.state.value.phase === 'placed' ? hint.state.value.cell : null"
            :shades="boardShades"
            :shade-tool="mode === 'play' && independent && shadeTool"
            @select="selectCell"
            @note-selection="selectNotes"
            @single-note="singleNote"
            @inspect="inspectGroup"
            @edit-run="(axis, index) => editRuns({ axis, index })"
            @shade="playShade"
            @digit="onDigit"
            @erase="onErase"
            @toggle-notes="toggleNotes"
          />
        </div>
      </section>

      <DigitPad
        class="digit-app__pad"
        :size="puzzle.width"
        :values="values"
        :mode="mode"
        :note-mode="noteMode"
        :note-count="noteSelection.length"
        :add-cells="addCells"
        :shading="shading"
        :shade-tool="independent ? shadeTool : undefined"
        @digit="fromPad(() => onDigit($event))"
        @erase="fromPad(onErase)"
        @toggle-notes="fromPad(toggleNotes)"
        @toggle-add-cells="fromPad(toggleAddCells)"
        @single-note="fromPad(singleNote)"
        @toggle-shade="fromPad(toggleShadeTool)"
      />

      <aside class="panel digit-panel" :aria-label="mode === 'design' ? 'Puzzle settings and analysis' : 'Play controls'">
        <template v-if="mode === 'design'">
          <DigitAnalysis :puzzle="puzzle" :state="analysis.state.value" :puzzle-key="key" @analyze="analyze" @cancel="analysis.cancel" />
          <WrittenHints
            :puzzle="puzzle"
            mode="design"
            @save="commitDesign(withAuthorHints(puzzle, $event), 'Edit author hints')"
          />
          <RuleProposalInput :puzzle="puzzle" @apply="commitDesign($event, 'Apply proposed rule changes')" />
          <DigitDesignPanel
            :puzzle="puzzle"
            :clashes="givenClashText"
            @blank="startBlank"
            @example="startExample"
            @boxes="setBoxes"
            @grid="useGrid"
          >
            <template #runs>
              <DigitRunSettings :puzzle="puzzle" @edit="editRuns()" @remove="removeRuns" />
            </template>
            <template #groups>
              <!-- The key explains groups even before the first one, and the button that adds one follows it. -->
              <div class="panel-section digit-groups" data-testid="digit-groups">
                <DigitGroupKey
                  :puzzle="puzzle"
                  mode="design"
                  :selected="selected"
                  :highlight-group="highlightGroup"
                  @highlight="showGroup"
                  @edit="editGroup"
                  @remove="removeGroup"
                  @board="focusBoard"
                />
                <div class="button-row">
                  <button
                    type="button"
                    class="button"
                    :aria-disabled="!canAddGroup"
                    data-testid="add-digit-group"
                    @click="addGroup"
                  >
                    <AppIcon name="different" /> Add group
                  </button>
                </div>
                <p v-if="!canAddGroup" class="hint">A puzzle holds at most {{ MAX_DIGIT_GROUPS }} custom groups.</p>
              </div>
            </template>
          </DigitDesignPanel>
        </template>
        <template v-else>
          <DigitPlayPanel
            :state="checking.state.value"
            :feedback="feedback"
            :solved="solved"
            :filled="filled"
            :total="size"
            :clashes="clashText"
            :can-reset="!isMarksEmpty(marks)"
            :hint="hint.state.value"
            :cell-name="name"
            :hint-limit="hintLimit(puzzle)"
            :shade-progress="shadeProgress"
            @check="checkAnswer"
            @hint="askHint"
            @show-hint="showHint"
            @reset="resetMarks"
          />
          <WrittenHints :puzzle="puzzle" mode="play" />
          <div class="panel-section">
            <label class="switch">
              <input
                v-model="clearPeerNotes"
                type="checkbox"
                role="switch"
                data-testid="digit-clear-peer-notes"
                aria-labelledby="clear-peer-notes-label"
                aria-describedby="clear-peer-notes-help"
              />
              <span class="switch__track" aria-hidden="true"><span class="switch__thumb" /></span>
              <span class="switch__text">
                <strong id="clear-peer-notes-label">Auto-clear matching notes</strong>
                <span id="clear-peer-notes-help">
                  Placing a digit removes that note from other cells in the same {{ noteGroups }}.
                </span>
              </span>
            </label>
          </div>
          <section class="panel-section" aria-labelledby="digit-rules-title">
            <h2 id="digit-rules-title" class="panel-section__title">Rules</h2>
            <p class="hint" data-testid="digit-rules">{{ rulesText(puzzle) }}</p>
          </section>
          <div v-if="customGroups.length > 0" class="panel-section digit-groups">
            <DigitGroupKey
              :puzzle="puzzle"
              mode="play"
              :selected="selected"
              :highlight-group="highlightGroup"
              @highlight="showGroup"
              @board="focusBoard"
            />
          </div>
        </template>

        <details class="keyboard-help panel-section">
          <summary><AppIcon name="keyboard" /> Keyboard controls</summary>
          <dl>
            <div><dt>Arrows</dt><dd>Move between cells</dd></div>
            <div><dt>1 – {{ puzzle.width }}</dt><dd>{{ mode === "design" ? "Fix a given" : "Enter a digit, or toggle a note in notes mode" }}</dd></div>
            <div><dt>Delete / Backspace / 0</dt><dd>{{ mode === "design" ? "Remove the given" : "Erase the entry or clear the notes" }}</dd></div>
            <template v-if="mode === 'play'">
              <div><dt>N</dt><dd>Turn notes on or off</dd></div>
              <div><dt>Shift + arrows</dt><dd>Extend the selection in Notes</dd></div>
              <div><dt>Space</dt><dd>In Notes, add or remove the focused cell. Use Add cells to move between picks.</dd></div>
              <div><dt>Escape</dt><dd>Return to one cell in Notes</dd></div>
            </template>
            <div v-if="mode === 'play' && independent"><dt>S</dt><dd>Turn the shade tool on or off</dd></div>
            <div v-if="mode === 'play' && independent"><dt>Space</dt><dd>With the shade tool on, mark the cell shaded, then clear, then undecided</dd></div>
            <div v-if="mode === 'design' && shading"><dt>Clue beside the board</dt><dd>Click it, or press Enter on it, to edit that line's runs</dd></div>
            <div v-if="customGroups.length > 0"><dt>I</dt><dd>Show each custom group containing the cell in turn, then none</dd></div>
            <div><dt>Ctrl + Z / Ctrl + Shift + Z</dt><dd>Undo / redo</dd></div>
          </dl>
        </details>
      </aside>
    </main>

    <footer class="footer">
      <p>Puzzles stay in this browser until you save a file. Nothing is uploaded.</p>
    </footer>

    <p class="visually-hidden" role="status" aria-live="polite" data-testid="announcer">{{ announcement }}</p>

    <DigitGroupEditor
      v-if="editingGroup"
      :puzzle="puzzle"
      :index="editingGroup.index"
      :cells="editingGroup.cells"
      :number="(editingGroup.index ?? customGroups.length) + 1"
      @save="saveGroup"
      @cancel="cancelGroup"
    />

    <DigitRunEditor
      v-if="editingRuns"
      :puzzle="puzzle"
      :focus-line="editingRuns.focusLine"
      @save="saveRuns"
      @cancel="cancelRuns"
    />

    <ConfirmDialog
      v-if="pendingGrid"
      :title="`Use a ${pendingGrid.size} × ${pendingGrid.size} grid?`"
      :intro="`Custom groups and run clues belong to the cells and lines of the ${puzzle.width} × ${puzzle.width} board, so a board of another size loses:`"
      :items="pendingGridLosses"
      note="Undo brings the previous board, its groups and its run clues back."
      :confirm-label="pendingGridConfirm"
      @confirm="applyGrid(pendingGrid.size, pendingGrid.givens)"
      @cancel="cancelGrid"
    />
  </div>
</template>

<style scoped>
/* Only the short history toolbar sits above the digit board, so it may reach further down the screen. */
.app.digit-app {
  --board-chrome: 290px;
  --board-floor: 360px;
}

.digit-stage {
  display: grid;
  gap: 14px;
  align-content: start;
}

.digit-toolbar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px 8px;
}

.digit-toolbar__hint {
  flex: 1 1 220px;
  margin: 0;
  color: var(--muted);
  font-size: 0.9rem;
}

.digit-frame {
  justify-items: stretch;
}

.digit-frame > * {
  inline-size: min(100%, 560px);
  justify-self: center;
}

.digit-app__pad {
  inline-size: min(100%, 560px);
  justify-self: center;
}

.digit-panel {
  align-content: start;
}

.digit-groups {
  display: grid;
  gap: 10px;
}

/* Leave room for the note controls below a phone board. The history buttons keep their
   accessible labels, and switching tools doesn't move the grid as the instructions wrap. */
@media (max-width: 500px) {
  .digit-app[data-mode="play"] .digit-workspace {
    padding-block-start: 12px;
    row-gap: 10px;
  }

  .digit-app[data-mode="play"] .digit-stage {
    gap: 8px;
  }

  .digit-app[data-mode="play"] .digit-toolbar .button {
    min-block-size: 44px;
    inline-size: 44px;
    padding-inline: 0;
  }

  .digit-app[data-mode="play"] .digit-toolbar .button span {
    display: none;
  }

  .digit-app[data-mode="play"] .digit-toolbar__hint {
    flex-basis: 10rem;
    line-height: 1.4;
  }
}

/* The pad follows the grid in keyboard order in every layout. */
@media (min-width: 961px) {
  .digit-stage {
    grid-row: 1 / 3;
  }

  .digit-frame > * {
    inline-size: min(100%, var(--board-fit));
  }

  .digit-panel {
    grid-row: 2;
  }
}

@media (max-width: 960px) and (min-width: 560px) and (max-height: 560px) {
  .digit-workspace {
    grid-template-columns: minmax(0, 1fr) clamp(230px, 36vw, 310px);
  }

  .digit-stage {
    grid-template-columns: minmax(0, 1fr);
  }

  .digit-frame > * {
    inline-size: min(100%, max(245px, 100svh - 54px));
  }

  .digit-app__pad {
    align-self: end;
    margin-block-end: 20px;
  }

  .digit-panel {
    grid-column: 1 / -1;
  }
}
</style>
