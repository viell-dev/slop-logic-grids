<script setup lang="ts">
/**
 * The drawing surface: paper on a pasteboard, with fills under the grid, then borders, then labels. It owns the view
 * (zoom and pan), pointer gestures and inline text entry; the parent owns the drawing, tools, styles and history.
 * Every edit, a whole drag included, reaches the parent as one new drawing through `change`.
 */
import { computed, nextTick, onBeforeUnmount, onMounted, ref, shallowRef, watch } from "vue";
import {
  cleanText,
  crossesGridLine,
  describePoint,
  estimateWidth,
  freePoint,
  knockoutColor,
  labelBox,
  labelsAt,
  nextLabelId,
  snapPoint,
} from "./canvasLabels";
import { copyPaint, describeKey, samePaint } from "./canvasPaint";
import {
  clampView,
  fitView,
  paperRect,
  wheelFactor,
  zoomAbout,
  zoomLimits,
  zoomPercent,
  type Point,
  type Rect,
  type Size,
  type View,
} from "./canvasView";
import { parseEdge, parseFace, type Drawing, type Label, type Paint, type Tool } from "./document";
import { createStroke, targetKey } from "./strokes";

const props = defineProps<{
  drawing: Drawing;
  cols: number;
  rows: number;
  tool: Tool;
  color: string;
  size: number;
  weight: number;
  selected: string | null;
  erase: boolean;
}>();

const emit = defineEmits<{
  change: [drawing: Drawing];
  select: [id: string | null];
  zoom: [percent: number];
  target: [description: string];
}>();

const PAPER = "#FFFEFA";
const LABEL_FONT =
  'system-ui, "Segoe UI", Roboto, "Helvetica Neue", "Noto Sans", "Apple Color Emoji", "Segoe UI Emoji", "Noto Color Emoji", sans-serif';
const LABEL_WEIGHT = 500;
/** A press that travels less than this many pixels is a click, not a drag. */
const DRAG_START = 4;
/** The knockout halo's stroke as a share of the label size; half of it shows outside the glyphs. */
const HALO = 0.3;

const root = ref<HTMLDivElement | null>(null);
const surface = ref<SVGSVGElement | null>(null);
const field = ref<HTMLInputElement | null>(null);

// ---- Label extent ------------------------------------------------------------------------------------------

/** Where a dragged label is shown until the drag ends. */
const moved = ref<{ id: string; x: number; y: number } | null>(null);
/** The open text field: a new label when `id` is null, otherwise the label being retyped. */
const editor = ref<{ id: string | null; x: number; y: number; value: string } | null>(null);

const widths = new Map<string, number>();
let measurer: CanvasRenderingContext2D | null | undefined;

/** A text's width in ems in the label font, measured once and remembered. */
function widthEm(text: string): number {
  const known = widths.get(text);
  if (known !== undefined) return known;
  if (measurer === undefined) measurer = document.createElement("canvas").getContext("2d");
  let width = estimateWidth(text);
  if (measurer) {
    measurer.font = `${LABEL_WEIGHT} 100px ${LABEL_FONT}`;
    width = measurer.measureText(text).width / 100;
  }
  if (widths.size > 4000) widths.clear();
  widths.set(text, width);
  return width;
}

/**
 * SVG text bounds can extend a full stroke width past the glyph box. Keep that outline on paper
 * without making the hit target larger or changing which grid lines the text crosses.
 */
function outlinedBounds(box: Rect, size: number): Rect {
  if (!crossesGridLine(box, props.cols, props.rows)) return box;
  const pad = size * HALO;
  return { x: box.x - pad, y: box.y - pad, width: box.width + 2 * pad, height: box.height + 2 * pad };
}

/** Every label where it is shown, a dragged one at its preview, with the room its text takes in cells. */
const placed = computed(() =>
  props.drawing.labels.map((source) => {
    const label = moved.value?.id === source.id ? { ...source, x: moved.value.x, y: moved.value.y } : source;
    const box = labelBox(label, widthEm(label.text));
    return { label, box, bounds: outlinedBounds(box, label.size) };
  }),
);

/** The room the text in the open field will take, so the paper already reaches under a label still being typed. */
const draft = computed(() => {
  const open = editor.value;
  if (!open) return null;
  const size = props.drawing.labels.find((item) => item.id === open.id)?.size ?? props.size;
  const box = labelBox({ x: open.x, y: open.y, size }, widthEm(cleanText(open.value)));
  return outlinedBounds(box, size);
});

// ---- View --------------------------------------------------------------------------------------------------

const room = ref<Size>({ width: 0, height: 0 });
const view = ref<View>({ scale: 1, x: 0, y: 0 });
/** While the view is as Fit left it, resizing the canvas refits it; any zoom or pan ends that. */
const fitted = ref(true);

