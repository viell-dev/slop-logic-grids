<script setup lang="ts">
// Edits a digit board's run clues and how shading is decided, in one modal dialog. The author types
// each clue beside its line and picks the shaded digits, or makes shading its own answer, while a
// preview and a sentence show what the rule means. Nothing reaches the puzzle until Save, which is
// one undoable step in the shell.
import { computed, nextTick, onMounted, ref, useId } from "vue";
import AppIcon from "../components/AppIcon.vue";
import type { DigitPuzzle, DigitShading, RunLine } from "../engine";
import { cellName, columnName } from "../model/geometry";
import { givenMap } from "./model";
import {
  cluedLineCount,
  evenDigits,
  lineName,
  normalizeDigits,
  overfullLines,
  parseRunInput,
  runInputText,
  RUNS_SENTENCE,
  sameRuns,
  shadingOf,
  shadingSentence,
  shadingTotalProblem,
  type ShadeAxis,
  type ShadeRule,
} from "./shading";

const props = defineProps<{
  puzzle: DigitPuzzle;
  /** The line whose field takes focus first, for example a clue clicked on the board. */
  focusLine?: { axis: ShadeAxis; index: number } | null;
}>();
const emit = defineEmits<{ save: [shading: DigitShading]; cancel: [] }>();

const id = useId();
const dialog = ref<HTMLDialogElement | null>(null);
const size = computed(() => props.puzzle.width);
const lines = computed(() => Array.from({ length: size.value }, (_, index) => index));
const digitChoices = computed(() => Array.from({ length: size.value }, (_, index) => index + 1));

const current = shadingOf(props.puzzle);
const texts = ref<Record<ShadeAxis, string[]>>({
  row: Array.from({ length: props.puzzle.width }, (_, index) => runInputText(current?.rows[index] ?? null)),
  column: Array.from({ length: props.puzzle.width }, (_, index) => runInputText(current?.columns[index] ?? null)),
});
/** A new rule starts from the even digits, the most common link; the author can pick any others. */
const mode = ref<ShadeRule["kind"]>(current !== null && current.digits === null ? "independent" : "digits");
const digits = ref<number[]>(current?.digits ? normalizeDigits(current.digits) : evenDigits(props.puzzle.width));
/** Set when the author tried to save something invalid, which stresses why. */
const refused = ref(false);

const parsed = computed(() => ({
  row: texts.value.row.map((text) => parseRunInput(text, size.value)),
  column: texts.value.column.map((text) => parseRunInput(text, size.value)),
}));

function errorOf(axis: ShadeAxis, index: number): string | null {
  const result = parsed.value[axis][index];
  return result !== undefined && !result.ok ? result.message : null;
}

const errors = computed(() =>
  (["row", "column"] as const).flatMap((axis) =>
    lines.value.flatMap((index) => {
      const message = errorOf(axis, index);
      return message === null ? [] : [`${lineName(axis, index)}: ${message}`];
    }),
  ),
);

const clueOf = (axis: ShadeAxis, index: number): RunLine => {
  const result = parsed.value[axis][index];
  return result?.ok ? result.clue : null;
};

const rule = computed((): ShadeRule => (mode.value === "independent" ? { kind: "independent" } : { kind: "digits", digits: digits.value }));

/** Even with no clued lines an independent shading layer adds answer variables. */
const draft = computed((): DigitShading => {
  const rows = lines.value.map((index) => clueOf("row", index));
  const columns = lines.value.map((index) => clueOf("column", index));
  return { rows, columns, digits: mode.value === "independent" ? null : [...digits.value] };
});

const overfull = computed(() => overfullLines(draft.value, size.value));
const sentence = computed(() => shadingSentence(rule.value, size.value));
const isEven = computed(() => sameRuns(digits.value, evenDigits(size.value)));

