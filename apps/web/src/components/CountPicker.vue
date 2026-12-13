<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, ref, useId } from "vue";
import type { Color, CountClue, CountDisplay, Puzzle, Relation } from "../engine";
import { cellColumn, cellCount, cellName, cellRow, columnName, holeSet, neighbor, type Direction } from "../model/geometry";
import { colorClueMap } from "../model/puzzle";
import ChainStepMark from "./ChainStepMark.vue";
import CountBadge from "./CountBadge.vue";
import { countSymbol, laneOffset, pathLanes, type LineKind } from "./countClues";
import { cellsBetween, sharesSide, stepPath, tapPath, type PathBoard, type PathEdit } from "./countPath";

/**
 * The count dialog's own board, for choosing a row or column or drawing a path. Choosing a cell
 * picks its row or column. A path is drawn by pressing a cell and dragging through its neighbors,
 * dragging back to take cells back, or by tapping cells one after another; tapping the end takes it
 * back and tapping an earlier cell cuts the path short there. With a keyboard, the arrows move,
 * Space or Enter does what a tap does, Shift + Arrow extends the path from its end, and Backspace
 * takes the end back. Other paths show faintly for reference. Nothing here changes the puzzle.
 *
 * Path conditions draw their paths here too: without a `count` the draft has no badge, and `steps`
 * marks each step of the draft with = or ≠ at its shared side.
 */
const props = withDefaults(
  defineProps<{
    puzzle: Puzzle;
    kind: LineKind | "path";
    line: number;
    cells: readonly number[];
    color?: Color;
    count?: number | null;
    display: CountDisplay;
    ink?: Color | null;
    /** The puzzle's other count clues, drawn faintly so a new path can be placed beside them. */
    others: readonly CountClue[];
    /** More paths to draw faintly after the counts, such as the other path conditions. */
    extraPaths?: readonly (readonly number[])[];
    /** The draft's comparison at each step, for a path condition. */
    steps?: readonly Relation[] | null;
    /** What a cell's place on the path is called in its label: a count's steps, or a condition's cells. */
    position?: "step" | "cell";
  }>(),
  { color: "blue", count: null, ink: null, extraPaths: () => [], steps: null, position: "step" },
);
const emit = defineEmits<{
  line: [index: number];
  path: [cells: number[]];
  /** What an edit did, or why it did nothing, for the dialog to say. */
  message: [text: string];
}>();

const id = useId();
const SIZE = 100;
const SIDE_ROOM = 78;
const END_ROOM = 46;
const root = ref<SVGSVGElement | null>(null);

const width = computed(() => props.puzzle.width);
const height = computed(() => props.puzzle.height);
const holes = computed(() => holeSet(props.puzzle));
const givens = computed(() => colorClueMap(props.puzzle));
const board = computed<PathBoard>(() => ({
  width: width.value,
  height: height.value,
  active: (cell) => cell >= 0 && cell < cellCount(props.puzzle) && !holes.value.has(cell),
}));
const viewWidth = computed(() => SIDE_ROOM * 2 + width.value * SIZE);
const viewHeight = computed(() => END_ROOM * 2 + height.value * SIZE);

const x0 = SIDE_ROOM;
const y0 = END_ROOM;
const center = (cell: number) => ({
  x: x0 + cellColumn(width.value, cell) * SIZE + SIZE / 2,
  y: y0 + cellRow(width.value, cell) * SIZE + SIZE / 2,
});

const inLine = (cell: number): boolean =>
  props.kind === "row" ? cellRow(width.value, cell) === props.line : props.kind === "column" && cellColumn(width.value, cell) === props.line;

/** The cells a tap could add to the end of the path. */
const nextCells = computed(() => {
  const last = props.cells.at(-1);
  if (props.kind !== "path" || last === undefined) return new Set<number>();
  const result = new Set<number>();
  for (const direction of ["up", "down", "left", "right"] as const) {
    const cell = neighbor(width.value, height.value, last, direction);
    if (cell !== null && board.value.active(cell) && !props.cells.includes(cell)) result.add(cell);
  }
  return result;
});

