<script setup lang="ts">
// A square digit grid: classic Sudoku, its 4×4 form, or a Latin square without boxes. The shell
// owns the puzzle, entries, notes, selection and conflicts; the board draws them and reports input.
// Custom groups are drawn over the cells: diagonals as lines through the centers and other groups
// as dashed outlines inside their cells. Digits and pencil marks stay on top of every drawing.
// A puzzle with shading run clues gains clue margins above and to the left, and shaded cells. The
// margins and grid share one square, so the board keeps its footprint and only its cells shrink.
// In Play with Notes on, a drag, a tap while adding cells, Shift+arrow or Space choose several
// empty cells for notes. The shell keeps that selection; the board reports gestures with
// `noteSelection` and draws the chosen cells with a dashed inset outline beside the active cell.
import { computed, nextTick, onBeforeUnmount, ref, watch, type FunctionalComponent } from "vue";
import { digitShadingOf, type DigitPuzzle } from "../engine";
import { boardLabel, boxLines, cellLines, cellViews, isCell, keyAction, noteColumns, type DigitCellView } from "./board";
import { groupViews } from "./board-groups";
import { cellShades, clueMarginSpan, marginKey, runViews } from "./board-shading";
import { baseCells, cellAt, isBatch, NoteDrag, noteKeyAction, toggled, type GridPoint, type NoteSelection } from "./note-selection";
import type { ShadeAxis } from "./shading";

const props = defineProps<{
  puzzle: DigitPuzzle;
  /** Player entries, or nothing in design and view modes that show only givens and answers. */
  entries: ReadonlyMap<number, number>;
  notes: ReadonlyMap<number, readonly number[]>;
  selected: number;
  conflicts: ReadonlySet<number>;
  mode: "design" | "play" | "view";
  /** Name a read-only preview that shows a design instead of a completed answer. */
  viewLabel?: string;
  noteMode?: boolean;
  /** Cells that differ between two answers, shown in view mode. */
  differences?: ReadonlySet<number>;
  /** The custom group picked out from the key, zero-based, or null for none. */
  highlightGroup?: number | null;
  /** The cell the last hint filled, marked until the next edit. */
  hinted?: number | null;
  /**
   * Independent shading marks: true is shaded, false is clear, and a missing cell is undecided.
   * Ignored unless the puzzle's shading is an answer of its own.
   */
  shades?: ReadonlyMap<number, boolean>;
  /** In play, a cell click or Space reports `shade` for the shell to change that cell's mark. */
  shadeTool?: boolean;
  /**
   * The cells chosen for notes that can take them, which may leave out the active cell or be empty.
   * Read only in Play with Notes on and the shade tool off.
   */
  noteSelection?: readonly number[];
  /** Whether a tap adds or removes a cell and moving keeps the chosen cells, in Notes. */
  addCells?: boolean;
}>();

const emit = defineEmits<{
  select: [cell: number];
  digit: [digit: number];
  erase: [];
  toggleNotes: [];
  /** I was pressed on a cell of a puzzle with custom groups; the shell picks out the next one. */
  inspect: [cell: number];
  /** A clue margin was chosen in design mode. */
  editRun: [axis: ShadeAxis, index: number];
  /** A cell was clicked, or Space pressed on it, in play with the shade tool on. */
  shade: [cell: number];
  /**
   * A drag, a tap while adding cells, Shift+arrow, Space, or a move while adding cells chose these
   * cells for notes and made `active` the active cell. A plain tap or move sends `select` instead.
   */
  noteSelection: [cells: number[], active: number];
  /** Escape in Notes: keep only the active cell and stop adding cells. */
  singleNote: [];
}>();

/** Renders its children with no element of its own, so a board without shading keeps its markup. */
const Bare: FunctionalComponent = (_, { slots }) => slots.default?.();