const status = computed((): { tone: "neutral" | "good" | "warn" | "bad"; text: string } => {
  if (errors.value.length > 0) return { tone: refused.value ? "bad" : "warn", text: `Fix ${errors.value.join(" ")}` };
  if (mode.value === "digits" && digits.value.length === 0) {
    return { tone: refused.value ? "bad" : "warn", text: "Choose at least one digit to shade, or make shading its own answer." };
  }
  if (overfull.value.length > 0) {
    return {
      tone: "warn",
      text: `${overfull.value.join(", ")} cannot fit ${overfull.value.length === 1 ? "its" : "their"} runs in ${size.value} cells, so the puzzle will have no answer.`,
    };
  }
  const problem = shadingTotalProblem(draft.value);
  if (problem) return { tone: "warn", text: problem };
  const clued = cluedLineCount(draft.value);
  if (clued === 0) {
    return { tone: "neutral", text: "No line has a clue. Saving keeps the shading rule. Use Remove run clues to turn it off." };
  }
  return { tone: "good", text: `${clued} ${clued === 1 ? "line has a clue" : "lines have clues"}. ${sentence.value}` };
});

const canSave = computed(() => errors.value.length === 0 && (mode.value === "independent" || digits.value.length > 0));

// ----- Preview -----
const givens = computed(() => givenMap(props.puzzle));
const shadedSet = computed(() => new Set(mode.value === "digits" ? digits.value : []));

function previewShade(cell: number): "shaded" | "clear" | "open" {
  const given = givens.value.get(cell);
  if (mode.value === "independent" || given === undefined) return "open";
  return shadedSet.value.has(given) ? "shaded" : "clear";
}

function previewLabel(cell: number): string {
  const given = givens.value.get(cell);
  const name = `Cell ${cellName(size.value, cell)}`;
  if (given === undefined) return `${name}, empty`;
  const shade = previewShade(cell);
  return `${name}, given ${given}${shade === "open" ? "" : shade === "shaded" ? ", shaded" : ", clear"}`;
}

/** A clue's numbers as the margins show them: in a row beside a row, stacked above a column. */
const clueParts = (axis: ShadeAxis, index: number): string[] => {
  const clue = clueOf(axis, index);
  return clue === null ? [] : clue.length === 0 ? ["0"] : clue.map(String);
};
const clueLabel = (axis: ShadeAxis, index: number): string => clueParts(axis, index).join(" ");

// ----- Editing -----
function toggleDigit(digit: number): void {
  digits.value = digits.value.includes(digit) ? digits.value.filter((value) => value !== digit) : normalizeDigits([...digits.value, digit]);
  refused.value = false;
}

function useEven(): void {
  mode.value = "digits";
  digits.value = evenDigits(size.value);
  refused.value = false;
}

function setText(axis: ShadeAxis, index: number, value: string): void {
  texts.value[axis][index] = value;
  refused.value = false;
}

function clearAll(): void {
  for (const axis of ["row", "column"] as const) texts.value[axis] = texts.value[axis].map(() => "");
  refused.value = false;
}

const inputId = (axis: ShadeAxis, index: number): string => `${id}-${axis}-${index}`;
const lineLabel = (axis: ShadeAxis, index: number): string => (axis === "row" ? `Row ${index + 1}` : `Column ${columnName(index)}`);

// ----- Closing -----
let answered = false;

function finish(then: () => void): void {
  if (answered) return;
  answered = true;
  // Closing first returns focus to the control that opened the dialog.
  dialog.value?.close();
  then();
}

function save(): void {
  if (!canSave.value) {
    refused.value = true;
    return;
  }
  const result = draft.value;
  finish(() => emit("save", result));
}

function cancel(): void {
  finish(() => emit("cancel"));
}

// A modal dialog keeps the rest of the page inert, so the puzzle cannot change while it is open.
onMounted(() => {
  dialog.value?.showModal();
  const line = props.focusLine;
  void nextTick(() => {
    const target = line ? document.getElementById(inputId(line.axis, line.index)) : null;
    (target ?? document.getElementById(inputId("row", 0)))?.focus();
  });
});
</script>