const ready = computed(() => room.value.width > 0 && room.value.height > 0);
/**
 * The paper reaches every label, wherever on the surface it was written. Stretching it never moves the view: the
 * drawing stays under the author's hands while they type, drag or switch between Start and End, and Fit shows the
 * new extent when asked.
 */
const paper = computed(() =>
  paperRect(props.cols, props.rows, [...placed.value.map((item) => item.bounds), ...(draft.value ? [draft.value] : [])]),
);
// A 100% grid keeps the same cell size while outside clues extend the paper.
const gridScale = computed(() => fitView(paperRect(props.cols, props.rows), room.value).scale);
const percent = computed(() => zoomPercent(view.value.scale, gridScale.value));
const scale = computed(() => view.value.scale);
/** The grid corner on whole pixels, so grid lines stay crisp wherever the view is panned. */
const origin = computed<Point>(() => ({ x: Math.round(view.value.x), y: Math.round(view.value.y) }));

/** A cell-unit length as whole pixels from the grid corner: where lines and fill edges are drawn. */
const px = (cells: number): number => Math.round(cells * scale.value);

function fit(): void {
  if (!ready.value) return;
  view.value = fitView(paper.value, room.value);
  fitted.value = true;
}

function setView(next: View): void {
  view.value = clampView(next, paper.value, room.value);
  fitted.value = false;
}

function zoomAt(anchor: Point, factor: number): void {
  if (!ready.value || !Number.isFinite(factor) || factor <= 0) return;
  const limits = zoomLimits(gridScale.value);
  limits.min = Math.min(limits.min, fitView(paper.value, room.value).scale);
  setView(zoomAbout(view.value, anchor, factor, limits));
}

function zoomBy(factor: number): void {
  zoomAt({ x: room.value.width / 2, y: room.value.height / 2 }, factor);
}

let announced = Number.NaN;
watch([percent, ready], () => {
  if (!ready.value || percent.value === announced) return;
  announced = percent.value;
  emit("zoom", announced);
});

let observer: ResizeObserver | null = null;

function resize(): void {
  const element = root.value;
  if (!element) return;
  const next = { width: element.clientWidth, height: element.clientHeight };
  const previous = room.value;
  if (next.width === previous.width && next.height === previous.height) return;
  room.value = next;
  if (next.width <= 0 || next.height <= 0) return;
  if (fitted.value || previous.width <= 0 || previous.height <= 0) return fit();
  // Keep the drawing at the centre of the canvas where it was.
  view.value = clampView(
    {
      scale: view.value.scale,
      x: view.value.x + (next.width - previous.width) / 2,
      y: view.value.y + (next.height - previous.height) / 2,
    },
    paper.value,
    next,
  );
}

/** The drawing position under a pointer event, measured with the same whole-pixel origin the drawing uses. */
function cellAt(event: { clientX: number; clientY: number }): Point {
  const box = surface.value?.getBoundingClientRect();
  return {
    x: (event.clientX - (box?.left ?? 0) - origin.value.x) / scale.value,
    y: (event.clientY - (box?.top ?? 0) - origin.value.y) / scale.value,
  };
}

// ---- Drawing layers ----------------------------------------------------------------------------------------

/** The paint a stroke is editing, shown in place of the drawing's until the stroke ends. */
const strokePaint = shallowRef<Paint | null>(null);
const paint = computed<Paint>(() => strokePaint.value ?? props.drawing);

const paperBox = computed(() => {
  const x = px(paper.value.x);
  const y = px(paper.value.y);
  return {
    x,
    y,
    width: px(paper.value.x + paper.value.width) - x,
    height: px(paper.value.y + paper.value.height) - y,
  };
});

const gridLines = computed(() => {
  const right = px(props.cols) + 1;
  const bottom = px(props.rows) + 1;
  let path = "";
  for (let x = 0; x <= props.cols; x++) path += `M${px(x) + 0.5} 0V${bottom}`;
  for (let y = 0; y <= props.rows; y++) path += `M0 ${px(y) + 0.5}H${right}`;
  return path;
});

const fills = computed(() =>
  Object.entries(paint.value.fills).flatMap(([key, color]) => {
    const cell = parseFace(key, props.cols, props.rows);
    if (!cell) return [];
    // One pixel past the far lines, so a fill reaches under the grid on every side at any zoom.
    const x = px(cell.x);
    const y = px(cell.y);
    return [{ key, color, x, y, width: px(cell.x + 1) - x + 1, height: px(cell.y + 1) - y + 1 }];
  }),
);