const root = ref<HTMLElement | null>(null);
const size = computed(() => props.puzzle.width);
const interactive = computed(() => props.mode !== "view");
const shading = computed(() => digitShadingOf(props.puzzle));
const values = computed(() => {
  const result = new Map<number, number>(props.entries);
  for (const [id, digit] of props.puzzle.givens) result.set(id, digit);
  return result;
});
/** Whether gestures and keys choose cells for notes rather than only moving the active cell. */
const selecting = computed(() => props.mode === "play" && props.noteMode === true && !props.shadeTool);
/** Empty, editable cells: the only ones a selection for notes takes. */
const eligible = (cell: number): boolean => isCell(props.puzzle, cell) && !values.value.has(cell);
/** The selection a drag in progress would make, shown until the drag ends or is cancelled. */
const preview = ref<NoteSelection | null>(null);
/** The active cell, which follows a drag in progress. */
const activeCell = computed(() => preview.value?.active ?? props.selected);
const chosen = computed(() => (selecting.value ? (preview.value?.cells ?? baseCells(props.noteSelection, props.selected, eligible)) : []));
/** Chosen cells are drawn apart from the active cell only when they differ from it alone. */
const batch = computed(() => selecting.value && isBatch(chosen.value, activeCell.value, eligible));
const picked = computed(() => new Set(chosen.value));
const shadeList = computed(() =>
  shading.value === null ? undefined : cellShades(shading.value, size.value, values.value, props.shades),
);
const runs = computed(() =>
  shading.value === null || shadeList.value === undefined
    ? null
    : runViews(shading.value, size.value, shadeList.value, activeCell.value, props.mode),
);
/**
 * Each clue margin is half a cell per number of the longest clue, plus a quarter cell between the
 * clues and the grid, so both margins and the grid share one square.
 */
const span = computed(() => clueMarginSpan(shading.value));
/** The board's footprint in cells, margins included, which the shell sizes the board and itself by. */
const footprint = computed(() => ({ "--board-w": size.value + span.value, "--board-h": props.puzzle.height + span.value }));
const frame = computed(() =>
  shading.value === null
    ? {}
    : {
        class: ["digit-shaded", `digit-shaded--${props.mode}`],
        style: { "--n": size.value, "--span": span.value, ...footprint.value },
        "data-testid": "digit-shaded-board",
      },
);
const frameGrid = computed(() => (shading.value === null ? {} : { class: "digit-shaded__grid" }));
/** The margin item in each clue toolbar that takes Tab focus in design mode. */
const marginFocus = ref<Record<ShadeAxis, number>>({ row: 0, column: 0 });
/** Kept on the board when a smaller puzzle replaces a larger one. */
const marginStop = (axis: ShadeAxis): number => Math.min(marginFocus.value[axis], size.value - 1);
const views = computed(() =>
  cellViews(props.puzzle, {
    entries: props.entries,
    notes: props.notes,
    selected: activeCell.value,
    conflicts: props.conflicts,
    differences: props.differences,
    mode: props.mode,
    highlightGroup: props.highlightGroup ?? null,
    shades: shadeList.value,
  }),
);
const groups = computed(() => groupViews(props.puzzle));
const highlight = computed(() => {
  const index = props.highlightGroup ?? null;
  return index !== null && index >= 0 && index < groups.value.length ? index : null;
});
/** The picked-out group comes last so it is drawn over the others. */
const drawn = computed(() => [...groups.value].sort((a, b) => Number(a.index === highlight.value) - Number(b.index === highlight.value)));
/** Groups holding the selected cell are drawn darker, so a player can see what a cell belongs to. */
const active = computed(() => new Set(views.value.find((view) => view.selected)?.groups ?? []));
/** Past this many groups the overview recedes and only the selected cell's groups stand out. */
const DENSE_GROUPS = 12;
const rows = computed(() => {
  const result: DigitCellView[][] = [];
  for (let row = 0; row < props.puzzle.height; row += 1) result.push(views.value.slice(row * size.value, (row + 1) * size.value));
  return result;
});
const thin = computed(() => cellLines(props.puzzle));
const heavy = computed(() => boxLines(props.puzzle));
const slots = computed(() => Array.from({ length: size.value }, (_, index) => index + 1));
const selectedValue = computed(() => views.value.find((view) => view.selected)?.value ?? null);
/** The cell that takes Tab focus: the selection, or the first cell before anything is selected. */
const anchor = computed(() => (isCell(props.puzzle, props.selected) ? props.selected : 0));

function cellElement(id: number): HTMLElement | null {
  return root.value?.querySelector<HTMLElement>(`[data-cell="${id}"]`) ?? null;
}

function focus(): void {
  if (interactive.value) cellElement(anchor.value)?.focus();
}

// Keep focus on the selected cell when the selection moves while the board has focus.
watch(
  () => props.selected,
  async () => {
    if (!root.value?.contains(document.activeElement)) return;
    await nextTick();
    focus();
  },
);

function onCellFocus(id: number): void {
  if (!isCell(props.puzzle, props.selected)) emit("select", id);
}

/** A tap, click, or assistive click on a cell while choosing cells for notes. */
function tapNoteCell(id: number): void {
  if (props.addCells) {
    const cells = baseCells(props.noteSelection, props.selected, eligible);
    emit("noteSelection", eligible(id) ? toggled(cells, id) : [...cells], id);
  } else if (id !== props.selected || batch.value) emit("select", id);
}

