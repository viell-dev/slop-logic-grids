<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, shallowRef, useId, watch } from "vue";
import type { Puzzle, RunLine } from "../engine";
import { cellColumn, cellName, cellRow, columnName } from "../model/geometry";
import {
  changeSummary,
  clearInk,
  clueChanges,
  inkList,
  paintCells,
  pictureBoard,
  pictureClues,
  pictureClueText,
  startingInk,
  toggleCell,
  unstorableLines,
  type PictureInk,
  type PictureTool,
} from "../model/picture";
import { lineName } from "../model/runClues";
import AppIcon from "./AppIcon.vue";
import BoardOverview from "./BoardOverview.vue";
import { CANVAS_FROM, type Point } from "./boardZoom";
import { MIN_COARSE_CELL, MIN_FINE_CELL, fitCell, trayFloor, traySlots, trayValues } from "./pictureLayout";
import { CellTrace, strokeBoard, type GridPoint } from "./regionStrokes";
import "./picture-editor.css";

const props = defineProps<{
  /** A two-color puzzle with run clues switched on. */
  puzzle: Puzzle;
  /** The ink cells of the draft's last drawing for the puzzle, or `null` to start blank. */
  drawing: readonly number[] | null;
}>();
const emit = defineEmits<{ save: [rows: RunLine[], columns: RunLine[], drawing: number[]]; cancel: [] }>();

const id = useId();
const dialog = ref<HTMLDialogElement | null>(null);
const scroller = ref<HTMLElement | null>(null);
const grid = ref<HTMLElement | null>(null);

// The puzzle cannot change while the modal dialog is open, so its cells are read once.
const board = pictureBoard(props.puzzle);
const strokes = strokeBoard(props.puzzle);
const { width, height } = board;
const overview = ref<InstanceType<typeof BoardOverview> | null>(null);
const canNavigate = Math.max(width, height) >= CANVAS_FROM;
const closeUp = ref(false);
const CELLS = Array.from({ length: width * height }, (_, index) => index);

/** The picture in progress: its ink cells. Every other active cell is background. */
const picture = shallowRef<PictureInk>(startingInk(board, props.drawing));
const tool = ref<PictureTool>("ink");
/** The cell in the tab order. */
const current = ref(0);
const past = shallowRef<readonly PictureInk[]>([]);
const future = shallowRef<readonly PictureInk[]>([]);
/** Set when the author tried to save clues a file cannot hold. */
const refused = ref(false);
/** Read out after a key or assistive technology changes a cell, which a pointer user sees instead. */
const announcement = ref("");

const clues = computed(() => pictureClues(board, picture.value));
const changes = computed(() => clueChanges(props.puzzle, clues.value));
const replaced = computed(() => changes.value.filter((change) => change.before !== null));
/** Lines whose existing clue saving would replace, which the trays point out. */
const replacing = computed(() => new Set(replaced.value.map((change) => `${change.line.axis}-${change.line.index}`)));
const unstorable = computed(() => unstorableLines(clues.value));
const inkCount = computed(() => picture.value.size);
/** Whether any ink can be erased: fixed ink stays. */
const canClear = computed(() => [...picture.value].some((index) => board.kinds[index] === "free"));
const unstorableText = computed(() => {
  const names = unstorable.value.map(lineName).join(", ");
  return names.charAt(0).toUpperCase() + names.slice(1);
});
const drawable = board.kinds.filter((kind) => kind !== "hole").length;

const plural = (count: number, noun: string): string => `${count} ${noun}${count === 1 ? "" : "s"}`;

const summary = computed(() => changeSummary(changes.value));

const beforeText = (line: RunLine): string => (line === null ? "no clue" : pictureClueText(line));

// ----- Layout -----