<template>
  <dialog
    ref="dialog"
    class="confirm shape-editor digit-run-editor"
    :aria-labelledby="`${id}-title`"
    :aria-describedby="`${id}-help`"
    data-testid="digit-run-editor"
    @cancel.prevent="cancel"
    @close="cancel"
  >
    <h2 :id="`${id}-title`" class="confirm__title shape-editor__title"><AppIcon name="runs" /> Run clues and shading</h2>
    <p :id="`${id}-help`" class="hint shape-editor__help">
      <span>
        {{ RUNS_SENTENCE }} Type the run lengths beside a line, such as <kbd>1 1</kbd> or <kbd>2</kbd>. Leave a field
        blank for no clue, or type <kbd>0</kbd> for a line with no shaded cells.
      </span>
    </p>

    <div class="digit-run-editor__body">
      <div class="digit-run-editor__form">
        <fieldset class="digit-run-editor__lines">
          <legend class="digit-run-editor__legend">Clues</legend>
          <div class="digit-run-editor__columns">
            <div v-for="axis in (['row', 'column'] as const)" :key="axis" class="digit-run-editor__axis">
              <h3 class="digit-run-editor__axis-title">{{ axis === "row" ? "Rows, left to right" : "Columns, top to bottom" }}</h3>
              <div v-for="index in lines" :key="index" class="digit-run-editor__line">
                <label :for="inputId(axis, index)">{{ lineLabel(axis, index) }}</label>
                <input
                  :id="inputId(axis, index)"
                  class="digit-run-editor__input"
                  :value="texts[axis][index]"
                  autocomplete="off"
                  spellcheck="false"
                  placeholder="no clue"
                  :aria-invalid="errorOf(axis, index) !== null"
                  :aria-describedby="errorOf(axis, index) ? `${inputId(axis, index)}-error` : undefined"
                  :data-testid="`digit-run-input-${axis}-${index}`"
                  @input="setText(axis, index, ($event.target as HTMLInputElement).value)"
                />
                <p
                  v-if="errorOf(axis, index)"
                  :id="`${inputId(axis, index)}-error`"
                  class="hint hint--warn digit-run-editor__error"
                  :data-testid="`digit-run-error-${axis}-${index}`"
                >
                  {{ errorOf(axis, index) }}
                </p>
              </div>
            </div>
          </div>
        </fieldset>

        <fieldset class="digit-run-editor__rule">
          <legend class="digit-run-editor__legend">What decides shading</legend>
          <label class="digit-run-editor__choice">
            <input v-model="mode" type="radio" :name="`${id}-mode`" value="digits" data-testid="shade-mode-digits" />
            <span><strong>Shade by digit.</strong> A cell is shaded exactly when its digit is one of the chosen digits.</span>
          </label>
          <div class="digit-run-editor__digits" role="group" aria-label="Shaded digits">
            <label v-for="digit in digitChoices" :key="digit" class="digit-run-editor__digit" :class="{ 'is-on': mode === 'digits' && digits.includes(digit) }">
              <input
                type="checkbox"
                :checked="digits.includes(digit)"
                :disabled="mode !== 'digits'"
                :data-testid="`shade-by-digit-${digit}`"
                @change="toggleDigit(digit)"
              />
              <span>{{ digit }}</span>
            </label>
            <button
              type="button"
              class="button button--quiet"
              :aria-pressed="mode === 'digits' && isEven"
              data-testid="shade-preset-even"
              @click="useEven"
            >
              Even digits
            </button>
          </div>
          <label class="digit-run-editor__choice">
            <input v-model="mode" type="radio" :name="`${id}-mode`" value="independent" data-testid="shade-mode-independent" />
            <span><strong>Shading is its own answer.</strong> Players mark each cell shaded or clear, apart from its digit.</span>
          </label>
        </fieldset>
      </div>

      <div class="digit-run-editor__aside">
        <figure class="digit-run-preview" data-testid="digit-run-preview" :style="{ '--n': size }">
          <div class="digit-run-preview__grid" role="img" :aria-label="`Preview of the clues and the shading of the givens`">
            <span class="digit-run-preview__corner" aria-hidden="true" />
            <span
              v-for="index in lines"
              :key="`c${index}`"
              class="digit-run-preview__clue digit-run-preview__clue--column"
              :data-testid="`digit-run-preview-column-${index}`"
            >
              <span v-for="(part, at) in clueParts('column', index)" :key="at">{{ part }}</span>
            </span>
            <template v-for="row in lines" :key="`r${row}`">
              <span class="digit-run-preview__clue digit-run-preview__clue--row" :data-testid="`digit-run-preview-row-${row}`">
                {{ clueLabel("row", row) }}
              </span>
              <span
                v-for="column in lines"
                :key="column"
                class="digit-run-preview__cell"
                :data-shade="previewShade(row * size + column)"
                :title="previewLabel(row * size + column)"
              >
                {{ givens.get(row * size + column) ?? "" }}
              </span>
            </template>
          </div>
          <figcaption class="digit-run-preview__key">
            <template v-if="mode === 'digits'">
              <span class="digit-run-preview__key-label">Shaded digits</span>
              <span
                v-for="digit in digitChoices"
                :key="digit"
                class="digit-run-preview__swatch"
                :data-shade="shadedSet.has(digit) ? 'shaded' : 'clear'"
                :aria-label="`${digit}: ${shadedSet.has(digit) ? 'shaded' : 'clear'}`"
              >
                {{ digit }}
              </span>
            </template>
            <span v-else>Players decide each cell's shading. Givens show no shading until marked.</span>
          </figcaption>
        </figure>

        <p class="digit-run-editor__sentence" data-testid="digit-run-explanation">{{ sentence }}</p>
      </div>
    </div>

    <p class="verdict shape-editor__status" :class="`verdict--${status.tone}`" aria-live="polite" data-testid="digit-run-status">
      <AppIcon :name="status.tone === 'good' ? 'check' : status.tone === 'neutral' ? 'info' : 'alert'" />
      <span>{{ status.text }}</span>
    </p>
    <div class="confirm__actions shape-editor__actions">
      <button type="button" class="button button--quiet shape-editor__clear" data-testid="clear-digit-runs" @click="clearAll">
        <AppIcon name="erase" /> Clear clues
      </button>
      <button type="button" class="button button--quiet" data-testid="cancel-digit-runs" @click="cancel">Cancel</button>
      <button type="button" class="button button--primary" :aria-disabled="!canSave" data-testid="save-digit-runs" @click="save">
        <AppIcon name="check" /> Save
      </button>
    </div>
  </dialog>
