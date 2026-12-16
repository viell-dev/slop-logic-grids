<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, reactive, ref, shallowRef, useTemplateRef, watch } from "vue";
import ColourPicker from "./ColourPicker.vue";
import DrawingCanvas from "./DrawingCanvas.vue";
import Icon, { type IconName } from "./Icon.vue";
import { trimDrawing } from "./brush";
import { isCornerPoint } from "./canvasLabels";
import {
  AUTO_COLOR as AUTO_INK,
  DEFAULT_TITLE,
  emptyDrawing,
  MAX_DIMENSION,
  MAX_GAP,
  MIN_DIMENSION,
  newDesign,
  parseDesign,
  serializeDesign,
  type Design,
  type Diagonal,
  type Drawing,
  type Label,
  type Layout,
  type Region,
  type Tool,
} from "./document";
import { removeMarks, type Mark } from "./selection";
import { MAX_EXTRA_GAP } from "./spacing";
import type { Seam } from "./sheet";

type Side = "start" | "end";
interface Snapshot {
  doc: Design;
  side: Side;
}
interface CanvasApi {
  readonly pendingText: boolean;
  readonly selecting: boolean;
  fit(): void;
  home(): void;
  zoomBy(factor: number): void;
  cancel(): void;
}
/** The parts of the File System Access API this shell uses; absent in some browsers. */
interface WritableFile {
  write(data: string): Promise<void>;
  close(): Promise<void>;
  abort?(): Promise<void>;
}
interface FileHandle {
  name: string;
  getFile(): Promise<File>;
  createWritable(): Promise<WritableFile>;
}
interface PickerWindow {
  showOpenFilePicker?: (options: object) => Promise<FileHandle[]>;
  showSaveFilePicker?: (options: object) => Promise<FileHandle>;
}

const HISTORY_LIMIT = 200;
const FILE_TYPES = [{ description: "Logic Grids design", accept: { "application/json": [".json"] } }];

// ---- Document and history -------------------------------------------------

const doc = shallowRef<Design>(newDesign(9, 9));
const side = ref<Side>("start");
const undoStack = shallowRef<Snapshot[]>([]);
const redoStack = shallowRef<Snapshot[]>([]);
/** The document as last opened, created or saved; anything else is unsaved. */
const cleanDoc = shallowRef<Design>(doc.value);
const fileName = ref<string | null>(null);
let fileHandle: FileHandle | null = null;
/** Consecutive commits with the same key (typing, slider drags) share one undo step. */
let coalesceKey: string | null = null;

const dirty = computed(() => doc.value !== cleanDoc.value);
const drawing = computed<Drawing | null>(() => (side.value === "end" ? doc.value.end : doc.value.start));

function commit(next: Design, key: string | null = null): void {
  if (next === doc.value) return;
  if (key === null || key !== coalesceKey) {
    undoStack.value = [...undoStack.value, { doc: doc.value, side: side.value }].slice(-HISTORY_LIMIT);
  }
  coalesceKey = key;
  redoStack.value = [];
  doc.value = next;
}

function endCoalescing(): void {
  coalesceKey = null;
}

function travel(from: typeof undoStack, to: typeof redoStack): void {
  const snapshot = from.value.at(-1);
  if (!snapshot) return;
  canvas.value?.cancel();
  endCoalescing();
  from.value = from.value.slice(0, -1);
  to.value = [...to.value, { doc: doc.value, side: side.value }];
  // A label keeps its selection while its drawing stays in view. Other marks can be addressed by position, which
  // the restored drawing may have given to something else.
  if (selected.value === null || snapshot.side !== side.value) marks.value = [];
  doc.value = snapshot.doc;
  side.value = snapshot.side;
  selectedRegion.value = null;
}
const undo = () => travel(undoStack, redoStack);
const redo = () => travel(redoStack, undoStack);

function replaceDocument(next: Design, name: string | null, handle: FileHandle | null): void {
  canvas.value?.cancel();
  endCoalescing();
  doc.value = next;
  side.value = "start";
  undoStack.value = [];
  redoStack.value = [];
  cleanDoc.value = next;
  fileName.value = name;
  fileHandle = handle;
  clearSelection();
  seam.value = null;
  requestAnimationFrame(() => canvas.value?.fit());
}

function confirmDiscard(action: string): boolean {
  return !unsaved.value || window.confirm(`Discard unsaved changes to “${doc.value.title}” and ${action}?`);
}

function setDrawing(next: Drawing, key: string | null = null): void {
  commit(side.value === "end" ? { ...doc.value, end: next } : { ...doc.value, start: next }, key);
}

// ---- Tools ----------------------------------------------------------------

const tools: { id: Tool; label: string; key: string; icon: IconName }[] = [
  { id: "select", label: "Select", key: "V", icon: "select" },
  { id: "text", label: "Text", key: "T", icon: "text" },
  { id: "fill", label: "Fill", key: "F", icon: "fill" },
  { id: "border", label: "Border", key: "B", icon: "border" },
  { id: "region", label: "Region", key: "R", icon: "region" },
  { id: "grid", label: "Grid", key: "G", icon: "grid" },
  { id: "hand", label: "Hand", key: "H", icon: "hand" },
];
/** Everything drawn on or between grid lines shares the Border tool. */
const borderModes: { id: Tool; label: string; title: string }[] = [
  { id: "border", label: "Edges", title: "Trace cell edges, or hold Shift to include diagonals (B)" },
  { id: "diagonal", label: "Split", title: "Split cells from corner to corner (D)" },
  { id: "notch", label: "Notch", title: "Point chevrons across cell edges" },
  { id: "line", label: "Line", title: "Join cell centres with a thick line" },
];
const hints: Record<Tool, string> = {
  select: "Click a mark or drag a box around several · Shift+click adds or removes · drag a label to move it · double-click it to edit",
  text: "Click anywhere to type or on a label to edit · Alt places freely · Enter or a click away finishes · Esc cancels",
  fill: "Click or drag to paint · start on the selected colour to erase · Esc cancels",
  border: "Trace grid lines to draw · hold Shift to include diagonals · start on the selected colour to erase · retrace to remove · Esc cancels",
  region: "Drag to outline cells · drag from a region to extend it · click to select · Shift adds to it or removes cells",
  diagonal: "Drag from a grid intersection for either slope · click or sweep inside cells for the chosen one · start on a matching split to erase · Esc cancels",
  notch: "Click an edge or drag along several · start on the same direction and colour to erase · retrace to remove · Esc cancels",
  line: "Drag between cell centres to draw · Alt frees the ends · click a line to remove it · Esc cancels",
  grid: "Drag from blank space to add cells · start on a cell to cut · Shift+drag for a rectangle · Esc cancels",
  hand: "Drag to pan · hold Space to pan from any tool · wheel zooms",
};