const cellViews = computed(() =>
  Array.from({ length: cellCount(props.puzzle) }, (_, cell) => {
    const hole = holes.value.has(cell);
    const step = props.kind === "path" ? props.cells.indexOf(cell) : -1;
    const name = cellName(width.value, cell);
    const chosen = props.kind === "path" ? step >= 0 : inLine(cell);
    let label: string;
    if (props.kind === "path") {
      const position =
        step < 0
          ? nextCells.value.has(cell)
            ? "next to the end"
            : "not on the path"
          : step === 0
            ? props.cells.length === 1
              ? "path start"
              : `path start, ${props.position} 1`
            : step === props.cells.length - 1
              ? `path end, ${props.position} ${step + 1}`
              : `path ${props.position} ${step + 1}`;
      label = `${name}: ${hole ? "cut out" : position}`;
    } else {
      label = `${name}${hole ? ", cut out" : ""}: ${props.kind === "row" ? "row" : "column"} ${props.kind === "row" ? cellRow(width.value, cell) + 1 : columnName(cellColumn(width.value, cell))}${chosen ? ", chosen" : ""}`;
    }
    return {
      cell,
      name,
      x: x0 + cellColumn(width.value, cell) * SIZE,
      y: y0 + cellRow(width.value, cell) * SIZE,
      hole,
      given: givens.value.get(cell) ?? null,
      chosen,
      step,
      next: nextCells.value.has(cell),
      label,
    };
  }),
);

const pathD = (cells: readonly number[], offset: number): string =>
  cells
    .map((cell, step) => {
      const { x, y } = center(cell);
      return `${step === 0 ? "M" : "L"}${x + offset} ${y + offset}`;
    })
    .join("");

/** The other clues' paths, in their own lanes, with the draft's lane taken last. */
const otherLists = computed(() => [
  ...props.others.map((clue) => (clue.target.kind === "path" ? clue.target.cells : null)),
  ...props.extraPaths,
]);

const otherPaths = computed(() => {
  const lists = otherLists.value;
  const lanes = pathLanes(lists);
  return lists.flatMap((cells, index) => (cells === null ? [] : [{ key: index, d: pathD(cells, laneOffset(lanes[index] ?? 0)) }]));
});

const draftPath = computed(() => {
  if (props.kind !== "path" || props.cells.length === 0) return null;
  const lane = pathLanes([...otherLists.value, props.cells]).at(-1) ?? 0;
  const offset = laneOffset(lane);
  const first = center(props.cells[0]!);
  const last = center(props.cells.at(-1)!);
  const steps = props.steps ?? [];
  return {
    d: pathD(props.cells, offset),
    start: { x: first.x + offset, y: first.y + offset },
    end: { x: last.x + offset, y: last.y + offset },
    dashed: props.display === "dashed",
    badge: { x: first.x + 0.22 * SIZE, y: first.y - 0.24 * SIZE },
    marks: props.cells.slice(1).flatMap((cell, index) => {
      const relation = steps[index];
      if (relation === undefined) return [];
      const a = center(props.cells[index]!);
      const b = center(cell);
      return [{ key: index, x: (a.x + b.x) / 2 + offset, y: (a.y + b.y) / 2 + offset, relation }];
    }),
  };
});

/** Where the label of a row or column would sit beside the board. */
const lineLabel = computed(() => {
  if (props.kind === "path") return null;
  const start = props.display !== "end";
  if (props.kind === "row") {
    return {
      x: start ? SIDE_ROOM / 2 : x0 + width.value * SIZE + SIDE_ROOM / 2,
      y: y0 + (props.line + 0.5) * SIZE,
    };
  }
  return { x: x0 + (props.line + 0.5) * SIZE, y: start ? END_ROOM / 2 : y0 + height.value * SIZE + END_ROOM / 2 };
});

const lineBand = computed(() => {
  if (props.kind === "row") return { x: x0, y: y0 + props.line * SIZE, width: width.value * SIZE, height: SIZE };
  if (props.kind === "column") return { x: x0 + props.line * SIZE, y: y0, width: SIZE, height: height.value * SIZE };
  return null;
});

const symbol = computed(() => countSymbol(props.color, props.ink));

