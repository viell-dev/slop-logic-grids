<script setup lang="ts">
/**
 * A large board's canvas: a scrolling viewport that shows the board fitted to the room it has or
 * enlarged in steps, with the zoom strip beside it. The page itself never scales.
 *
 * Moving around the board never marks it. Scrollbars, the wheel and a finger on the clue margins
 * scroll as usual. Two fingers move and pinch the board anywhere on it, and cancel a stroke the first
 * finger began. The pan switch turns every drag into moving the board, with pointer clicks on the
 * board ignored, so a mouse or one finger can drag it even where it would draw. Keyboard
 * and assistive clicks still act. Ctrl or Command with the wheel, and a touchpad pinch, zoom around
 * the pointer.
 *
 * Zooming only changes the viewport's sizing properties and the strip, so the board's many elements
 * are not drawn again. A board that fits at the largest cell has nothing to zoom and shows no strip.
 */
import { computed, nextTick, onBeforeUnmount, onMounted, reactive, ref, shallowRef, watch } from "vue";
import "./board-canvas.css";
import BoardZoomControls from "./BoardZoomControls.vue";
import BoardOverview from "./BoardOverview.vue";
import {
  anchoredScroll,
  clampScale,
  fitScale,
  revealScroll,
  stepZoom,
  zoomLevels,
  zoomPercent,
  type CanvasState,
  type Point,
  type Rect,
  type Size,
} from "./boardZoom";

const emit = defineEmits<{ jump: [position: Point] }>();
const props = defineProps<{
  /** The board's view box, in board units. */
  view: Size;
  /** Bounds of just the cells, and the SVG group containing their visible marks. */
  grid: Rect;
  drawing: string;
  /** The active cell's complete line clues, or null on boards without runs. */
  lines: string[] | null;
  /** Board units per cell. */
  unit: number;
  /** Changes when another board or size arrives, which returns the canvas to the fitted board. */
  resetKey: string;
}>();

/** The largest cell zooming reaches, in CSS pixels; the shell caps a small board's cells the same. */
const MAX_CELL = 108;
/** Room the fitted board leaves free, so rounding never adds a scrollbar. */
const FIT_SLACK = 2;
/** How long after two fingers lift a click is taken as part of their gesture. */
const GESTURE_CLICK_GUARD_MS = 400;
/** A wheel step this large is a mouse notch, which moves one zoom level. */
const WHEEL_NOTCH = 50;

const canvasRoot = ref<HTMLDivElement | null>(null);
const layout = ref<HTMLDivElement | null>(null);
const room = ref<HTMLDivElement | null>(null);
const viewport = ref<HTMLDivElement | null>(null);
const overview = ref<InstanceType<typeof BoardOverview> | null>(null);
const space = shallowRef<Size | null>(null);
/** The scale people chose, or `null` while the board follows its fitted size. */
const chosen = ref<number | null>(null);
const panning = ref(false);
const dragging = ref(false);

const maxScale = computed(() => MAX_CELL / props.unit);
const fit = computed(() => (space.value === null ? null : fitScale(props.view, space.value, maxScale.value)));
const levels = computed(() => zoomLevels(fit.value ?? maxScale.value, maxScale.value));
/** A board that already fits at the largest cell has nothing to zoom, so it shows no strip. */
const zoomable = computed(() => levels.value.length > 1);
const scale = computed(() => {
  if (fit.value === null) return null;
  return chosen.value === null ? fit.value : clampScale(levels.value, chosen.value);
});

const zoom = reactive<CanvasState>({ percent: 100, atFit: true, atMax: false, panning: false });

/** Sizes the board for the current scale without drawing it again. */
function applySize(): void {
  const port = viewport.value;
  const now = scale.value;
  if (port === null || now === null) return;
  port.style.setProperty("--canvas-width", `${Math.floor(props.view.width * now)}px`);
  port.style.setProperty("--canvas-height", `${Math.floor(props.view.height * now)}px`);
  const atFit = now <= fit.value! * 1.001;
  layout.value?.classList.toggle("is-zoomed", !atFit);
  zoom.percent = zoomPercent(fit.value!, now);
  zoom.atFit = atFit;
  zoom.atMax = now >= levels.value.at(-1)! * 0.999;
}