const coarse = typeof matchMedia === "function" && matchMedia("(pointer: coarse)").matches;
const rowSlots = ref(traySlots(clues.value.rows, trayFloor(width)));
const columnSlots = ref(traySlots(clues.value.columns, trayFloor(height)));
const rowCapacity = ref(width);
const columnCapacity = ref(height);
const visibleRows = computed(() => Math.min(rowSlots.value, rowCapacity.value));
const visibleColumns = computed(() => Math.min(columnSlots.value, columnCapacity.value));
const cell = ref(coarse ? MIN_COARSE_CELL : 28);
const dialogWidth = ref<number | null>(null);
/** The board area's height on a wide screen, where it runs beside the text and controls. */
const scrollMax = ref<number | null>(null);
/** Matches the stylesheet's side-by-side layout and its column sizes. */
const WIDE_LAYOUT = "(min-width: 900px), (min-width: 540px) and (max-height: 540px)";
const SIDE_WIDTH = 300;
const SIDE_GAP = 24;
/** Whether part of the board lies outside the scroll area, so the help can say how to reach it. */
const overflowing = ref(false);
/** True from a press on the board until its release; layout waits for the stroke to end. */
const drawingNow = ref(false);

const px = (value: number): string => `${value}px`;
const boardStyle = computed(() => ({
  "--cell": px(cell.value),
  "--picture-columns": String(width),
  "--picture-rows": String(height),
  "--row-slots": String(visibleRows.value),
  "--column-slots": String(visibleColumns.value),
  "--row-slots-px": px(visibleRows.value * cell.value),
  "--column-slots-px": px(visibleColumns.value * cell.value),
}));
const dialogStyle = computed(() => ({
  ...(dialogWidth.value === null ? {} : { "--picture-width": px(dialogWidth.value) }),
  ...(scrollMax.value === null ? {} : { "--picture-scroll-max": px(scrollMax.value) }),
}));

/**
 * Sizes the cells so the whole board fits the screen when it can, then shrinks the dialog around
 * it. The room comes from the viewport and the dialog's other content, not from the board itself,
 * so measuring never feeds back into the size it measures.
 */
function fit(): void {
  const box = dialog.value;
  const area = scroller.value;
  if (box === null || area === null) return;
  const style = getComputedStyle(box);
  const sum = (...values: string[]): number => values.reduce((total, value) => total + (parseFloat(value) || 0), 0);
  const padding = sum(style.paddingInlineStart, style.paddingInlineEnd);
  // Room for scroll bars, the area's border and the board's own edge, so a board that just fits
  // does not scroll.
  const gutter = 26;
  const outer = Math.max(0, Math.min(window.innerWidth - 16, 1400));
  const maxHeight = parseFloat(style.maxBlockSize) || window.innerHeight - 16;
  // Wide screens put the text and controls beside the board, which then has the full height.
  const wide = typeof matchMedia === "function" && matchMedia(WIDE_LAYOUT).matches;
  const side = wide ? SIDE_WIDTH + SIDE_GAP : 0;
  const room = wide
    ? maxHeight - sum(style.paddingBlockStart, style.paddingBlockEnd)
    : maxHeight - (box.offsetHeight - area.offsetHeight);
  const size = fitCell({
    width,
    height,
    rowSlots: rowSlots.value,
    columnSlots: columnSlots.value,
    availableWidth: outer - padding - side - gutter,
    availableHeight: room - gutter,
    minCell: closeUp.value ? 36 : coarse ? MIN_COARSE_CELL : MIN_FINE_CELL,
  });
  cell.value = size;
  // Dense alternating clues can be thirteen runs long. Leave room to work even on phones.
  rowCapacity.value = Math.max(2, Math.floor((outer - padding - side - gutter) * 0.4 / size));
  columnCapacity.value = Math.max(2, Math.floor((room - gutter) * 0.4 / size));
  scrollMax.value = wide ? Math.floor(room) : null;
  dialogWidth.value = Math.ceil(Math.max(wide ? 640 : 440, (width + rowSlots.value) * size + padding + side + gutter));
  void nextTick(measureOverflow);
}

function measureOverflow(): void {
  const area = scroller.value;
  if (area === null) return;
  overflowing.value = area.scrollWidth > area.clientWidth + 1 || area.scrollHeight > area.clientHeight + 1;
}

