<script setup lang="ts">
import { computed, nextTick, onActivated, onBeforeUnmount, onDeactivated, onMounted, provide, ref, shallowRef, watch } from "vue";
import type { Drawing } from "../document/document";
import { omitMarks } from "../document/design";
import type { Game } from "../play/game";
import { playingHere, tryDesign, wasPlaying } from "./keptGame";
import { needsReading, propose, type Proposal } from "../play/proposal";
import { gridNames } from "../play/where";
import { sameSettings, toolsets, type ReadyMade } from "../tools/readyMade";
import { draws, type Using } from "../tools/toolbox";
import { nextMark, sampleOf } from "./sample";
import EraserSettings from "./EraserSettings.vue";
import ExportView from "./ExportView.vue";
import { exportSettings, keepExportSettings, type ExportSettings } from "./exporting";
import GridSettings from "./GridSettings.vue";
import AddedPanel from "./AddedPanel.vue";
import HelpPanel from "./HelpPanel.vue";
import Icon from "./Icon.vue";
import ModeSwitch from "./ModeSwitch.vue";
import LookSettings from "./LookSettings.vue";
import NewDialog from "./NewDialog.vue";
import OpenDialog from "./OpenDialog.vue";
import AnswerPanel from "./AnswerPanel.vue";
import ReadingDialog from "./ReadingDialog.vue";
import Player from "./Player.vue";
import { EVERYWHERE } from "./everywhere";
import type { DesignStore } from "./keptDesigns";
import { PIPETTE } from "./pipette";
import { useProofs } from "./proofs";
import RulesView from "./RulesView.vue";
import SelectedPanel from "./SelectedPanel.vue";
import { Shapes } from "./Shapes";
import { altGr, altName, mac, numberKey, shortcutLetter } from "./shortcuts";
import { Studio } from "./studio";
import { BUILD_HINTS, LABEL_HINTS, LOOK_HINTS, PAGE_HINTS, RULES_HINTS, textHints, TOOLS, WORDS_HINTS } from "./toolList";
import ToolsetColumn from "./ToolsetColumn.vue";

/** Where designs are kept, and the one that the designer goes on with. */
const props = defineProps<{ store: DesignStore; first: ConstructorParameters<typeof Studio>[1] | undefined }>();
const studio = new Studio(props.store, props.first);
const { state } = studio;
provide(PIPETTE, { line: computed(() => state.pipette?.line ?? null), pick: (line, take) => studio.pipette(line, take) });
provide(EVERYWHERE, {
  uses: (ink) => {
    // The design itself is nothing that Vue sees.
    void state.revision;
    return studio.usesOf(ink);
  },
  change: (from, to) => studio.changeEverywhere(from, to),
});
const host = ref<HTMLElement>();
/** Takes the keys of Text, and what input methods and dead keys put together. It has no visible box. */
const caretField = ref<HTMLTextAreaElement>();
const helpOpen = ref(false);
const folded = ref(false);
/** What a window over the designer asks for: a new design, another grid beside the one that Grid shapes, or which design to open. */
const asks = ref<"design" | "grid" | "open" | "reading" | null>(null);
const reading = shallowRef<Proposal>();
/** How the page is exported, while it is shown for that. The tools and the sheet are away then. */
const exporting = ref<ExportSettings | null>(null);
const page = ref<InstanceType<typeof ExportView>>();
const pageZoom = ref(1);
/** Whether the rules show in the place of the tools and the sheet. An export stands before them, and leads back to them. */
const ruling = ref(false);
const rulesView = ref<InstanceType<typeof RulesView>>();
const rulesZoom = ref(1);
/** They outlive the view of the rules, which has gone while the author looks at the drawing. */
const proofs = useProofs();
/** What shows in the place of the tools and the sheet. */
const instead = computed(() => (exporting.value ? "export" : ruling.value ? "rules" : null));
/** Whether the pointer gave the sheet the keyboard. Only Tab has to show where it has gone. */
const pointed = ref(false);
/** What the title field holds while it is typed in. The design takes it when the field is left. */
const title = ref(state.title);
watch(() => state.title, (value) => { title.value = value; });
// The sheet makes room for help as it opens, not when the browser next reports the new size, which can be a while later.
watch([helpOpen, folded], () => studio.resize(), { flush: "post" });

/** The two drawings as the switch names them. */
const DRAWINGS = [
  { id: "start", name: "Start", title: "The puzzle as given" },
  { id: "end", name: "End", title: "The solved puzzle, drawn on top of Start" },
] as const;