// ----- Focus: one cell in the tab order, starting where the target is -----

const cursor = ref(initialCursor());

function initialCursor(): number {
  if (props.kind === "path") return props.cells.at(-1) ?? firstActive();
  const cell = props.kind === "row" ? props.line * props.puzzle.width : props.line;
  return Math.min(cell, cellCount(props.puzzle) - 1);
}

function firstActive(): number {
  for (let cell = 0; cell < cellCount(props.puzzle); cell += 1) if (board.value.active(cell)) return cell;
  return 0;
}

async function focusCell(cell: number): Promise<void> {
  cursor.value = cell;
  await nextTick();
  root.value?.querySelector<SVGElement>(`[data-cell="${cell}"]`)?.focus();
}

// ----- Edits -----

function report(edit: PathEdit): void {
  if (edit.change !== "refused") emit("path", edit.cells);
  if (edit.message !== "") emit("message", edit.message);
}

function pickLine(cell: number): void {
  const index = props.kind === "row" ? cellRow(width.value, cell) : cellColumn(width.value, cell);
  emit("line", index);
  emit("message", `Chose ${props.kind === "row" ? `row ${index + 1}` : `column ${columnName(index)}`}.`);
}

function tap(cell: number): void {
  cursor.value = cell;
  if (props.kind === "path") report(tapPath(board.value, props.cells, cell));
  else pickLine(cell);
}

// ----- Pointer: press and drag to draw, or tap -----

const TAP_SLOP = 6;
const CLICK_GUARD_MS = 800;

interface Stroke {
  pointerId: number;
  startCell: number;
  start: { x: number; y: number };
  last: { x: number; y: number };
  moved: boolean;
  /** The path before the press, which Escape or a lost pointer brings back. */
  before: number[];
  /** The path as the drag has drawn it so far. */
  cells: number[];
}
let stroke: Stroke | null = null;
let clickGuardUntil = 0;

function gridPoint(event: PointerEvent): { x: number; y: number } | null {
  const matrix = root.value?.getScreenCTM();
  if (matrix === null || matrix === undefined) return null;
  const point = new DOMPoint(event.clientX, event.clientY).matrixTransform(matrix.inverse());
  return { x: (point.x - x0) / SIZE, y: (point.y - y0) / SIZE };
}

function cellAt(point: { x: number; y: number }): number | null {
  const column = Math.floor(point.x);
  const row = Math.floor(point.y);
  if (!Number.isFinite(column) || !Number.isFinite(row)) return null;
  return column >= 0 && row >= 0 && column < width.value && row < height.value ? row * width.value + column : null;
}

function release(pointerId: number): void {
  try {
    if (root.value?.hasPointerCapture(pointerId)) root.value.releasePointerCapture(pointerId);
  } catch {
    // The pointer is already gone, which releases the capture anyway.
  }
}

function onPointerDown(event: PointerEvent): void {
  if (stroke !== null) {
    // A second finger means a pinch or a mistake, not a drawing.
    if (event.pointerId !== stroke.pointerId) cancelStroke();
    return;
  }
  if (!event.isPrimary || (event.pointerType === "mouse" && event.button !== 0)) return;
  const point = gridPoint(event);
  const cell = point === null ? null : cellAt(point);
  if (point === null || cell === null) return;
  event.preventDefault();
  cursor.value = cell;
  const cells = [...props.cells];
  stroke = { pointerId: event.pointerId, startCell: cell, start: { x: event.clientX, y: event.clientY }, last: point, moved: false, before: cells, cells };
  try {
    root.value?.setPointerCapture(event.pointerId);
  } catch {
    // Without capture the drag still follows the pointer while it stays over the board.
  }
  void focusCell(cell);
}

/** Where a drag that has started moving draws from: the end, a cell cut back to, or a fresh start. */
function dragBase(cells: readonly number[], cell: number): number[] {
  if (!board.value.active(cell)) return [...cells];
  const at = cells.indexOf(cell);
  if (at >= 0) return cells.slice(0, at + 1);
  const last = cells.at(-1);
  if (last !== undefined && sharesSide(width.value, last, cell)) return [...cells, cell];
  return [cell];
}

