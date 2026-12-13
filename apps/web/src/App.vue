<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, shallowRef, watch } from "vue";
import type { Puzzle } from "./engine";
import AnalysisPanel from "./components/AnalysisPanel.vue";
import AppIcon from "./components/AppIcon.vue";
import BoardLegend from "./components/BoardLegend.vue";
import BoardView from "./components/BoardView.vue";
import ConfirmDialog from "./components/ConfirmDialog.vue";
import PlayPanel from "./components/PlayPanel.vue";
import RulesPanel from "./components/RulesPanel.vue";
import ToolPalette from "./components/ToolPalette.vue";
import { cellToolAvailable, sideToolAvailable, sideToolsFor, toolForKey } from "./components/tools";
import type { CellAction, CellTool, EdgeAction, SideTool } from "./components/types";
import { useEngineTask } from "./composables/useEngineTask";
import { useHistory } from "./composables/useHistory";
import {
  attemptToAnswer,
  emptyAttempt,
  isAttemptEmpty,
  sanitizeAttempt,
  withAttemptBorder,
  withAttemptColor,
  type Attempt,
} from "./model/answers";
import { workedExample } from "./model/example";
import { downloadPuzzle, readPuzzleFile } from "./model/files";
import {
  MAX_TITLE_LENGTH,
  cellName,
  edgeName,
  holeSet,
  scalarLength,
  type AnswerMode,
  type CellColor,
  type EdgeRef,
  type EdgeState,
  type Rules,
} from "./model/geometry";
import {
  answerModeOf,
  asksBorders,
  asksColors,
  blankPuzzle,
  clonePuzzle,
  colorClue,
  edgeClue,
  modeChangeLosses,
  puzzleKey,
  RELATION_TEXT,
  relationClue,
  withAnswerMode,
  withColorClue,
  withEdgeClue,
  withHoleToggled,
  withRelationClue,
  withRules,
  withSize,
  withTitle,
} from "./model/puzzle";
import { loadDraft, saveDraft, type Mode, type SaveResult } from "./model/storage";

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

const history = useHistory(loaded.kind === "loaded" ? loaded.draft.puzzle : workedExample());
const puzzle = history.present;
const key = computed(() => puzzleKey(puzzle.value));
const mode = ref<Mode>(loaded.kind === "loaded" ? loaded.draft.mode : "design");
const attempt = shallowRef<Attempt>(loaded.kind === "loaded" ? loaded.draft.attempt : emptyAttempt());
const clearedAttempt = shallowRef<Attempt | null>(null);
const answerMode = computed(() => answerModeOf(puzzle.value));
// In borders mode the only cell tool removes cells. A missed side should be harmless by default.
const cellChoice = ref<CellTool>("blue");
const sideChoice = ref<SideTool>("edge");
const cutting = ref(false);
watch([mode, answerMode], () => {
  cutting.value = false;
});
const cellTool = computed<CellTool | null>({
  get: () => (asksColors(answerMode.value) ? cellChoice.value : cutting.value ? "hole" : null),
  set: (value) => {
    if (!asksColors(answerMode.value)) cutting.value = value === "hole";
    else if (value !== null) cellChoice.value = value;
  },
});
const sideTool = computed<SideTool>({
  get: () =>
    sideToolAvailable(sideChoice.value, answerMode.value) ? sideChoice.value : sideToolsFor(answerMode.value)[0]!.value,
  set: (value) => {
    sideChoice.value = value;
  },
});
const analysis = useEngineTask();
const checking = useEngineTask();
const uncolored = ref<number[] | null>(null);
const announcement = ref("");
const board = ref<InstanceType<typeof BoardView> | null>(null);
const fileInput = ref<HTMLInputElement | null>(null);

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
watch(puzzle, (next, previous) => {
  marks.set(previous, attempt.value);
  attempt.value = marks.get(next) ?? emptyAttempt();
  clearedAttempt.value = null;
  analysis.invalidate();
  checking.invalidate();
  uncolored.value = null;
}, { flush: "sync" });
watch(attempt, () => {
  checking.invalidate();
  uncolored.value = null;
  if (!isAttemptEmpty(attempt.value)) clearedAttempt.value = null;
});

// ----- Local draft persistence -----
const saveState = ref<SaveResult>({ ok: true });
watch(
  [puzzle, attempt, mode],
  () => {
    saveState.value = loaded.kind === "protected"
      ? { ok: false, message: loaded.message }
      : saveDraft({ puzzle: puzzle.value, attempt: attempt.value, mode: mode.value });
  },
  { immediate: true },
);

// ----- Design edits -----
function commit(next: Puzzle, label: string, mergeKey?: string): void {
  marks.set(next, sanitizeAttempt(next, attempt.value));
  if (history.commit(next, label, mergeKey)) announce(label);
}

