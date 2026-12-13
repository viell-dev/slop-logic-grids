<script setup lang="ts">
import { computed, nextTick, onMounted, ref, useId } from "vue";
import type { Puzzle, TileLine, TileRuns } from "../engine";
import { columnName } from "../model/geometry";
import { allLines, lineSegments, type LineRef } from "../model/runClues";
import { tileLineClue } from "../model/tileLines";
import AppIcon from "./AppIcon.vue";
import {
  describeTile,
  parseTileLine,
  replaceTileInLines,
  tileClueFits,
  tileClueSpan,
  tileLineText,
  type ParsedTileLine,
} from "./tileClues";
import TileSwatch from "./TileSwatch.vue";
import "./tile-editor.css";

const props = defineProps<{
  puzzle: Puzzle;
  runs: TileRuns;
  /** The line whose field has focus when the editor opens. */
  start: LineRef;
}>();
const emit = defineEmits<{ save: [rows: TileLine[], columns: TileLine[]]; cancel: [] }>();

const id = useId();
const dialog = ref<HTMLDialogElement | null>(null);
const form = ref<HTMLFormElement | null>(null);

const lines = allLines(props.puzzle);
const lineKey = (line: LineRef): string => `${line.axis}-${line.index}`;
const tileIds = new Set(props.runs.tiles.map((tile) => tile.id));
const example = props.runs.tiles.slice(0, 2).map((tile, index) => `${index + 1}${tile.id}`).join(" ");
/** What the author has typed for each line, starting from the puzzle's clues. */
const texts = ref<Record<string, string>>(
  Object.fromEntries(lines.map((line) => [lineKey(line), tileLineText(tileLineClue(props.runs, line.axis, line.index))])),
);
const refused = ref(false);
const note = ref("");

interface FieldView {
  line: LineRef;
  key: string;
  short: string;
  name: string;
  parsed: ParsedTileLine;
  tone: "none" | "empty" | "runs" | "warn" | "bad";
  status: string;
}

function view(line: LineRef): FieldView {
  const key = lineKey(line);
  const parsed = parseTileLine(texts.value[key] ?? "", tileIds);
  const short = line.axis === "row" ? String(line.index + 1) : columnName(line.index);
  const name = `${line.axis === "row" ? "Row" : "Column"} ${short}`;
  const base = { line, key, short, name, parsed };
  if (!parsed.ok) return { ...base, tone: "bad", status: parsed.message };
  if (parsed.line === null) return { ...base, tone: "none", status: "No clue" };
  if (parsed.line.length === 0) return { ...base, tone: "empty", status: "Background only" };
  const length = line.axis === "row" ? props.puzzle.width : props.puzzle.height;
  const span = tileClueSpan(parsed.line);
  // Impossible clues are kept: an author may want to see the analysis say so.
  if (!tileClueFits(parsed.line, lineSegments(props.puzzle, line))) {
    return { ...base, tone: "warn", status: span > length ? `Needs ${span}, has ${length}` : "Does not fit the holes" };
  }
  return { ...base, tone: "runs", status: `Needs ${span} of ${length}` };
}

const fields = computed(() => lines.map(view));
const groups = computed(() => [
  { axis: "row", title: "Rows", order: "left to right", fields: fields.value.filter((field) => field.line.axis === "row") },
  { axis: "column", title: "Columns", order: "top to bottom", fields: fields.value.filter((field) => field.line.axis === "column") },
]);
const invalid = computed(() => fields.value.filter((field) => !field.parsed.ok));
const inputId = (key: string): string => `${id}-${key}`;

function setText(key: string, text: string): void {
  texts.value = { ...texts.value, [key]: text };
  refused.value = false;
}

function onInput(key: string, event: Event): void {
  setText(key, (event.target as HTMLInputElement).value);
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
  form.value?.querySelector<HTMLButtonElement>("[data-testid='save-tile-clues']")?.focus();
}

/** Enter and the up and down arrows move between lines; Ctrl or Command with Enter saves. */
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

/** Reads every field of one axis as typed, so copying keeps unfinished text for the author to fix. */
function axisTexts(axis: LineRef["axis"]): string[] {
  return lines.filter((line) => line.axis === axis).map((line) => texts.value[lineKey(line)] ?? "");
}

const plural = (count: number, noun: string): string => `${count} ${noun}${count === 1 ? "" : "s"}`;

/** Copies the row clues onto the columns in order, or the other way, as far as both go. */
function copyLines(from: LineRef["axis"]): void {
  const to = from === "row" ? "column" : "row";
  const source = axisTexts(from);
  const targets = lines.filter((line) => line.axis === to);
  const copied = Math.min(source.length, targets.length);
  const next = { ...texts.value };
  targets.slice(0, copied).forEach((line, index) => {
    next[lineKey(line)] = source[index] ?? "";
  });
  texts.value = next;
  refused.value = false;
  note.value = `Copied ${plural(copied, from === "row" ? "row clue" : "column clue")} to the ${to}s.`;
}

const replaceFrom = ref(props.runs.tiles[0]?.id ?? "");
const replaceTo = ref(props.runs.tiles[1]?.id ?? props.runs.tiles[0]?.id ?? "");

/** Gives every run of one tile to another across all clues that can be read. */
function replaceTile(): void {
  const from = replaceFrom.value;
  const to = replaceTo.value;
  if (from === to) {
    note.value = "Choose two different tiles to replace one with the other.";
    return;
  }
  let changed = 0;
  const next = { ...texts.value };
  for (const field of fields.value) {
    if (!field.parsed.ok || field.parsed.line === null) continue;
    const [replaced] = replaceTileInLines([field.parsed.line], from, to);
    const text = tileLineText(replaced ?? null);
    if (text !== tileLineText(field.parsed.line)) {
      next[field.key] = text;
      changed += 1;
    }
  }
  texts.value = next;
  refused.value = false;
  note.value = changed === 0 ? `No clue uses tile ${from}.` : `Replaced tile ${from} with ${to} in ${plural(changed, "clue")}.`;
}