function onPointerMove(event: PointerEvent): void {
  const active = stroke;
  if (active === null || event.pointerId !== active.pointerId || props.kind !== "path") return;
  if (!active.moved) {
    if (Math.hypot(event.clientX - active.start.x, event.clientY - active.start.y) <= TAP_SLOP) return;
    active.moved = true;
    active.cells = dragBase(active.cells, active.startCell);
    emit("path", active.cells);
  }
  const point = gridPoint(event);
  if (point === null) return;
  for (const cell of cellsBetween(board.value, active.last, point)) {
    const edit = stepPath(board.value, active.cells, cell);
    if (edit.change === "refused") continue;
    active.cells = edit.cells;
    cursor.value = edit.cells.at(-1) ?? cell;
  }
  active.last = point;
  emit("path", active.cells);
}

function onPointerUp(event: PointerEvent): void {
  clickGuardUntil = performance.now() + CLICK_GUARD_MS;
  const active = stroke;
  if (active === null || event.pointerId !== active.pointerId) return;
  onPointerMove(event);
  stroke = null;
  release(active.pointerId);
  if (!active.moved) tap(active.startCell);
  else {
    const count = active.cells.length;
    emit("message", count === 1 ? `Path starts at ${cellName(width.value, active.cells[0]!)}.` : `Path has ${count} cells, ending at ${cellName(width.value, active.cells.at(-1)!)}.`);
  }
}

function onPointerCancel(event: PointerEvent): void {
  if (stroke !== null && event.pointerId === stroke.pointerId) cancelStroke();
}

/** Drops a drag in progress and brings back the path from before it. Returns whether there was one. */
function cancelStroke(): boolean {
  const active = stroke;
  if (active === null) return false;
  stroke = null;
  release(active.pointerId);
  if (active.moved) emit("path", active.before);
  return true;
}

onBeforeUnmount(() => {
  if (stroke !== null) release(stroke.pointerId);
});

/** A click no pointer press made, such as one from assistive technology, acts like a tap. */
function onCellClick(cell: number, event: MouseEvent): void {
  if (event.detail > 0 && performance.now() < clickGuardUntil) return;
  tap(cell);
}

// ----- Keyboard -----

const ARROWS: Record<string, Direction> = { ArrowUp: "up", ArrowDown: "down", ArrowLeft: "left", ArrowRight: "right" };

function onKeydown(event: KeyboardEvent): void {
  if (event.key === "Escape" && cancelStroke()) {
    event.preventDefault();
    event.stopPropagation();
    return;
  }
  if (event.ctrlKey || event.metaKey || event.altKey) return;
  const direction = ARROWS[event.key];
  if (direction !== undefined) {
    event.preventDefault();
    if (event.shiftKey && props.kind === "path") {
      extendTowards(direction);
      return;
    }
    const next = neighbor(width.value, height.value, cursor.value, direction);
    if (next !== null) void focusCell(next);
    return;
  }
  if (event.key === " " || event.key === "Enter") {
    event.preventDefault();
    tap(cursor.value);
    return;
  }
  if ((event.key === "Backspace" || event.key === "Delete") && props.kind === "path") {
    event.preventDefault();
    const last = props.cells.at(-1);
    if (last === undefined) emit("message", "The path is empty.");
    else {
      report(tapPath(board.value, props.cells, last));
      const end = props.cells.at(-2);
      if (end !== undefined) void focusCell(end);
    }
  }
}

/** Shift + Arrow: draws from the end of the path, or starts it at the focused cell. */
function extendTowards(direction: Direction): void {
  let cells = [...props.cells];
  if (cells.length === 0) {
    const start = tapPath(board.value, cells, cursor.value);
    if (start.change === "refused") {
      report(start);
      return;
    }
    cells = start.cells;
  }
  const from = cells.at(-1)!;
  const next = neighbor(width.value, height.value, from, direction);
  if (next === null) {
    emit("path", cells);
    emit("message", `The path cannot go ${direction} from ${cellName(width.value, from)}: that is the edge of the board.`);
    return;
  }
  const edit = stepPath(board.value, cells, next);
  if (edit.change === "refused") {
    emit("path", cells);
    emit("message", edit.message || `${cellName(width.value, next)} cannot be added.`);
    return;
  }
  report(edit);
  void focusCell(edit.cells.at(-1) ?? next);
}