function replaceBoard(next: Puzzle, label: string): void {
  if (!history.commit(next, label)) {
    attempt.value = emptyAttempt();
    clearedAttempt.value = null;
  }
  announce(label);
}

function designCell(id: number, action: CellAction): void {
  const p = puzzle.value;
  const name = cellName(p.width, id);
  const hole = holeSet(p).has(id);
  const tool = cellTool.value;
  const effective = action === "primary" ? (tool === "erase" ? "clear" : tool) : action;
  if (effective === null) {
    announce("Select a line to edit a side, or enable Cut / restore to change the board shape.");
    return;
  }
  if ((effective === "blue" || effective === "yellow") && !asksColors(answerMode.value)) {
    announce("Players only draw borders in this puzzle, so cells take no color clues.");
    return;
  }

  if (effective === "hole") {
    const result = withHoleToggled(p, id);
    if (result.ok) commit(result.puzzle, hole ? `Restore ${name}` : `Cut out ${name}`);
    else announce(result.message);
    return;
  }
  if (effective === "clear") {
    if (hole) announce(`${name} is cut out. Use Cut / restore to bring it back.`);
    else if (colorClue(p, id) === null) announce(`${name} has no clue`);
    else commit(withColorClue(p, id, null), `Clear ${name}`);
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
    commit(
      withColorClue(base, id, same ? null : color),
      hole ? `Restore ${name} as ${color}` : same ? `Clear ${name}` : `Set ${name} ${color}`,
    );
  }
}

/** What a click or Space does with each side tool; the border tool cycles border, open, and none. */
const SIDE_TOOL_ACTIONS = { edge: "cycle", same: "same", different: "different", clear: "clear" } as const;

function designEdge(edge: EdgeRef, action: EdgeAction): void {
  const p = puzzle.value;
  const { a, b } = edge;
  const name = edgeName(p.width, a, b);
  const resolved = action === "primary" ? SIDE_TOOL_ACTIONS[sideTool.value] : action;
  const currentEdge = edgeClue(p, a, b);
  const currentRelation = relationClue(p, a, b);

  if (resolved === "clear") {
    if (currentEdge === null && currentRelation === null) announce(`Side ${name} has no clue`);
    else commit(withRelationClue(withEdgeClue(p, a, b, null), a, b, null), `Clear side ${name}`);
    return;
  }
  if (resolved === "same" || resolved === "different") {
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
      : currentRelation === null
        ? `Clear side ${name}`
        : `Remove the fixed ${currentEdge} clue from side ${name}`,
  );
}

function resize(width: number, height: number): void {
  replaceBoard(withSize(puzzle.value, width, height), `Resize board to ${width} × ${height}`);
}
function setRules(rules: Rules): void {
  const label =
    rules.alternate !== puzzle.value.rules.alternate
      ? `Turn alternating colors ${rules.alternate ? "on" : "off"}`
      : rules.regionSize === null
        ? "Turn region size off"
        : `Set region size ${rules.regionSize}`;
  commit(withRules(puzzle.value, rules), label);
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
const pendingMode = shallowRef<{ mode: AnswerMode; losses: string[] } | null>(null);

function requestAnswerMode(next: AnswerMode): void {
  if (next === answerMode.value) return;
  const losses = modeChangeLosses(puzzle.value, next, {
    colors: attempt.value.colors.size,
    borders: attempt.value.borders.size,
  });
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
    announce("This puzzle asks only for borders. Select the line between two cells to draw one.");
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
  if (action === "same" || action === "different") return;
  const current = attempt.value.borders.has(edge.key);
  const next = action === "primary" ? !current : action === "border";
  attempt.value = withAttemptBorder(attempt.value, edge.key, next);
  announce(`Side ${name} ${next ? "border" : "open"}`);
}

function checkAnswer(): void {
  const built = attemptToAnswer(puzzle.value, attempt.value);
  checking.clear();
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
  attempt.value = emptyAttempt();
  clearedAttempt.value = previous;
  announce("Marks cleared");
}

function restoreAttempt(): void {
  if (clearedAttempt.value === null) return;
  attempt.value = sanitizeAttempt(puzzle.value, clearedAttempt.value);
  clearedAttempt.value = null;
  announce("Marks restored");
}

function setMode(next: Mode): void {
  if (mode.value === next) return;
  mode.value = next;
  checking.clear();
  uncolored.value = null;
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

function chooseFile(): void {
  fileInput.value?.click();
}

async function onFileChosen(event: Event): Promise<void> {
  const input = event.target as HTMLInputElement;
  const file = input.files?.[0];
  input.value = "";
  if (file === undefined) return;
  try {
    const opened = await readPuzzleFile(file);
    replaceBoard(opened, `Open “${opened.title}”`);
    setMode("play");
    notices.value = notices.value.filter((notice) => notice.tone !== "error" || !notice.title.startsWith("Could not open"));
    notify("info", `Opened “${opened.title}”.`, "You are in play mode. Switch to Design to edit it; Undo returns to your previous puzzle.");
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error);
    notify("error", `Could not open “${file.name}”.`, `${detail} Your current puzzle is unchanged.`);
  }
}

// ----- Global shortcuts -----
function isTyping(target: EventTarget | null): boolean {
  return target instanceof HTMLElement && (target.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName));
}
function onGlobalKeydown(event: KeyboardEvent): void {
  // While the confirmation is open, its own buttons have the keyboard.
  if (isTyping(event.target) || pendingMode.value !== null) return;
  const modifier = event.ctrlKey || event.metaKey;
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
    const chosen = toolForKey(event.key);
    if (chosen === null) return;
    event.preventDefault();
    const available =
      chosen.group === "cell"
        ? cellToolAvailable(chosen.tool.value, answerMode.value)
        : sideToolAvailable(chosen.tool.value, answerMode.value);
    if (!available) {
      announce(`${chosen.tool.label} is not used when players answer with ${MODE_NAMES[answerMode.value]}`);
      return;
    }
    if (chosen.group === "cell") cellTool.value = chosen.tool.value;
    else sideTool.value = chosen.tool.value;
    announce(`${chosen.group === "cell" ? "Cell" : "Side"} tool: ${chosen.tool.label}`);
  }
}
onMounted(() => window.addEventListener("keydown", onGlobalKeydown));
onBeforeUnmount(() => window.removeEventListener("keydown", onGlobalKeydown));