/** A border's whole-pixel width, and the half pixel that centres an odd width on its grid line. */
function strokeOf(width: number): { width: number; nudge: number } {
  const whole = Math.max(1, Math.round(width * scale.value));
  return { width: whole, nudge: whole % 2 === 1 ? 0.5 : 0 };
}

const borders = computed(() =>
  Object.entries(paint.value.borders).flatMap(([key, border]) => {
    const edge = parseEdge(key, props.cols, props.rows);
    if (!edge) return [];
    const { width, nudge } = strokeOf(border.width);
    return [
      {
        key,
        color: border.color,
        cells: border.width,
        width,
        x1: px(edge.x1) + nudge,
        y1: px(edge.y1) + nudge,
        x2: px(edge.x2) + nudge,
        y2: px(edge.y2) + nudge,
      },
    ];
  }),
);

/** A cell-unit box as pixels from the grid corner, grown by a few pixels of padding. */
function pixelBox(box: { x: number; y: number; width: number; height: number }, pad: number) {
  return {
    x: box.x * scale.value - pad,
    y: box.y * scale.value - pad,
    width: box.width * scale.value + 2 * pad,
    height: box.height * scale.value + 2 * pad,
  };
}

const labels = computed(() =>
  placed.value.map(({ label, box }) => ({
    label,
    x: label.x * scale.value,
    y: label.y * scale.value,
    fontSize: label.size * scale.value,
    box: pixelBox(box, 3),
    knockout: knockoutColor(box, label, paint.value.fills, props.cols, props.rows, PAPER),
    halo: label.size * scale.value * HALO,
    selected: label.id === props.selected,
  })),
);

const summary = computed(() => {
  const count = (items: number, word: string): string => `${items} ${word}${items === 1 ? "" : "s"}`;
  return [
    `${props.cols} by ${props.rows} grid`,
    count(fills.value.length, "fill"),
    count(borders.value.length, "border"),
    count(labels.value.length, "label"),
  ].join(", ");
});

// ---- Inline text entry -------------------------------------------------------------------------------------

const pendingText = computed(() => {
  const open = editor.value;
  if (!open) return false;
  const original = open.id === null ? "" : props.drawing.labels.find((item) => item.id === open.id)?.text;
  return open.value !== original;
});

const editing = computed(() => {
  const open = editor.value;
  if (!open) return null;
  const label = open.id === null ? null : props.drawing.labels.find((item) => item.id === open.id);
  const size = label?.size ?? props.size;
  return {
    color: label?.color ?? props.color,
    size,
    style: {
      left: `${origin.value.x + open.x * scale.value}px`,
      top: `${origin.value.y + open.y * scale.value}px`,
      // Readable while typing even when the view is zoomed far out.
      fontSize: `${Math.max(size * scale.value, 11)}px`,
      color: label?.color ?? props.color,
    },
  };
});

/**
 * The selection as last asked for. Props only catch up after the parent re-renders, so several steps inside one
 * handler compare against this rather than a prop that is still on its way.
 */
let chosen = props.selected;
watch(
  () => props.selected,
  (id) => (chosen = id),
);

function choose(id: string | null): void {
  if (id === chosen) return;
  chosen = id;
  emit("select", id);
}

function openEditor(next: { id: string | null; x: number; y: number; value: string }): void {
  commitEditor();
  editor.value = next;
  choose(next.id);
  // A microtask runs before the next key event, so typing straight after the click lands in the field.
  void nextTick(() => {
    field.value?.focus({ preventScroll: true });
    field.value?.select();
  });
}

function editLabel(id: string): void {
  const label = props.drawing.labels.find((item) => item.id === id);
  if (label) openEditor({ id, x: label.x, y: label.y, value: label.text });
}

/** Accepts the open text: a new label, a retyped one, or the removal of one whose text was cleared. */
function commitEditor(): void {
  const open = editor.value;
  if (!open) return;
  editor.value = null;
  const text = cleanText(open.value);
  const drawing = props.drawing;
  if (open.id === null) {
    if (text === "") return;
    const id = nextLabelId(drawing.labels);
    const label: Label = { id, x: open.x, y: open.y, text, color: props.color, size: props.size };
    emit("change", { ...drawing, labels: [...drawing.labels, label] });
    choose(id);
    return;
  }
  const current = drawing.labels.find((item) => item.id === open.id);
  if (!current || current.text === text) return;
  if (text === "") {
    emit("change", { ...drawing, labels: drawing.labels.filter((item) => item.id !== open.id) });
    if (chosen === open.id) choose(null);
    return;
  }
  emit("change", {
    ...drawing,
    labels: drawing.labels.map((item) => (item.id === open.id ? { ...item, text } : item)),
  });
}

function closeEditor(): void {
  if (!editor.value) return;
  editor.value = null;
  root.value?.focus({ preventScroll: true });
}