</template>

<style scoped>
.digit-run-editor {
  inline-size: min(100vw - 24px, 780px);
}

.digit-run-editor__body {
  display: grid;
  gap: 14px 20px;
  padding: 3px;
}

/* Let the clues scroll while Save stays visible. On short screens scroll the whole dialog. */
@media (min-height: 640px) {
  .digit-run-editor[open] {
    display: flex;
    flex-direction: column;
  }

  .digit-run-editor__body {
    min-block-size: 180px;
    overflow: auto;
    scroll-padding-block: 12px;
  }
}

.digit-run-editor__form,
.digit-run-editor__aside {
  display: grid;
  gap: 14px;
  align-content: start;
}

/* On wide screens the preview stays in view beside the fields while the author types. */
@media (min-width: 760px) {
  .digit-run-editor__body {
    grid-template-columns: minmax(0, 1fr) minmax(220px, 0.8fr);
  }

  .digit-run-editor__aside {
    position: sticky;
    inset-block-start: 0;
    align-self: start;
  }
}

.digit-run-editor__lines,
.digit-run-editor__rule {
  display: grid;
  gap: 8px;
  margin: 0;
  padding: 0;
  border: 0;
}

.digit-run-editor__legend {
  margin-block-end: 6px;
  color: var(--muted);
  font-size: 0.8rem;
  font-weight: 600;
}