const DARK_INK = "#232B38";

const tool = ref<Tool>("text");
const drawsBorders = computed(() => borderModes.some(({ id }) => id === tool.value));
/** The rail button that is lit: Border stands for all of its modes. */
const railTool = computed(() => (drawsBorders.value ? "border" : tool.value));
const palettes = {
  ink: ["#232B38", "#5B6472", "#C2412D", "#D9822B", "#2F8A4E", "#2D6CB9", "#7A4FB5", "#FFFFFF"],
  fill: ["#E4E7EC", "#F6D4CC", "#FBE3B9", "#FFF2A8", "#D3EBD6", "#CFE2F6", "#E3D7F2", "#232B38"],
  line: ["#B0B0B0", "#5B6472", "#232B38", "#C2412D", "#D9822B", "#2F8A4E", "#2D6CB9", "#7A4FB5"],
};
/** The tools that draw in a colour, each with its own. Text and regions can also leave the choice to the fill below. */
const colors = reactive({
  text: AUTO_INK,
  fill: "#CFE2F6",
  border: DARK_INK,
  region: AUTO_INK,
  diagonal: DARK_INK,
  notch: DARK_INK,
  line: "#B0B0B0",
});
const textModes = [
  { id: "standard", label: "Standard", title: "Snap to cell centres, edges and intersections" },
  { id: "corners", label: "Corners", title: "Snap to the four corners inside a cell" },
  { id: "clue", label: "Clue", title: "Place small text just inside a corner or side" },
] as const;
type TextMode = (typeof textModes)[number]["id"];
const textMode = ref<TextMode>("standard");
/** Standard text in a split cell sits in one half, so it keeps a size of its own. */
type Placement = TextMode | "split";
const sizes = reactive<Record<Placement, number>>({ standard: 0.55, corners: 0.25, clue: 0.25, split: 0.35 });
const widths = reactive({ border: 0.075, diagonal: 0.035, notch: 0.025, line: 0.22 });
const directions: { id: Diagonal["direction"]; label: string; icon: IconName }[] = [
  { id: "\\", label: "Falling", icon: "falling" },
  { id: "/", label: "Rising", icon: "rising" },
];
const direction = ref<Diagonal["direction"]>("\\");
type Notch = "positive" | "negative";
const notches: { id: Notch; label: string; glyphs: string }[] = [
  { id: "positive", label: "Right / down", glyphs: "→↓" },
  { id: "negative", label: "Left / up", glyphs: "←↑" },
];
const notch = ref<Notch>("positive");
/** Everything selected in the shown drawing. Text only ever selects one label. */
const marks = shallowRef<Mark[]>([]);
/** The label that is selected on its own, which is the one the inspector edits. */
const selected = computed<string | null>({
  get: () => {
    const [mark] = marks.value;
    return marks.value.length === 1 && mark?.kind === "label" ? mark.key : null;
  },
  set: (id) => (marks.value = id === null ? [] : [{ kind: "label", key: id }]),
});
/** Index of the selected region in the shown drawing. */
const selectedRegion = ref<number | null>(null);
/** Makes the next Region stroke start a separate region, even on a cell that is already in one. */
const newRegion = ref(false);
const zoom = ref(100);
const target = ref("");

const canvas = useTemplateRef<CanvasApi>("canvas");

const selectedLabel = computed<Label | null>(
  () => drawing.value?.labels.find((label) => label.id === selected.value) ?? null,
);
const editsLabel = computed(() => selectedLabel.value !== null && (tool.value === "select" || tool.value === "text"));
const editedRegion = computed<Region | null>(() =>
  tool.value === "region" && selectedRegion.value !== null
    ? (drawing.value?.regions[selectedRegion.value] ?? null)
    : null,
);
/** Whether the inspector describes a selection instead of editing a single label. */
const showsSelection = computed(() => tool.value === "select" && marks.value.length > 0 && !selectedLabel.value);
const markNames: { kind: Mark["kind"]; one: string; many: string }[] = [
  { kind: "label", one: "label", many: "labels" },
  { kind: "fill", one: "fill", many: "fills" },
  { kind: "border", one: "border", many: "borders" },
  { kind: "diagonal", one: "split", many: "splits" },
  { kind: "line", one: "line", many: "lines" },
  { kind: "region", one: "region", many: "regions" },
];
/** The kinds of mark in the selection, each with its count in words. */
const selectedKinds = computed(() =>
  markNames.flatMap(({ kind, one, many }) => {
    const count = marks.value.filter((mark) => mark.kind === kind).length;
    return count ? [{ kind, text: `${count} ${count === 1 ? one : many}` }] : [];
  }),
);
const selectionCount = computed(() => {
  const [only, ...others] = selectedKinds.value;
  return only && !others.length ? only.text : `${marks.value.length} marks`;
});
const colorTool = computed(() => (tool.value in colors ? (tool.value as keyof typeof colors) : "text"));
const hasSplits = computed(() => Object.keys(drawing.value?.diagonals ?? {}).length > 0);
const canvasWeight = computed(() => (tool.value in widths ? widths[tool.value as keyof typeof widths] : widths.border));
/** The colour the inspector shows: the selected item's, otherwise the tool's. */
const strokeColor = computed(() => {
  if (editsLabel.value && selectedLabel.value) return selectedLabel.value.color;
  return editedRegion.value?.color ?? colors[colorTool.value];
});
/** A new region takes the tool's colour even while another region is selected. */
const canvasColor = computed(() => (tool.value === "region" ? colors.region : strokeColor.value));
const shownSize = computed(() =>
  editsLabel.value && selectedLabel.value ? selectedLabel.value.size : sizes[textMode.value],
);
const swatches = computed(() => {
  if (tool.value === "fill") return palettes.fill;
  return tool.value === "line" ? palettes.line : palettes.ink;
});
const offersAutoInk = computed(() => editsLabel.value || tool.value === "text" || tool.value === "region");
const autoInk = computed(() => strokeColor.value === AUTO_INK);
const activeSwatch = computed(() => swatches.value.find((swatch) => swatch === strokeColor.value.toUpperCase()));