function showOverview(): void {
  const area = scroller.value;
  if (!area) return;
  const x = area.scrollLeft / cell.value;
  const y = area.scrollTop / cell.value;
  overview.value?.show({
    x, y,
    width: Math.min(width - x, area.clientWidth / cell.value - visibleRows.value),
    height: Math.min(height - y, area.clientHeight / cell.value - visibleColumns.value),
  });
}

async function jumpTo({ x, y }: Point): Promise<void> {
  closeUp.value = true;
  fit();
  await nextTick();
  const area = scroller.value;
  if (!area) return;
  area.scrollTo(
    (x + visibleRows.value / 2) * cell.value - area.clientWidth / 2,
    (y + visibleColumns.value / 2) * cell.value - area.clientHeight / 2,
  );
  await focusCell(Math.min(height - 1, Math.floor(y)) * width + Math.min(width - 1, Math.floor(x)));
}

function fitAgain(): void {
  closeUp.value = false;
  fit();
  void focusCell(current.value);
}

/** Trays grow when a clue outgrows them, never during a stroke, so the board stays under the pointer. */
function growTrays(): void {
  if (drawingNow.value) return;
  const rows = traySlots(clues.value.rows, 1, rowSlots.value);
  const columns = traySlots(clues.value.columns, 1, columnSlots.value);
  if (rows === rowSlots.value && columns === columnSlots.value) return;
  rowSlots.value = rows;
  columnSlots.value = columns;
  void nextTick(fit);
}

watch([clues, drawingNow], growTrays);

// ----- Cells -----

function cellState(index: number): string {
  switch (board.kinds[index]) {
    case "hole":
      return "hole";
    case "fixed-ink":
      return "ink, fixed";
    case "fixed-background":
      return "background, fixed";
    default:
      return picture.value.has(index) ? "ink" : "background";
  }
}

function cellLabel(index: number): string {
  return `${cellName(width, index)}: ${cellState(index)}`;
}

function cellClass(index: number): Record<string, boolean> {
  const kind = board.kinds[index];
  const column = cellColumn(width, index);
  const row = cellRow(width, index);
  return {
    "is-ink": kind !== "hole" && picture.value.has(index),
    "is-hole": kind === "hole",
    "is-fixed": kind === "fixed-ink" || kind === "fixed-background",
    "is-fifth-column": (column + 1) % 5 === 0 && column + 1 < width,
    "is-fifth-row": (row + 1) % 5 === 0 && row + 1 < height,
  };
}

/** The clue of the row and column through a cell, for the readout below the board. */
function crossing(index: number): string {
  const row = cellRow(width, index);
  const column = cellColumn(width, index);
  return `Row ${row + 1}: ${pictureClueText(clues.value.rows[row] ?? [])}. Column ${columnName(column)}: ${pictureClueText(clues.value.columns[column] ?? [])}.`;
}

const currentRow = computed(() => cellRow(width, current.value));
const currentColumn = computed(() => cellColumn(width, current.value));
const crossingNow = computed(() => crossing(current.value));

function lineLabel(axis: "row" | "column", index: number): string {
  const runs = (axis === "row" ? clues.value.rows : clues.value.columns)[index] ?? [];
  const name = axis === "row" ? `Row ${index + 1}` : `Column ${columnName(index)}`;
  const change = changes.value.find((item) => item.line.axis === axis && item.line.index === index);
  const note = change?.before != null ? `, replaces ${beforeText(change.before)}` : "";
  return `${name}: ${pictureClueText(runs)}${note}`;
}

// ----- History -----

function commit(before: PictureInk): void {
  if (picture.value === before) return;
  past.value = [...past.value, before];
  future.value = [];
  refused.value = false;
}

function undo(): void {
  const previous = past.value.at(-1);
  if (previous === undefined || stroke !== null) return;
  future.value = [...future.value, picture.value];
  past.value = past.value.slice(0, -1);
  picture.value = previous;
  announcement.value = "Undone.";
}

