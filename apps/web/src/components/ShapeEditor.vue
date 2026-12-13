<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, shallowRef, useId } from "vue";
import type { RegionShape } from "../engine";
import { TEMPLATE_SIDE, checkTemplate, templateCell, templateIndex, templateIndices } from "../model/shapes";
import AppIcon from "./AppIcon.vue";
import { cellsAlong, templateCellAt, withTemplateCells, type TemplatePoint } from "./shapeDraft";

const props = defineProps<{
  /** The puzzle's current template, which the drawing starts from. */
  shape: RegionShape | null;
  /** The region size rule, so a drawing of another size can be pointed out before it is used. */
  regionSize: number | null;
}>();
const emit = defineEmits<{ save: [shape: RegionShape]; cancel: [] }>();

const id = useId();
const dialog = ref<HTMLDialogElement | null>(null);
const grid = ref<HTMLElement | null>(null);
const INDICES = Array.from({ length: TEMPLATE_SIDE * TEMPLATE_SIDE }, (_, index) => index);

/**
 * The drawing in progress. It may be empty or in several pieces; only the puzzle's template has to
 * be valid, and the drawing becomes the template only when the author uses it.
 */
const draft = shallowRef<ReadonlySet<number>>(templateIndices(props.shape));
/** The cell in the tab order: the template's first cell, so keyboard editing starts on the shape. */
const current = ref(draft.value.size > 0 ? Math.min(...draft.value) : 0);
/** Set when the author tried to use a drawing that is not a shape yet, which stresses why. */
const refused = ref(false);

const check = computed(() => checkTemplate(draft.value));
/** Cells outside the largest piece of a drawing that has come apart. */
const detached = computed(() => {
  const result = check.value;
  if (result.valid || result.problem !== "disconnected") return new Set<number>();
  return new Set(result.groups.slice(1).flat().map(([x, y]) => templateIndex(x, y)));
});

const plural = (count: number, noun: string): string => `${count} ${noun}${count === 1 ? "" : "s"}`;

const status = computed((): { tone: "neutral" | "good" | "warn" | "bad"; text: string } => {
  const result = check.value;
  if (!result.valid && result.problem === "empty") {
    return {
      tone: refused.value ? "bad" : "neutral",
      text:
        props.shape === null
          ? "Draw at least one cell."
          : "Draw at least one cell. To drop the shape rule instead, cancel and choose Remove shape.",
    };
  }
  if (!result.valid) {
    return {
      tone: refused.value ? "bad" : "warn",
      text: `${plural(draft.value.size, "cell")} in ${result.groups.length} separate pieces. Join them through shared sides. Touching corners do not connect.`,
    };
  }
  const count = result.shape.cells.length;
  const size = props.regionSize;
  const text = `${plural(count, "cell")}, all connected.`;
  // While the drawing is still growing toward the size rule, the rule is a target, not a problem.
  if (size !== null && count < size) return { tone: "neutral", text: `${text} The region size rule asks for ${size}.` };
  if (size !== null && count > size) {
    return {
      tone: "warn",
      text: `${text} The region size rule asks for ${size}, so this shape would leave the puzzle without an answer.`,
    };
  }
  return { tone: "good", text };
});

function cellLabel(index: number): string {
  const [x, y] = templateCell(index);
  return `Row ${y + 1}, column ${x + 1}`;
}

function setCells(cells: readonly number[], filled: boolean): void {
  const next = withTemplateCells(draft.value, cells, filled);
  if (next === draft.value) return;
  draft.value = next;
  refused.value = false;
}

async function focusCell(index: number): Promise<void> {
  current.value = index;
  await nextTick();
  grid.value?.querySelector<HTMLElement>(`[data-index="${index}"]`)?.focus();
}

// ----- Pointer drawing: one press fills or clears every cell it crosses -----

/** How long after a pointer is released its click is taken as part of the gesture. */
const CLICK_GUARD_MS = 800;
/** How far, in pixels, a press must travel before it draws past its first cell. */
const TAP_SLOP = 4;

interface Stroke {
  pointerId: number;
  /** The drawing before the press, which Escape or a lost pointer brings back. */
  before: ReadonlySet<number>;
  /** Starting on an empty cell fills; starting on a filled one clears. */
  filled: boolean;
  last: TemplatePoint;
  /** Where the press began on screen, until it travels far enough to count as a drag. */
  start: { x: number; y: number } | null;
}
let stroke: Stroke | null = null;
let clickGuardUntil = 0;

function pointAt(event: PointerEvent): TemplatePoint | null {
  const box = grid.value?.getBoundingClientRect();
  if (box === undefined || box.width === 0 || box.height === 0) return null;
  return {
    x: ((event.clientX - box.left) / box.width) * TEMPLATE_SIDE,
    y: ((event.clientY - box.top) / box.height) * TEMPLATE_SIDE,
  };
}

function releaseCapture(pointerId: number): void {
  try {
    if (grid.value?.hasPointerCapture(pointerId)) grid.value.releasePointerCapture(pointerId);
  } catch {
    // The pointer is already gone, which releases the capture anyway.
  }
}

function endStroke(): void {
  const active = stroke;
  stroke = null;
  if (active !== null) releaseCapture(active.pointerId);
}