function onCellClick(id: number, event: MouseEvent): void {
  if (selecting.value) {
    if (!clickRepeatsPointer(event)) tapNoteCell(id);
    return;
  }
  if (interactive.value && id !== props.selected) emit("select", id);
  if (props.mode === "play" && props.shadeTool && shading.value !== null) emit("shade", id);
}

function onRunClick(axis: ShadeAxis, index: number): void {
  marginFocus.value = { ...marginFocus.value, [axis]: index };
  emit("editRun", axis, index);
}

function onRunKeydown(event: KeyboardEvent, axis: ShadeAxis, index: number): void {
  if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
  const next = marginKey(event.key, axis, index, size.value);
  if (next === null) return;
  event.preventDefault();
  marginFocus.value = { ...marginFocus.value, [axis]: next };
  const frameElement = root.value?.parentElement;
  frameElement?.querySelector<HTMLElement>(`[data-testid="digit-run-${axis}-${next}"]`)?.focus();
}

// ----- Choosing cells for notes by pointer -----

/** How far a pointer moves before a press can become a drag, in CSS pixels. */
const TAP_SLOP = 6;
/** How long after a pointer is released its click is taken as part of the gesture. */
const CLICK_GUARD_MS = 800;

interface NoteGesture {
  readonly pointerId: number;
  readonly startX: number;
  readonly startY: number;
  moved: boolean;
  readonly drag: NoteDrag;
}

let gesture: NoteGesture | null = null;
let clickGuardUntil = 0;

/**
 * A pointer press also produces a click once released, which the pointer handlers already acted
 * on. Clicks without a pointer gesture before them, from assistive technology, still act.
 */
function clickRepeatsPointer(event: MouseEvent): boolean {
  return event.detail > 0 && performance.now() < clickGuardUntil;
}

/** The pointer position in cell widths from the grid's top-left corner, inside the border. */
function gridPoint(event: PointerEvent): GridPoint | null {
  const element = root.value;
  if (element === null || element.clientWidth === 0 || element.clientHeight === 0) return null;
  const box = element.getBoundingClientRect();
  return {
    x: ((event.clientX - box.left - element.clientLeft) * size.value) / element.clientWidth,
    y: ((event.clientY - box.top - element.clientTop) * props.puzzle.height) / element.clientHeight,
  };
}

function endGesture(): void {
  const active = gesture;
  gesture = null;
  preview.value = null;
  if (active === null) return;
  try {
    if (root.value?.hasPointerCapture(active.pointerId)) root.value.releasePointerCapture(active.pointerId);
  } catch {
    // The pointer is already gone, which releases the capture anyway.
  }
}

/** Drops a drag in progress, leaving the selection and focus as they were before the press. */
function cancelGesture(): void {
  if (gesture === null) return;
  clickGuardUntil = performance.now() + CLICK_GUARD_MS;
  endGesture();
  if (root.value?.contains(document.activeElement)) focus();
}

function onPointerDown(event: PointerEvent): void {
  if (gesture !== null) {
    // A second finger means a pinch or a mistake, not a selection.
    if (event.pointerId !== gesture.pointerId) cancelGesture();
    return;
  }
  if (!selecting.value || !event.isPrimary || (event.pointerType === "mouse" && event.button !== 0)) return;
  const point = gridPoint(event);
  const start = point === null ? null : cellAt({ width: size.value, height: props.puzzle.height }, point);
  if (point === null || start === null) return;
  const base = props.addCells ? baseCells(props.noteSelection, props.selected, eligible) : [];
  gesture = {
    pointerId: event.pointerId,
    startX: event.clientX,
    startY: event.clientY,
    moved: false,
    drag: new NoteDrag({ width: size.value, height: props.puzzle.height }, start, point, base, eligible),
  };
  try {
    root.value?.setPointerCapture(event.pointerId);
  } catch {
    // Without capture the drag still follows the pointer while it stays over the board.
  }
}

function onPointerMove(event: PointerEvent): void {
  const active = gesture;
  if (active === null || event.pointerId !== active.pointerId) return;
  if (!active.moved) {
    // Small jitter during a tap must not reach a neighboring cell.
    if (Math.hypot(event.clientX - active.startX, event.clientY - active.startY) <= TAP_SLOP) return;
    active.moved = true;
  }
  const point = gridPoint(event);
  if (point !== null && active.drag.moveTo(point) && active.drag.dragged) preview.value = active.drag.selection;
}