function onFieldInput(event: Event): void {
  // Read the field directly so text still being composed by an input method sizes the field as it grows.
  if (editor.value) editor.value.value = (event.target as HTMLInputElement).value;
}

function onFieldKeydown(event: KeyboardEvent): void {
  // Let the shell commit this field before saving or opening a file.
  if ((event.ctrlKey || event.metaKey) && !event.altKey && !event.isComposing && event.keyCode !== 229 &&
      ["s", "o"].includes(event.key.toLowerCase())) return;
  event.stopPropagation();
  // Enter and Escape belong to the input method while it is composing.
  if (event.isComposing || event.keyCode === 229) return;
  if (event.key === "Enter") {
    event.preventDefault();
    commitEditor();
    root.value?.focus({ preventScroll: true });
  } else if (event.key === "Escape") {
    event.preventDefault();
    closeEditor();
  }
}

// The label being retyped can disappear under the field, for example through undo.
watch(
  () => props.drawing.labels,
  (items) => {
    const open = editor.value;
    if (open && open.id !== null && !items.some((item) => item.id === open.id)) editor.value = null;
  },
);

// ---- Hover and snap ----------------------------------------------------------------------------------------

type Hover =
  | { kind: "fill"; key: string }
  | { kind: "border"; key: string }
  | { kind: "point"; x: number; y: number; free: boolean; label: string | null }
  | { kind: "label"; label: string };

/** Where the pointer last was over the canvas, kept so a key press can refresh the hover without a move. */
let pointer: { clientX: number; clientY: number; alt: boolean; label: string | null } | null = null;
const hover = shallowRef<Hover | null>(null);
const spaceHeld = ref(false);

function labelUnder(target: EventTarget | null): string | null {
  return target instanceof Element ? (target.closest("[data-label-id]")?.getAttribute("data-label-id") ?? null) : null;
}

/**
 * Where a click with the Text tool would write. Anywhere on the surface will do, the pasteboard included: the paper
 * stretches to hold what is written there.
 */
function textTarget(cell: Point, free: boolean, under: string | null): Extract<Hover, { kind: "point" }> {
  if (free) return { kind: "point", ...freePoint(cell), free, label: under };
  const point = snapPoint(cell);
  return { kind: "point", ...point, free, label: labelsAt(props.drawing.labels, point)[0]?.id ?? null };
}

function refreshHover(): void {
  const at = pointer;
  const kind = gesture?.kind;
  if (kind === "move") {
    const place = moved.value;
    hover.value = place ? { kind: "point", x: place.x, y: place.y, free: at?.alt ?? false, label: null } : null;
    return;
  }
  if (!at || !ready.value || kind === "pan" || kind === "stroke" || spaceHeld.value || props.tool === "hand") {
    hover.value = null;
    return;
  }
  const cell = cellAt(at);
  if (props.tool === "fill" || props.tool === "border") {
    const key = targetKey(cell, props.cols, props.rows, props.tool);
    hover.value = key === null ? null : { kind: props.tool, key };
  } else if (props.tool === "text") {
    hover.value = textTarget(cell, at.alt, at.label);
  } else {
    hover.value = at.label === null ? null : { kind: "label", label: at.label };
  }
}

const description = computed(() => {
  const at = hover.value;
  if (!at) return "";
  if (at.kind === "fill" || at.kind === "border") return describeKey(at.key, props.cols, props.rows);
  const label = at.label === null ? undefined : props.drawing.labels.find((item) => item.id === at.label);
  if (label) return `Label “${label.text}”`;
  return at.kind === "point" ? describePoint(at, props.cols, props.rows, at.free) : "";
});
watch(description, (text) => emit("target", text));

const hoverShape = computed(() => {
  const at = hover.value;
  if (!at) return null;
  if (at.kind === "fill") {
    const cell = parseFace(at.key, props.cols, props.rows);
    if (!cell) return null;
    const x = px(cell.x);
    const y = px(cell.y);
    return { kind: "fill" as const, key: at.key, x: x + 1.5, y: y + 1.5, width: px(cell.x + 1) - x - 2, height: px(cell.y + 1) - y - 2 };
  }
  if (at.kind === "border") {
    const edge = parseEdge(at.key, props.cols, props.rows);
    if (!edge) return null;
    const { width, nudge } = strokeOf(props.weight);
    return {
      kind: "border" as const,
      key: at.key,
      width: Math.max(width + 2, 4),
      x1: px(edge.x1) + nudge,
      y1: px(edge.y1) + nudge,
      x2: px(edge.x2) + nudge,
      y2: px(edge.y2) + nudge,
    };
  }
  const over = at.label === null ? undefined : labels.value.find((item) => item.label.id === at.label);
  if (over) return { kind: "label" as const, key: over.label.id, ...over.box };
  if (at.kind !== "point") return null;
  return { kind: "point" as const, key: `${at.x},${at.y}`, x: at.x * scale.value, y: at.y * scale.value };
});