function redo(): void {
  const next = future.value.at(-1);
  if (next === undefined || stroke !== null) return;
  past.value = [...past.value, picture.value];
  future.value = future.value.slice(0, -1);
  picture.value = next;
  announcement.value = "Redone.";
}

function clear(): void {
  const before = picture.value;
  picture.value = clearInk(board, before);
  commit(before);
  announcement.value = "Cleared.";
  void focusCell(current.value);
}

// ----- Pointer drawing: one press inks or erases every cell it crosses -----

/** How long after a pointer is released its click is taken as part of the gesture. */
const CLICK_GUARD_MS = 800;
/** How far, in pixels, a press must travel before it draws past its first cell. */
const TAP_SLOP = 4;

interface Stroke {
  pointerId: number;
  /** The drawing before the press, which Escape or a lost pointer brings back. */
  before: PictureInk;
  tool: PictureTool;
  trace: CellTrace;
  /** Where the press began on screen, until it travels far enough to count as a drag. */
  start: { x: number; y: number } | null;
}
let stroke: Stroke | null = null;
let clickGuardUntil = 0;

function pointAt(event: PointerEvent): GridPoint | null {
  const box = grid.value?.getBoundingClientRect();
  if (box === undefined || box.width === 0 || box.height === 0) return null;
  return {
    x: ((event.clientX - box.left) / box.width) * width,
    y: ((event.clientY - box.top) / box.height) * height,
  };
}

function releaseCapture(pointerId: number): void {
  try {
    if (grid.value?.hasPointerCapture(pointerId)) grid.value.releasePointerCapture(pointerId);
  } catch {
    // The pointer is already gone, which releases the capture anyway.
  }
}

/**
 * Holds the board area at its current size for the length of a stroke. Text below it changes as
 * the clues do, and on a full-height dialog that would resize the area and, when it is scrolled to
 * the end, slide the board under the pointer. Until the release the dialog clips instead.
 */
function holdScroller(hold: boolean): void {
  const area = scroller.value;
  if (area === null) return;
  // Read the size before taking the area out of the flex layout, which would let it grow.
  const size = hold ? px(area.offsetHeight) : "";
  area.style.blockSize = size;
  area.style.flex = hold ? "none" : "";
}

function endStroke(): void {
  const active = stroke;
  stroke = null;
  drawingNow.value = false;
  holdScroller(false);
  if (active !== null) releaseCapture(active.pointerId);
}

/** Drops the stroke in progress and shows the drawing as it was before it began. */
function revertStroke(): void {
  if (stroke === null) return;
  picture.value = stroke.before;
  endStroke();
}

function onPointerDown(event: PointerEvent): void {
  if (stroke !== null) {
    // A second finger means a pinch or a mistake, not a drawing.
    if (event.pointerId !== stroke.pointerId) revertStroke();
    return;
  }
  if (!event.isPrimary || (event.pointerType === "mouse" && event.button !== 0)) return;
  const point = pointAt(event);
  if (point === null) return;
  const trace = new CellTrace(strokes, point);
  const before = picture.value;
  stroke = { pointerId: event.pointerId, before, tool: tool.value, trace, start: { x: event.clientX, y: event.clientY } };
  drawingNow.value = true;
  holdScroller(true);
  const first = trace.cells[0];
  if (first !== undefined) current.value = first;
  picture.value = paintCells(board, before, trace.cells, tool.value);
  try {
    grid.value?.setPointerCapture(event.pointerId);
  } catch {
    // Without capture the stroke still follows the pointer while it stays over the board.
  }
}

function onPointerMove(event: PointerEvent): void {
  const active = stroke;
  if (active === null || event.pointerId !== active.pointerId) return;
  // A tap that wobbles a little stays on the cell it pressed.
  if (active.start !== null) {
    if (Math.hypot(event.clientX - active.start.x, event.clientY - active.start.y) < TAP_SLOP) return;
    active.start = null;
  }
  const point = pointAt(event);
  if (point === null || !active.trace.moveTo(point)) return;
  picture.value = paintCells(board, active.before, active.trace.cells, active.tool);
}