function onPointerUp(event: PointerEvent): void {
  const active = gesture;
  if (active === null || event.pointerId !== active.pointerId) return;
  clickGuardUntil = performance.now() + CLICK_GUARD_MS;
  onPointerMove(event);
  endGesture();
  if (!active.drag.dragged) {
    tapNoteCell(active.drag.start);
    return;
  }
  const { cells, active: cell } = active.drag.selection;
  emit("noteSelection", [...cells], cell);
}

function onPointerCancel(event: PointerEvent): void {
  if (gesture !== null && event.pointerId === gesture.pointerId) cancelGesture();
}

function onContextMenu(event: Event): void {
  // A long press must not open a menu in the middle of a drag.
  if (gesture !== null) event.preventDefault();
}

watch(() => [selecting.value, props.puzzle, props.mode] as const, cancelGesture);
onBeforeUnmount(endGesture);

function onKeydown(event: KeyboardEvent): void {
  if (gesture !== null && event.key === "Escape") {
    event.preventDefault();
    cancelGesture();
    return;
  }
  if (selecting.value) {
    const cells = baseCells(props.noteSelection, props.selected, eligible);
    const choice = noteKeyAction(props.puzzle, { selected: anchor.value, cells, addCells: props.addCells === true, eligible }, event);
    if (choice !== null) {
      event.preventDefault();
      if (choice.kind === "selection") emit("noteSelection", [...choice.cells], choice.active);
      else if (choice.kind === "single") emit("singleNote");
      return;
    }
  }
  const plain = !event.altKey && !event.ctrlKey && !event.metaKey && !event.shiftKey;
  if (event.key === " " && plain && props.mode === "play" && props.shadeTool && shading.value !== null) {
    event.preventDefault();
    emit("shade", anchor.value);
    return;
  }
  const action = keyAction(props.puzzle, props.mode, props.selected, event);
  if (action === null) return;
  event.preventDefault();
  if (action.kind === "move") {
    if (action.cell !== props.selected || batch.value) emit("select", action.cell);
  } else if (action.kind === "digit") emit("digit", action.digit);
  else if (action.kind === "erase") emit("erase");
  else if (action.kind === "inspect") emit("inspect", action.cell);
  else emit("toggleNotes");
}

defineExpose({ focus, footprint });
</script>