const selection = computed(() => labels.value.find((item) => item.selected && item.label.id !== editor.value?.id));

// ---- Gestures ----------------------------------------------------------------------------------------------

type Gesture =
  | { kind: "pan"; pointer: number; from: Point; view: View }
  | { kind: "stroke"; pointer: number; stroke: { move(point: Point): void }; paint: Paint }
  | { kind: "place"; pointer: number; from: Point; dragged: boolean }
  | { kind: "move"; pointer: number; from: Point; label: Label; dragged: boolean }
  | { kind: "idle"; pointer: number };

let gesture: Gesture | null = null;
const gestureKind = ref<Gesture["kind"] | "none">("none");

function begin(next: Gesture): void {
  gesture = next;
  gestureKind.value = next.kind;
}

/** Ends the gesture without applying it: the previewed stroke or move is simply dropped. */
function endGesture(): void {
  const ended = gesture;
  gesture = null;
  gestureKind.value = "none";
  strokePaint.value = null;
  moved.value = null;
  if (ended && surface.value?.hasPointerCapture(ended.pointer)) surface.value.releasePointerCapture(ended.pointer);
  refreshHover();
}

function cancel(): void {
  endGesture();
  editor.value = null;
}

function draggedFrom(from: Point, event: PointerEvent): boolean {
  return Math.hypot(event.clientX - from.x, event.clientY - from.y) >= DRAG_START;
}

function track(event: PointerEvent, capturedTarget = false): void {
  pointer = {
    clientX: event.clientX,
    clientY: event.clientY,
    alt: event.altKey,
    // While the canvas holds the pointer every event targets the canvas itself, so keep the last real answer.
    label: capturedTarget ? (pointer?.label ?? null) : labelUnder(event.target),
  };
}

function onPointerDown(event: PointerEvent): void {
  if (gesture || !ready.value) return;
  chosen = props.selected;
  const pan = event.button === 1 || (event.button === 0 && (props.tool === "hand" || spaceHeld.value));
  if (!pan && event.button !== 0) return;
  // Clicking away from an open label accepts it; the same click then acts as usual.
  commitEditor();
  root.value?.focus({ preventScroll: true });
  try {
    surface.value?.setPointerCapture(event.pointerId);
  } catch {
    // A pointer that has already gone cannot be captured; the gesture still works while it stays over the canvas.
  }
  track(event);
  const from = { x: event.clientX, y: event.clientY };
  const under = pointer?.label ?? null;
  const label = under === null ? undefined : props.drawing.labels.find((item) => item.id === under);

  if (pan) {
    begin({ kind: "pan", pointer: event.pointerId, from, view: view.value });
  } else if (props.tool === "fill" || props.tool === "border") {
    const edited = copyPaint(props.drawing);
    const style = props.erase || event.altKey ? null : { color: props.color, width: props.weight };
    const stroke = createStroke(edited, props.cols, props.rows, props.tool, style);
    stroke.move(cellAt(event));
    strokePaint.value = edited;
    begin({ kind: "stroke", pointer: event.pointerId, stroke, paint: edited });
  } else if (label) {
    // Select and Text both drag a label; a press that does not travel is a click for the tool to read.
    if (props.tool === "select") choose(label.id);
    begin({ kind: "move", pointer: event.pointerId, from, label, dragged: false });
  } else if (props.tool === "text") {
    begin({ kind: "place", pointer: event.pointerId, from, dragged: false });
  } else {
    choose(null);
    begin({ kind: "idle", pointer: event.pointerId });
  }
  refreshHover();
}

function onPointerMove(event: PointerEvent): void {
  const active = gesture;
  if (active && active.pointer !== event.pointerId) return;
  track(event, active !== null);
  if (active?.kind === "pan") {
    setView({
      scale: view.value.scale,
      x: active.view.x + event.clientX - active.from.x,
      y: active.view.y + event.clientY - active.from.y,
    });
  } else if (active?.kind === "stroke") {
    // Browsers merge fast movements into one event; the positions in between keep the stroke on its path.
    const merged = typeof event.getCoalescedEvents === "function" ? event.getCoalescedEvents() : [];
    for (const each of merged.length > 0 ? merged : [event]) active.stroke.move(cellAt(each));
    // The stroke mutates its maps in place. Invalidate the computed paint without copying those maps.
    strokePaint.value = { ...active.paint };
  } else if (active?.kind === "place") {
    active.dragged ||= draggedFrom(active.from, event);
  } else if (active?.kind === "move") {
    active.dragged ||= draggedFrom(active.from, event);
    if (active.dragged) {
      const raw = {
        x: active.label.x + (event.clientX - active.from.x) / scale.value,
        y: active.label.y + (event.clientY - active.from.y) / scale.value,
      };
      const place = event.altKey ? freePoint(raw) : snapPoint(raw);
      moved.value = { id: active.label.id, ...place };
    }
  }
  refreshHover();
}