const hint = computed(() => {
  if (tool.value === "grid" && gridMode.value === "spacing") {
    return "Click the line between two columns or rows, then set its extra space in the inspector";
  }
  if (tool.value === "select" && selectedLabel.value) {
    return "Drag to move · Alt moves freely · double-click to edit · click again for a mark underneath · Shift+click adds or removes";
  }
  if (showsSelection.value) {
    return "Click again for the mark underneath · Shift+click adds or removes · Shift+drag adds more · Delete removes · Esc deselects";
  }
  if (tool.value === "region" && newRegion.value) return "Drag from any cell to start a separate region · Esc cancels";
  if (tool.value === "text" && textMode.value === "standard" && hasSplits.value) {
    return "Click either half of a split cell to type · click near a grid line for an edge label · Enter or a click away finishes";
  }
  if (tool.value === "text" && textMode.value === "clue") {
    return "Click near a corner or the middle of a side to add a clue · Alt places freely · Enter or a click away finishes · Esc cancels";
  }
  return hints[tool.value];
});

function clearSelection(): void {
  marks.value = [];
  selectedRegion.value = null;
  newRegion.value = false;
}

function setTool(next: Tool): void {
  if (next === tool.value) return;
  canvas.value?.cancel();
  tool.value = next;
  selectedRegion.value = null;
  newRegion.value = false;
  seam.value = null;
  // A single label stays selected between Select and Text, which can both edit it.
  if (selected.value === null || (next !== "select" && next !== "text")) marks.value = [];
}

function setColor(color: string): void {
  // Explicit choices carry over to the next mark. Merely inspecting a mark leaves the tool alone.
  if (tool.value !== "select") colors[colorTool.value] = color;
  if (editsLabel.value) return updateLabel({ color }, "color");
  if (editedRegion.value) return colorRegion(color);
}

function setTextMode(next: TextMode): void {
  if (next === textMode.value) return;
  textMode.value = next;
  selected.value = null;
}

/** Opens Text ready to place labels the given way. */
function startText(mode: TextMode): void {
  setTool("text");
  setTextMode(mode);
}

/** Which placement a label belongs to, so resizing it also sets the size of the next one placed that way. */
function placementOf(label: Label): Placement {
  if (label.placement) return label.placement;
  if (tool.value === "text") return textMode.value;
  return isCornerPoint(label) ? "corners" : "standard";
}

function setSize(value: number): void {
  sizes[selectedLabel.value ? placementOf(selectedLabel.value) : textMode.value] = value;
  if (editsLabel.value) updateLabel({ size: value }, "size");
}

function updateLabel(patch: Partial<Omit<Label, "id">>, prop: string): void {
  const current = drawing.value;
  const label = selectedLabel.value;
  if (!current || !label) return;
  const labels = current.labels.map((item) => (item.id === label.id ? { ...item, ...patch } : item));
  setDrawing({ ...current, labels }, `label:${label.id}:${prop}`);
}

function colorRegion(color: string): void {
  const current = drawing.value;
  const index = selectedRegion.value;
  if (!current || index === null) return;
  const regions = current.regions.map((region, i) => (i === index ? { ...region, color } : region));
  setDrawing({ ...current, regions }, `region:${index}:color`);
}

function toggleNewRegion(): void {
  const next = !newRegion.value;
  canvas.value?.cancel();
  newRegion.value = next;
  // The colour now belongs to the region about to be drawn, not the one that was selected.
  if (next) selectedRegion.value = null;
}

function onRegion(index: number | null): void {
  selectedRegion.value = index;
  newRegion.value = false;
}

function deleteRegion(): void {
  const current = drawing.value;
  if (!current || !editedRegion.value) return;
  const index = selectedRegion.value;
  canvas.value?.cancel();
  endCoalescing();
  setDrawing({ ...current, regions: current.regions.filter((_, i) => i !== index) });
  selectedRegion.value = null;
}

function deleteLabel(): void {
  const current = drawing.value;
  const label = selectedLabel.value;
  if (!current || !label) return;
  canvas.value?.cancel();
  endCoalescing();
  setDrawing({ ...current, labels: current.labels.filter((item) => item.id !== label.id) });
  selected.value = null;
}

function deselectKind(kind: Mark["kind"]): void {
  marks.value = marks.value.filter((mark) => mark.kind !== kind);
}

/** Removes everything selected as one undo step. */
function deleteSelection(): void {
  const current = drawing.value;
  if (!current || !showsSelection.value) return;
  const next = removeMarks(current, marks.value);
  canvas.value?.cancel();
  endCoalescing();
  if (next !== current) setDrawing(next);
  marks.value = [];
}

watch(selectedLabel, (label) => {
  if (!label && selected.value !== null) selected.value = null;
});

function onCanvasChange(next: Drawing): void {
  endCoalescing();
  setDrawing(next);
}

// ---- Grid, shared by Start and End -------------------------------------------

const activeCells = computed(() => {
  const { cols, rows, layout } = doc.value;
  return cols * rows + layout.added.length - layout.removed.length;
});
/** How the shape differs from the original rectangle, or null while it does not. */
const shapeChange = computed(() => {
  const { added, removed } = doc.value.layout;
  const parts = [added.length && `${added.length} added`, removed.length && `${removed.length} cut`].filter(Boolean);
  return parts.length ? `Original rectangle with ${parts.join(", ")}.` : null;
});