const tool = computed(() => TOOLS.find((entry) => entry.id === state.tool)!);
const hints = computed(() => {
  if (instead.value === "rules") return rulesView.value?.isBuilding ? BUILD_HINTS : RULES_HINTS;
  if (instead.value) return PAGE_HINTS;
  if (state.looking) return LOOK_HINTS;
  if (state.tool === "area" && state.caret) return LABEL_HINTS;
  if (state.tool === "select" && state.caret) return WORDS_HINTS;
  return state.tool === "text" ? textHints(tool.value, state.text, state.cluesOn) : tool.value.hints;
});
/** Words stand beside a point of the sheet, and where it ends they keep inside it. */
const beside = ([x, y]: readonly [number, number]) => ({ grid: `minmax(0, ${y + 12}px) max-content / minmax(0, ${x + 28}px) max-content` });
/** Where the design is safe, and what its file does not have yet. */
const kept = computed(() => {
  if (!state.changed) return { words: state.file ? "Saved" : state.kept === "yes" ? "Kept in this browser" : "", title: state.file };
  if (state.kept !== "yes") return { words: state.keeping && state.kept === "no" ? "" : "Not saved", title: "" };
  return { words: "Kept in this browser", title: state.file ? `${state.file} does not have the last changes` : "Save (Ctrl+S) writes it as a file" };
});
const where = computed(() => [state.where, state.content].filter(Boolean).join(" · "));

/** What the panel sets: marks that are there, when some are selected or a text is being edited, or else the next mark of the tool. */
const using = computed((): Using | null => {
  if (state.selected) return state.selected.using as Using | null;
  return draws(state.tool) ? ({ tool: state.tool, settings: state[state.tool] } as Using) : null;
});
const sample = computed(() => using.value && sampleOf(using.value.tool, nextMark(using.value, state.selected ? shortened(state.selected.text) : undefined)));
/** The sample has room for a few characters. */
const shortened = (text: string) => {
  const characters = [...text.split("\n")[0]!];
  return characters.length > 9 ? `${characters.slice(0, 8).join("")}…` : characters.join("");
};
/** Grid sets a grid, and so does Select in Start as long as nothing is selected. In End the panel lists what End adds then. */
const setsGrid = computed(() => state.tool === "grid" || (state.tool === "select" && !state.selected && state.drawing === "start"));
/** What the panel's heading says above the tool's name. */
const eyebrow = computed(() => (state.selected ? "Selected" : setsGrid.value ? (state.grid?.name ?? "Grid") : draws(state.tool) ? "Next mark" : state.tool === "select" ? "End" : "Sheet"));

const nameFor = () => studio.nameForTool();
const sets = computed(() => toolsets(state.pictureColours, state.myTools as ReadyMade[]));
/** Whether the rail tool is a ready-made tool as it is: once a setting changes, it is the rail tool with other settings. */
const inUse = (ready: ReadyMade) => state.tool === ready.tool && sameSettings(state[ready.tool], ready.settings);

const types = (target: EventTarget | null) =>
  target instanceof HTMLElement && target !== caretField.value && target.matches("input, textarea, select");
/** Whether a control takes characters. A slider, a switch or a menu has no use for numbers or for Undo. */
const takesText = (target: EventTarget | null) =>
  types(target) && (target as HTMLElement).matches('textarea, input:not([type="range"], [type="checkbox"], [type="radio"])');
/** Whether a control has a use for this key. A slider or a switch keeps the arrows and Space, and lets the letters go. */
const keepsKey = (target: EventTarget | null, key: string) =>
  types(target) && (takesText(target) || (target as HTMLElement).matches("select") || !/^[a-z]$/.test(key));
/**
 * Whether a control has the keyboard only because it was clicked. Then what is typed next goes to the caret while it shows,
 * as after the click on another colour. A control that was reached with Tab keeps its keys.
 */
let clicked = false;
const forCaret = ({ target, key }: KeyboardEvent) =>
  clicked && !takesText(target) && !(target instanceof HTMLSelectElement) && (key.length === 1 || ["Enter", "Backspace", "Delete", "Dead"].includes(key));

/** The drawing that shows: the one that is drawn on, or the one on the page that is exported. */
const drawing = computed(() => exporting.value?.drawing ?? state.drawing);
function showDrawing(next: Drawing) {
  if (exporting.value) return setExport({ drawing: next });
  if (ruling.value) void closeRules();
  studio.setDrawing(next);
}
/** From the rules it leads back to the drawing that was drawn on last. */
const switchDrawing = () => (instead.value === "rules" ? closeRules() : showDrawing(drawing.value === "start" ? "end" : "start"));
const zoom = (direction: 1 | -1) => (page.value ?? rulesView.value ?? studio).zoom(direction);
const fit = () => (page.value ?? rulesView.value ?? studio).fit();

const toSheet = () => host.value?.focus({ preventScroll: true });