const plural = (count: number, noun: string): string => `${count} ${noun}${count === 1 ? "" : "s"}`;
const titleLength = computed(() => scalarLength(puzzle.value.title));
const boardLabel = computed(
  () =>
    `${mode.value === "design" ? "Design board" : "Play board"}, ${plural(puzzle.value.width, "column")} by ${plural(puzzle.value.height, "row")}`,
);
</script>

<template>
  <a class="skip-link" href="#board" @click.prevent="board?.focus()">Skip to the board</a>
  <div class="app" :data-mode="mode">
    <header class="topbar">
      <div class="brand">
        <svg class="brand__mark" viewBox="0 0 32 32" aria-hidden="true">
          <rect x="2" y="2" width="28" height="28" rx="6" class="brand__tile" />
          <rect x="6" y="6" width="10" height="10" rx="1.5" class="brand__blue" />
          <rect x="16" y="16" width="10" height="10" rx="1.5" class="brand__blue" />
          <rect x="16" y="6" width="10" height="10" rx="1.5" class="brand__yellow" />
          <rect x="6" y="16" width="10" height="10" rx="1.5" class="brand__yellow" />
          <path d="M16 5v11h11" class="brand__line" />
        </svg>
        <span class="brand__name">Logic Grids</span>
        <span class="brand__tag">prototype</span>
      </div>

      <div class="mode-switch" role="group" aria-label="Mode">
        <button type="button" :aria-pressed="mode === 'design'" @click="setMode('design')">Design</button>
        <button type="button" :aria-pressed="mode === 'play'" @click="setMode('play')">Play</button>
      </div>

      <div class="file-actions">
        <button type="button" class="button button--quiet" @click="chooseFile">
          <AppIcon name="open-file" /> <span>Open file</span>
        </button>
        <button type="button" class="button button--quiet" data-testid="export" @click="exportFile">
          <AppIcon name="save-file" /> <span>Save file</span>
        </button>
        <input
          ref="fileInput"
          class="visually-hidden"
          type="file"
          accept=".json,application/json"
          tabindex="-1"
          aria-hidden="true"
          data-testid="file-input"
          @change="onFileChosen"
        />
      </div>

      <p class="save-state" :class="{ 'is-failed': !saveState.ok }" data-testid="save-state">
        <AppIcon :name="saveState.ok ? 'check' : 'alert'" />
        {{ saveState.ok ? "Draft saved in this browser" : "Draft not saved" }}
      </p>
    </header>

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
        class="stage"
        :aria-labelledby="mode === 'play' ? 'puzzle-title' : undefined"
        :aria-label="mode === 'design' ? 'Puzzle editor' : undefined"
      >
        <div class="stage__head">
          <p class="eyebrow">{{ mode === "design" ? "Designing" : "Playing" }} · {{ puzzle.width }} × {{ puzzle.height }}</p>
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
          :answer-mode="answerMode"
          :can-undo="history.canUndo.value"
          :can-redo="history.canRedo.value"
          :undo-label="history.undoLabel.value"
          :redo-label="history.redoLabel.value"
          @undo="undo"
          @redo="redo"
        />
        <p v-else class="play-hint" data-testid="play-hint">
          <template v-if="asksColors(answerMode)">Tap a cell to cycle <strong>blue → yellow → blank</strong>.</template>
          <template v-if="answerMode === 'both'">{{ " " }}</template>
          <template v-if="asksBorders(answerMode)">Tap the line between two cells to draw or erase a border.</template>
        </p>

        <div id="board" class="board-frame">
          <BoardView
            ref="board"
            :puzzle="puzzle"
            :mode="mode"
            :attempt="attempt"
            :label="boardLabel"
            described-by="keyboard-help"
            @cell="onCell"
            @edge="onEdge"
          />
        </div>

        <BoardLegend :mode="mode" :puzzle="puzzle" />

        <details class="keyboard-help">
          <summary><AppIcon name="keyboard" /> Keyboard controls</summary>
          <dl v-if="mode === 'design'" id="keyboard-help">
            <div><dt>Arrows</dt><dd>Move between cells</dd></div>
            <div><dt>Shift + Arrow</dt><dd>Select the side in that direction</dd></div>
            <div><dt>Space / Enter</dt><dd>Apply the cell or side tool</dd></div>
            <div v-if="asksColors(answerMode)"><dt>B / Y</dt><dd>On a cell: fix it blue or yellow</dd></div>
            <div v-if="asksBorders(answerMode)"><dt>B / O</dt><dd>On a side: fix a border or keep it open</dd></div>
            <div v-if="asksColors(answerMode)"><dt>S / D</dt><dd>On a side: same or different colors</dd></div>
            <div><dt>X</dt><dd>Cut out or restore a cell</dd></div>
            <div><dt>Delete</dt><dd>Clear the cell or every clue on the side</dd></div>
            <div><dt>1 – 4 / 5 – 8</dt><dd>Choose a cell tool / side tool</dd></div>
            <div><dt>Ctrl + Z / Ctrl + Shift + Z</dt><dd>Undo / redo</dd></div>
          </dl>
          <dl v-else id="keyboard-help">
            <div><dt>Arrows</dt><dd>Move between cells</dd></div>
            <div v-if="asksBorders(answerMode)"><dt>Shift + Arrow</dt><dd>Select the side in that direction</dd></div>
            <div v-else><dt>Shift + Arrow</dt><dd>Read a same or different clue on a side</dd></div>
            <div v-if="asksColors(answerMode)"><dt>Space / Enter</dt><dd>On a cell: cycle its color</dd></div>
            <div v-if="asksBorders(answerMode)"><dt>Space / Enter</dt><dd>On a side: draw or erase a border</dd></div>
            <div v-if="asksColors(answerMode)"><dt>B / Y</dt><dd>On a cell: blue or yellow</dd></div>
            <div v-if="asksBorders(answerMode)"><dt>B / O</dt><dd>On a side: border or open</dd></div>
            <div><dt>Delete</dt><dd>Clear the cell or side</dd></div>
          </dl>
        </details>
      </section>

      <aside class="panel" :aria-label="mode === 'design' ? 'Puzzle settings and analysis' : 'Play controls'">
        <template v-if="mode === 'design'">
          <RulesPanel
            :puzzle="puzzle"
            @resize="resize"
            @rules="setRules"
            @answer-mode="requestAnswerMode"
            @blank="startBlank"
            @example="startExample"
          />
          <AnalysisPanel
            :puzzle="puzzle"
            :state="analysis.state.value"
            :puzzle-key="key"
            @analyze="analyze"
            @cancel="analysis.cancel"
          />
        </template>
        <PlayPanel
          v-else
          :puzzle="puzzle"
          :attempt="attempt"
          :state="checking.state.value"
          :uncolored="uncolored"
          :can-restore="clearedAttempt !== null"
          @check="checkAnswer"
          @reset="resetAttempt"
          @restore="restoreAttempt"
        />
      </aside>
    </main>

    <footer class="footer">
      <p>Puzzles stay in this browser until you save a file. Nothing is uploaded.</p>
    </footer>

    <ConfirmDialog
      v-if="pendingMode"
      :title="`Switch to ${MODE_NAMES[pendingMode.mode]}?`"
      :intro="`${pendingMode.mode === 'colors' ? 'Players will only color cells' : 'Players will only draw borders'}, so this puzzle loses:`"
      :items="pendingMode.losses"
      note="Undo brings them back."
      confirm-label="Switch and remove"
      @confirm="applyAnswerMode(pendingMode.mode)"
      @cancel="cancelAnswerMode"
    />

    <p class="visually-hidden" role="status" aria-live="polite" data-testid="announcer">{{ announcement }}</p>
  </div>
</template>