function onPointerUp(event: PointerEvent): void {
  const active = gesture;
  if (!active || active.pointer !== event.pointerId) return;
  const drawing = props.drawing;
  const place = moved.value;
  endGesture();
  if (active.kind === "stroke") {
    if (!samePaint(active.paint, drawing)) emit("change", { ...drawing, ...active.paint });
  } else if (active.kind === "move") {
    if (!active.dragged) {
      if (props.tool === "text") clickText(event, active.label.id);
    } else if (place && (place.x !== active.label.x || place.y !== active.label.y)) {
      const next = drawing.labels.map((item) => (item.id === place.id ? { ...item, x: place.x, y: place.y } : item));
      emit("change", { ...drawing, labels: next });
    }
  } else if (active.kind === "place" && !active.dragged) {
    clickText(event, null);
  }
}

/**
 * A click with the Text tool: retype the label at the target, or start a new one there. A snapped click addresses
 * the lattice point, so a label on a neighbouring point never blocks a new one beside it. A label that sits off the
 * lattice has no point of its own and is found by what lies under the pointer, as every label is on a free click.
 */
function clickText(event: PointerEvent, under: string | null): void {
  const target = textTarget(cellAt(event), event.altKey, under);
  const existing = target.label ?? (under !== null && offLattice(under) ? under : null);
  if (existing !== null) editLabel(existing);
  else openEditor({ id: null, x: target.x, y: target.y, value: "" });
}

function offLattice(id: string): boolean {
  const label = props.drawing.labels.find((item) => item.id === id);
  if (!label) return false;
  const snapped = snapPoint(label);
  return snapped.x !== label.x || snapped.y !== label.y;
}

function onPointerCancel(event: PointerEvent): void {
  if (gesture?.pointer === event.pointerId) endGesture();
}

function onPointerLeave(): void {
  if (gesture) return;
  pointer = null;
  refreshHover();
}

function onDoubleClick(event: MouseEvent): void {
  if (props.tool !== "select" && props.tool !== "text") return;
  // Pointer capture sends the double click to the SVG, even when both presses hit a label.
  const under = labelUnder(document.elementFromPoint(event.clientX, event.clientY));
  if (under !== null && editor.value?.id !== under) editLabel(under);
}

function onWheel(event: WheelEvent): void {
  const box = surface.value?.getBoundingClientRect();
  if (!box) return;
  const factor = wheelFactor(event.deltaY, event.deltaMode, event.ctrlKey, room.value.height);
  zoomAt({ x: event.clientX - box.left, y: event.clientY - box.top }, factor);
  refreshHover();
}

function isTextEntry(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  if (target.isContentEditable || target instanceof HTMLTextAreaElement || target instanceof HTMLSelectElement) return true;
  return target instanceof HTMLInputElement && !["button", "checkbox", "radio", "range", "color"].includes(target.type);
}

function onKeyDown(event: KeyboardEvent): void {
  if (event.key === "Escape") {
    if (gesture && gesture.kind !== "idle") {
      endGesture();
      event.preventDefault();
    } else if (!isTextEntry(event.target) && !event.defaultPrevented) {
      chosen = props.selected;
      choose(null);
    }
  } else if (event.key === "Alt") {
    if (!pointer) return;
    // Alt alone would otherwise move focus to the browser's menu and strand the canvas.
    event.preventDefault();
    pointer.alt = true;
    refreshHover();
  } else if (event.code === "Space" && !isTextEntry(event.target)) {
    // Space pans while the pointer is over the canvas or the canvas has focus, whatever control was clicked last.
    if (!pointer && document.activeElement !== root.value) return;
    event.preventDefault();
    spaceHeld.value = true;
    refreshHover();
  }
}

function onKeyUp(event: KeyboardEvent): void {
  if (event.key === "Alt") {
    if (!pointer) return;
    event.preventDefault();
    pointer.alt = false;
    refreshHover();
  } else if (event.code === "Space" && spaceHeld.value) {
    // Prevented too, so a focused button is not pressed by the Space that was panning.
    event.preventDefault();
    spaceHeld.value = false;
    refreshHover();
  }
}

function onWindowBlur(): void {
  spaceHeld.value = false;
  if (pointer) pointer.alt = false;
  refreshHover();
}