const playing = shallowRef<Game | null>(null);
const answers = ref<InstanceType<typeof AnswerPanel>>();
const answerSelection = computed(() => {
  if (!state.added || !state.selected || state.tool !== "select" || state.typing) return null;
  void state.revision;
  const leftOut = new Set(studio.document.play.leftOut);
  const repeats = new Set(state.added.again);
  const keys = state.selected.keys.filter((key) => leftOut.has(key) || !repeats.has(key));
  const count = keys.filter((key) => leftOut.has(key)).length;
  return keys.length ? { keys, count } : null;
});

function leaveOut(event: Event) {
  const selection = answerSelection.value;
  if (selection) studio.setPlay(omitMarks(studio.document.play, selection.keys, (event.target as HTMLInputElement).checked) ?? {});
}

const gridLabels = computed(() => {
  void state.revision;
  return gridNames(studio.document.grids);
});
const proposal = computed(() => {
  // Changing a reading changes no mark, so the list of additions can stay the same.
  void state.revision;
  // End already keeps track of what repeats Start, even on a sheet with thousands of marks.
  return propose(studio.document, new Set(state.added?.again));
});
let trial: { design: typeof studio.document; revision: number; game: Game } | undefined;
function play() {
  keepTyping();
  studio.rest();
  studio.holdSpace(false);
  studio.letGo();
  const design = studio.document;
  if (trial?.design !== design || trial.revision !== design.revision) {
    const tools = propose(design);
    if (needsReading(tools)) {
      reading.value = tools;
      asks.value = "reading";
      return;
    }
    trial = { design, revision: design.revision, game: tryDesign(design, tools) };
  }
  observer.disconnect();
  playing.value = trial.game;
  playingHere(design.id);
}

function decide(kind: "fills" | "borders", divide: boolean) {
  asks.value = null;
  studio.setReading(kind, divide);
  play();
}

function reviewAreas(finish: boolean) {
  asks.value = null;
  if (finish) studio.finishAreas(reading.value!.division!.remaining);
  void returnTo("end", true);
}

async function returnTo(view: Drawing | "rules", setup = false) {
  playingHere(null);
  playing.value = null;
  ruling.value = view === "rules";
  if (view !== "rules") studio.setDrawing(view);
  if (setup) {
    helpOpen.value = false;
    studio.choose("select");
    studio.escape();
  }
  await nextTick();
  observer.observe(host.value!);
  studio.resize();
  if (setup) answers.value?.focus();
  else if (!ruling.value) toSheet();
}

/** Lets a text field keep what was typed in it, as leaving it does, before the design is saved or left. */
function keepTyping() {
  if (types(document.activeElement)) (document.activeElement as HTMLElement).blur();
}

function openExport() {
  keepTyping();
  studio.rest();
  exporting.value = exportSettings(studio.document.id);
  studio.say("The page as the picture will show it");
}
async function closeExport() {
  if (!exporting.value) return;
  keepTyping();
  exporting.value = null;
  await backToSheet();
}
async function backToSheet() {
  await nextTick();
  if (ruling.value) return;
  pointed.value = clicked;
  toSheet();
}
function openRules() {
  keepTyping();
  studio.rest();
  exporting.value = null;
  ruling.value = true;
}
async function closeRules() {
  keepTyping();
  ruling.value = false;
  await backToSheet();
}
const switchExport = () => (exporting.value ? closeExport() : openExport());
function setExport(settings: Partial<ExportSettings>) {
  if (!exporting.value) return;
  exporting.value = { ...exporting.value, ...settings };
  keepExportSettings(studio.document.id, exporting.value);
}
/** Another design takes the place of this one, and is shown with the tools. */
async function begin(open: () => unknown) {
  const { document } = studio;
  await open();
  if (studio.document !== document) {
    exporting.value = null;
    ruling.value = false;
    proofs.stop();
    trial = undefined;
  }
}

async function askNew() {
  keepTyping();
  if (await studio.mayLeave()) asks.value = "design";
}
async function askOpen() {
  keepTyping();
  // The list has the last steps as well.
  await studio.keepNow();
  asks.value = "open";
}

const save = () => {
  keepTyping();
  void studio.save();
};

/**
 * New, Open, Save and Fit work everywhere, and the first three keep what was typed. The other keys belong to a text
 * field while it has the keyboard. A switch that was just clicked has it too, and must not keep the letters of the tools.
 */
