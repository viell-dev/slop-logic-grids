<script setup lang="ts">
import { computed, nextTick, onMounted, ref, useId } from "vue";
import type { Puzzle } from "../engine";
import { columnName, type RunLine } from "../model/geometry";
import { runsOf } from "../model/puzzle";
import {
  allLines,
  clueFits,
  clueOf,
  clueSpan,
  isCompactLine,
  lineLength,
  lineSegments,
  parseRunText,
  runText,
  type LineRef,
  type ParsedLine,
} from "../model/runClues";
import AppIcon from "./AppIcon.vue";

const props = defineProps<{
  puzzle: Puzzle;
  /** The line whose field has focus when the editor opens. */
  start: LineRef;
}>();
const emit = defineEmits<{ save: [rows: RunLine[], columns: RunLine[]]; cancel: [] }>();

const id = useId();
const dialog = ref<HTMLDialogElement | null>(null);
const form = ref<HTMLFormElement | null>(null);

const lines = allLines(props.puzzle);
const lineKey = (line: LineRef): string => `${line.axis}-${line.index}`;
const runs = runsOf(props.puzzle);
/** What the author has typed for each line, starting from the puzzle's clues. */
const initial: Readonly<Record<string, string>> = Object.fromEntries(
  lines.map((line) => [lineKey(line), runs === null ? "" : runText(clueOf(runs, line))]),
);
const texts = ref<Record<string, string>>({ ...initial });
/** Whether any line is long enough that typed digits run together into one number. */
const hasLongLines = lines.some((line) => !isCompactLine(lineLength(props.puzzle, line)));
/** Set when the author tried to save while a field could not be read, which stresses the fields. */
const refused = ref(false);

interface FieldView {
  line: LineRef;
  key: string;
  /** The short name shown beside the field: the row number or column letter. */
  short: string;
  name: string;
  parsed: ParsedLine;
  /** Whether each typed digit is a run of its own on this line. */
  compact: boolean;
  tone: "none" | "empty" | "runs" | "warn" | "bad";
  status: string;
}

function view(line: LineRef): FieldView {
  const key = lineKey(line);
  const text = texts.value[key] ?? "";
  const length = lineLength(props.puzzle, line);
  // An untouched field keeps its clue exactly, even one that its text cannot spell on a short line.
  const parsed: ParsedLine =
    runs !== null && text === initial[key] ? { ok: true, line: clueOf(runs, line) } : parseRunText(text, length);
  const short = line.axis === "row" ? String(line.index + 1) : columnName(line.index);
  const name = `${line.axis === "row" ? "Row" : "Column"} ${short}`;
  const base = { line, key, short, name, parsed, compact: isCompactLine(length) };
  if (!parsed.ok) return { ...base, tone: "bad", status: parsed.message };
  if (parsed.line === null) return { ...base, tone: "none", status: "No clue" };
  if (parsed.line.length === 0) return { ...base, tone: "empty", status: "No ink" };
  const segments = lineSegments(props.puzzle, line);
  // The minimum span counts separators. A hole can be one of those spaces.
  const span = clueSpan(parsed.line);
  if (!clueFits(parsed.line, segments)) {
    return { ...base, tone: "warn", status: span > length ? `Needs ${span}, has ${length}` : "Does not fit the holes" };
  }
  return { ...base, tone: "runs", status: `Needs ${span} of ${length}` };
}

const fields = computed(() => lines.map(view));
const groups = computed(() => [
  { axis: "row", title: "Rows", order: "left to right", fields: fields.value.filter((field) => field.line.axis === "row") },
  {
    axis: "column",
    title: "Columns",
    order: "top to bottom",
    fields: fields.value.filter((field) => field.line.axis === "column"),
  },
]);
const invalid = computed(() => fields.value.filter((field) => !field.parsed.ok));

const inputId = (key: string): string => `${id}-${key}`;

function onInput(key: string, event: Event): void {
  texts.value = { ...texts.value, [key]: (event.target as HTMLInputElement).value };
  refused.value = false;
}

async function focusField(index: number): Promise<void> {
  await nextTick();
  const field = fields.value[index];
  if (field === undefined) return;
  const input = document.getElementById(inputId(field.key));
  if (input instanceof HTMLInputElement) {
    input.focus();
    input.select();
  }
}

function focusSave(): void {
  form.value?.querySelector<HTMLButtonElement>("[data-testid='save-runs']")?.focus();
}

/**
 * Enter and the up and down arrows move between lines, as in a spreadsheet, so a whole set of clues
 * can be typed without leaving the keyboard. Ctrl or Command with Enter saves them.
 */
function onFieldKeydown(index: number, event: KeyboardEvent): void {
  if (event.key === "Enter" && (event.ctrlKey || event.metaKey)) {
    event.preventDefault();
    save();
    return;
  }
  if (event.altKey || event.ctrlKey || event.metaKey) return;
  const step =
    event.key === "ArrowDown" || (event.key === "Enter" && !event.shiftKey)
      ? 1
      : event.key === "ArrowUp" || (event.key === "Enter" && event.shiftKey)
        ? -1
        : 0;
  if (step === 0) return;
  event.preventDefault();
  const next = index + step;
  if (next >= fields.value.length && event.key === "Enter") focusSave();
  else if (next >= 0 && next < fields.value.length) void focusField(next);
}