watch(
  () => [props.tool, props.cols, props.rows, props.drawing.labels, scale.value, origin.value] as const,
  () => refreshHover(),
);

const cursor = computed(() => {
  if (gestureKind.value === "pan") return "grabbing";
  if (spaceHeld.value || props.tool === "hand") return "grab";
  if (gestureKind.value === "move" || hover.value?.kind === "label") return "move";
  if (props.tool === "text") return "text";
  return props.tool === "select" ? "default" : "crosshair";
});

onMounted(() => {
  resize();
  if (root.value) {
    observer = new ResizeObserver(resize);
    observer.observe(root.value);
  }
  window.addEventListener("keydown", onKeyDown);
  window.addEventListener("keyup", onKeyUp);
  window.addEventListener("blur", onWindowBlur);
});

onBeforeUnmount(() => {
  observer?.disconnect();
  window.removeEventListener("keydown", onKeyDown);
  window.removeEventListener("keyup", onKeyUp);
  window.removeEventListener("blur", onWindowBlur);
});

defineExpose({ fit, zoomBy, cancel, pendingText });
</script>

<template>
  <div
    ref="root"
    class="drawing-canvas"
    tabindex="0"
    role="application"
    aria-label="Drawing canvas"
    data-testid="drawing-canvas"
    :data-tool="tool"
    :data-gesture="gestureKind"
    :data-zoom="percent"
    :data-scale="scale"
    :data-origin-x="origin.x"
    :data-origin-y="origin.y"
    :data-target="description"
    :data-editing="editor ? (editor.id ?? 'new') : undefined"
    :style="{ cursor, fontFamily: LABEL_FONT, fontWeight: LABEL_WEIGHT }"
  >
    <svg
      ref="surface"
      class="surface"
      role="group"
      :aria-label="summary"
      @pointerdown="onPointerDown"
      @pointermove="onPointerMove"
      @pointerup="onPointerUp"
      @pointercancel="onPointerCancel"
      @lostpointercapture="onPointerCancel"
      @pointerleave="onPointerLeave"
      @mousedown.prevent
      @dblclick="onDoubleClick"
      @wheel.prevent="onWheel"
    >
      <g v-if="ready" :transform="`translate(${origin.x} ${origin.y})`">
        <rect class="shadow" :x="paperBox.x" :y="paperBox.y + 2" :width="paperBox.width" :height="paperBox.height" />
        <rect data-testid="paper" :fill="PAPER" v-bind="paperBox" />

        <g data-layer="fills" shape-rendering="crispEdges">
          <rect
            v-for="fill in fills"
            :key="fill.key"
            data-layer="fill"
            :data-key="fill.key"
            :data-color="fill.color"
            :x="fill.x"
            :y="fill.y"
            :width="fill.width"
            :height="fill.height"
            :fill="fill.color"
          />
        </g>

        <path class="grid-lines" data-layer="grid" :d="gridLines" />
        <!-- The grid's exact extent, unrounded: tests and tools measure cells from this box. -->
        <rect data-testid="grid" :data-cols="cols" :data-rows="rows" x="0" y="0" :width="cols * scale" :height="rows * scale" fill="none" />

        <g data-layer="borders" shape-rendering="crispEdges" stroke-linecap="square">
          <line
            v-for="border in borders"
            :key="border.key"
            data-layer="border"
            :data-key="border.key"
            :data-color="border.color"
            :data-width="border.cells"
            :x1="border.x1"
            :y1="border.y1"
            :x2="border.x2"
            :y2="border.y2"
            :stroke="border.color"
            :stroke-width="border.width"
          />
        </g>

        <g data-layer="labels">
          <g
            v-for="item in labels"
            v-show="item.label.id !== editor?.id"
            :key="item.label.id"
            data-layer="label"
            :data-label-id="item.label.id"
            :data-x="item.label.x"
            :data-y="item.label.y"
            :data-selected="item.selected"
            :data-knockout="item.knockout ?? undefined"
          >
            <rect class="hit" v-bind="item.box" />
            <text
              class="label"
              :x="item.x"
              :y="item.y"
              :font-size="item.fontSize"
              :fill="item.label.color"
              :stroke="item.knockout ?? 'none'"
              :stroke-width="item.halo"
            >{{ item.label.text }}</text>
          </g>
        </g>

        <g class="overlay">
          <template v-if="selection">
            <rect class="selection-back" v-bind="selection.box" rx="3" />
            <rect class="selection" data-testid="selection" :data-label-id="selection.label.id" v-bind="selection.box" rx="3" />
          </template>
          <template v-if="hoverShape">
            <rect
              v-if="hoverShape.kind === 'fill'"
              class="hover-cell"
              data-hover="fill"
              :data-key="hoverShape.key"
              :x="hoverShape.x"
              :y="hoverShape.y"
              :width="Math.max(hoverShape.width, 1)"
              :height="Math.max(hoverShape.height, 1)"
            />
            <line
              v-else-if="hoverShape.kind === 'border'"
              class="hover-edge"
              data-hover="border"
              :data-key="hoverShape.key"
              :x1="hoverShape.x1"
              :y1="hoverShape.y1"
              :x2="hoverShape.x2"
              :y2="hoverShape.y2"
              :stroke-width="hoverShape.width"
            />
            <rect
              v-else-if="hoverShape.kind === 'label'"
              class="hover-label"
              data-hover="label"
              :data-key="hoverShape.key"
              :x="hoverShape.x"
              :y="hoverShape.y"
              :width="hoverShape.width"
              :height="hoverShape.height"
              rx="3"
            />
            <g v-else class="hover-point" data-hover="point" :data-key="hoverShape.key">
              <circle :cx="hoverShape.x" :cy="hoverShape.y" r="5.5" />
              <path :d="`M${hoverShape.x - 9} ${hoverShape.y}h18M${hoverShape.x} ${hoverShape.y - 9}v18`" />
            </g>
          </template>
        </g>
      </g>
    </svg>

    <span v-if="editor && editing" class="editor" :style="editing.style">
      <span class="mirror" aria-hidden="true">{{ editor.value || " " }}</span>
      <input
        ref="field"
        class="field"
        type="text"
        size="1"
        data-testid="label-editor"
        aria-label="Label text"
        autocomplete="off"
        autocapitalize="off"
        spellcheck="false"
        :value="editor.value"
        @input="onFieldInput"
        @keydown="onFieldKeydown"
        @keyup.stop
        @blur="commitEditor"
      />
    </span>
  </div>