function setGap(gap: number): void {
  if (gap !== doc.value.layout.gap) commit({ ...doc.value, layout: { ...doc.value.layout, gap } }, "gap");
}

const gridModes = [
  { id: "cells", label: "Cells", title: "Add and cut cells" },
  { id: "spacing", label: "Spacing", title: "Add space between chosen columns or rows" },
] as const;
type GridMode = (typeof gridModes)[number]["id"];
const gridMode = ref<GridMode>("cells");
const editsSpacing = computed(() => tool.value === "grid" && gridMode.value === "spacing");

const seam = ref<Seam | null>(null);
const gapsKey = (axis: Seam["axis"]) => (axis === "x" ? "columnGaps" : "rowGaps");
const seamName = computed(() => {
  if (!seam.value) return "";
  const { axis, index } = seam.value;
  const name = axis === "x" ? "column" : "row";
  const count = axis === "x" ? doc.value.cols : doc.value.rows;
  return index === count ? `After ${name} ${index}` : `Before ${name} ${index + 1}`;
});
const extraGap = computed(() =>
  seam.value ? (doc.value.layout[gapsKey(seam.value.axis)]?.[String(seam.value.index)] ?? 0) : 0,
);

function setGridMode(next: GridMode): void {
  if (next === gridMode.value) return;
  canvas.value?.cancel();
  gridMode.value = next;
}

function onSeam(next: Seam): void {
  endCoalescing();
  seam.value = next;
}

function setExtraGap(value: number): void {
  if (!seam.value || value === extraGap.value) return;
  const { axis, index } = seam.value;
  const key = gapsKey(axis);
  const gaps = { ...doc.value.layout[key] };
  if (value > 0) gaps[String(index)] = value;
  else delete gaps[String(index)];
  const layout = { ...doc.value.layout, [key]: gaps };
  if (Object.keys(gaps).length === 0) delete layout[key];
  commit({ ...doc.value, layout }, `gap:${axis}:${index}`);
}

function resetExtraGap(): void {
  endCoalescing();
  setExtraGap(0);
  endCoalescing();
}

/** Applies a new shape to both drawings as one step, asking first when that removes marks from either. */
function onLayout(layout: Layout): void {
  const { cols, rows, start, end, layout: previous } = doc.value;
  const nextStart = trimDrawing(start, cols, rows, layout, previous);
  const nextEnd = end && trimDrawing(end, cols, rows, layout, previous);
  const trimmed = [nextStart !== start && "Start", nextEnd !== end && "End"].filter(Boolean).join(" and ");
  const question = `Cutting these cells removes the marks on them in ${trimmed}. Text stays. Cut the cells?`;
  if (trimmed && !window.confirm(question)) return;
  endCoalescing();
  commit({ ...doc.value, layout, start: nextStart, end: nextEnd });
}

// ---- Start and End ----------------------------------------------------------

function showSide(next: Side): void {
  if (next === side.value) return;
  canvas.value?.cancel();
  endCoalescing();
  clearSelection();
  side.value = next;
}

function copyStartToEnd(): void {
  if (doc.value.end && !window.confirm("Replace the current End drawing with a copy of Start?")) return;
  endCoalescing();
  commit({ ...doc.value, end: structuredClone(doc.value.start) });
  clearSelection();
  side.value = "end";
}

function startBlankEnd(): void {
  endCoalescing();
  commit({ ...doc.value, end: emptyDrawing() });
  clearSelection();
  side.value = "end";
}

function removeEnd(): void {
  if (!doc.value.end || !window.confirm("Remove the End drawing? You can undo this.")) return;
  endCoalescing();
  commit({ ...doc.value, end: null });
  clearSelection();
}

// ---- Title and rules -------------------------------------------------------

const titleDraft = ref(doc.value.title);
watch(
  () => doc.value.title,
  (title) => (titleDraft.value = title),
);
const draftTitle = () => titleDraft.value.trim() || DEFAULT_TITLE;
/** Include in-progress typing before blur commits it to the drawing. */
const unsaved = computed(() => dirty.value || titleDraft.value !== doc.value.title || !!canvas.value?.pendingText);
function commitTitle(): void {
  const title = draftTitle();
  titleDraft.value = title;
  if (title !== doc.value.title) {
    endCoalescing();
    commit({ ...doc.value, title });
  }
}

const composing = (event: KeyboardEvent) => event.isComposing || event.keyCode === 229;
function onTitleEnter(event: KeyboardEvent): void {
  if (composing(event)) return;
  (event.target as HTMLInputElement).blur();
}
function onTitleEscape(event: KeyboardEvent): void {
  if (composing(event)) return;
  titleDraft.value = doc.value.title;
  (event.target as HTMLInputElement).blur();
}

function onRulesInput(event: Event): void {
  commit({ ...doc.value, rules: (event.target as HTMLTextAreaElement).value }, "rules");
}

// ---- Files -------------------------------------------------------------------

const newDialog = useTemplateRef<HTMLDialogElement>("newDialog");
const newCols = ref(9);
const newRows = ref(9);
const fileInput = useTemplateRef<HTMLInputElement>("fileInput");
const notice = ref<{ text: string; error: boolean } | null>(null);
let noticeTimer = 0;

function announce(text: string, error = false): void {
  notice.value = { text, error };
  window.clearTimeout(noticeTimer);
  noticeTimer = window.setTimeout(() => (notice.value = null), error ? 8000 : 3000);
}

function openNewDialog(): void {
  if (fileBusy || !confirmDiscard("start a new design")) return;
  newCols.value = doc.value.cols;
  newRows.value = doc.value.rows;
  newDialog.value?.showModal();
}

const clampSide = (value: number) =>
  Math.min(MAX_DIMENSION, Math.max(MIN_DIMENSION, Math.round(Number.isFinite(value) ? value : 9)));
function createNew(): void {
  if (fileBusy) return;
  replaceDocument(newDesign(clampSide(newCols.value), clampSide(newRows.value)), null, null);
  newDialog.value?.close();
}

/** Save and open run one at a time, so a write cannot race another write or a replaced document. */
let fileBusy = false;
async function exclusive(task: () => Promise<void>): Promise<void> {
  if (fileBusy) return;
  fileBusy = true;
  try {
    await task();
  } finally {
    fileBusy = false;
  }
}

