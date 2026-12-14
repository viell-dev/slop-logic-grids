<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, reactive, ref, shallowRef, useTemplateRef, watch } from "vue";
import DrawingCanvas from "./DrawingCanvas.vue";
import Icon, { type IconName } from "./Icon.vue";
import {
  DEFAULT_TITLE,
  MAX_DIMENSION,
  MIN_DIMENSION,
  newDesign,
  parseDesign,
  serializeDesign,
  type Design,
  type Drawing,
  type Label,
  type Tool,
} from "./document";

type Side = "start" | "end";
interface Snapshot {
  doc: Design;
  side: Side;
}
interface CanvasApi {
  readonly pendingText: boolean;
  fit(): void;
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
  doc.value = snapshot.doc;
  side.value = snapshot.side;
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
  selected.value = null;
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
  { id: "hand", label: "Hand", key: "H", icon: "hand" },
];
const hints: Record<Tool, string> = {
  select: "Drag a label to move it · Delete removes it · Esc clears the selection",
  text: "Click inside or outside the grid to type · Alt places freely · double-click to edit · Enter finishes · Esc cancels",
  fill: "Drag across cells to fill · retrace to take cells back · hold Alt to erase · Esc cancels",
  border: "Drag along grid lines · retrace to take edges back · hold Alt to erase · Esc cancels",
  hand: "Drag to pan · hold Space to pan from any tool · wheel zooms",
};

const tool = ref<Tool>("text");
const palettes = {
  ink: ["#232B38", "#5B6472", "#C2412D", "#D9822B", "#2F8A4E", "#2D6CB9", "#7A4FB5", "#FFFFFF"],
  fill: ["#E4E7EC", "#F6D4CC", "#FBE3B9", "#FFF2A8", "#D3EBD6", "#CFE2F6", "#E3D7F2", "#232B38"],
};
const colors = reactive<Record<"text" | "fill" | "border", string>>({
  text: "#232B38",
  fill: "#CFE2F6",
  border: "#232B38",
});
const size = ref(0.55);
const weight = ref(0.075);
const erase = ref(false);
const selected = ref<string | null>(null);
const zoom = ref(100);
const target = ref("");

const canvas = useTemplateRef<CanvasApi>("canvas");

const selectedLabel = computed<Label | null>(
  () => drawing.value?.labels.find((label) => label.id === selected.value) ?? null,
);
const editsLabel = computed(() => selectedLabel.value !== null && (tool.value === "select" || tool.value === "text"));
const strokeColor = computed(() => {
  if (editsLabel.value && selectedLabel.value) return selectedLabel.value.color;
  return tool.value === "fill" ? colors.fill : tool.value === "border" ? colors.border : colors.text;
});
const swatches = computed(() => (tool.value === "fill" && !editsLabel.value ? palettes.fill : palettes.ink));

function setTool(next: Tool): void {
  if (next === tool.value) return;
  canvas.value?.cancel();
  tool.value = next;
  erase.value = false;
  if (next !== "select" && next !== "text") selected.value = null;
}

function setColor(color: string): void {
  if (editsLabel.value) return updateLabel({ color }, "color");
  if (tool.value === "fill") colors.fill = color;
  else if (tool.value === "border") colors.border = color;
  else colors.text = color;
}

function setSize(value: number): void {
  if (editsLabel.value) updateLabel({ size: value }, "size");
  else size.value = value;
}

function updateLabel(patch: Partial<Omit<Label, "id">>, prop: string): void {
  const current = drawing.value;
  const label = selectedLabel.value;
  if (!current || !label) return;
  const labels = current.labels.map((item) => (item.id === label.id ? { ...item, ...patch } : item));
  setDrawing({ ...current, labels }, `label:${label.id}:${prop}`);
}

function deleteSelected(): void {
  const current = drawing.value;
  const label = selectedLabel.value;
  if (!current || !label) return;
  canvas.value?.cancel();
  endCoalescing();
  setDrawing({ ...current, labels: current.labels.filter((item) => item.id !== label.id) });
  selected.value = null;
}

watch(selectedLabel, (label) => {
  if (!label && selected.value !== null) selected.value = null;
});

function onCanvasChange(next: Drawing): void {
  endCoalescing();
  setDrawing(next);
}

// ---- Start and End ----------------------------------------------------------

function showSide(next: Side): void {
  if (next === side.value) return;
  canvas.value?.cancel();
  endCoalescing();
  selected.value = null;
  side.value = next;
}

function copyStartToEnd(): void {
  if (doc.value.end && !window.confirm("Replace the current End drawing with a copy of Start?")) return;
  endCoalescing();
  commit({ ...doc.value, end: structuredClone(doc.value.start) });
  side.value = "end";
}

