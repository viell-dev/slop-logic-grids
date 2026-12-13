<script setup lang="ts">
import { computed, nextTick, onMounted, ref, useId } from "vue";
import {
  countCells,
  countsOf,
  MAX_COUNT,
  runsOf,
  type Color,
  type CountClue,
  type CountDisplay,
  type CountTarget,
  type Puzzle,
} from "../engine";
import { cellCount, cellName, columnName, holeSet } from "../model/geometry";
import AppIcon from "./AppIcon.vue";
import CountPicker from "./CountPicker.vue";
import { countColorText, countSymbol, pathText, type LineKind } from "./countClues";
import { pathProblem, type PathBoard } from "./countPath";
import "./board-areas.css";
import "./board-counts.css";
import "./count-editor.css";

/**
 * Adds or changes one count clue: where it counts (a row, a column, or a path drawn on the dialog's
 * own board), which color, how many, and how it is shown. Saving sends the whole clue; a number larger
 * than its target is kept with a warning. Escape ends a drag in progress before it cancels.
 */
const props = defineProps<{
  puzzle: Puzzle;
  /** The clue's position in the puzzle, or `null` for a new clue. */
  index: number | null;
  /** A cell to start a new path from, such as the one C was pressed on. */
  start?: number | null;
}>();
const emit = defineEmits<{ save: [clue: CountClue]; remove: []; cancel: [] }>();

const id = useId();
const dialog = ref<HTMLDialogElement | null>(null);
const picker = ref<InstanceType<typeof CountPicker> | null>(null);
const input = ref<HTMLInputElement | null>(null);

const counts = computed(() => countsOf(props.puzzle));
const existing = computed<CountClue | null>(() => (props.index === null ? null : (counts.value[props.index] ?? null)));
const others = computed(() => counts.value.filter((_, position) => position !== props.index));
const ink = computed<Color | null>(() => runsOf(props.puzzle)?.ink ?? null);
const width = computed(() => props.puzzle.width);

// ----- The draft: every part of the clue, kept apart until saved -----

const initial = existing.value;
const startCell = props.start ?? null;
const kind = ref<LineKind | "path">(initial?.target.kind ?? (startCell === null ? "row" : "path"));
const line = ref(
  initial !== null && initial.target.kind !== "path"
    ? initial.target.index
    : startCell === null
      ? 0
      : Math.floor(startCell / props.puzzle.width),
);
const path = ref<number[]>(initial?.target.kind === "path" ? [...initial.target.cells] : startCell === null ? [] : [startCell]);
const color = ref<Color>(initial?.color ?? "blue");
const text = ref(String(initial?.count ?? 1));
const lineDisplay = ref<"start" | "end">(initial?.display === "end" ? "end" : "start");
const pathDisplay = ref<"solid" | "dashed">(initial?.display === "dashed" ? "dashed" : "solid");
const message = ref("");
/** Set when the author tried to save a clue that is not complete, which stresses why. */
const refused = ref(false);

const holes = computed(() => holeSet(props.puzzle));
const board = computed<PathBoard>(() => ({
  width: props.puzzle.width,
  height: props.puzzle.height,
  active: (cell) => cell >= 0 && cell < cellCount(props.puzzle) && !holes.value.has(cell),
}));

const display = computed<CountDisplay>(() => (kind.value === "path" ? pathDisplay.value : lineDisplay.value));
const target = computed<CountTarget>(() =>
  kind.value === "path" ? { kind: "path", cells: [...path.value] } : { kind: kind.value, index: line.value },
);
const targetCells = computed(() => countCells(props.puzzle, target.value));

type Parsed = { ok: true; value: number } | { ok: false; message: string };
const parsed = computed<Parsed>(() => {
  const value = text.value.trim();
  if (value === "") return { ok: false, message: `Type a number from 0 to ${MAX_COUNT}.` };
  if (!/^\d+$/.test(value)) return { ok: false, message: "Type a whole number of cells." };
  const number = Number(value);
  if (number > MAX_COUNT) return { ok: false, message: `Counts go from 0 to ${MAX_COUNT}.` };
  return { ok: true, value: number };
});
const shown = computed(() => (parsed.value.ok ? parsed.value.value : (existing.value?.count ?? 0)));