.digit-run-editor__columns {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(200px, 1fr));
  gap: 12px;
}

.digit-run-editor__axis {
  display: grid;
  gap: 4px;
  align-content: start;
}

.digit-run-editor__axis-title {
  margin: 0;
  font-size: 0.85rem;
}

.digit-run-editor__line {
  display: grid;
  grid-template-columns: 6.5em minmax(0, 1fr);
  align-items: center;
  gap: 2px 8px;
}

.digit-run-editor__input {
  min-inline-size: 0;
  padding: 4px 8px;
  border: 1px solid var(--hairline);
  border-radius: var(--radius-small);
  background: var(--paper);
  color: var(--ink);
  font-family: var(--font-mono);
}

.digit-run-editor__input[aria-invalid="true"] {
  border-color: var(--bad);
}

.digit-run-editor__input:focus-visible {
  outline: 2px solid var(--focus);
  outline-offset: 1px;
}

.digit-run-editor__error {
  grid-column: 2;
  margin: 0;
}

.digit-run-editor__choice {
  display: flex;
  align-items: flex-start;
  gap: 8px;
}

.digit-run-editor__choice input {
  margin-block-start: 0.25em;
}

.digit-run-editor__digits {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
  padding-inline-start: 24px;
}

.digit-run-editor__digits label:has(input:disabled) {
  opacity: 0.55;
}

.digit-run-editor__digit {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  min-inline-size: 2.6em;
  padding: 4px 8px;
  border: 1px solid var(--hairline);
  border-radius: var(--radius-small);
  font-family: var(--font-display);
  cursor: pointer;
}

.digit-run-editor__digit.is-on {
  background: var(--ink-2);
  color: var(--paper-raised);
  border-color: var(--ink-2);
}

.digit-run-preview {
  display: grid;
  gap: 8px;
  justify-items: center;
  margin: 0;
}

.digit-run-preview__grid {
  display: grid;
  grid-template-columns: auto repeat(var(--n), minmax(0, 2.4em));
  align-items: stretch;
  font-size: 0.9rem;
}

.digit-run-preview__corner {
  display: block;
}

.digit-run-preview__clue {
  display: flex;
  align-items: flex-end;
  justify-content: center;
  padding: 2px 4px;
  color: var(--muted);
  font-family: var(--font-mono);
  font-size: 0.8rem;
  white-space: nowrap;
}

.digit-run-preview__clue--row {
  align-items: center;
  justify-content: flex-end;
}

.digit-run-preview__clue--column {
  flex-direction: column;
  align-items: center;
  justify-content: flex-end;
  min-block-size: 1.6em;
  line-height: 1.2;
}

.digit-run-preview__cell,
.digit-run-preview__swatch {
  display: grid;
  place-items: center;
  aspect-ratio: 1;
  border: 1px solid var(--grid);
  background: var(--paper-raised);
  color: var(--ink);
  font-family: var(--font-display);
  font-weight: 700;
}

/* Shaded cells are dark and also hatched, so the preview does not rest on color alone. */
.digit-run-preview__cell[data-shade="shaded"],
.digit-run-preview__swatch[data-shade="shaded"] {
  background: repeating-linear-gradient(45deg, var(--ink-2) 0 4px, color-mix(in srgb, var(--ink-2) 80%, var(--paper-raised)) 4px 6px);
  color: var(--paper-raised);
}

.digit-run-preview__key {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 4px;
  color: var(--muted);
  font-size: 0.85rem;
}

.digit-run-preview__key-label {
  margin-inline-end: 4px;
}

.digit-run-preview__swatch {
  inline-size: 1.8em;
}

.digit-run-editor__sentence {
  margin: 0;
  font-weight: 600;
}

kbd {
  padding: 0 4px;
  border: 1px solid var(--hairline);
  border-radius: 4px;
  font-family: var(--font-mono);
}
</style>