const openFile = () => exclusive(openFileNow);
async function openFileNow(): Promise<void> {
  if (!confirmDiscard("open another file")) return;
  const picker = (window as PickerWindow).showOpenFilePicker;
  if (!picker) {
    fileInput.value?.click();
    return;
  }
  try {
    const [handle] = await picker({ types: FILE_TYPES, multiple: false });
    if (handle) await load(await handle.getFile(), handle);
  } catch (error) {
    if (!(error instanceof DOMException && error.name === "AbortError")) announce(errorText(error), true);
  }
}

async function onFileChosen(event: Event): Promise<void> {
  const input = event.target as HTMLInputElement;
  const file = input.files?.[0];
  input.value = "";
  if (file) await exclusive(() => load(file, null));
}

async function load(file: File, handle: FileHandle | null): Promise<void> {
  try {
    replaceDocument(parseDesign(await file.text()), file.name, handle);
    announce(`Opened ${file.name}`);
  } catch (error) {
    announce(`Could not open ${file.name}: ${errorText(error)}`, true);
  }
}

const save = () => exclusive(saveNow);
async function saveNow(): Promise<void> {
  commitTitle();
  const snapshot = doc.value;
  const suggested = fileName.value ?? `${fileStem(snapshot.title)}.json`;
  const picker = (window as PickerWindow).showSaveFilePicker;
  try {
    const text = serializeDesign(snapshot);
    if (picker) {
      // Keep a newly picked handle only once the write succeeds, so a failed first save prompts again.
      const handle = fileHandle ?? (await picker({ suggestedName: suggested, types: FILE_TYPES }));
      const writable = await handle.createWritable();
      try {
        await writable.write(text);
        await writable.close();
      } catch (error) {
        await writable.abort?.().catch(() => undefined);
        throw error;
      }
      fileHandle = handle;
      fileName.value = handle.name;
    } else {
      const url = URL.createObjectURL(new Blob([text], { type: "application/json" }));
      const link = Object.assign(document.createElement("a"), { href: url, download: suggested });
      link.click();
      URL.revokeObjectURL(url);
      fileName.value = suggested;
    }
    cleanDoc.value = snapshot;
    endCoalescing();
    announce(`Saved ${fileName.value}`);
  } catch (error) {
    if (!(error instanceof DOMException && error.name === "AbortError")) announce(`Could not save: ${errorText(error)}`, true);
  }
}

/** A file name stem from the title, keeping letters and digits of any script. */
const fileStem = (title: string) =>
  title
    .normalize("NFC")
    .toLowerCase()
    .replace(/[^\p{L}\p{M}\p{N}]+/gu, "-")
    .replace(/^-|-$/g, "") || "untitled";
const errorText = (error: unknown) => (error instanceof Error ? error.message : String(error));

const saveState = computed(() => {
  if (unsaved.value) return "Unsaved changes";
  return fileName.value ? `Saved · ${fileName.value}` : "Not saved yet";
});

watch(
  [() => doc.value.title, unsaved],
  ([title, isDirty]) => (document.title = `${isDirty ? "*" : ""}${title} — Logic Grids`),
  { immediate: true },
);

// ---- Keyboard ------------------------------------------------------------------

function isTextEntry(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  if (target.isContentEditable) return true;
  if (target instanceof HTMLTextAreaElement || target instanceof HTMLSelectElement) return true;
  return target instanceof HTMLInputElement && !["button", "checkbox", "radio", "range", "color"].includes(target.type);
}

/** Controls where Home already has a meaning: the start of the text, or the lowest value. */
const usesHome = (target: EventTarget | null) =>
  isTextEntry(target) || (target instanceof Element && target.matches("input, [role='slider']"));

const toolKeys = new Map<string, Tool>([...tools.map(({ id, key }) => [key.toLowerCase(), id] as const), ["d", "diagonal"]]);

function onKeydown(event: KeyboardEvent): void {
  if (event.isComposing || event.key === "Process" || event.defaultPrevented) return;
  if (event.target instanceof Element && event.target.closest("dialog")) return;
  const command = event.ctrlKey || event.metaKey;
  const key = event.key.toLowerCase();

  if (command && !event.altKey) {
    if (key === "s") return run(event, () => (blurTextEntry(), save()));
    if (key === "o") return run(event, () => (blurTextEntry(), openFile()));
    if (isTextEntry(event.target)) return;
    if (key === "z") return run(event, event.shiftKey ? redo : undo);
    if (key === "y") return run(event, redo);
    if (key === "0") return run(event, () => canvas.value?.fit());
    if (key === "=" || key === "+") return run(event, () => canvas.value?.zoomBy(1.25));
    if (key === "-") return run(event, () => canvas.value?.zoomBy(0.8));
    return;
  }
  if (event.altKey || command || isTextEntry(event.target)) return;
  const next = toolKeys.get(key);
  if (next && !event.shiftKey) return run(event, () => setTool(next));
  if (event.key === "Home" && !event.shiftKey && !usesHome(event.target)) return run(event, () => canvas.value?.home());
  if (event.key === "Delete" || event.key === "Backspace") {
    // The box is a preview until release. Never delete the old selection hidden behind it.
    if (canvas.value?.selecting) return event.preventDefault();
    if (editsLabel.value) return run(event, deleteLabel);
    if (showsSelection.value) return run(event, deleteSelection);
    if (editedRegion.value) return run(event, deleteRegion);
  }
}

/** Commits pending title, rules or label text the way clicking a toolbar button would. */
function blurTextEntry(): void {
  const active = document.activeElement;
  if (isTextEntry(active)) (active as HTMLElement).blur();
}

function run(event: KeyboardEvent, action: () => unknown): void {
  event.preventDefault();
  void action();
}

function onBeforeUnload(event: BeforeUnloadEvent): void {
  if (!unsaved.value) return;
  event.preventDefault();
  event.returnValue = "";
}