</template>

<style scoped>
.drawing-canvas {
  position: relative;
  width: 100%;
  height: 100%;
  min-width: 0;
  min-height: 0;
  overflow: hidden;
  background: #30353d;
  outline: none;
  user-select: none;
  -webkit-user-select: none;
}

.drawing-canvas:focus-visible {
  box-shadow: inset 0 0 0 2px rgb(255 188 81 / 0.7);
}

.surface {
  position: absolute;
  inset: 0;
  display: block;
  width: 100%;
  height: 100%;
  touch-action: none;
}

.shadow {
  fill: rgb(0 0 0 / 0.28);
}

.grid-lines {
  fill: none;
  stroke: #97a0ae;
  stroke-width: 1;
  shape-rendering: crispEdges;
  pointer-events: none;
}

.label {
  text-anchor: middle;
  dominant-baseline: central;
  font-family: inherit;
  font-weight: inherit;
  white-space: pre;
  /* The knockout is a stroke drawn under the glyphs, so it clears what lies behind without thinning the text. */
  paint-order: stroke;
  stroke-linejoin: round;
}

.hit {
  fill: none;
  pointer-events: all;
}

.overlay {
  pointer-events: none;
  fill: none;
}

.selection-back {
  stroke: #fffefa;
  stroke-width: 3.5;
}

.selection {
  stroke: #232b38;
  stroke-width: 1.5;
  stroke-dasharray: 4 3;
}

.hover-cell {
  fill: rgb(255 188 81 / 0.3);
  stroke: #ffbc51;
  stroke-width: 3;
}

.hover-edge {
  stroke: #ffbc51;
  stroke-linecap: round;
  opacity: 0.9;
}

.hover-label {
  stroke: #ffbc51;
  stroke-width: 2.5;
}

.hover-point circle {
  fill: #ffbc51;
  stroke: #232b38;
  stroke-width: 1.25;
}

.hover-point path {
  stroke: #ffbc51;
  stroke-width: 1.5;
}

.editor {
  position: absolute;
  display: inline-grid;
  transform: translate(-50%, -50%);
  padding: 0.12em 0.35em;
  border-radius: 3px;
  background: rgb(255 254 250 / 0.92);
  outline: 2px solid #ffbc51;
  box-shadow: 0 2px 10px rgb(0 0 0 / 0.3);
  line-height: 1.2;
  white-space: pre;
}

.mirror,
.field {
  grid-area: 1 / 1;
  min-width: 0.6em;
  padding: 0;
  font: inherit;
  line-height: inherit;
  text-align: center;
}

.mirror {
  visibility: hidden;
  /* A little room past the text so the caret never forces the field to scroll. */
  padding: 0 0.08em;
}

.field {
  width: 100%;
  margin: 0;
  border: 0;
  outline: 0;
  background: none;
  color: inherit;
  caret-color: #232b38;
  user-select: text;
  -webkit-user-select: text;
}
</style>