function startBlankEnd(): void {
  endCoalescing();
  commit({ ...doc.value, end: { fills: {}, borders: {}, labels: [] } });
  side.value = "end";
}

function removeEnd(): void {
  if (!doc.value.end || !window.confirm("Remove the End drawing? You can undo this.")) return;
  endCoalescing();
  commit({ ...doc.value, end: null });
  selected.value = null;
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

const toolKeys: Record<string, Tool> = { v: "select", t: "text", f: "fill", b: "border", h: "hand" };

function onKeydown(event: KeyboardEvent): void {
  if (event.isComposing || event.key === "Process" || event.defaultPrevented) return;
  if (newDialog.value?.open) return;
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
  const next = toolKeys[key];
  if (next && !event.shiftKey) return run(event, () => setTool(next));
  if ((event.key === "Delete" || event.key === "Backspace") && editsLabel.value) return run(event, deleteSelected);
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

const formatCells = (value: number) => `${value.toFixed(value < 0.1 ? 3 : 2)} cell`;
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
        <output class="zoom-value" aria-label="Zoom level">{{ Math.round(zoom) }}%</output>
        <button class="icon-btn" type="button" title="Zoom in (Ctrl+=)" aria-label="Zoom in" @click="canvas?.zoomBy(1.25)"><Icon name="plus" /></button>
        <button class="cmd" type="button" title="Fit to window (Ctrl+0)" aria-label="Fit" @click="canvas?.fit()"><Icon name="fit" /><span>Fit</span></button>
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
          :class="{ on: tool === item.id }"
          :aria-pressed="tool === item.id"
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
          :cols="doc.cols"
          :rows="doc.rows"
          :tool="tool"
          :color="strokeColor"
          :size="editsLabel && selectedLabel ? selectedLabel.size : size"
          :weight="weight"
          :selected="selected"
          :erase="erase"
          @change="onCanvasChange"
          @select="selected = $event"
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
          <dl class="facts">
            <div><dt>Columns</dt><dd>{{ doc.cols }}</dd></div>
            <div><dt>Rows</dt><dd>{{ doc.rows }}</dd></div>
          </dl>
          <p class="note">Set when you create a new design.</p>
        </section>

        <section v-if="tool !== 'hand'" class="panel">
          <h2 class="label">{{ editsLabel ? "Selected label" : tools.find((t) => t.id === tool)?.label }}</h2>

          <p v-if="tool === 'select' && !selectedLabel" class="note">Select a label on the paper to change its colour and size.</p>

          <template v-else>
            <div class="field">
              <span class="field-name">Colour</span>
              <div class="swatches" role="radiogroup" aria-label="Colour">
                <button
                  v-for="swatch in swatches"
                  :key="swatch"
                  type="button"
                  role="radio"
                  class="swatch"
                  :class="{ on: swatch.toLowerCase() === strokeColor.toLowerCase() }"
                  :aria-checked="swatch.toLowerCase() === strokeColor.toLowerCase()"
                  :aria-label="swatch"
                  :style="{ background: swatch }"
                  @click="setColor(swatch)"
                />
                <label class="swatch custom" title="Custom colour">
                  <input type="color" :value="strokeColor" aria-label="Custom colour" @input="setColor(($event.target as HTMLInputElement).value)" @change="endCoalescing" />
                </label>
              </div>
            </div>

            <div v-if="tool === 'text' || editsLabel" class="field">
              <label class="field-name" for="size">Size <output>{{ formatCells(editsLabel && selectedLabel ? selectedLabel.size : size) }}</output></label>
              <input
                id="size"
                type="range"
                min="0.2"
                max="1"
                step="0.05"
                :value="editsLabel && selectedLabel ? selectedLabel.size : size"
                @input="setSize(Number(($event.target as HTMLInputElement).value))"
                @change="endCoalescing"
              />
            </div>

            <div v-if="tool === 'border' && !editsLabel" class="field">
              <label class="field-name" for="weight">Width <output>{{ formatCells(weight) }}</output></label>
              <input id="weight" v-model.number="weight" type="range" min="0.025" max="0.25" step="0.025" />
            </div>

            <div v-if="(tool === 'fill' || tool === 'border') && !editsLabel" class="field">
              <button class="toggle" type="button" :aria-pressed="erase" :class="{ on: erase }" @click="erase = !erase">
                <Icon name="erase" />Erase {{ tool === "fill" ? "fills" : "borders" }}
              </button>
              <p class="note">Or hold Alt while dragging.</p>
            </div>

            <div v-if="editsLabel" class="field">
              <button class="btn danger" type="button" @click="deleteSelected"><Icon name="trash" />Delete label</button>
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
      <span class="hint">{{ hints[tool] }}</span>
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