defineExpose({ cancelStroke });
</script>

<template>
  <svg
    ref="root"
    class="count-picker"
    :class="`count-picker--${kind}`"
    :viewBox="`0 0 ${viewWidth} ${viewHeight}`"
    role="group"
    :aria-label="kind === 'path' ? 'Board for drawing the path' : `Board for choosing a ${kind}`"
    :aria-describedby="`${id}-how`"
    data-testid="count-picker"
    @pointerdown="onPointerDown"
    @pointermove="onPointerMove"
    @pointerup="onPointerUp"
    @pointercancel="onPointerCancel"
    @lostpointercapture="onPointerCancel"
    @keydown="onKeydown"
  >
    <desc :id="`${id}-how`">
      {{
        kind === "path"
          ? "Press a cell and drag, or tap cells one after another. Arrows move, Space adds or takes back a cell, Shift + Arrow draws from the end, Backspace takes the end back."
          : `Choose any cell to count its ${kind}. Arrows move and Space chooses.`
      }}
    </desc>
    <g aria-hidden="true">
      <rect
        v-for="view in cellViews"
        :key="`fill-${view.cell}`"
        class="count-picker__cell"
        :class="{
          'is-hole': view.hole,
          'is-chosen': view.chosen,
          'is-next': view.next,
          [`is-given-${view.given}`]: view.given !== null,
        }"
        :x="view.x + 2"
        :y="view.y + 2"
        :width="SIZE - 4"
        :height="SIZE - 4"
        rx="8"
      />
      <rect v-if="lineBand" class="count-picker__band" v-bind="lineBand" rx="10" />
      <text
        v-for="view in cellViews"
        :key="`name-${view.cell}`"
        class="count-picker__name"
        :x="view.x + 10"
        :y="view.y + 22"
      >{{ view.name }}</text>
      <path v-for="path in otherPaths" :key="`other-${path.key}`" class="count-picker__other" :d="path.d" />
      <g v-if="draftPath" class="board__count-path" :class="{ 'is-dashed': draftPath.dashed, 'is-chain': steps !== null }">
        <path class="board__count-casing" :d="draftPath.d" />
        <path class="board__count-line" :d="draftPath.d" />
        <circle class="board__count-end" :cx="draftPath.start.x" :cy="draftPath.start.y" r="7" />
        <circle class="count-picker__end" :cx="draftPath.end.x" :cy="draftPath.end.y" r="13" />
      </g>
      <template v-for="view in cellViews" :key="`step-${view.cell}`">
        <text v-if="view.step >= 0" class="count-picker__step" :x="view.x + SIZE - 14" :y="view.y + SIZE - 14">
          {{ view.step + 1 }}
        </text>
      </template>
      <template v-if="draftPath">
        <ChainStepMark
          v-for="mark in draftPath.marks"
          :key="`mark-${mark.key}`"
          :relation="mark.relation"
          :x="mark.x"
          :y="mark.y"
          data-testid="picker-step"
          :data-step="mark.key"
        />
      </template>
      <CountBadge v-if="draftPath && count !== null" :symbol="symbol" :count="count" :x="draftPath.badge.x" :y="draftPath.badge.y" :scale="0.82" />
      <CountBadge v-if="lineLabel && count !== null" :symbol="symbol" :count="count" :x="lineLabel.x" :y="lineLabel.y" />
    </g>
    <rect
      v-for="view in cellViews"
      :key="`hit-${view.cell}`"
      class="count-picker__hit"
      :data-cell="view.cell"
      :x="view.x"
      :y="view.y"
      :width="SIZE"
      :height="SIZE"
      role="button"
      :aria-label="view.label"
      :aria-pressed="view.chosen"
      :aria-disabled="kind === 'path' && view.hole ? 'true' : undefined"
      :tabindex="view.cell === cursor ? 0 : -1"
      @click="onCellClick(view.cell, $event)"
      @focus="cursor = view.cell"
    />
  </svg>
</template>