function onKeydown(event: KeyboardEvent) {
  // The keys of an input method belong to it.
  if (playing.value || asks.value || event.isComposing || event.keyCode === 229) return;
  if (altGr(event)) return;
  const key = shortcutLetter(event);
  if (key === "tab") clicked = false;
  const run = (action: () => unknown) => {
    event.preventDefault();
    action();
  };
  if (key === "f1") return run(() => { helpOpen.value = !helpOpen.value; });
  if (instead.value) return onOtherKey(event, key, run);
  // A number takes up a ready-made tool of the toolset, 1 the first and 0 the tenth. With Alt it does so while the caret
  // shows as well, and writes the text first.
  const digit = numberKey(event);
  const picks = digit !== undefined && !takesText(event.target);
  const pick = () => studio.pick((Number(digit) + 9) % 10);
  if (event.altKey) {
    // Option and a number can type brackets and braces. Leave the text input in charge.
    if (mac && digit && studio.typingKeys) return;
    if (picks) return run(pick);
    if (key === "p") return run(play);
    if (key === "n") return run(askNew);
    if (key === "x") return run(switchDrawing);
    if (key === "u") return run(openRules);
    // R alone is a letter while the caret shows.
    return key === "r" && state.tool === "text" ? run(() => studio.turnSplit(event.shiftKey)) : undefined;
  }
  if (event.ctrlKey || event.metaKey) {
    if (key === "s") return run(save);
    if (key === "o") return run(askOpen);
    if (key === "0") return run(fit);
    if (key === "e") return run(openExport);
    if (takesText(event.target)) return;
    if (key === "z") return run(() => (event.shiftKey ? studio.redo() : studio.undo()));
    if (key === "y") return run(() => studio.redo());
    // While a text is typed, it is taken and not the drawing.
    if (key === "a" && studio.typingKeys) return run(() => { if (studio.keysToCaret()) studio.takeText(); });
    if (key === "a" && state.tool === "select") return run(() => studio.takeAll());
    if (key === "d" && state.tool === "select") return run(() => studio.duplicate());
    return;
  }
  const caretTakes = studio.typingKeys && (event.target === caretField.value || (forCaret(event) && studio.keysToCaret()));
  if (picks && !event.shiftKey && !caretTakes) return run(pick);
  // Enter keeps what was typed in a field, and the keys belong to the tools again.
  if (key === "enter" && event.target instanceof HTMLInputElement && takesText(event.target)) return run(keepTyping);
  // While the caret shows, every character is text and never a shortcut.
  if (caretTakes) {
    if (studio.caretKey(event.key, event.shiftKey)) event.preventDefault();
    return;
  }
  const onSheet = event.target === host.value;
  const nowhere = event.target === document.body;
  // From a control that was reached with Tab, Esc goes back to the sheet.
  if (key === "escape" && !clicked && !onSheet && !nowhere && !event.defaultPrevented) return run(toSheet);
  // A slider has no use for Delete, and it has the keyboard after a look was changed with it.
  if ((key === "delete" || key === "backspace") && state.tool === "select" && !takesText(event.target)) return run(() => studio.deleteSelected());
  if (keepsKey(event.target, key)) return;
  if (key === " " && (onSheet || nowhere)) return run(() => studio.holdSpace(true));
  // The first Esc drops what is being drawn. The next one leaves the sheet, so that Tab reaches the controls.
  if (key === "escape") return studio.escape() ? event.preventDefault() : onSheet ? host.value?.blur() : undefined;
  if (key === "home") return run(() => studio.home());
  if (key === "+" || key === "=") return run(() => zoom(1));
  if (key === "-") return run(() => zoom(-1));
  if ((onSheet || nowhere) && studio.sheetKey(event.key, event.shiftKey)) {
    event.preventDefault();
    // With Text the caret's field has the keyboard by now.
    if (nowhere && document.activeElement === document.body) toSheet();
    return;
  }
  if ((key === "pageup" || key === "pagedown") && state.tool === "select") return run(() => studio.arrange(key === "pageup" ? 1 : -1));
  if (key === "r" && state.tool === "select") return run(() => studio.turnSelected(event.shiftKey));
  if (key === "r" && state.tool === "symbol") return run(() => studio.turnSymbol(event.shiftKey));
  if (key === "r" && (state.tool === "fill" || state.tool === "text")) return run(() => studio.turnSplit(event.shiftKey));
  if (key === "x" && !event.shiftKey) return run(switchDrawing);
  if (key === "u" && !event.shiftKey) return run(openRules);
  if (key === "i" && !event.shiftKey) return run(() => { if (!event.repeat) studio.copyLook(true); });
  const chosen = TOOLS.find((entry) => entry.key.toLowerCase() === key);
  if (chosen) run(() => studio.choose(chosen.id));
}
/** The keys while the rules or a page for export show: those of the top bar, and Esc to go back. */
function onOtherKey(event: KeyboardEvent, key: string, run: (action: () => unknown) => void) {
  const rules = instead.value === "rules";
  if (key === "escape") {
    // The text for the player has used it.
    if (event.defaultPrevented) return;
    if (takesText(event.target)) return run(keepTyping);
    // It closes a list that is open, and nobody can tell whether it was.
    if (event.target instanceof HTMLSelectElement) return (event.target as HTMLSelectElement).blur();
    return run(() => (rules ? rulesView.value!.escape() || closeRules() : closeExport()));
  }
  if (event.altKey) return key === "n" ? run(askNew) : key === "x" ? run(switchDrawing) : key === "u" ? run(rules ? closeRules : openRules) : key === "p" && rules ? run(play) : undefined;
  if (event.ctrlKey || event.metaKey) {
    if (key === "s") return run(save);
    if (key === "o") return run(askOpen);
    if (key === "e") return run(switchExport);
    if (key === "0") return run(fit);
    // A search that is still empty has nothing of its own to undo.
    if (takesText(event.target) && !(event.target as HTMLElement).matches('[type="search"]:placeholder-shown')) return;
    if (key === "z") return run(() => (event.shiftKey ? studio.redo() : studio.undo()));
    return key === "y" ? run(() => studio.redo()) : undefined;
  }
  if (key === "enter" && event.target instanceof HTMLInputElement && takesText(event.target)) return run(keepTyping);
  if (keepsKey(event.target, key)) return;
  if (key === "+" || key === "=") return run(() => zoom(1));
  if (key === "-") return run(() => zoom(-1));
  if (key === "home") return run(fit);
  if (key === "x") return run(switchDrawing);
  if (key === "u") return run(rules ? closeRules : openRules);
}
function onKeyup(event: KeyboardEvent) {
  if (playing.value) return;
  if (event.key === " ") studio.holdSpace(false);
  studio.releaseKey(event.key);
}
const MODIFIERS = ["Shift", "Alt", "Control", "Meta"];
const onModifier = (event: KeyboardEvent) => {
  if (playing.value || !MODIFIERS.includes(event.key)) return;
  // Alt pressed and let go during a drag turns a line straight and back. It must not then also open the browser's menu.
  if (studio.hold(event) && event.key === "Alt") event.preventDefault();
};
/** The window does not hear of keys that are let go elsewhere. */
function onBlur() {
  studio.holdSpace(false);
  studio.letGo();
}
/** The clipboard is for marks, but for what a field, the caret or some words on the page that are selected have to do with it. */
function onClipboard(event: ClipboardEvent) {
  if (playing.value || asks.value || instead.value || event.defaultPrevented || takesText(event.target)) return;
  if (event.type === "paste") return studio.pasteCopied(event);
  if (state.tool !== "select" || event.target === caretField.value) return;
  if (document.getSelection()?.isCollapsed ?? true) studio.copySelected(event, event.type === "cut");
}
const onBeforeUnload = (event: BeforeUnloadEvent) => {
  keepTyping();
  if (studio.unsaved) event.preventDefault();
  studio.handOver();
};