// Synchronous, so a zoom can set the scroll position right after changing the size.
watch([scale, () => props.view.width, () => props.view.height], applySize, { flush: "sync" });
watch(panning, (on) => {
  zoom.panning = on;
});
// The strip beside the board takes room from it, so measure again when it comes or goes.
watch(zoomable, () => measure(), { flush: "post" });
watch(
  () => props.resetKey,
  () => {
    chosen.value = null;
    panning.value = false;
    viewport.value?.scrollTo(0, 0);
  },
);

/** Reads the room the board may fill: the layout's width beside the strip, and the shell's height. */
function measure(): void {
  const box = layout.value;
  const sizer = room.value;
  const port = viewport.value;
  if (box === null || sizer === null || port === null) return;
  const layoutStyle = getComputedStyle(box);
  const beside = layoutStyle.getPropertyValue("--board-zoom-beside").trim() === "1";
  const strip = box.querySelector<HTMLElement>(".board-zoom");
  const gap = Number.parseFloat(layoutStyle.columnGap) || 0;
  const portStyle = getComputedStyle(port);
  const borderX = Number.parseFloat(portStyle.borderLeftWidth) + Number.parseFloat(portStyle.borderRightWidth);
  const borderY = Number.parseFloat(portStyle.borderTopWidth) + Number.parseFloat(portStyle.borderBottomWidth);
  // Anything the canvas shows above the board, and a strip above it on a narrow screen, share the
  // shell's height with the board.
  const above = box.getBoundingClientRect().top - (canvasRoot.value?.getBoundingClientRect().top ?? 0);
  const over = !beside && strip !== null ? strip.offsetHeight + (Number.parseFloat(layoutStyle.rowGap) || 0) : 0;
  const width = sizer.clientWidth - (beside && strip !== null ? strip.offsetWidth + gap : 0) - borderX - FIT_SLACK;
  const height = sizer.clientHeight - Math.max(0, above) - over - borderY - FIT_SLACK;
  // A zoomed board scrolls within the same height, so the viewport never runs past the screen.
  port.style.setProperty("--board-canvas-port", `${Math.max(1, height) + borderY + FIT_SLACK}px`);
  const previous = space.value;
  if (previous !== null && Math.abs(previous.width - width) < 0.5 && Math.abs(previous.height - height) < 0.5) return;
  space.value = { width: Math.max(1, width), height: Math.max(1, height) };
}

let observer: ResizeObserver | null = null;
onMounted(() => {
  measure();
  applySize();
  observer = new ResizeObserver(measure);
  if (room.value !== null) observer.observe(room.value);
  if (layout.value !== null) observer.observe(layout.value);
  if (canvasRoot.value !== null) observer.observe(canvasRoot.value);
});
onBeforeUnmount(() => observer?.disconnect());

function client(): Size {
  const port = viewport.value!;
  return { width: port.clientWidth, height: port.clientHeight };
}

/** A point on the screen, measured from the viewport's corner. */
function local(point: Point): Point {
  const box = viewport.value!.getBoundingClientRect();
  return { x: point.x - box.left - viewport.value!.clientLeft, y: point.y - box.top - viewport.value!.clientTop };
}

/** Where a zoom starts from: the scroll, the scale, and the point that stays under the anchor. */
interface ZoomStart {
  scroll: { left: number; top: number };
  scale: number;
  /** The anchor, measured from the viewport's corner when the zoom began. */
  before: Point;
}

/** The current view, anchored at a point on the screen or, without one, the middle of the view. */
function zoomStart(screen?: Point): ZoomStart | null {
  const port = viewport.value;
  const now = scale.value;
  if (port === null || now === null) return null;
  const before = screen === undefined ? { x: port.clientWidth / 2, y: port.clientHeight / 2 } : local(screen);
  return { scroll: { left: port.scrollLeft, top: port.scrollTop }, scale: now, before };
}

/**
 * Changes the scale so that the board point at the start's anchor ends up at `screen`, a point on
 * the screen, or in the middle of the view when no point is given.
 */
function zoomFrom(start: ZoomStart, next: number, screen?: Point): void {
  const port = viewport.value;
  if (port === null || fit.value === null) return;
  const to = clampScale(levels.value, next);
  chosen.value = to <= fit.value * 1.001 ? null : to;
  // The viewport may grow or move once its size changes, so measure where the point lands now.
  const after = screen === undefined ? { x: port.clientWidth / 2, y: port.clientHeight / 2 } : local(screen);
  const scroll = anchoredScroll(start.scroll, start.before, after, start.scale, to);
  port.scrollTo(scroll.left, scroll.top);
}