<template>
  <component :is="shading ? 'div' : Bare" v-bind="frame">
  <component :is="shading ? 'div' : Bare" v-bind="frameGrid">
  <div
    ref="root"
    class="digit-board"
    :class="[
      `digit-board--${mode}`,
      { 'is-noting': mode === 'play' && noteMode, 'is-selecting': selecting, 'has-note-batch': batch, 'is-shading': mode === 'play' && shadeTool && shading !== null, 'has-shading': shading !== null, 'has-groups': groups.length > 0, 'has-many-groups': groups.length > DENSE_GROUPS, 'is-showing-group': highlight !== null },
    ]"
    :style="{ '--n': size, '--note-columns': noteColumns(size), ...(shading ? {} : footprint) }"
    :role="interactive ? 'grid' : 'table'"
    :aria-label="boardLabel(puzzle, mode, viewLabel)"
    :aria-readonly="mode === 'view' ? undefined : false"
    :aria-multiselectable="selecting ? true : undefined"
    data-testid="digit-board"
    @keydown="onKeydown"
    @pointerdown="onPointerDown"
    @pointermove="onPointerMove"
    @pointerup="onPointerUp"
    @pointercancel="onPointerCancel"
    @lostpointercapture="onPointerCancel"
    @contextmenu="onContextMenu"
  >
    <div v-for="(row, y) in rows" :key="y" class="digit-board__row" role="row">
      <div
        v-for="cell in row"
        :key="cell.id"
        class="digit-board__cell"
        :class="{
          'is-given': cell.given,
          'is-entry': cell.value !== null && !cell.given,
          'is-selected': cell.selected,
          'is-picked': batch && picked.has(cell.id),
          'is-peer': cell.peer,
          'is-same': cell.same,
          'is-conflict': cell.conflict,
          'is-different': cell.differs,
          'is-shown': cell.shown,
          'is-hinted': cell.id === hinted && cell.value !== null,
          [`is-${cell.shade}`]: cell.shade !== null,
        }"
        :role="interactive ? 'gridcell' : 'cell'"
        :aria-label="cell.label"
        :aria-selected="interactive ? (selecting ? picked.has(cell.id) : cell.selected) : undefined"
        :aria-readonly="interactive && mode === 'play' && cell.given ? true : undefined"
        :tabindex="interactive ? (cell.id === anchor ? 0 : -1) : undefined"
        :data-cell="cell.id"
        :data-testid="`digit-cell-${cell.id}`"
        :data-shade="cell.shade ?? undefined"
        @focus="onCellFocus(cell.id)"
        @click="onCellClick(cell.id, $event)"
      >
        <span v-if="cell.shade === 'shaded'" class="digit-board__shade" aria-hidden="true"></span>
        <span v-else-if="cell.shade === 'clear' && shading?.digits === null" class="digit-board__clear" aria-hidden="true"></span>
        <span v-if="cell.value !== null" class="digit-board__value" aria-hidden="true">{{ cell.value }}</span>
        <span v-else-if="cell.notes.length > 0" class="digit-board__notes" aria-hidden="true">
          <span
            v-for="digit in slots"
            :key="digit"
            class="digit-board__note"
            :class="{ 'is-match': digit === selectedValue }"
            >{{ cell.notes.includes(digit) ? digit : "" }}</span
          >
        </span>
      </div>
    </div>
    <svg class="digit-board__lines" :viewBox="`0 0 ${size} ${puzzle.height}`" preserveAspectRatio="none" aria-hidden="true" focusable="false">
      <g class="digit-board__thin">
        <line v-for="x in thin.columns" :key="`c${x}`" :x1="x" :x2="x" y1="0" :y2="puzzle.height" vector-effect="non-scaling-stroke" />
        <line v-for="y in thin.rows" :key="`r${y}`" :y1="y" :y2="y" x1="0" :x2="size" vector-effect="non-scaling-stroke" />
      </g>
      <g class="digit-board__heavy">
        <line v-for="x in heavy.columns" :key="`c${x}`" :x1="x" :x2="x" y1="0" :y2="puzzle.height" vector-effect="non-scaling-stroke" />
        <line v-for="y in heavy.rows" :key="`r${y}`" :y1="y" :y2="y" x1="0" :x2="size" vector-effect="non-scaling-stroke" />
      </g>
    </svg>
    <svg
      v-if="groups.length > 0"
      class="digit-board__groups"
      :viewBox="`0 0 ${size} ${puzzle.height}`"
      preserveAspectRatio="none"
      aria-hidden="true"
      focusable="false"
      data-testid="digit-board-groups"
    >
      <path
        v-for="group in drawn"
        :key="group.index"
        class="digit-group"
        :class="[
          `digit-group--${group.drawing}`,
          `digit-group--layer-${group.layer}`,
          { 'is-active': active.has(group.index), 'is-shown': group.index === highlight, 'is-muted': highlight !== null && group.index !== highlight },
        ]"
        :d="group.path"
        :data-group="group.index"
        vector-effect="non-scaling-stroke"
      />
    </svg>
  </div>
  <template v-if="runs">
    <div
      v-for="axis in (['column', 'row'] as const)"
      :key="axis"
      class="digit-runs"
      :class="`digit-runs--${axis}`"
      :role="mode === 'design' ? 'toolbar' : 'list'"
      :aria-label="axis === 'row' ? 'Row clues' : 'Column clues'"
      :aria-orientation="mode === 'design' ? (axis === 'row' ? 'vertical' : 'horizontal') : undefined"
      :data-testid="`digit-runs-${axis}`"
    >
      <template v-for="run in axis === 'row' ? runs.rows : runs.columns" :key="run.index">
        <button
          v-if="mode === 'design'"
          type="button"
          class="digit-run"
          :class="[`digit-run--${run.state}`, { 'is-active': run.active }]"
          :aria-label="run.label"
          :tabindex="marginStop(axis) === run.index ? 0 : -1"
          :data-state="run.state"
          :data-testid="`digit-run-${axis}-${run.index}`"
          @click="onRunClick(axis, run.index)"
          @keydown="onRunKeydown($event, axis, run.index)"
        >
          <span class="digit-run__numbers" aria-hidden="true">
            <span v-for="(text, position) in run.numbers" :key="position" class="digit-run__number">{{ text }}</span>
            <span v-if="run.numbers.length === 0" class="digit-run__number digit-run__none">+</span>
          </span>
        </button>
        <div
          v-else
          role="listitem"
          class="digit-run"
          :class="[`digit-run--${run.state}`, { 'is-active': run.active }]"
          :data-state="run.state"
          :data-testid="`digit-run-${axis}-${run.index}`"
        >
          <span class="visually-hidden">{{ run.label }}</span>
          <span class="digit-run__numbers" aria-hidden="true">
            <span v-for="(text, position) in run.numbers" :key="position" class="digit-run__number">{{ text }}</span>
            <span v-if="run.numbers.length === 0" class="digit-run__number digit-run__none">–</span>
          </span>
        </div>
      </template>
    </div>
  </template>
  </component>
  </component>
</template>

<style scoped src="./board.css"></style>
<style scoped src="./board-shading.css"></style>