function onFieldFocus(event: FocusEvent): void {
  (event.target as HTMLInputElement).select();
}

let answered = false;

function finish(then: () => void): void {
  if (answered) return;
  answered = true;
  // Closing first returns focus to the control that opened the dialog.
  dialog.value?.close();
  then();
}

function save(): void {
  const first = invalid.value[0];
  if (first !== undefined) {
    refused.value = true;
    void focusField(fields.value.indexOf(first));
    return;
  }
  const read = (axis: LineRef["axis"]): RunLine[] =>
    fields.value.filter((field) => field.line.axis === axis).map((field) => (field.parsed.ok ? field.parsed.line : null));
  finish(() => emit("save", read("row"), read("column")));
}

function cancel(): void {
  finish(() => emit("cancel"));
}

function clearAll(): void {
  texts.value = Object.fromEntries(lines.map((line) => [lineKey(line), ""]));
  refused.value = false;
  void focusField(0);
}

// A modal dialog keeps the rest of the page inert, so the puzzle cannot change while it is open.
onMounted(() => {
  dialog.value?.showModal();
  const start = lines.findIndex((line) => line.axis === props.start.axis && line.index === props.start.index);
  void focusField(Math.max(0, start));
});
</script>

<template>
  <dialog
    ref="dialog"
    class="confirm run-editor"
    :aria-labelledby="`${id}-title`"
    :aria-describedby="`${id}-help`"
    data-testid="run-editor"
    @cancel.prevent="cancel"
    @close="cancel"
  >
    <h2 :id="`${id}-title`" class="confirm__title run-editor__title"><AppIcon name="runs" /> Run clues</h2>
    <p :id="`${id}-help`" class="hint run-editor__help">
      <template v-if="hasLongLines">
        Type the length of each stretch of ink in order, separated by a space, comma or period, such as
        <kbd>12 3</kbd>. On a line of at most 9 cells each digit is a run, so <kbd>21</kbd> means 2 then 1.
      </template>
      <template v-else>
        Type the length of each stretch of ink in order, such as <kbd>2 1</kbd> or <kbd>21</kbd>.
      </template>
      Type <kbd>0</kbd> for a line with no ink. Leave a field empty for no clue. Enter moves to the next line.
    </p>
    <form ref="form" class="run-editor__form" novalidate @submit.prevent="save">
      <div class="run-editor__groups">
        <fieldset v-for="group in groups" :key="group.axis" class="run-editor__group">
          <legend class="run-editor__legend">
            {{ group.title }} <span>{{ group.order }}</span>
          </legend>
          <div
            v-for="field in group.fields"
            :key="field.key"
            class="run-field"
            :class="[`run-field--${field.tone}`, { 'is-refused': refused }]"
          >
            <span class="run-field__name" aria-hidden="true">{{ field.short }}</span>
            <input
              :id="inputId(field.key)"
              class="run-field__input"
              type="text"
              :inputmode="field.compact ? 'numeric' : 'decimal'"
              enterkeyhint="next"
              autocomplete="off"
              autocapitalize="off"
              spellcheck="false"
              placeholder="no clue"
              :value="texts[field.key]"
              :aria-label="`${field.name} runs`"
              :aria-invalid="!field.parsed.ok || undefined"
              :aria-describedby="`${inputId(field.key)}-status`"
              :data-testid="`run-input-${field.key}`"
              @input="onInput(field.key, $event)"
              @focus="onFieldFocus"
              @keydown="onFieldKeydown(fields.indexOf(field), $event)"
            />
            <span
              :id="`${inputId(field.key)}-status`"
              class="run-field__status"
              :data-state="field.tone"
              :data-testid="`run-status-${field.key}`"
            >
              <AppIcon v-if="field.tone === 'empty'" name="background" />
              <AppIcon v-else-if="field.tone === 'warn' || field.tone === 'bad'" name="alert" />
              {{ field.status }}
            </span>
          </div>
        </fieldset>
      </div>
      <p v-if="refused && invalid.length > 0" class="verdict verdict--bad run-editor__status" role="alert">
        <AppIcon name="alert" />
        <span>
          {{ invalid.length === 1 ? `${invalid[0]!.name} needs fixing` : `${invalid.length} lines need fixing` }}
          before the clues can be saved.
        </span>
      </p>
      <div class="confirm__actions run-editor__actions">
        <button type="button" class="button button--quiet run-editor__clear" @click="clearAll">
          <AppIcon name="erase" /> Clear all
        </button>
        <button type="button" class="button button--quiet" @click="cancel">Cancel</button>
        <button
          type="submit"
          class="button button--primary"
          data-testid="save-runs"
          :aria-disabled="invalid.length > 0"
        >
          <AppIcon name="check" /> Save clues
        </button>
      </div>
    </form>
  </dialog>
</template>