function zoomAround(next: number, screen?: Point): void {
  const start = zoomStart(screen);
  if (start !== null) zoomFrom(start, next, screen);
}

function fitBoard(): void {
  chosen.value = null;
}

function showOverview(): void {
  const port = viewport.value;
  const now = scale.value;
  if (!port || !now) return;
  // Clip the view to the cells. The clue trays lie outside the miniature.
  const x = Math.max(props.grid.x, port.scrollLeft / now);
  const y = Math.max(props.grid.y, port.scrollTop / now);
  const right = Math.min(props.grid.x + props.grid.width, (port.scrollLeft + port.clientWidth) / now);
  const bottom = Math.min(props.grid.y + props.grid.height, (port.scrollTop + port.clientHeight) / now);
  overview.value?.show({ x, y, width: Math.max(0, right - x), height: Math.max(0, bottom - y) });
}

async function jumpTo(point: Point): Promise<void> {
  const port = viewport.value;
  if (!port || !scale.value) return;
  // From Fit, open at a usable touch size. Otherwise keep the user's zoom as they move around.
  if (zoom.atFit) zoomAround(Math.max(44 / props.unit, scale.value * 2));
  port.scrollTo(point.x * scale.value - port.clientWidth / 2, point.y * scale.value - port.clientHeight / 2);
  emit("jump", point);
  await nextTick();
  // The page can still be scrolled to the toolbar, leaving the bottom of the viewport off screen.
  canvasRoot.value?.scrollIntoView({ block: "nearest", inline: "nearest" });
}

function zoomStep(direction: 1 | -1): void {
  const now = scale.value;
  if (now !== null) zoomAround(stepZoom(levels.value, now, direction));
}

function togglePan(): void {
  panning.value = !panning.value;
}

/**
 * Scrolls just enough to show a target given in board units, such as the cell keyboard focus moved
 * to, with some of its neighbors around it.
 */
function reveal(target: Rect): void {
  const port = viewport.value;
  const now = scale.value;
  if (port === null || now === null) return;
  const view = client();
  const margin = Math.min(Math.max(16, props.unit * now * 0.5), view.width / 4, view.height / 4);
  const rect = { x: target.x * now, y: target.y * now, width: target.width * now, height: target.height * now };
  const next = revealScroll({ left: port.scrollLeft, top: port.scrollTop }, view, rect, margin);
  if (next.left !== port.scrollLeft || next.top !== port.scrollTop) port.scrollTo(next.left, next.top);
}

// ----- Pointer and touch input -----

let clickGuardUntil = 0;
let drag: { pointerId: number; x: number; y: number; left: number; top: number } | null = null;

/** While panning, a mouse or pen drags the board, and no press reaches the board itself. */
function onPointerDownCapture(event: PointerEvent): void {
  if (!panning.value) return;
  event.stopPropagation();
  if (event.pointerType === "touch" || event.button !== 0 || viewport.value === null) return;
  event.preventDefault();
  const port = viewport.value;
  drag = { pointerId: event.pointerId, x: event.clientX, y: event.clientY, left: port.scrollLeft, top: port.scrollTop };
  dragging.value = true;
  try {
    port.setPointerCapture(event.pointerId);
  } catch {
    // Without capture the drag still follows the pointer while it stays over the board.
  }
}

function onPointerMoveCapture(event: PointerEvent): void {
  if (drag === null || event.pointerId !== drag.pointerId || viewport.value === null) return;
  event.stopPropagation();
  viewport.value.scrollTo(drag.left - (event.clientX - drag.x), drag.top - (event.clientY - drag.y));
}

function onPointerEndCapture(event: PointerEvent): void {
  if (drag === null || event.pointerId !== drag.pointerId) return;
  drag = null;
  dragging.value = false;
}

/** Ignores pointer clicks on the board while panning and right after two fingers moved it. */
function onClickCapture(event: MouseEvent): void {
  if (event.detail === 0) return;
  if (!panning.value && performance.now() >= clickGuardUntil) return;
  event.stopPropagation();
  event.preventDefault();
}

let pinch: { distance: number; start: ZoomStart } | null = null;
/** One finger moving the board while panning. Browsers ignore `touch-action` inside an SVG. */
let slide: { x: number; y: number; left: number; top: number } | null = null;