const where = computed(() => {
  if (kind.value === "path") {
    if (path.value.length === 0) return "No path yet.";
    return `Path ${pathText(width.value, path.value)}, ${path.value.length} ${path.value.length === 1 ? "cell" : "cells"}.`;
  }
  const name = kind.value === "row" ? `Row ${line.value + 1}` : `Column ${columnName(line.value)}`;
  const cells = targetCells.value;
  if (cells.length === 0) return `${name} has no active cells, so only 0 can hold.`;
  return `${name}: ${cells.length} active ${cells.length === 1 ? "cell" : "cells"} (${cells.map((cell) => cellName(width.value, cell)).join(", ")}).`;
});

const problem = computed(() => (kind.value === "path" ? pathProblem(board.value, path.value) : null));

const status = computed<{ tone: "ok" | "warn" | "bad"; text: string }>(() => {
  if (problem.value !== null) return { tone: refused.value ? "bad" : "warn", text: problem.value };
  const value = parsed.value;
  if (!value.ok) return { tone: refused.value ? "bad" : "warn", text: value.message };
  const size = targetCells.value.length;
  const colorText = countColorText(color.value, ink.value);
  if (value.value > size) {
    return {
      tone: "warn",
      text: `${value.value} is more than the ${size} ${size === 1 ? "cell" : "cells"} counted here, so the puzzle will have no answer.`,
    };
  }
  return { tone: "ok", text: `Exactly ${value.value} of these ${size} ${size === 1 ? "cell" : "cells"} must be ${colorText}.` };
});

const COLORS: readonly Color[] = ["blue", "yellow"];
const colorLabel = (value: Color): string => {
  const symbol = countSymbol(value, ink.value);
  return symbol === value ? `${value.charAt(0).toUpperCase()}${value.slice(1)}` : `${symbol === "ink" ? "Ink" : "Background"} (${value})`;
};
const lineChoices = computed(() =>
  kind.value === "column"
    ? [
        { value: "start" as const, label: "Above" },
        { value: "end" as const, label: "Below" },
      ]
    : [
        { value: "start" as const, label: "Left" },
        { value: "end" as const, label: "Right" },
      ],
);
const lineCount = computed(() => (kind.value === "column" ? props.puzzle.width : props.puzzle.height));
const lineOptions = computed(() =>
  Array.from({ length: lineCount.value }, (_, index) => ({
    value: index,
    label: kind.value === "column" ? `Column ${columnName(index)}` : `Row ${index + 1}`,
  })),
);

function setKind(next: LineKind | "path"): void {
  if (kind.value === next) return;
  // Switching between a row and a column keeps the line through the same cell where it can.
  const cell = kind.value === "path" ? path.value.at(-1) : null;
  kind.value = next;
  if (next !== "path") {
    const limit = next === "row" ? props.puzzle.height : props.puzzle.width;
    if (cell !== null && cell !== undefined) line.value = next === "row" ? Math.floor(cell / width.value) : cell % width.value;
    line.value = Math.min(line.value, limit - 1);
  }
  refused.value = false;
  message.value = "";
}

function setLine(index: number): void {
  line.value = index;
  refused.value = false;
}

function setPath(cells: number[]): void {
  path.value = cells;
  refused.value = false;
}

function reverse(): void {
  if (path.value.length < 2) return;
  path.value = [...path.value].reverse();
  message.value = `Path reversed. It now starts at ${cellName(width.value, path.value[0]!)}.`;
}

function startOver(): void {
  path.value = [];
  message.value = "Path cleared. Draw it again.";
}

function step(delta: number): void {
  const base = parsed.value.ok ? parsed.value.value : shown.value;
  text.value = String(Math.min(MAX_COUNT, Math.max(0, base + delta)));
  refused.value = false;
}