function onPointerUp(event: PointerEvent): void {
  // Escape can cancel a press and release capture before the pointer comes up. A release over the
  // same cell still produces a click, even when there is no stroke left to finish.
  clickGuardUntil = performance.now() + CLICK_GUARD_MS;
  const active = stroke;
  if (active === null || event.pointerId !== active.pointerId) return;
  onPointerMove(event);
  endStroke();
  commit(active.before);
}

function onPointerCancel(event: PointerEvent): void {
  if (stroke !== null && event.pointerId === stroke.pointerId) revertStroke();
}

/**
 * A click that no pointer gesture produced, such as Space, Enter, or one from assistive technology,
 * switches the cell between ink and background. A pointer press already acted on its own, and its
 * click follows soon after. Keys and assistive technology report no click count, so they always act.
 */
function onCellClick(index: number, event: MouseEvent): void {
  if (event.detail > 0 && performance.now() < clickGuardUntil) return;
  current.value = index;
  const before = picture.value;
  picture.value = toggleCell(board, before, index);
  commit(before);
  announcement.value = picture.value === before ? `${cellLabel(index)}, cannot change.` : `${cellLabel(index)}. ${crossing(index)}`;
}

// ----- Keyboard -----

async function focusCell(index: number): Promise<void> {
  current.value = index;
  await nextTick();
  const target = grid.value?.querySelector<HTMLElement>(`[data-index="${index}"]`);
  if (target === null || target === undefined) return;
  target.focus({ preventScroll: true });
  // The trays stay in view while the board scrolls, and scroll padding keeps the cell clear of them.
  target.scrollIntoView({ block: "nearest", inline: "nearest" });
}

function onGridKeydown(event: KeyboardEvent): void {
  if (event.ctrlKey || event.metaKey || event.altKey) return;
  const row = cellRow(width, current.value);
  const column = cellColumn(width, current.value);
  const moves: Record<string, [number, number]> = {
    ArrowUp: [Math.max(0, row - 1), column],
    ArrowDown: [Math.min(height - 1, row + 1), column],
    ArrowLeft: [row, Math.max(0, column - 1)],
    ArrowRight: [row, Math.min(width - 1, column + 1)],
    Home: [row, 0],
    End: [row, width - 1],
  };
  const move = moves[event.key];
  if (move !== undefined) {
    event.preventDefault();
    void focusCell(move[0] * width + move[1]);
    return;
  }
  if (event.key === "Delete" || event.key === "Backspace") {
    event.preventDefault();
    const before = picture.value;
    picture.value = paintCells(board, before, [current.value], "erase");
    commit(before);
    announcement.value = `${cellLabel(current.value)}. ${crossing(current.value)}`;
  }
}

/** Undo and redo work from anywhere in the dialog, as they do on the board. */
function onDialogKeydown(event: KeyboardEvent): void {
  if (!(event.ctrlKey || event.metaKey) || event.altKey) return;
  const key = event.key.toLowerCase();
  if (key === "z" && !event.shiftKey) {
    event.preventDefault();
    undo();
  } else if ((key === "z" && event.shiftKey) || key === "y") {
    event.preventDefault();
    redo();
  }
}

// ----- Closing -----

let answered = false;

function finish(then: () => void): void {
  if (answered) return;
  answered = true;
  revertStroke();
  // Closing first returns focus to the control that opened the dialog.
  dialog.value?.close();
  then();
}

function save(): void {
  if (unstorable.value.length > 0) {
    refused.value = true;
    return;
  }
  const { rows, columns } = clues.value;
  finish(() => emit("save", rows, columns, inkList(picture.value)));
}

function cancel(): void {
  finish(() => emit("cancel"));
}

/** Escape cancels a stroke in progress before it cancels the dialog. */
function onDialogCancel(): void {
  if (stroke !== null) revertStroke();
  else cancel();
}

// A modal dialog keeps the rest of the page inert, so the puzzle cannot change while it is open.
onMounted(async () => {
  dialog.value?.showModal();
  await nextTick();
  fit();
  await nextTick();
  void focusCell(current.value);
  window.addEventListener("resize", onResize);
});