function onPress(event: PointerEvent) {
  pointed.value = true;
  // Leaves a text field before anything is drawn. A press of Text gives the keyboard to the caret instead.
  if (!writesHere(event)) host.value?.focus({ preventScroll: true });
  studio.press(event);
}
const writesHere = (event: MouseEvent) => state.tool === "text" && event.button === 0 && !state.panning;
/** The caret keeps the keyboard while the sheet is pressed with Text. */
function onMouseDown(event: MouseEvent) {
  if (writesHere(event)) event.preventDefault();
}

const observer = new ResizeObserver(() => studio.resize());
const listeners = new AbortController();
onMounted(() => {
  const { signal } = listeners;
  studio.show(host.value!);
  studio.attachField(caretField.value ?? null);
  takeInput();
  // Vue would make it passive, and then the page would zoom as well.
  host.value!.addEventListener("wheel", (event) => studio.wheel(event), { passive: false, signal });
  window.addEventListener("beforeunload", onBeforeUnload, { signal });
  document.addEventListener("visibilitychange", () => { if (document.hidden) void studio.keepNow(); }, { signal });
  // Another window has kept a tool.
  window.addEventListener("storage", () => studio.readMyTools(), { signal });
  if (props.first && wasPlaying(studio.document.id)) play();
});

// Keep the design safe on unload even while Player is in front. Only the visible editor takes input.
let input: AbortController | undefined;
function takeInput() {
  if (input) return;
  input = new AbortController();
  const { signal } = input;
  if (!playing.value) observer.observe(host.value!);
  window.addEventListener("keydown", onKeydown, { signal });
  window.addEventListener("keyup", onKeyup, { signal });
  for (const type of ["keydown", "keyup"] as const) window.addEventListener(type, onModifier, { signal });
  for (const type of ["copy", "cut", "paste"] as const) window.addEventListener(type, onClipboard, { signal });
  window.addEventListener("pointerdown", () => { clicked = true; }, { signal, capture: true });
  window.addEventListener("blur", onBlur, { signal });
}
onActivated(takeInput);
onDeactivated(() => {
  input?.abort();
  input = undefined;
  observer.disconnect();
  onBlur();
  studio.rest();
  void studio.keepNow();
});
onBeforeUnmount(() => {
  input?.abort();
  observer.disconnect();
  listeners.abort();
  studio.close();
});
</script>