function onInputKeydown(event: KeyboardEvent): void {
  if (event.altKey || event.ctrlKey || event.metaKey) return;
  const delta = event.key === "ArrowUp" ? 1 : event.key === "ArrowDown" ? -1 : 0;
  if (delta === 0) return;
  event.preventDefault();
  step(delta);
}

// ----- Closing -----

let answered = false;

function finish(then: () => void): void {
  if (answered) return;
  answered = true;
  picker.value?.cancelStroke();
  // Closing first returns focus to the control that opened the dialog.
  dialog.value?.close();
  then();
}

function save(): void {
  const value = parsed.value;
  if (problem.value !== null || !value.ok) {
    refused.value = true;
    if (!value.ok) {
      input.value?.focus();
      input.value?.select();
    }
    return;
  }
  const clue: CountClue = { color: color.value, count: value.value, target: target.value, display: display.value };
  finish(() => emit("save", clue));
}

function remove(): void {
  finish(() => emit("remove"));
}

function cancel(): void {
  finish(() => emit("cancel"));
}

/** Escape ends a drag on the board first; otherwise it cancels at once, like every other dialog. */
function onDialogCancel(): void {
  if (picker.value?.cancelStroke()) return;
  cancel();
}

// A modal dialog keeps the rest of the page inert, so the puzzle cannot change while it is open.
onMounted(async () => {
  dialog.value?.showModal();
  await nextTick();
  dialog.value?.querySelector<SVGElement>('.count-picker [tabindex="0"]')?.focus();
});
</script>