function onResize(): void {
  if (!drawingNow.value) fit();
}

onBeforeUnmount(() => {
  window.removeEventListener("resize", onResize);
  endStroke();
});
</script>

<template>
  <dialog
    ref="dialog"
    class="confirm picture-editor"
    :style="dialogStyle"
    :aria-labelledby="`${id}-title`"
    :aria-describedby="`${id}-help`"
    data-testid="picture-editor"
    @cancel.prevent="onDialogCancel"
    @close="cancel"
    @keydown="onDialogKeydown"
  >
    <div class="picture-editor__heading">
      <h2 :id="`${id}-title`" class="confirm__title picture-editor__title">Draw picture</h2>
      <button v-if="closeUp" type="button" class="button button--quiet" @click="fitAgain">Fit</button>
      <button v-if="canNavigate" type="button" class="button button--quiet" aria-haspopup="dialog"
        data-testid="picture-overview" @click="showOverview">Overview</button>
    </div>
    <p :id="`${id}-help`" class="hint picture-editor__help">
      Tap, drag or use the arrow keys and Space. Only clues go into the file.
      <template v-if="overflowing"> Swipe the clues to scroll.</template>
    </p>

    <div class="picture-editor__tools">
      <div class="segmented segmented--two picture-editor__tool" role="group" aria-label="Drawing tool">
        <button type="button" :aria-pressed="tool === 'ink'" data-testid="picture-tool-ink" @click="tool = 'ink'">
          <AppIcon name="ink" /> Ink
        </button>
        <button type="button" :aria-pressed="tool === 'erase'" data-testid="picture-tool-erase" @click="tool = 'erase'">
          <AppIcon name="erase" /> Erase
        </button>
      </div>
      <div class="picture-editor__history">
        <button
          type="button"
          class="icon-button"
          aria-label="Undo stroke"
          title="Undo (Ctrl+Z)"
          data-testid="picture-undo"
          :disabled="past.length === 0"
          @click="undo"
        >
          <AppIcon name="undo" />
        </button>
        <button
          type="button"
          class="icon-button"
          aria-label="Redo stroke"
          title="Redo (Ctrl+Shift+Z)"
          data-testid="picture-redo"
          :disabled="future.length === 0"
          @click="redo"
        >
          <AppIcon name="redo" />
        </button>
        <button
          type="button"
          class="button button--quiet picture-editor__clear"
          data-testid="picture-clear"
          :disabled="!canClear"
          @click="clear"
        >
          <AppIcon name="erase" /> <span class="picture-editor__clear-label">Clear</span>
        </button>
      </div>
    </div>

    <div ref="scroller" class="picture-editor__scroll" :style="boardStyle" data-testid="picture-scroll">
      <div class="picture-board">
        <div class="picture-board__corner" aria-hidden="true" />
        <ol class="picture-board__columns" aria-label="Column clues, top to bottom">
          <li
            v-for="(runs, index) in clues.columns"
            :key="index"
            class="picture-clue picture-clue--column"
            :class="{ 'is-current': index === currentColumn, 'is-replaced': replacing.has(`column-${index}`) }"
            :aria-label="lineLabel('column', index)"
            :data-testid="`picture-column-${index}`"
            :data-clue="pictureClueText(runs)"
          >
            <span
              v-for="(value, place) in trayValues(runs, visibleColumns)"
              :key="place"
              class="picture-clue__number"
              :class="{ 'is-zero': value === 0 }"
              aria-hidden="true"
            >{{ value }}</span>
          </li>
        </ol>
        <ol class="picture-board__rows" aria-label="Row clues, left to right">
          <li
            v-for="(runs, index) in clues.rows"
            :key="index"
            class="picture-clue picture-clue--row"
            :class="{ 'is-current': index === currentRow, 'is-replaced': replacing.has(`row-${index}`) }"
            :aria-label="lineLabel('row', index)"
            :data-testid="`picture-row-${index}`"
            :data-clue="pictureClueText(runs)"
          >
            <span
              v-for="(value, place) in trayValues(runs, visibleRows)"
              :key="place"
              class="picture-clue__number"
              :class="{ 'is-zero': value === 0 }"
              aria-hidden="true"
            >{{ value }}</span>
          </li>
        </ol>
        <div
          ref="grid"
          class="picture-grid"
          role="group"
          :aria-label="`Picture, ${plural(width, 'column')} by ${plural(height, 'row')}`"
          :aria-describedby="`${id}-readout`"
          data-testid="picture-grid"
          @pointerdown="onPointerDown"
          @pointermove="onPointerMove"
          @pointerup="onPointerUp"
          @pointercancel="onPointerCancel"
          @lostpointercapture="onPointerCancel"
          @keydown="onGridKeydown"
        >
          <button
            v-for="index in CELLS"
            :key="index"
            type="button"
            class="picture-cell"
            :class="cellClass(index)"
            :data-index="index"
            :data-testid="`picture-cell-${index}`"
            :aria-label="cellLabel(index)"
            :aria-pressed="board.kinds[index] === 'hole' ? undefined : picture.has(index)"
            :aria-disabled="board.kinds[index] === 'free' ? undefined : true"
            :tabindex="index === current ? 0 : -1"
            @click="onCellClick(index, $event)"
            @focus="current = index"
          />
        </div>
      </div>
    </div>

    <p :id="`${id}-readout`" class="picture-editor__readout" data-testid="picture-readout">
      <span class="picture-editor__readout-line">
        {{ cellLabel(current) }}. <span class="picture-editor__count">{{ inkCount }} of {{ drawable }} cells inked.</span>
      </span>
      <span class="picture-editor__readout-line">{{ crossingNow }}</span>
    </p>
    <p class="visually-hidden" aria-live="polite">{{ announcement }}</p>

    <div
      class="verdict picture-editor__changes"
      :class="unstorable.length > 0 ? 'verdict--bad' : replaced.length > 0 ? 'verdict--warn' : ''"
      data-testid="picture-changes"
    >
      <AppIcon :name="unstorable.length > 0 || replaced.length > 0 ? 'alert' : 'info'" />
      <div class="picture-editor__changes-body">
        <p v-if="unstorable.length > 0" :role="refused ? 'alert' : undefined">
          {{ unstorableText }} {{ unstorable.length === 1 ? "has" : "have" }} more runs than a
          puzzle file can hold. Simplify the picture there before saving.
        </p>
        <p>{{ summary }}</p>
        <details v-if="changes.length > 0" class="picture-editor__details">
          <summary>{{ changes.length === 1 ? "Show the change" : `Show all ${changes.length} changes` }}</summary>
          <ul>
            <li v-for="change in changes" :key="`${change.line.axis}-${change.line.index}`">
              <span class="picture-editor__line">{{ lineName(change.line) }}</span>
              {{ beforeText(change.before) }} → <strong>{{ pictureClueText(change.after) }}</strong>
            </li>
          </ul>
        </details>
      </div>
    </div>

    <div class="confirm__actions picture-editor__actions">
      <button type="button" class="button button--quiet" data-testid="cancel-picture" @click="cancel">Cancel</button>
      <button
        type="button"
        class="button button--primary"
        data-testid="save-picture"
        :aria-disabled="unstorable.length > 0"
        @click="save"
      >
        <AppIcon name="check" /> Use clues
      </button>
    </div>
  </dialog>
  <BoardOverview v-if="canNavigate" ref="overview" :grid="{ x: 0, y: 0, width, height }" @jump="jumpTo">
    <rect width="100%" height="100%" fill="var(--paper-raised)" />
    <rect
      v-for="index in CELLS" :key="index" :x="index % width" :y="Math.floor(index / width)"
      width="1" height="1" stroke="var(--hairline)" stroke-width="0.04"
      :fill="board.kinds[index] === 'hole' ? 'var(--muted)' : picture.has(index) ? '#15171c' : '#f6f3ec'"
    />
  </BoardOverview>
</template>