onMounted(() => {
  window.addEventListener("keydown", onKeydown);
  window.addEventListener("beforeunload", onBeforeUnload);
});
onBeforeUnmount(() => {
  window.removeEventListener("keydown", onKeydown);
  window.removeEventListener("beforeunload", onBeforeUnload);
});

/** Two decimals, or three when the value needs them. */
const formatCells = (value: number) => `${value.toFixed(3).replace(/0$/, "")} cell`;
</script>

<template>
  <div class="studio">
    <!-- Command bar -->
    <header class="bar">
      <div class="brand">
        <svg class="logo" width="20" height="20" viewBox="0 0 20 20" aria-hidden="true">
          <rect x="2.5" y="2.5" width="15" height="15" rx="1.5" fill="none" stroke="currentColor" stroke-width="1.5" />
          <path d="M7.5 2.5v15M12.5 2.5v15M2.5 7.5h15M2.5 12.5h15" stroke="currentColor" stroke-width="1" opacity=".6" />
          <rect x="7.5" y="7.5" width="5" height="5" fill="currentColor" />
        </svg>
        <span class="brand-name">Logic Grids</span>
      </div>

      <div class="group" role="group" aria-label="File">
        <button class="cmd" type="button" title="New design" aria-label="New" @click="openNewDialog"><Icon name="new" /><span>New</span></button>
        <button class="cmd" type="button" title="Open file (Ctrl+O)" aria-label="Open" @click="openFile"><Icon name="open" /><span>Open</span></button>
        <button class="cmd" type="button" title="Save file (Ctrl+S)" aria-label="Save" @click="save"><Icon name="save" /><span>Save</span></button>
      </div>
      <div class="sep" />
      <div class="group" role="group" aria-label="History">
        <button class="icon-btn" type="button" title="Undo (Ctrl+Z)" aria-label="Undo" :disabled="!undoStack.length" @click="undo">
          <Icon name="undo" />
        </button>
        <button class="icon-btn" type="button" title="Redo (Ctrl+Shift+Z)" aria-label="Redo" :disabled="!redoStack.length" @click="redo">
          <Icon name="redo" />
        </button>
      </div>

      <div class="title-wrap">
        <input
          v-model="titleDraft"
          class="title"
          type="text"
          aria-label="Design title"
          spellcheck="false"
          maxlength="120"
          @blur="commitTitle"
          @keydown.enter="onTitleEnter"
          @keydown.esc="onTitleEscape"
        />
        <span v-if="unsaved" class="title-flag">Edited</span>
      </div>

      <div class="segmented" role="radiogroup" aria-label="Drawing">
        <button
          v-for="option in ['start', 'end'] as const"
          :key="option"
          type="button"
          role="radio"
          :aria-checked="side === option"
          :class="{ on: side === option, empty: option === 'end' && !doc.end }"
          @click="showSide(option)"
        >
          {{ option === "start" ? "Start" : "End" }}
        </button>
      </div>
      <div class="sep" />
      <div class="group zoom" role="group" aria-label="Zoom">
        <button class="icon-btn" type="button" title="Zoom out (Ctrl+−)" aria-label="Zoom out" @click="canvas?.zoomBy(0.8)"><Icon name="minus" /></button>
        <output class="zoom-value" aria-label="Zoom level">{{ zoom < 1 ? "<1" : Math.round(zoom) }}%</output>
        <button class="icon-btn" type="button" title="Zoom in (Ctrl+=)" aria-label="Zoom in" @click="canvas?.zoomBy(1.25)"><Icon name="plus" /></button>
        <button class="cmd" type="button" title="Fit to window (Ctrl+0)" aria-label="Fit" @click="canvas?.fit()"><Icon name="fit" /><span>Fit</span></button>
        <button class="cmd" type="button" title="Back to the original grid (Home)" aria-label="Home" @click="canvas?.home()"><Icon name="home" /><span>Home</span></button>
      </div>
    </header>

    <div class="workspace">
      <!-- Tool rail -->
      <nav class="rail" role="toolbar" aria-label="Tools" aria-orientation="vertical">
        <button
          v-for="item in tools"
          :key="item.id"
          type="button"
          class="tool"
          :class="{ on: railTool === item.id }"
          :aria-pressed="railTool === item.id"
          :aria-label="`${item.label} (${item.key})`"
          @click="setTool(item.id)"
        >
          <Icon :name="item.icon" :size="20" />
          <span class="tool-name">{{ item.label }}</span>
          <span class="tip" aria-hidden="true">{{ item.label }} <kbd>{{ item.key }}</kbd></span>
        </button>
      </nav>

      <!-- Canvas -->
      <main class="stage" :aria-label="side === 'start' ? 'Start drawing' : 'End drawing'">
        <DrawingCanvas
          v-if="drawing"
          ref="canvas"
          :drawing="drawing"
          :layout="doc.layout"
          :cols="doc.cols"
          :rows="doc.rows"
          :tool="tool"
          :corners="tool === 'text' && textMode === 'corners'"
          :clue="tool === 'text' && textMode === 'clue'"
          :split-size="sizes.split"
          :direction="direction"
          :notch="notch"
          :new-region="newRegion"
          :spacing-mode="editsSpacing"
          :seam="editsSpacing ? seam : null"
          :color="canvasColor"
          :size="shownSize"
          :weight="canvasWeight"
          :selected="selected"
          :marks="marks"
          :selected-region="selectedRegion"
          @change="onCanvasChange"
          @layout="onLayout"
          @region="onRegion"
          @seam="onSeam"
          @error="announce($event, true)"
          @select="selected = $event"
          @marks="marks = $event"
          @zoom="zoom = $event"
          @target="target = $event"
        />
        <div v-else class="empty">
          <p class="empty-title">No End drawing yet</p>
          <p class="empty-text">End shows the finished puzzle. Start from a copy of Start or from blank paper.</p>
          <div class="empty-actions">
            <button class="btn primary" type="button" @click="copyStartToEnd"><Icon name="copy" />Copy Start to End</button>
            <button class="btn" type="button" @click="startBlankEnd">Start blank</button>
          </div>
        </div>
      </main>

      <!-- Inspector -->
      <aside class="dock" aria-label="Inspector">
        <section class="panel">
          <h2 class="label">Grid</h2>
          <dl class="facts three">
            <div><dt>Base width</dt><dd>{{ doc.cols }}</dd></div>
            <div><dt>Base height</dt><dd>{{ doc.rows }}</dd></div>
            <div><dt>Active cells</dt><dd>{{ activeCells }}</dd></div>
          </dl>
          <div class="field">
            <label class="field-name" for="gap">Gap <output>{{ doc.layout.gap ? formatCells(doc.layout.gap) : "None" }}</output></label>
            <input
              id="gap"
              type="range"
              min="0"
              :max="MAX_GAP"
              step="0.05"
              :value="doc.layout.gap"
              @input="setGap(Number(($event.target as HTMLInputElement).value))"
              @change="endCoalescing"
            />
          </div>
          <div v-if="tool === 'grid'" class="segmented" role="group" aria-label="Grid editing">
            <button
              v-for="mode in gridModes"
              :key="mode.id"
              type="button"
              :title="mode.title"
              :aria-pressed="gridMode === mode.id"
              :class="{ on: gridMode === mode.id }"
              @click="setGridMode(mode.id)"
            >
              {{ mode.label }}
            </button>
          </div>
          <template v-if="editsSpacing">
            <div v-if="seam" class="field">
              <div class="field-head">
                <strong class="seam-name">{{ seamName }}</strong>
                <button class="chip" type="button" :disabled="!extraGap" @click="resetExtraGap">Reset</button>
              </div>
              <label class="field-name" for="extra-gap">Extra space <output>{{ extraGap ? formatCells(extraGap) : "None" }}</output></label>
              <input
                id="extra-gap"
                type="range"
                min="0"
                :max="MAX_EXTRA_GAP"
                step="0.05"
                :value="extraGap"
                @input="setExtraGap(Number(($event.target as HTMLInputElement).value))"
                @change="endCoalescing"
              />
            </div>
            <ul class="steps">
              <li>Click the line between two columns or rows.</li>
              <li>Set the extra space to insert there.</li>
              <li>Start and End share this spacing.</li>
            </ul>
          </template>
          <ul v-else-if="tool === 'grid'" class="steps">
            <li>Drag from blank space to add cells.</li>
            <li>Start on a cell to cut cells away.</li>
            <li>Hold Shift to drag a rectangle.</li>
            <li>Start and End share this grid.</li>
          </ul>
          <p v-if="shapeChange" class="note">{{ shapeChange }}</p>
          <p v-else-if="tool !== 'grid'" class="note">Add or cut cells with Grid (G).</p>
        </section>

        <section v-if="tool !== 'hand' && tool !== 'grid'" class="panel">
          <h2 class="label">{{ editsLabel ? "Selected label" : editedRegion ? "Selected region" : showsSelection ? "Selection" : tools.find((t) => t.id === railTool)?.label }}</h2>

          <template v-if="showsSelection">
            <div class="field-head">
              <strong class="selection-count">{{ selectionCount }}</strong>
              <button class="chip" type="button" title="Deselect everything (Esc)" @click="clearSelection">Deselect</button>
            </div>
            <div v-if="selectedKinds.length > 1" class="kinds" role="group" aria-label="Deselect by kind">
              <button
                v-for="item in selectedKinds"
                :key="item.kind"
                class="chip"
                type="button"
                :title="`Deselect ${item.text}`"
                :aria-label="`Deselect ${item.text}`"
                @click="deselectKind(item.kind)"
              >
                {{ item.text }}<span class="remove" aria-hidden="true">×</span>
              </button>
            </div>
            <div class="field">
              <button class="btn danger" type="button" title="Delete everything selected (Delete)" @click="deleteSelection">
                <Icon name="trash" />Delete selection
              </button>
            </div>
          </template>

          <p v-else-if="tool === 'select' && !selectedLabel" class="note">
            Click a mark, or drag a box around several. Select one label to change its colour and size.
          </p>

          <template v-else>
            <div v-if="drawsBorders" class="segmented compact" role="group" aria-label="Border mode">
              <button
                v-for="mode in borderModes"
                :key="mode.id"
                type="button"
                :title="mode.title"
                :aria-pressed="tool === mode.id"
                :class="{ on: tool === mode.id }"
                @click="setTool(mode.id)"
              >
                {{ mode.label }}
              </button>
            </div>
            <p v-if="tool === 'border'" class="note gesture">Hold <kbd>Shift</kbd> to include diagonals.</p>
            <p v-else-if="tool === 'diagonal'" class="note gesture">Drag corner to corner for either slope. Click or sweep inside cells to use the slope below.</p>
            <p v-else-if="tool === 'notch'" class="note gesture">Click an edge, sweep between midpoints or trace from a corner.</p>

            <div v-if="tool === 'text'" class="segmented compact" role="group" aria-label="Text placement">
              <button
                v-for="mode in textModes"
                :key="mode.id"
                type="button"
                :title="mode.title"
                :aria-pressed="textMode === mode.id"
                :class="{ on: textMode === mode.id }"
                @click="setTextMode(mode.id)"
              >
                {{ mode.label }}
              </button>
            </div>

            <div v-if="tool === 'diagonal'" class="segmented" role="group" aria-label="Direction">
              <button
                v-for="option in directions"
                :key="option.id"
                type="button"
                :aria-pressed="direction === option.id"
                :class="{ on: direction === option.id }"
                @click="direction = option.id"
              >
                <Icon :name="option.icon" :size="14" />{{ option.label }}
              </button>
            </div>

            <div v-if="tool === 'notch'" class="segmented compact" role="group" aria-label="Notch direction">
              <button
                v-for="option in notches"
                :key="option.id"
                type="button"
                :aria-pressed="notch === option.id"
                :class="{ on: notch === option.id }"
                @click="notch = option.id"
              >
                <span aria-hidden="true">{{ option.glyphs }}</span>{{ option.label }}
              </button>
            </div>

            <div v-if="tool === 'region'" class="actions">
              <button class="btn" type="button" :aria-pressed="newRegion" @click="toggleNewRegion">New region</button>
              <button class="btn" type="button" @click="startText('clue')">Add corner clue</button>
            </div>
            <p v-if="newRegion" class="note">Drag from any cell to start a separate region, even inside another one.</p>

            <div class="field">
              <div class="field-head">
                <span class="field-name">Colour</span>
                <button
                  v-if="offersAutoInk"
                  class="chip auto-ink"
                  type="button"
                  title="Dark or light, whichever reads best on the fill underneath"
                  :aria-pressed="autoInk"
                  @click="setColor(AUTO_INK)"
                >
                  Auto ink
                </button>
              </div>
              <div class="swatches">
                <div class="presets" role="radiogroup" aria-label="Colour">
                  <button
                    v-for="swatch in swatches"
                    :key="swatch"
                    type="button"
                    role="radio"
                    class="swatch"
                    :class="{ on: swatch === activeSwatch }"
                    :aria-checked="swatch === activeSwatch"
                    :aria-label="swatch"
                    :style="{ background: swatch }"
                    @click="setColor(swatch)"
                  />
                </div>
                <ColourPicker :color="autoInk ? DARK_INK : strokeColor" :active="!activeSwatch && !autoInk" @change="setColor" @finish="endCoalescing" />
              </div>
            </div>

            <div v-if="tool === 'text' || editsLabel" class="field">
              <label class="field-name" for="size">Size <output>{{ formatCells(shownSize) }}</output></label>
              <input
                id="size"
                type="range"
                min="0.2"
                max="1"
                step="0.05"
                :value="shownSize"
                @input="setSize(Number(($event.target as HTMLInputElement).value))"
                @change="endCoalescing"
              />
            </div>

            <div v-if="tool === 'text' && textMode === 'standard' && !editsLabel && hasSplits" class="field">
              <label class="field-name" for="split-size">Size in split cells <output>{{ formatCells(sizes.split) }}</output></label>
              <input id="split-size" v-model.number="sizes.split" type="range" min="0.2" max="1" step="0.05" />
            </div>

            <div v-if="tool === 'border'" class="field">
              <label class="field-name" for="weight">Width <output>{{ formatCells(widths.border) }}</output></label>
              <input id="weight" v-model.number="widths.border" type="range" min="0.025" max="0.25" step="0.025" />
            </div>

            <div v-if="tool === 'diagonal'" class="field">
              <label class="field-name" for="diagonal-width">Width <output>{{ formatCells(widths.diagonal) }}</output></label>
              <input id="diagonal-width" v-model.number="widths.diagonal" type="range" min="0.015" max="0.15" step="0.005" />
            </div>

            <div v-if="tool === 'diagonal'" class="field">
              <button class="btn" type="button" title="Type in either half of a split cell" @click="startText('standard')">
                <Icon name="text" />Label halves
              </button>
            </div>

            <div v-if="tool === 'notch'" class="field">
              <label class="field-name" for="notch-width">Width <output>{{ formatCells(widths.notch) }}</output></label>
              <input id="notch-width" v-model.number="widths.notch" type="range" min="0.015" max="0.15" step="0.005" />
            </div>

            <div v-if="tool === 'line'" class="field">
              <label class="field-name" for="line-width">Width <output>{{ formatCells(widths.line) }}</output></label>
              <input id="line-width" v-model.number="widths.line" type="range" min="0.02" max="1" step="0.02" />
            </div>

            <div v-if="editsLabel" class="field">
              <button class="btn danger" type="button" @click="deleteLabel"><Icon name="trash" />Delete label</button>
            </div>

            <div v-if="editedRegion" class="field">
              <p class="note">Drag from inside to extend. Hold Shift to cut cells from this region or add separate cells from outside it.</p>
              <button class="btn danger" type="button" @click="deleteRegion"><Icon name="trash" />Delete region</button>
            </div>
          </template>
        </section>

        <section class="panel">
          <h2 class="label">Drawings</h2>
          <dl class="facts">
            <div><dt>Showing</dt><dd>{{ side === "start" ? "Start" : "End" }}</dd></div>
            <div><dt>End</dt><dd>{{ doc.end ? "Drawn" : "Not started" }}</dd></div>
          </dl>
          <div class="stack">
            <button class="btn" type="button" @click="copyStartToEnd"><Icon name="copy" />Copy Start to End</button>
            <button v-if="doc.end" class="btn quiet" type="button" @click="removeEnd"><Icon name="trash" />Remove End</button>
          </div>
        </section>

        <section class="panel grow">
          <label class="label" for="rules">Rules</label>
          <textarea
            id="rules"
            class="rules"
            :value="doc.rules"
            spellcheck="true"
            placeholder="Describe the rules in plain text."
            @input="onRulesInput"
            @blur="endCoalescing"
          />
        </section>
      </aside>
    </div>

    <!-- Status bar -->
    <footer class="status">
      <span class="hint">{{ hint }}</span>
      <span class="target">{{ target }}</span>
      <span v-if="notice" class="notice" :class="{ error: notice.error }" role="status">{{ notice.text }}</span>
      <span class="save" :class="{ dirty: unsaved }">{{ saveState }}</span>
    </footer>

    <dialog ref="newDialog" class="dialog" aria-labelledby="new-title">
      <form method="dialog" @submit.prevent="createNew">
        <h2 id="new-title" class="dialog-title">New design</h2>
        <div class="dialog-fields">
          <label>Columns <input v-model.number="newCols" type="number" :min="MIN_DIMENSION" :max="MAX_DIMENSION" step="1" required /></label>
          <span class="times">×</span>
          <label>Rows <input v-model.number="newRows" type="number" :min="MIN_DIMENSION" :max="MAX_DIMENSION" step="1" required /></label>
        </div>
        <p class="note">{{ MIN_DIMENSION }} to {{ MAX_DIMENSION }} cells each way.</p>
        <div class="dialog-actions">
          <button class="btn" type="button" @click="newDialog?.close()">Cancel</button>
          <button class="btn primary" type="submit">Create</button>
        </div>
      </form>
    </dialog>

    <input ref="fileInput" type="file" accept=".json,application/json" hidden @change="onFileChosen" />
  </div>
</template>