/** Drops the stroke in progress and shows the drawing as it was before it began. */
function revertStroke(): void {
  if (stroke === null) return;
  draft.value = stroke.before;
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
  const index = point === null ? null : templateCellAt(point);
  if (point === null || index === null) return;
  const filled = !draft.value.has(index);
  const start = { x: event.clientX, y: event.clientY };
  stroke = { pointerId: event.pointerId, before: draft.value, filled, last: point, start };
  current.value = index;
  setCells([index], filled);
  try {
    grid.value?.setPointerCapture(event.pointerId);
  } catch {
    // Without capture the stroke still follows the pointer while it stays over the grid.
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
  if (point === null) return;
  const cells = cellsAlong(active.last, point);
  active.last = point;
  if (cells.length > 0) setCells(cells, active.filled);
}

function onPointerUp(event: PointerEvent): void {
  // Escape can cancel a press and release capture before the pointer comes up. A release
  // over the same button still produces a click, even when there is no stroke left to finish.
  clickGuardUntil = performance.now() + CLICK_GUARD_MS;
  if (stroke === null || event.pointerId !== stroke.pointerId) return;
  onPointerMove(event);
  endStroke();
}

function onPointerCancel(event: PointerEvent): void {
  if (stroke !== null && event.pointerId === stroke.pointerId) revertStroke();
}

/**
 * A click that no pointer gesture produced, such as Space, Enter, or one from assistive technology,
 * toggles the cell. A pointer press already acted on its own, and its click follows soon after.
 * Keys and assistive technology report no click count, so they always act.
 */
function onCellClick(index: number, event: MouseEvent): void {
  if (event.detail > 0 && performance.now() < clickGuardUntil) return;
  current.value = index;
  setCells([index], !draft.value.has(index));
}

// ----- Keyboard -----

function onGridKeydown(event: KeyboardEvent): void {
  if (event.key === "Escape" && stroke !== null) {
    event.preventDefault();
    event.stopPropagation();
    revertStroke();
    return;
  }
  if (event.ctrlKey || event.metaKey || event.altKey) return;
  const [x, y] = templateCell(current.value);
  const last = TEMPLATE_SIDE - 1;
  const moves: Record<string, [number, number]> = {
    ArrowUp: [x, Math.max(0, y - 1)],
    ArrowDown: [x, Math.min(last, y + 1)],
    ArrowLeft: [Math.max(0, x - 1), y],
    ArrowRight: [Math.min(last, x + 1), y],
    Home: [0, y],
    End: [last, y],
  };
  const move = moves[event.key];
  if (move !== undefined) {
    event.preventDefault();
    void focusCell(templateIndex(...move));
    return;
  }
  if (event.key === "Delete" || event.key === "Backspace") {
    event.preventDefault();
    setCells([current.value], false);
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
  const result = check.value;
  if (!result.valid) {
    refused.value = true;
    return;
  }
  finish(() => emit("save", result.shape));
}

function cancel(): void {
  finish(() => emit("cancel"));
}

function clear(): void {
  setCells([...draft.value], false);
  void focusCell(current.value);
}

/** Escape cancels a stroke in progress before it cancels the dialog. */
function onDialogCancel(event: Event): void {
  if (stroke === null) return;
  event.preventDefault();
  revertStroke();
}

// A modal dialog keeps the rest of the page inert, so the puzzle cannot change while it is open.
onMounted(() => dialog.value?.showModal());
onBeforeUnmount(() => endStroke());
</script>

<template>
  <dialog
    ref="dialog"
    class="confirm shape-editor"
    :aria-labelledby="`${id}-title`"
    :aria-describedby="`${id}-help`"
    data-testid="shape-editor"
    @cancel="onDialogCancel"
    @close="cancel"
  >
    <h2 :id="`${id}-title`" class="confirm__title shape-editor__title"><AppIcon name="shape" /> Region shape</h2>
    <p :id="`${id}-help`" class="hint shape-editor__help">
      Every region must match this shape, turned any way but never flipped over. Tap or drag across cells to fill
      them, and start on a filled cell to clear. With a keyboard, use the arrows and Space.
    </p>
    <div class="shape-editor__frame">
      <div
        ref="grid"
        class="shape-grid"
        role="group"
        :aria-label="`Shape template, ${TEMPLATE_SIDE} columns by ${TEMPLATE_SIDE} rows`"
        data-testid="shape-grid"
        @pointerdown="onPointerDown"
        @pointermove="onPointerMove"
        @pointerup="onPointerUp"
        @pointercancel="onPointerCancel"
        @lostpointercapture="onPointerCancel"
        @keydown="onGridKeydown"
      >
        <button
          v-for="index in INDICES"
          :key="index"
          type="button"
          class="shape-grid__cell"
          :class="{ 'is-filled': draft.has(index), 'is-detached': detached.has(index) }"
          :data-index="index"
          :aria-label="cellLabel(index)"
          :aria-pressed="draft.has(index)"
          :tabindex="index === current ? 0 : -1"
          @click="onCellClick(index, $event)"
          @focus="current = index"
        />
      </div>
    </div>
    <p
      class="verdict shape-editor__status"
      :class="`verdict--${status.tone}`"
      aria-live="polite"
      data-testid="shape-status"
    >
      <AppIcon :name="status.tone === 'good' ? 'check' : status.tone === 'neutral' ? 'info' : 'alert'" />
      <span>{{ status.text }}</span>
    </p>
    <div class="confirm__actions shape-editor__actions">
      <button type="button" class="button button--quiet shape-editor__clear" :disabled="draft.size === 0" @click="clear">
        <AppIcon name="erase" /> Clear
      </button>
      <button type="button" class="button button--quiet" @click="cancel">Cancel</button>
      <button
        type="button"
        class="button button--primary"
        :aria-disabled="!check.valid"
        data-testid="use-shape"
        @click="save"
      >
        <AppIcon name="check" /> Use shape
      </button>
    </div>
  </dialog>
</template>