<template>
  <dialog
    ref="dialog"
    class="confirm count-editor"
    :aria-labelledby="`${id}-title`"
    :aria-describedby="`${id}-help`"
    data-testid="count-editor"
    @cancel.prevent="onDialogCancel"
    @close="cancel"
  >
    <h2 :id="`${id}-title`" class="confirm__title count-editor__title">
      <AppIcon name="count" /> {{ index === null ? "Add a count" : `Count #${index + 1}` }}
    </h2>
    <p :id="`${id}-help`" class="hint count-editor__help">
      Exactly this many of the chosen cells must have the color. Count a whole row or column, or draw a path
      through neighboring cells. Counts may overlap other clues.
    </p>
    <form class="count-editor__form" novalidate @submit.prevent="save">
      <div class="count-editor__field">
        <span :id="`${id}-kind`" class="count-editor__label">Count the cells of</span>
        <div class="segmented" role="group" :aria-labelledby="`${id}-kind`" data-testid="count-kind">
          <button type="button" :aria-pressed="kind === 'row'" @click="setKind('row')">Row</button>
          <button type="button" :aria-pressed="kind === 'column'" @click="setKind('column')">Column</button>
          <button type="button" :aria-pressed="kind === 'path'" @click="setKind('path')">Path</button>
        </div>
      </div>

      <div class="count-editor__frame">
        <CountPicker
          ref="picker"
          :puzzle="puzzle"
          :kind="kind"
          :line="line"
          :cells="path"
          :color="color"
          :count="shown"
          :display="display"
          :ink="ink"
          :others="others"
          @line="setLine"
          @path="setPath"
          @message="message = $event"
        />
      </div>
      <p class="count-editor__where" data-testid="count-where">{{ where }}</p>
      <p class="visually-hidden" aria-live="polite" data-testid="count-message">{{ message }}</p>
      <div v-if="kind === 'path'" class="count-editor__path-actions">
        <button type="button" class="button button--quiet" :disabled="path.length < 2" data-testid="reverse-path" @click="reverse">
          Reverse
        </button>
        <button type="button" class="button button--quiet" :disabled="path.length === 0" data-testid="clear-path" @click="startOver">
          <AppIcon name="erase" /> Start over
        </button>
      </div>
      <div v-else class="count-editor__field">
        <label :for="`${id}-line`" class="count-editor__label">{{ kind === "row" ? "Row" : "Column" }}</label>
        <select :id="`${id}-line`" class="count-editor__select" :value="line" data-testid="count-line" @change="setLine(Number(($event.target as HTMLSelectElement).value))">
          <option v-for="option in lineOptions" :key="option.value" :value="option.value">{{ option.label }}</option>
        </select>
      </div>

      <div class="count-editor__field">
        <span :id="`${id}-color`" class="count-editor__label">Color</span>
        <div class="segmented segmented--two" role="group" :aria-labelledby="`${id}-color`" data-testid="count-color">
          <button v-for="value in COLORS" :key="value" type="button" :aria-pressed="color === value" @click="color = value">
            <AppIcon :name="countSymbol(value, ink) === 'ink' ? 'ink' : countSymbol(value, ink) === 'background' ? 'background' : value" />
            {{ colorLabel(value) }}
          </button>
        </div>
      </div>

      <div class="count-editor__field">
        <label :for="`${id}-count`" class="count-editor__label">How many</label>
        <div class="clue-editor__field">
          <button type="button" class="stepper__button" aria-label="Fewer cells" :disabled="parsed.ok && parsed.value <= 0" @click="step(-1)">
            −
          </button>
          <input
            :id="`${id}-count`"
            ref="input"
            v-model="text"
            class="clue-editor__input tabular"
            type="text"
            inputmode="numeric"
            enterkeyhint="done"
            autocomplete="off"
            spellcheck="false"
            :aria-invalid="(refused && !parsed.ok) || undefined"
            :aria-describedby="`${id}-status`"
            data-testid="count-input"
            @input="refused = false"
            @keydown="onInputKeydown"
          />
          <button type="button" class="stepper__button" aria-label="More cells" :disabled="parsed.ok && parsed.value >= MAX_COUNT" @click="step(1)">
            +
          </button>
        </div>
      </div>

      <div class="count-editor__field">
        <span :id="`${id}-display`" class="count-editor__label">{{ kind === "path" ? "Line" : "Label" }}</span>
        <div v-if="kind === 'path'" class="segmented segmented--two" role="group" :aria-labelledby="`${id}-display`" data-testid="count-display">
          <button type="button" :aria-pressed="pathDisplay === 'solid'" @click="pathDisplay = 'solid'">
            <svg class="count-editor__sample count-sample" viewBox="0 0 28 12" aria-hidden="true">
              <path class="count-sample__casing" d="M4 6h20" /><path class="count-sample__line" d="M4 6h20" />
            </svg>
            Solid
          </button>
          <button type="button" :aria-pressed="pathDisplay === 'dashed'" @click="pathDisplay = 'dashed'">
            <svg class="count-editor__sample count-sample count-sample--dashed" viewBox="0 0 28 12" aria-hidden="true">
              <path class="count-sample__casing" d="M4 6h20" /><path class="count-sample__line" d="M4 6h20" />
            </svg>
            Dashed
          </button>
        </div>
        <div v-else class="segmented segmented--two" role="group" :aria-labelledby="`${id}-display`" data-testid="count-display">
          <button
            v-for="choice in lineChoices"
            :key="choice.value"
            type="button"
            :aria-pressed="lineDisplay === choice.value"
            @click="lineDisplay = choice.value"
          >
            {{ choice.label }}
          </button>
        </div>
      </div>

      <p
        :id="`${id}-status`"
        class="clue-editor__status"
        :data-state="status.tone"
        :role="status.tone === 'bad' ? 'alert' : undefined"
        data-testid="count-status"
      >
        <AppIcon v-if="status.tone !== 'ok'" name="alert" />
        {{ status.text }}
      </p>
      <div class="confirm__actions count-editor__actions">
        <button v-if="index !== null" type="button" class="button button--quiet count-editor__remove" data-testid="remove-count-clue" @click="remove">
          <AppIcon name="erase" /> Remove
        </button>
        <button type="button" class="button button--quiet" @click="cancel">Cancel</button>
        <button
          type="submit"
          class="button button--primary"
          data-testid="save-count"
          :aria-disabled="problem !== null || !parsed.ok"
        >
          <AppIcon name="check" /> {{ index === null ? "Add" : "Save" }}
        </button>
      </div>
    </form>
  </dialog>
</template>