let answered = false;
function finish(then: () => void): void {
  if (answered) return;
  answered = true;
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
  const read = (axis: LineRef["axis"]): TileLine[] =>
    fields.value.filter((field) => field.line.axis === axis).map((field) => (field.parsed.ok ? field.parsed.line : null));
  finish(() => emit("save", read("row"), read("column")));
}

function cancel(): void {
  finish(() => emit("cancel"));
}

function clearAll(): void {
  texts.value = Object.fromEntries(lines.map((line) => [lineKey(line), ""]));
  refused.value = false;
  note.value = "Every clue cleared. Cancel keeps the puzzle as it was.";
  void focusField(0);
}

onMounted(() => {
  dialog.value?.showModal();
  const start = lines.findIndex((line) => line.axis === props.start.axis && line.index === props.start.index);
  void focusField(Math.max(0, start));
});
</script>

<template>
  <dialog
    ref="dialog"
    class="confirm run-editor tile-dialog tile-clues"
    :aria-labelledby="`${id}-title`"
    :aria-describedby="`${id}-help`"
    data-testid="tile-clue-editor"
    @cancel.prevent="cancel"
    @close="cancel"
  >
    <h2 :id="`${id}-title`" class="confirm__title run-editor__title"><AppIcon name="runs" /> Tile clues</h2>
    <p :id="`${id}-help`" class="hint run-editor__help">
      Type each length and tile in order, as in <kbd>{{ example }}</kbd>. A letter alone means one tile.
      Runs of the same tile need a gap. Different tiles may touch. Type <kbd>0</kbd> for background only or
      leave the field empty for no clue. Enter moves to the next line.
    </p>
    <ul class="tile-key" aria-label="Tiles">
      <li v-for="tile in runs.tiles" :key="tile.id" :title="describeTile(tile)">
        <TileSwatch class="tile-key__swatch" :runs="runs" :value="tile.id" />
        <span class="visually-hidden">Tile {{ tile.id }}, {{ describeTile(tile) }}</span>
        <strong aria-hidden="true">{{ tile.id }}</strong>
      </li>
    </ul>
    <form ref="form" class="run-editor__form" novalidate @submit.prevent="save">
      <div class="tile-clues__tools" role="group" aria-label="Change many clues">
        <button type="button" class="button button--quiet" data-testid="copy-rows-to-columns" @click="copyLines('row')">
          Rows → columns
        </button>
        <button type="button" class="button button--quiet" data-testid="copy-columns-to-rows" @click="copyLines('column')">
          Columns → rows
        </button>
        <span class="tile-clues__replace">
          <label class="tile-select">
            <span>Replace</span>
            <select v-model="replaceFrom" data-testid="replace-from">
              <option v-for="tile in runs.tiles" :key="tile.id" :value="tile.id">{{ tile.id }}</option>
            </select>
          </label>
          <label class="tile-select">
            <span>with</span>
            <select v-model="replaceTo" data-testid="replace-to">
              <option v-for="tile in runs.tiles" :key="tile.id" :value="tile.id">{{ tile.id }}</option>
            </select>
          </label>
          <button type="button" class="button button--quiet" data-testid="replace-tile" @click="replaceTile">Replace</button>
        </span>
      </div>
      <p class="hint tile-clues__note" role="status" aria-live="polite" data-testid="tile-clue-note">{{ note }}</p>
      <div class="run-editor__groups">
        <fieldset v-for="group in groups" :key="group.axis" class="run-editor__group">
          <legend class="run-editor__legend">
            {{ group.title }} <span>{{ group.order }}</span>
          </legend>
          <div
            v-for="field in group.fields"
            :key="field.key"
            class="run-field tile-field"
            :class="[`run-field--${field.tone}`, { 'is-refused': refused }]"
          >
            <span class="run-field__name" aria-hidden="true">{{ field.short }}</span>
            <input
              :id="inputId(field.key)"
              class="run-field__input"
              type="text"
              enterkeyhint="next"
              autocomplete="off"
              autocapitalize="characters"
              spellcheck="false"
              placeholder="no clue"
              :value="texts[field.key]"
              :aria-label="`${field.name} tiles`"
              :aria-invalid="!field.parsed.ok || undefined"
              :aria-describedby="`${inputId(field.key)}-status`"
              :data-testid="`tile-input-${field.key}`"
              @input="onInput(field.key, $event)"
              @focus="onFieldFocus"
              @keydown="onFieldKeydown(fields.indexOf(field), $event)"
            />
            <span
              :id="`${inputId(field.key)}-status`"
              class="run-field__status tile-field__status"
              :data-state="field.tone"
              :data-testid="`tile-status-${field.key}`"
            >
              <span v-if="field.parsed.ok && field.parsed.line && field.parsed.line.length > 0" class="tile-runs" aria-hidden="true">
                <span v-for="(run, index) in field.parsed.line" :key="index" class="tile-runs__run">
                  {{ run[0] }}<TileSwatch class="tile-runs__swatch" :runs="runs" :value="run[1]" />
                </span>
              </span>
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
        <button type="submit" class="button button--primary" data-testid="save-tile-clues" :aria-disabled="invalid.length > 0">
          <AppIcon name="check" /> Save clues
        </button>
      </div>
    </form>
  </dialog>
</template>
