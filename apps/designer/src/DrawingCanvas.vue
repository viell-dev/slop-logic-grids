<script setup lang="ts">
/**
 * The drawing surface: a continuous sheet, with fills under the grid, then borders, then labels. It owns the view
 * (zoom and pan), pointer gestures and inline text entry; the parent owns the drawing, tools, styles and history.
 * Each drag commits one drawing or shared grid layout on release. The view and previews stay local.
 */
import { computed, nextTick, onBeforeUnmount, onMounted, ref, shallowRef, watch } from "vue";
import GridArtwork from "./GridArtwork.vue";
import { faceBox, splitEnds } from "./artworkGeometry";
import { guidePath } from "./grid";
import { createBrush, trimDrawing, type BrushOptions, type BrushPreview } from "./brush";
import { spacing } from "./spacing";
import { autoInk } from "./contrast";
import { holds, markId, type Mark } from "./selection";
import { useMarkSelection } from "./useMarkSelection";
import { drawLine, linePoint, matchesNotch, notchKey, stampNotch, sweepNotches } from "./marks";
import { cluePoint, labelCenter, lineAt, nearestSeam, project, sheetBounds, textPoint, type Seam } from "./sheet";
import {
  cleanText,
  cornerPoint,
  crossesGridLine,
  describePoint,
  estimateWidth,
  freePoint,
  isCornerPoint,
  knockoutColor,
  labelBox,
  labelsAt,
  nextLabelId,
  snapPoint,
} from "./canvasLabels";
import { copyPaint, describeKey, sameStroke, type StrokePaint } from "./canvasPaint";
import {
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
import { parseSheetEdge, MAX_LABEL_OFFSET, type Diagonal, type Drawing, type Label, type Layout, type Tool } from "./document";
import { CORNER_REACH, createStroke, fillTarget } from "./strokes";

const props = defineProps<{
  drawing: Drawing;
  layout: Layout;
  corners: boolean;
  clue: boolean;
  splitSize: number;
  notch: "positive" | "negative";
  newRegion: boolean;
  spacingMode: boolean;
  seam: Seam | null;
  direction: Diagonal["direction"];
  selectedRegion: number | null;
  cols: number;
  rows: number;
  tool: Tool;
  color: string;
  size: number;
  weight: number;
  selected: string | null;
  marks: Mark[];
}>();

const emit = defineEmits<{
  change: [drawing: Drawing];
  layout: [layout: Layout];
  region: [index: number | null];
  error: [message: string];
  select: [id: string | null];
  marks: [marks: Mark[]];
  zoom: [percent: number];
  target: [description: string];
  seam: [seam: Seam];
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
const moved = ref<{ id: string; x: number; y: number; free: boolean } | null>(null);
/** The open text field: a new label when `id` is null, otherwise the label being retyped. */
type Editor = Point & Pick<Label, "placement"> & { id: string | null; value: string };
const editor = ref<Editor | null>(null);
const axes = computed(() => spacing(props.layout));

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

/** Include the outline in Fit without enlarging the hit target. */
function outlinedBounds(box: Rect, size: number): Rect {
  if (!crossesGridLine(box, props.cols, props.rows, props.layout, props.drawing.borders)) return box;
  const pad = size * HALO;
  return { x: box.x - pad, y: box.y - pad, width: box.width + 2 * pad, height: box.height + 2 * pad };
}

function movedLabel(label: Label, to: Point & { free: boolean }): Label {
  return { ...label, x: to.x, y: to.y, placement: to.free ? undefined : label.placement };
}

/** Every label where it is shown, a dragged one at its preview, with the room its text takes in cells. */
const placed = computed(() =>
  props.drawing.labels.map((source) => {
    const label = moved.value?.id === source.id ? movedLabel(source, moved.value) : source;
    const raw = labelBox(label, widthEm(label.text));
    const centre = labelCenter(label, raw.width, raw.height, axes.value, props.layout.gap);
    const box = { ...raw, x: centre.x - raw.width / 2, y: centre.y - raw.height / 2 };
    const bounds = outlinedBounds(raw, label.size);
    return { label, centre, box, raw, bounds: { ...bounds, x: bounds.x + centre.x - label.x, y: bounds.y + centre.y - label.y } };
  }),
);

// ---- View --------------------------------------------------------------------------------------------------

const room = ref<Size>({ width: 0, height: 0 });
const view = ref<View>({ scale: 1, x: 0, y: 0 });
// Resizing follows the last frame command until a manual pan or zoom.
let frame: "home" | "all" | null = "all";
const ready = computed(() => room.value.width > 0 && room.value.height > 0);
const coreView = computed(() =>
  fitView(paperRect(axes.value.x.end(props.cols - 1), axes.value.y.end(props.rows - 1)), room.value),
);
const gridScale = computed(() => coreView.value.scale);
const allView = computed(() => {
  const extent = sheetBounds(props.cols, props.rows, props.layout, props.drawing, axes.value);
  const boxes = [extent, ...placed.value.map((item) => item.bounds)];
  return fitView(paperRect(props.cols, props.rows, boxes), room.value);
});
const percent = computed(() => zoomPercent(view.value.scale, gridScale.value));
const scale = computed(() => view.value.scale);
/** The grid corner on whole pixels, so grid lines stay crisp wherever the view is panned. */
const origin = computed<Point>(() => ({ x: Math.round(view.value.x), y: Math.round(view.value.y) }));

/** A cell-unit length as whole pixels from the grid corner: where lines and fill edges are drawn. */
const px = (cells: number): number => Math.round(cells * scale.value);

function fit(): void {
  if (!ready.value) return;
  view.value = allView.value;
  frame = "all";
}

function home(): void {
  if (!ready.value) return;
  view.value = coreView.value;
  frame = "home";
}

function setView(next: View): void {
  view.value = next;
  frame = null;
}

function zoomAt(anchor: Point, factor: number): void {
  if (!ready.value || !Number.isFinite(factor) || factor <= 0) return;
  const limits = zoomLimits(gridScale.value);
  limits.min = Math.min(limits.min, allView.value.scale);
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
  if (frame === "home") return home();
  if (frame === "all" || previous.width <= 0 || previous.height <= 0) return fit();
  setView({
    scale: view.value.scale,
    x: view.value.x + (next.width - previous.width) / 2,
    y: view.value.y + (next.height - previous.height) / 2,
  });
}

/** The drawing position under a pointer event, measured with the same whole-pixel origin the drawing uses. */
function sheetPoint(event: { clientX: number; clientY: number }): Point {
  const { x, y } = drawingPixel(event);
  return { x: x / scale.value, y: y / scale.value };
}

function drawingPixel(event: { clientX: number; clientY: number }): Point {
  const box = surface.value?.getBoundingClientRect();
  return {
    x: event.clientX - (box?.left ?? 0) - origin.value.x,
    y: event.clientY - (box?.top ?? 0) - origin.value.y,
  };
}

function cellAt(event: { clientX: number; clientY: number }): Point {
  const { x, y } = sheetPoint(event);
  return { x: axes.value.x.inverse(x), y: axes.value.y.inverse(y) };
}

/** Inverse projection collapses all of an inserted space to its boundary. It has no face to edit. */
function inExtraSpace(point: Point): boolean {
  return axes.value.x.gap(point.x) > 0 || axes.value.y.gap(point.y) > 0;
}

// ---- Drawing layers ----------------------------------------------------------------------------------------

const strokePaint = shallowRef<StrokePaint | null>(null);
const linePreview = shallowRef<Drawing | null>(null);
const preview = shallowRef<BrushPreview | null>(null);
const layout = computed(() => preview.value?.layout ?? props.layout);
const artwork = computed(() => {
  if (linePreview.value) return linePreview.value;
  if (strokePaint.value) return { ...props.drawing, ...strokePaint.value };
  if (!preview.value) return props.drawing;
  if (layout.value === props.layout) return preview.value.drawing;
  return trimDrawing(props.drawing, props.cols, props.rows, layout.value, props.layout);
});

// Grid editing is the only time the empty sheet shows the alignment lattice.
const guides = computed(() => {
  const step = scale.value;
  if (props.tool !== "grid" || step < 8) return "";
  const { x, y } = origin.value;
  const { width, height } = room.value;
  const omitted = new Set(Object.keys(artwork.value.borders).filter((key) => artwork.value.borders[key]?.notch));
  return guidePath(layout.value, step, { x: -x, y: -y, width, height }, omitted);
});

const seamGuide = computed(() => {
  const seam = props.seam;
  if (props.tool !== "grid" || !props.spacingMode || !seam) return "";
  const pos = px(axes.value[seam.axis].at(seam.index));
  return seam.axis === "x" ? `M${pos} ${-origin.value.y}v${room.value.height}` : `M${-origin.value.x} ${pos}h${room.value.width}`;
});

/** A cell-unit box as pixels from the grid corner, grown by a few pixels of padding. */
function pixelBox(box: { x: number; y: number; width: number; height: number }, pad: number) {
  return {
    x: box.x * scale.value - pad,
    y: box.y * scale.value - pad,
    width: box.width * scale.value + 2 * pad,
    height: box.height * scale.value + 2 * pad,
  };
}

function background(point: Point): string {
  const { gap, columnGaps, rowGaps } = layout.value;
  if (columnGaps?.[point.x] || rowGaps?.[point.y]) return PAPER;
  if (gap && Math.min(Math.abs(point.x - Math.round(point.x)), Math.abs(point.y - Math.round(point.y))) < gap / 2) {
    return PAPER;
  }
  return artwork.value.fills[`${Math.floor(point.x)},${Math.floor(point.y)}`] ?? PAPER;
}

const markSelection = useMarkSelection(
  props,
  () => scale.value,
  () => placed.value.map(({ label, box }) => ({ id: label.id, box: pixelBox(box, 3) })),
  (marks) => emit("marks", marks),
);
const { marquee, selectedIds, outlines } = markSelection;

const labels = computed(() =>
  placed.value.map(({ label, centre, box, raw }) => {
    const backing = label.placement === "clue" ? background(label) : null;
    const knockout = backing ?? knockoutColor(
      raw, label, artwork.value.fills, props.cols, props.rows, PAPER, layout.value, artwork.value.borders,
    );
    const ink = label.color === "auto" ? autoInk(knockout ?? background(label)) : label.color;
    return {
      label, ink, backing, knockout,
      x: centre.x * scale.value,
      y: centre.y * scale.value,
      fontSize: label.size * scale.value,
      box: pixelBox(box, 3),
      patch: pixelBox(box, scale.value * 0.025),
      halo: backing ? 0 : label.size * scale.value * HALO,
      selected: selectedIds.value.has(markId({ kind: "label", key: label.id })),
    };
  }),
);

const summary = computed(() => {
  const count = (items: number, word: string): string => `${items} ${word}${items === 1 ? "" : "s"}`;
  return [
    `${props.cols} by ${props.rows} grid`,
    count(Object.keys(artwork.value.fills).length, "fill"),
    count(Object.keys(artwork.value.borders).length, "border"),
    count(artwork.value.regions.length, "region"),
    count(Object.keys(artwork.value.diagonals).length, "diagonal"),
    count(artwork.value.lines?.length ?? 0, "line"),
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

// A pale clue over a dark cell should still be legible while the input covers its background.
function editorBackground(color: string): string {
  const channel = (offset: number) => Number.parseInt(color.slice(offset, offset + 2), 16);
  return 0.299 * channel(1) + 0.587 * channel(3) + 0.114 * channel(5) > 140 ? "#17191e" : PAPER;
}

const editing = computed(() => {
  const open = editor.value;
  if (!open) return null;
  const label = open.id === null ? null : props.drawing.labels.find((item) => item.id === open.id);
  const size = label?.size ?? (open.placement === "split" ? props.splitSize : props.size);
  const ink = label?.color ?? props.color;
  const box = labelBox({ ...open, size }, widthEm(open.value));
  const halo = open.placement === "clue" ? null : knockoutColor(
    box, open, artwork.value.fills, props.cols, props.rows, PAPER, layout.value, artwork.value.borders,
  );
  const color = ink === "auto" ? autoInk(halo ?? background(open)) : ink;
  const centre = labelCenter(open, box.width, box.height, axes.value, props.layout.gap);
  return {
    style: {
      left: `${origin.value.x + centre.x * scale.value}px`,
      top: `${origin.value.y + centre.y * scale.value}px`,
      // Readable while typing even when the view is zoomed far out.
      fontSize: `${Math.max(size * scale.value, 11)}px`,
      color,
      backgroundColor: editorBackground(color),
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
  if (id === chosen && (id !== null || !props.marks.length)) return;
  chosen = id;
  emit("select", id);
}

function openEditor(next: Editor): void {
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
  if (label) openEditor({ id, x: label.x, y: label.y, placement: label.placement, value: label.text });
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
    const size = open.placement === "split" ? props.splitSize : props.size;
    const label: Label = { id, x: open.x, y: open.y, text, color: props.color, size, placement: open.placement };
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
  | { kind: "fill"; cell: Point; key: string }
  | { kind: "notch"; key: string }
  | { kind: "point"; placement?: Label["placement"]; x: number; y: number; free: boolean; label: string | null }
  | { kind: "label"; label: string };

/** Where the pointer last was over the canvas, kept so a key press can refresh the hover without a move. */
let pointer: { clientX: number; clientY: number; alt: boolean; label: string | null } | null = null;
const hover = shallowRef<Hover | null>(null);
const spaceHeld = ref(false);

function nearVertex({ x, y }: Point): boolean {
  return Math.max(Math.abs(x - Math.round(x)), Math.abs(y - Math.round(y))) <= CORNER_REACH;
}

/** A click squarely on a grid intersection has no unique cell to split. */
function canStampSplit({ x, y }: Point): boolean {
  return !inExtraSpace({ x, y }) && Math.max(Math.abs(x - Math.round(x)), Math.abs(y - Math.round(y))) * scale.value > 2;
}

/** A click in the middle of a cell should never choose one of four distant edges. */
function notchAt(cell: Point): string | null {
  const distance = Math.min(Math.abs(cell.x - Math.round(cell.x)), Math.abs(cell.y - Math.round(cell.y)));
  if (distance > CORNER_REACH) return null;
  const key = notchKey(cell);
  return parseSheetEdge(key, props.cols, props.rows, props.layout) ? key : null;
}

// Keep a newly committed mark at full strength until the pointer leaves its edge.
let justStamped: string | null = null;
const notchStyle = computed(() => ({ color: props.color, width: props.weight, notch: props.notch }));
const notchPreview = computed(() => {
  if (hover.value?.kind !== "notch") return null;
  const key = hover.value.key;
  const held = props.drawing.borders[key];
  const erase = matchesNotch(held, notchStyle.value);
  return { key, style: notchStyle.value, erase };
});

function labelUnder(target: EventTarget | null): string | null {
  return target instanceof Element ? (target.closest("[data-label-id]")?.getAttribute("data-label-id") ?? null) : null;
}

/** Ordinary snapping reaches edges and intersections. Corners are positions inside a cell. */
function textTarget(cell: Point, free: boolean, under: string | null): Extract<Hover, { kind: "point" }> {
  if (free) return { kind: "point", ...freePoint(cell), free, label: under };
  const point = textPoint(cell, props.drawing, props.corners, props.clue);
  const match = labelsAt(props.drawing.labels, point)[0];
  const hit = under && props.drawing.labels.find((label) => label.id === under && label.placement);
  return { kind: "point", ...point, free, label: match?.id ?? (hit ? hit.id : null) };
}

function refreshHover(): void {
  const at = pointer;
  const kind = gesture?.kind;
  if (kind === "move") {
    const place = moved.value;
    hover.value = place ? { kind: "point", x: place.x, y: place.y, free: at?.alt ?? false, label: null } : null;
    return;
  }
  if (!at || !ready.value || kind || spaceHeld.value ||
      props.tool === "hand" || props.tool === "border" || props.tool === "line" || props.spacingMode && props.tool === "grid") {
    if (!at || props.tool !== "notch") justStamped = null;
    hover.value = null;
    return;
  }
  const cell = cellAt(at);
  if (props.tool === "notch") {
    const key = notchAt(cell);
    if (key !== justStamped) justStamped = null;
    if (key === null || key === justStamped) hover.value = null;
    else if (hover.value?.kind !== "notch" || hover.value.key !== key) hover.value = { kind: "notch", key };
  } else if (props.tool === "fill" || props.tool === "grid" || props.tool === "region" || props.tool === "diagonal") {
    const target = inExtraSpace(cell) ? null : props.tool === "grid"
      ? { x: Math.floor(cell.x), y: Math.floor(cell.y) }
      : fillTarget(cell, props.cols, props.rows, props.layout, true);
    hover.value = target ? { kind: "fill", cell: target, key: `${target.x},${target.y}` } : null;
  } else if (props.tool === "text") {
    hover.value = textTarget(cell, at.alt, at.label);
  } else {
    hover.value = at.label === null ? null : { kind: "label", label: at.label };
  }
}

const description = computed(() => {
  const at = hover.value;
  if (!at) return "";
  if (at.kind === "notch") return notchPreview.value?.erase ? "Remove notch" : "Place notch";
  if (at.kind === "fill") return describeKey(at.key, props.cols, props.rows) || `Cell at ${at.key}`;
  const label = at.label === null ? undefined : props.drawing.labels.find((item) => item.id === at.label);
  if (label) return `Label “${label.text}”`;
  return at.kind === "point" ? describePoint(at, props.cols, props.rows, at.free) : "";
});
watch(description, (text) => emit("target", text));

const hoverShape = computed(() => {
  const at = hover.value;
  if (!at || editor.value || moved.value) return null;
  if (at.kind === "fill") {
    const cell = at.cell;
    const box = faceBox(cell, axes.value, scale.value, props.layout.gap);
    if (props.tool === "diagonal") {
      if (props.drawing.diagonals[at.key] || (pointer && !canStampSplit(cellAt(pointer)))) return null;
      const [a, b] = splitEnds(box, props.direction);
      return { kind: "split" as const, key: at.key, x1: a.x, y1: a.y, x2: b.x, y2: b.y };
    }
    return {
      kind: "fill" as const, key: at.key, x: box.left + 1, y: box.top + 1,
      width: box.right - box.left - 1, height: box.bottom - box.top - 1,
    };
  }
  // The text cursor already marks the exact pointer position during free placement.
  if (at.kind !== "point" || at.label !== null || at.free) return null;
  const half = Math.min(7, scale.value * 0.15);
  return { kind: "point" as const, key: `${at.x},${at.y}`, x: axes.value.x.at(at.x) * scale.value, y: axes.value.y.at(at.y) * scale.value, half };
});

const selection = computed(() => !marquee.value && props.selected !== null
  ? labels.value.find((item) => item.selected && item.label.id !== editor.value?.id)
  : null);

// ---- Gestures ----------------------------------------------------------------------------------------------

type Gesture =
  | { kind: "line"; pointer: number; from: Point; press: Point; dragged: boolean }
  | { kind: "pan"; pointer: number; from: Point; view: View }
  | { kind: "stroke"; pointer: number; stroke: ReturnType<typeof createStroke>; paint: StrokePaint;
      from: Point; dragged: boolean; notch: string | null; split: boolean }
  | { kind: "brush"; pointer: number; stroke: ReturnType<typeof createBrush> }
  | { kind: "place"; pointer: number; from: Point; under: string | null; dragged: boolean }
  | { kind: "select"; pointer: number; from: Point; add: boolean }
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
  markSelection.cancel();
  strokePaint.value = null;
  linePreview.value = null;
  preview.value = null;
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

function lineDrawing(from: Point, event: PointerEvent): Drawing {
  const to = linePoint(cellAt(event), event.altKey);
  const old = props.drawing.lines ?? [];
  if (from.x === to.x && from.y === to.y) return props.drawing;
  const lines = drawLine(old, {
    x1: from.x, y1: from.y, x2: to.x, y2: to.y, width: props.weight, color: props.color,
  });
  return { ...props.drawing, lines };
}

/** A Split press inside a corner can still turn into a sweep along the row or column of the previewed cell. */
function splitGesture(paint: StrokePaint, start: Point, trace: ReturnType<typeof createStroke>) {
  let sweep: ReturnType<typeof createBrush> | null = null;
  return {
    get traced() {
      return !!sweep || trace.traced;
    },
    move(point: Point) {
      if (!sweep) {
        trace.move(point);
        const dx = Math.abs(point.x - start.x);
        const dy = Math.abs(point.y - start.y);
        if (trace.traced || Math.max(dx, dy) < 0.65 || Math.min(dx, dy) > 0.25) return;
        sweep = brushAt("diagonal", start, false);
      }
      if (!inExtraSpace(point)) sweep.move(point);
      paint.diagonals = sweep.preview().drawing.diagonals;
    },
  };
}

function beginStroke(event: PointerEvent, from: Point, cell: Point): void {
  const split = props.tool === "diagonal";
  const fill = props.tool === "fill";
  const paint: StrokePaint = {
    ...copyPaint(props.drawing),
    diagonals: split || props.tool === "border" ? { ...props.drawing.diagonals } : props.drawing.diagonals,
  };
  const style = props.tool === "notch" ? notchStyle.value : { color: props.color, width: props.weight };
  const notch = props.tool === "notch" ? notchAt(cell) : null;
  // From a vertex, follow the path like a border. From the middle of an edge, follow the notch previews instead.
  let stroke = props.tool === "notch" && !nearVertex(cell)
    ? sweepNotches(paint.borders, style, cell, (at) => nearVertex(at) ? null : notchAt(at))
    : createStroke(paint, props.cols, props.rows, fill ? "fill" : "border", style, props.layout, true, split);
  if (split && canStampSplit(cell)) stroke = splitGesture(paint, cell, stroke);
  stroke.move(cell);
  strokePaint.value = paint;
  begin({
    kind: "stroke", pointer: event.pointerId, stroke, paint, from, dragged: false, split,
    notch,
  });
}

function sampleStroke(active: Extract<Gesture, { kind: "stroke" | "brush" }>, event: PointerEvent): void {
  const cell = cellAt(event);
  if (active.kind === "stroke") {
    active.dragged ||= draggedFrom(active.from, event);
    if (props.tool !== "fill" || !inExtraSpace(cell)) {
      active.stroke.move(cell, props.tool === "border" && event.shiftKey);
    }
  } else if (!inExtraSpace(cell)) active.stroke.move(cell);
}

function brushAt(tool: BrushOptions["tool"], cell: Point, shift: boolean) {
  const stroke = createBrush({
    tool, cols: props.cols, rows: props.rows, layout: props.layout, drawing: props.drawing,
    color: props.color, width: props.weight, direction: props.direction,
    shift, selectedRegion: props.selectedRegion, sheet: true, newRegion: props.newRegion,
  });
  stroke.move(cell);
  return stroke;
}

function onPointerDown(event: PointerEvent): void {
  if (gesture || !ready.value) return;
  chosen = props.selected;
  const pan = event.button === 1 || (event.button === 0 && (props.tool === "hand" || spaceHeld.value));
  if (!pan && event.button !== 0) return;
  // Finishing a label takes the entire click, including when another label is underneath.
  if (editor.value) {
    commitEditor();
    root.value?.focus({ preventScroll: true });
    if (!pan) return;
  }
  root.value?.focus({ preventScroll: true });
  try {
    surface.value?.setPointerCapture(event.pointerId);
  } catch {
    // A pointer that has already gone cannot be captured; the gesture still works while it stays over the canvas.
  }
  track(event);
  const from = { x: event.clientX, y: event.clientY };
  const under = pointer?.label ?? null;
  // After cycling through stacked labels, let the selected one move even if another sits above it.
  const selected = props.tool === "select" ? selection.value : null;
  const label = selected && holds(selected.box, drawingPixel(event))
    ? selected.label
    : under === null ? undefined : props.drawing.labels.find((item) => item.id === under);
  const cell = cellAt(event);

  if (pan) {
    begin({ kind: "pan", pointer: event.pointerId, from, view: view.value });
  } else if (props.tool === "grid" && props.spacingMode) {
    const seam = nearestSeam(cellAt(event));
    if (Math.abs(seam.index) <= MAX_LABEL_OFFSET) emit("seam", seam);
    else emit("error", "Spacing is outside the editable area. Use Home to return to the grid.");
    begin({ kind: "idle", pointer: event.pointerId });
  } else if (props.tool === "line") {
    begin({ kind: "line", pointer: event.pointerId, from: linePoint(cellAt(event), event.altKey), press: from, dragged: false });
  } else if (props.tool === "border" || props.tool === "notch" || (props.tool === "diagonal" && nearVertex(cell))) {
    beginStroke(event, from, cell);
  } else if (["fill", "grid", "region", "diagonal"].includes(props.tool) && inExtraSpace(cell)) {
    begin({ kind: "idle", pointer: event.pointerId });
  } else if (props.tool === "fill") {
    beginStroke(event, from, cell);
  } else if (props.tool === "grid" || props.tool === "region" || props.tool === "diagonal") {
    const stroke = brushAt(props.tool, cell, event.shiftKey);
    preview.value = stroke.preview();
    begin({ kind: "brush", pointer: event.pointerId, stroke });
  } else if (props.tool === "text") {
    begin({ kind: "place", pointer: event.pointerId, from, under, dragged: false });
  } else if (label && !event.shiftKey) {
    begin({ kind: "move", pointer: event.pointerId, from, label, dragged: false });
  } else {
    begin({ kind: "select", pointer: event.pointerId, from, add: event.shiftKey });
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
  } else if (active?.kind === "line") {
    active.dragged ||= draggedFrom(active.press, event);
    if (active.dragged) linePreview.value = lineDrawing(active.from, event);
  } else if (active?.kind === "stroke" || active?.kind === "brush") {
    // Browsers merge fast movements into one event; the positions in between keep the stroke on its path.
    const merged = typeof event.getCoalescedEvents === "function" ? event.getCoalescedEvents() : [];
    for (const each of merged.length > 0 ? merged : [event]) sampleStroke(active, each);
    // The stroke mutates its maps in place. Invalidate the computed paint without copying those maps.
    if (active.kind === "stroke") strokePaint.value = { ...active.paint };
    else preview.value = active.stroke.preview();
  } else if (active?.kind === "select") {
    if (marquee.value || draggedFrom(active.from, event)) updateMarquee(active, event);
  } else if (active?.kind === "place") {
    active.dragged ||= draggedFrom(active.from, event);
  } else if (active?.kind === "move") {
    active.dragged ||= draggedFrom(active.from, event);
    if (active.dragged) {
      choose(active.label.id);
      const base = project(active.label, axes.value);
      const raw = {
        x: axes.value.x.inverse(base.x + (event.clientX - active.from.x) / scale.value),
        y: axes.value.y.inverse(base.y + (event.clientY - active.from.y) / scale.value),
      };
      let place: Point;
      if (event.altKey) place = freePoint(raw);
      else if (active.label.placement === "clue") place = cluePoint(raw);
      else if (active.label.placement === "split" && props.drawing.diagonals[`${Math.floor(raw.x)},${Math.floor(raw.y)}`]) {
        place = textPoint(raw, props.drawing, false, false);
      } else place = isCornerPoint(active.label) ? cornerPoint(raw) : snapPoint(raw);
      moved.value = { id: active.label.id, ...place, free: event.altKey };
    }
  }
  refreshHover();
}

function updateMarquee(active: Extract<Gesture, { kind: "select" }>, event: PointerEvent): void {
  const from = drawingPixel({ clientX: active.from.x, clientY: active.from.y });
  markSelection.boxTo(from, drawingPixel(event), active.add);
}

function onPointerUp(event: PointerEvent): void {
  const active = gesture;
  if (!active || active.pointer !== event.pointerId) return;
  const drawing = props.drawing;
  const place = moved.value;
  if (active.kind === "stroke" && props.tool === "notch") justStamped = notchAt(cellAt(event));
  if (active.kind === "select") {
    if (marquee.value || draggedFrom(active.from, event)) {
      updateMarquee(active, event);
      markSelection.finish();
    } else markSelection.click(drawingPixel(event), active.add);
  }
  endGesture();
  if (active.kind === "line") {
    if (!active.dragged && !draggedFrom(active.press, event)) {
      const lines = drawing.lines ?? [];
      const index = lineAt(sheetPoint(event), lines, axes.value, scale.value);
      if (index >= 0) emit("change", { ...drawing, lines: lines.toSpliced(index, 1) });
      return;
    }
    const next = lineDrawing(active.from, event);
    if (next !== drawing) emit("change", next);
  } else if (active.kind === "stroke") {
    // A quick release can land beyond the last pointermove.
    sampleStroke(active, event);
    active.stroke.finish?.();
    if (active.notch && !active.stroke.traced && (!active.dragged || active.notch === justStamped)) {
      active.paint.borders = stampNotch(drawing.borders, active.notch, notchStyle.value);
    }
    if (active.split && !active.stroke.traced) {
      const start = cellAt({ clientX: active.from.x, clientY: active.from.y });
      const end = cellAt(event);
      const sameCell = Math.floor(start.x) === Math.floor(end.x) && Math.floor(start.y) === Math.floor(end.y);
      if (canStampSplit(start) && (!active.dragged || sameCell)) {
        active.paint.diagonals = brushAt("diagonal", start, false).preview().drawing.diagonals;
      }
    }
    if (!sameStroke(active.paint, drawing)) emit("change", { ...drawing, ...active.paint });
  } else if (active.kind === "brush") {
    sampleStroke(active, event);
    const result = active.stroke.preview();
    if (result.error) return emit("error", result.error);
    if (result.layout !== props.layout) emit("layout", result.layout);
    if (result.drawing !== drawing) emit("change", result.drawing);
    if (props.tool === "region") emit("region", result.selectedRegion);
  } else if (active.kind === "move") {
    if (!active.dragged) markSelection.click(drawingPixel(event), false);
    if (place && (place.x !== active.label.x || place.y !== active.label.y)) {
      const next = drawing.labels.map((item) => (item.id === place.id ? movedLabel(item, place) : item));
      emit("change", { ...drawing, labels: next });
    }
  } else if (active.kind === "place" && !active.dragged) {
    clickText(event, active.under);
  }
}

/**
 * A click with the Text tool: retype the label at the target, or start a new one there. A snapped click addresses
 * the lattice point, so a label on a neighbouring point never blocks a new one beside it. A label that sits off the
 * lattice has no point of its own and is found by what lies under the pointer, as every label is on a free click.
 */
function clickText(event: PointerEvent, under: string | null): void {
  const point = cellAt(event);
  if (Math.max(Math.abs(point.x), Math.abs(point.y)) > MAX_LABEL_OFFSET) {
    emit("error", `Text is limited to ±${MAX_LABEL_OFFSET} cells. Use Home to return to the grid.`);
    return;
  }
  const target = textTarget(point, event.altKey, under);
  const existing = target.label ?? (under !== null && offLattice(under) ? under : null);
  if (existing !== null) editLabel(existing);
  else openEditor({ id: null, x: target.x, y: target.y, placement: target.placement, value: "" });
}

function offLattice(id: string): boolean {
  const label = props.drawing.labels.find((item) => item.id === id);
  if (!label || isCornerPoint(label)) return false;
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
  if (event.shiftKey) return;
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
  if (event.target instanceof Element && event.target.closest("dialog")) return;
  if (event.key === "Escape") {
    if (gesture && gesture.kind !== "idle") {
      endGesture();
      event.preventDefault();
    } else if (!isTextEntry(event.target) && !event.defaultPrevented) {
      chosen = props.selected;
      choose(null);
      if (props.tool === "region") emit("region", null);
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
  () => [props.tool, props.cols, props.rows, props.layout, props.corners, props.clue, props.spacingMode, props.drawing.labels, scale.value, origin.value] as const,
  () => refreshHover(),
);

const cursor = computed(() => {
  if (marquee.value) return "crosshair";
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

const selecting = computed(() => gestureKind.value === "select" || gestureKind.value === "move");
defineExpose({ fit, home, zoomBy, cancel, pendingText, selecting });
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
        <path v-if="guides" class="guides" :d="guides" />
        <GridArtwork
          :cols="cols" :rows="rows" :layout="layout" :drawing="artwork" :scale="scale"
          :notch-preview="notchPreview"
          :selected-region="preview ? preview.selectedRegion : selectedRegion"
        />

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
            :data-placement="item.label.placement"
            :data-knockout="item.knockout ?? undefined"
          >
            <rect v-if="item.backing" class="backing" v-bind="item.patch" :fill="item.backing" />
            <rect class="hit" v-bind="item.box" />
            <text
              class="label"
              :x="item.x"
              :y="item.y"
              :font-size="item.fontSize"
              :fill="item.ink"
              :stroke="item.knockout ?? 'none'"
              :stroke-width="item.halo"
            >{{ item.label.text }}</text>
          </g>
        </g>

        <g class="overlay">
          <path v-if="seamGuide" :d="seamGuide" stroke="#2466ac" stroke-width="2" stroke-dasharray="6 4" />
          <template v-if="selection">
            <rect class="selection-back" v-bind="selection.box" rx="3" />
            <rect class="selection" data-testid="selection" :data-label-id="selection.label.id" v-bind="selection.box" rx="3" />
          </template>
          <template v-else-if="tool === 'select' && !editor">
            <g v-for="item in outlines" :key="markId(item)" :data-selected-kind="item.kind" :data-key="item.key">
              <path class="selection-back" :d="item.path" />
              <path class="selection selected-mark" :d="item.path" />
            </g>
          </template>
          <rect v-if="marquee" class="marquee" data-testid="marquee" v-bind="marquee" />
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
              v-else-if="hoverShape.kind === 'split'"
              data-hover="split"
              :data-key="hoverShape.key"
              :x1="hoverShape.x1" :y1="hoverShape.y1" :x2="hoverShape.x2" :y2="hoverShape.y2"
              :stroke="color" :stroke-width="Math.max(1, weight * scale)" opacity="0.35"
            />
            <line
              v-else
              class="hover-caret"
              data-hover="point"
              :data-key="hoverShape.key"
              :x1="hoverShape.x"
              :x2="hoverShape.x"
              :y1="hoverShape.y - hoverShape.half"
              :y2="hoverShape.y + hoverShape.half"
            />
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
  background: #fffefa;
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
  background: #fffefa;
}

.guides {
  fill: none;
  stroke: rgb(35 43 56 / 0.1);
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

.selected-mark {
  stroke: #125797;
}

.marquee {
  fill: rgb(51 128 217 / 0.1);
  stroke: #2466ac;
  stroke-width: 1;
}

.hover-cell {
  fill: rgb(35 43 56 / 0.06);
}

.hover-caret {
  stroke: rgb(35 43 56 / 0.48);
  stroke-width: 1;
}

.editor {
  position: absolute;
  display: inline-grid;
  transform: translate(-50%, -50%);
  padding: 0.12em 0.35em;
  border-radius: 3px;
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
  caret-color: currentColor;
  user-select: text;
  -webkit-user-select: text;
}
</style>