<template>
  <Player v-if="playing" :game="playing" :designer-view="studio.viewport" @leave="returnTo" />
  <div v-show="!playing" class="studio" :class="{ 'with-help': helpOpen, folded, 'on-end': drawing === 'end' && instead !== 'rules' }">
    <header class="top">
      <h1 class="hidden">{{ title || "Untitled puzzle" }}</h1>
      <ModeSwitch />
      <button v-if="!instead" type="button" class="only-icon" aria-label="Toolset" :title="folded ? 'Show the toolset' : 'Fold the toolset away'" :aria-pressed="!folded" @click="folded = !folded">
        <Icon name="toolset" />
      </button>
      <button type="button" :title="`New (${altName}+N)`" @click="askNew"><Icon name="new" /><span>New</span></button>
      <button type="button" title="Open (Ctrl+O)" @click="askOpen"><Icon name="open" /><span>Open</span></button>
      <button type="button" title="Save (Ctrl+S)" @click="save"><Icon name="save" /><span>Save</span></button>
      <button type="button" title="Export a picture (Ctrl+E)" :aria-pressed="exporting !== null" @click="switchExport"><Icon name="export" /><span>Export</span></button>
      <span class="rule" />
      <button type="button" class="only-icon" aria-label="Undo" title="Undo (Ctrl+Z)" :disabled="!state.canUndo" @click="studio.undo()"><Icon name="undo" /></button>
      <button type="button" class="only-icon" aria-label="Redo" title="Redo (Ctrl+Y)" :disabled="!state.canRedo" @click="studio.redo()"><Icon name="redo" /></button>
      <span class="title">
        <input
          v-model="title"
          aria-label="Title"
          placeholder="Untitled puzzle"
          :size="Math.max(14, title.length)"
          @change="studio.setTitle(title)"
        />
        <small :title="kept.title" :aria-busy="state.keeping && state.kept !== 'refused'">{{ kept.words }}</small>
      </span>
      <span class="drawings" role="group" aria-label="Drawing">
        <button
          v-for="{ id, name, title } in DRAWINGS"
          :key="id"
          type="button"
          :class="id"
          :title="`${title} (${state.typing ? altName + '+X' : 'X'})`"
          :aria-pressed="drawing === id && instead !== 'rules'"
          aria-keyshortcuts="X Alt+X"
          @click="showDrawing(id)"
        ><Icon :name="id" />{{ name }}</button>
        <button type="button" class="to-rules" :title="`What the player reads, and what the marks mean (${state.typing ? altName + '+U' : 'U'})`" :aria-pressed="instead === 'rules'" aria-keyshortcuts="U Alt+U" @click="openRules"><Icon name="numbers" />Rules</button>
        <button v-if="!exporting" type="button" class="play" :title="`Play this puzzle (${altName}+P)`" aria-keyshortcuts="Alt+P" aria-pressed="false" @click="play"><Icon name="play" />Play</button>
      </span>
      <span class="rule" />
      <button type="button" class="only-icon" aria-label="Zoom out" title="Zoom out (-)" @click="zoom(-1)"><Icon name="minus" /></button>
      <output class="zoom" aria-label="Zoom">{{ Math.round((instead === "export" ? pageZoom : instead ? rulesZoom : state.zoom) * 100) }}%</output>
      <button type="button" class="only-icon" aria-label="Zoom in" title="Zoom in (+)" @click="zoom(1)"><Icon name="plus" /></button>
      <button type="button" title="Show everything (Ctrl+0)" @click="fit"><Icon name="fit" /><span>Fit</span></button>
      <button v-if="!instead" type="button" title="Show the main grid (Home)" @click="studio.home()"><Icon name="home" /><span>Home</span></button>
      <button type="button" title="Help (F1)" :aria-pressed="helpOpen" @click="helpOpen = !helpOpen"><Icon name="help" /><span>Help</span></button>
    </header>

    <main>
      <nav class="rail" aria-label="Tools" :inert="instead !== null">
        <button
          v-for="entry in TOOLS"
          :key="entry.id"
          type="button"
          :title="`${entry.name} (${entry.key})`"
          :aria-pressed="entry.id === state.tool"
          :aria-keyshortcuts="entry.key"
          @click="studio.choose(entry.id)"
        ><Icon :name="entry.icon" /><span>{{ entry.name }}</span><kbd aria-hidden="true">{{ entry.key }}</kbd></button>
      </nav>

      <ToolsetColumn
        v-if="!folded"
        :inert="instead !== null"
        :toolsets="sets"
        :current="state.toolset"
        :using="inUse"
        :typing="state.typing"
        :own="state.myTool"
        :name-for="nameFor"
        :tool="state.tool"
        @use="studio.use($event)"
        @toolset="studio.showToolset($event)"
        @keep="studio.keepTool($event)"
        @rename="studio.renameTool($event)"
        @remove="studio.removeTool()"
      />

      <div
        ref="host"
        class="sheet"
        :inert="instead !== null"
        :class="[state.tool, { panning: state.panning, pointed, pipette: state.pipette !== null || state.looking !== null, gripped: state.gripped, copying: state.copying }]"
        tabindex="0"
        role="application"
        aria-label="Sheet"
        aria-describedby="where"
        @pointerdown="onPress"
        @pointermove="studio.move($event)"
        @pointerup="studio.release($event)"
        @pointercancel="studio.release($event)"
        @lostpointercapture="studio.release($event)"
        @pointerleave="studio.leave()"
        @mousedown="onMouseDown"
        @dblclick="studio.doubleClick($event)"
        @contextmenu.prevent
        @blur="pointed = false"
      />

      <div v-if="state.drawing === 'end'" class="end" :inert="instead !== null">
        <p class="end-tab">
          <strong>End</strong>
          {{ state.onlyEnd ? "only what it adds · Start is hidden" : "the solved puzzle · Start is underneath and locked" }}
          <button type="button" :aria-pressed="state.onlyEnd" @click="studio.showOnlyEnd(!state.onlyEnd)">{{ state.onlyEnd ? "Show Start again" : "Show only what End adds" }}</button>
        </p>
      </div>

      <textarea
        ref="caretField"
        class="caret-field"
        :style="state.caret ? { left: `${state.caret.left}px`, top: `${state.caret.top}px`, height: `${state.caret.height}px`, fontSize: `${0.8 * state.caret.height}px` } : undefined"
        aria-label="Text at the caret"
        aria-describedby="where"
        tabindex="-1"
        autocomplete="off"
        autocapitalize="off"
        spellcheck="false"
        rows="1"
        @input="studio.caretInput()"
        @compositionstart="studio.compose(true)"
        @compositionend="studio.compose(false)"
        @paste="studio.caretPaste($event)"
        @blur="studio.caretBlur()"
      />

      <div v-if="state.pipette?.at && state.pipette.ink" class="doing" :style="beside(state.pipette.at)" aria-hidden="true">
        <span class="taking">
          <i :style="{ background: state.pipette.ink }" />{{ state.pipette.ink }}
        </span>
      </div>
      <div v-if="state.looking?.at && state.looking.words" class="doing" :style="beside(state.looking.at)" aria-hidden="true"><span>{{ state.looking.words }}</span></div>
      <div v-if="state.doing" class="doing" :style="beside(state.doing.at)" aria-hidden="true"><span>{{ state.doing.words }}</span></div>

      <ExportView
        v-if="exporting"
        ref="page"
        v-model:zoom="pageZoom"
        :document="studio.document"
        :revision="state.revision"
        :title="state.title"
        :rules="state.rules"
        :settings="exporting"
        @change="setExport($event)"
        @say="studio.say($event)"
        @close="closeExport"
      />
      <RulesView
        v-else-if="ruling"
        :key="studio.document.id"
        ref="rulesView"
        v-model:zoom="rulesZoom"
        :document="studio.document"
        :revision="state.revision"
        :rules="state.rules"
        :proofs="proofs"
        :toolsets="sets"
        @write="studio.writeRules($event)"
        @done="studio.rulesWritten()"
        @read="(kind, divide) => studio.setReading(kind, divide)"
        @setup="returnTo('end', true)"
      />
      <aside v-else class="panel" aria-label="Settings">
        <section @change="studio.settleLook()" @click="studio.settleLook()" @lostpointercapture="studio.settleLook()" @keyup="studio.settleLook()">
          <h2>
            <span class="eyebrow">{{ eyebrow }}</span>{{ state.selected ? `${tool.name} · ${state.selected.words}` : tool.name }}
            <button type="button" class="ask" :aria-label="`Help for ${tool.name}`" title="Help (F1)" :aria-pressed="helpOpen" @click="helpOpen = !helpOpen">?</button>
          </h2>
          <label v-if="answerSelection" class="leave-out">
            <input type="checkbox" aria-label="Leave out of answer" :checked="answerSelection.count === answerSelection.keys.length"
              :indeterminate="answerSelection.count > 0 && answerSelection.count < answerSelection.keys.length"
              @change="leaveOut" @keydown.esc.stop.prevent="studio.escape(); toSheet()" />
            Leave out of answer
            <small v-if="answerSelection.count">{{ answerSelection.count }} of {{ answerSelection.keys.length }} left out. Esc shows Answer tools.</small>
            <small v-else>The marks stay in End.</small>
          </label>
          <svg v-if="sample" class="sample" :viewBox="sample.box" aria-hidden="true"><Shapes :shapes="sample.shapes" /></svg>
          <button
            v-if="draws(state.tool) || state.tool === 'select'"
            type="button"
            class="copy-look"
            aria-keyshortcuts="I"
            title="Then click a mark to draw more like it, or to give its look to what is selected. Or hold I and click"
            :aria-pressed="state.looking !== null"
            @click="studio.copyLook()"
          ><Icon name="look" />Copy a look<kbd v-if="!state.typing" aria-hidden="true">I</kbd></button>
          <div v-if="state.selected?.kinds.length" class="sorts" role="group" aria-label="Select only">
            <button v-for="{ kind, words } in state.selected.kinds" :key="kind" type="button" :title="`Select only the ${words}`" @click="studio.takeOnly(kind)">{{ words }}</button>
          </div>
          <LookSettings
            v-if="using"
            :key="state.selected ? 'selected' : 'next'"
            :using="using"
            :own="state.colours"
            :placed="state.selected !== null"
            @change="state.selected ? studio.restyle($event) : studio.setLook($event)"
            @turn="studio.turnSplit($event)"
          />
          <EraserSettings v-else-if="state.tool === 'eraser'" :erases="state.eraser" @change="studio.setErases($event)" />
          <GridSettings
            v-else-if="setsGrid && state.grid"
            :grid="state.grid"
            :grids="state.grids"
            :beside="state.beside"
            :chosen="state.clues"
            :own="state.colours"
            @edit="studio.editGrid($event)"
            @mix="studio.mixGrid($event)"
            @settle="studio.settleMix()"
            @choose="studio.chooseClues($event)"
            @shape="studio.chooseGrid($event)"
            @add="asks = 'grid'"
          />
        </section>
        <SelectedPanel
          v-if="state.tool === 'select'"
          :here="state.here"
          :selected="state.selected !== null"
          :sharing="state.selected?.sharing ?? null"
          :other="state.drawing === 'start' ? 'end' : 'start'"
          @take="(key, more) => studio.take(key, more)"
          @same="studio.takeSameLook()"
          @duplicate="studio.duplicate()"
          @arrange="studio.arrange($event)"
          @share="studio.share($event)"
          @move="studio.moveToOther()"
          @remove="studio.deleteSelected()"
        />
        <AnswerPanel v-if="state.added && !state.selected" ref="answers" :proposal="proposal" :using="using" :repeats="state.added.again.length" :names="gridLabels"
          @take="studio.takeAdded($event)" @read="(kind, divide) => studio.setReading(kind, divide)" @change="studio.setPlay($event)"
          @show="studio.showStartKeys($event)" />
        <AddedPanel v-if="state.added" :added="state.added" @take="studio.takeAdded($event)" />
      </aside>
      <HelpPanel v-if="helpOpen" class="panel" :tool="state.tool" :instead="instead" @choose="studio.choose($event)" @close="helpOpen = false" />
    </main>

    <footer class="status">
      <div class="hints">
        <span v-for="hint in hints" :key="hint.does" class="hint" :class="{ held: hint.held && state.shift }">
          <kbd v-for="key in hint.keys" :key="key">{{ key === "Alt" ? altName : key }}</kbd>{{ (state.shift && hint.held) || hint.does }}
        </span>
      </div>
      <span role="status" class="message">{{ state.message }}</span>
      <strong class="drawing">{{ instead === "rules" ? "Rules" : `${exporting ? "Export · " : ""}${drawing === "end" ? "End" : "Start"}` }}</strong>
      <span id="where" class="where" :title="instead ? '' : where" :aria-live="state.byKeyboard ? 'polite' : 'off'">{{ instead ? "" : where }}</span>
    </footer>

    <NewDialog v-if="asks === 'design'" @create="(size, clues, _unit, look) => begin(() => studio.create(size, clues, look))" @close="asks = null" />
    <ReadingDialog v-else-if="asks === 'reading' && reading" :document="studio.document" :tools="reading" @read="decide" @review="reviewAreas" @close="asks = null" />
    <NewDialog
      v-else-if="asks === 'grid' && state.grid"
      :beside="{ kind: state.grid.kind, unit: state.grid.unit, look: state.grid.look }"
      @create="(size, clues, unit) => studio.addGrid(size, clues, unit)"
      @close="asks = null"
    />
    <OpenDialog v-else-if="asks === 'open'" :store="store" :here="studio.document.id" @open="begin(() => studio.openKept($event))" @file="begin(() => studio.openFile())" @close="asks = null" />
  </div>
</template>