function touchCenter(touches: TouchList): { center: Point; distance: number } {
  const a = touches[0]!;
  const b = touches[1]!;
  return {
    center: { x: (a.clientX + b.clientX) / 2, y: (a.clientY + b.clientY) / 2 },
    distance: Math.max(1, Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY)),
  };
}

/**
 * Two fingers move and pinch the board. While panning, one finger moves it too, and no touch
 * reaches the board.
 */
function onTouchStartCapture(event: TouchEvent): void {
  const port = viewport.value;
  if (panning.value) event.stopPropagation();
  slide = null;
  if (event.touches.length === 2) {
    if (event.cancelable) event.preventDefault();
    const { center, distance } = touchCenter(event.touches);
    const start = zoomStart(center);
    pinch = start === null ? null : { distance, start };
  } else if (event.touches.length > 2) {
    pinch = null;
  } else if (panning.value && event.touches.length === 1 && port !== null) {
    if (event.cancelable) event.preventDefault();
    const touch = event.touches[0]!;
    slide = { x: touch.clientX, y: touch.clientY, left: port.scrollLeft, top: port.scrollTop };
  }
}

function onTouchMove(event: TouchEvent): void {
  if (slide !== null && event.touches.length === 1) {
    if (event.cancelable) event.preventDefault();
    const touch = event.touches[0]!;
    viewport.value?.scrollTo(slide.left - (touch.clientX - slide.x), slide.top - (touch.clientY - slide.y));
    return;
  }
  if (pinch === null || event.touches.length !== 2) return;
  if (event.cancelable) event.preventDefault();
  const { center, distance } = touchCenter(event.touches);
  zoomFrom(pinch.start, pinch.start.scale * (distance / pinch.distance), center);
}

function onTouchEnd(event: TouchEvent): void {
  if (event.touches.length === 0) slide = null;
  if (pinch === null || event.touches.length >= 2) return;
  pinch = null;
  clickGuardUntil = performance.now() + GESTURE_CLICK_GUARD_MS;
}

/** Ctrl or Command with the wheel, and a touchpad pinch, zoom around the pointer. */
function onWheel(event: WheelEvent): void {
  if (!(event.ctrlKey || event.metaKey) || scale.value === null) return;
  event.preventDefault();
  const now = scale.value;
  const at = { x: event.clientX, y: event.clientY };
  if (Math.abs(event.deltaY) >= WHEEL_NOTCH) zoomAround(stepZoom(levels.value, now, event.deltaY < 0 ? 1 : -1), at);
  else zoomAround(now * Math.exp(-event.deltaY * 0.01), at);
}

defineExpose({ reveal });
</script>

<template>
  <div
    ref="canvasRoot"
    class="board-canvas"
    :class="{ 'is-panning': panning, 'is-dragging': dragging }"
    data-testid="board-canvas"
  >
    <BoardOverview ref="overview" :drawing="drawing" :grid="grid" @jump="jumpTo" />
    <div v-if="lines" class="board-canvas__lines" data-testid="zoom-clues">
      <template v-if="lines.length">
        <span v-for="line in lines" :key="line">{{ line }}</span>
      </template>
      <span v-else>Point to a cell or use the arrow keys to read its full row and column clues.</span>
    </div>
    <div ref="layout" class="board-canvas__layout">
      <div class="board-canvas__room" aria-hidden="true"><div ref="room" class="board-canvas__room-size" /></div>
      <BoardZoomControls
        v-if="zoomable || panning"
        :zoom="zoom"
        @fit="fitBoard"
        @overview="showOverview"
        @zoom-in="zoomStep(1)"
        @zoom-out="zoomStep(-1)"
        @pan="togglePan"
      />
      <div
        ref="viewport"
        class="board-canvas__viewport"
        data-testid="board-viewport"
        @pointerdown.capture="onPointerDownCapture"
        @pointermove.capture="onPointerMoveCapture"
        @pointerup.capture="onPointerEndCapture"
        @pointercancel.capture="onPointerEndCapture"
        @lostpointercapture="onPointerEndCapture"
        @click.capture="onClickCapture"
        @touchstart.capture="onTouchStartCapture"
        @touchmove="onTouchMove"
        @touchend="onTouchEnd"
        @touchcancel="onTouchEnd"
        @wheel="onWheel"
      >
        <slot />
      </div>
    </div>
  </div>
</template>
