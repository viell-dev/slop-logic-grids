<script setup lang="ts">
import { computed, nextTick, onMounted, ref, useId } from "vue";
import { chainsOf, countsOf, type ChainClue, type ChainJoin, type Puzzle, type Relation } from "../engine";
import { chainText } from "../model/chains";
import { cellCount, cellName, holeSet } from "../model/geometry";
import AppIcon from "./AppIcon.vue";
import ChainStepMark from "./ChainStepMark.vue";
import CountPicker from "./CountPicker.vue";
import { carrySteps, requirementText, usualStep } from "./chainClues";
import { pathText } from "./countClues";
import { pathProblem, type PathBoard } from "./countPath";
import "./board-chains.css";
import "./board-counts.css";
import "./chain-editor.css";
import "./count-editor.css";

/**
 * Adds or changes one path condition: the path, drawn on the dialog's own board exactly as for a
 * count, the comparison at each step, whether every step or at least one must hold, and whether that
 * statement must hold or fail. Steps follow their two cells as the path is redrawn, and reversing the
 * path reverses them too, so the meaning stays put. The meaning is spelled out as it changes. Escape
 * ends a drag in progress before it cancels.
 */
const props = defineProps<{
  puzzle: Puzzle;
  /** The condition's position in the puzzle, or `null` for a new one. */
  index: number | null;
  /** A cell to start a new path from, such as the one P was pressed on. */
  start?: number | null;
}>();
const emit = defineEmits<{ save: [clue: ChainClue]; remove: []; cancel: [] }>();

const id = useId();
const dialog = ref<HTMLDialogElement | null>(null);
const picker = ref<InstanceType<typeof CountPicker> | null>(null);

const chains = computed(() => chainsOf(props.puzzle));
const existing = computed<ChainClue | null>(() => (props.index === null ? null : (chains.value[props.index] ?? null)));
const counts = computed(() => countsOf(props.puzzle));
const otherChains = computed(() => chains.value.filter((_, position) => position !== props.index).map((clue) => clue.cells));
const width = computed(() => props.puzzle.width);

// ----- The draft, kept apart until saved -----

const initial = existing.value;
const startCell = props.start ?? null;
const path = ref<number[]>(initial ? [...initial.cells] : startCell === null ? [] : [startCell]);
const steps = ref<Relation[]>(initial ? [...initial.steps] : []);
const join = ref<ChainJoin>(initial?.join ?? "all");
const negate = ref(initial?.negate ?? false);
const display = ref<"solid" | "dashed">(initial?.display === "dashed" ? "dashed" : "solid");
/** The comparison new steps take: the one the author chose last, or what most steps already use. */
const fallback = ref<Relation>(usualStep(initial?.steps ?? []));
const message = ref("");
const refused = ref(false);

const holes = computed(() => holeSet(props.puzzle));
const board = computed<PathBoard>(() => ({
  width: props.puzzle.width,
  height: props.puzzle.height,
  active: (cell) => cell >= 0 && cell < cellCount(props.puzzle) && !holes.value.has(cell),
}));

const draft = computed<ChainClue>(() => ({
  cells: [...path.value],
  steps: [...steps.value],
  join: join.value,
  negate: negate.value,
  display: display.value,
}));

const where = computed(() => {
  if (path.value.length === 0) return "No path yet.";
  return `Path ${pathText(width.value, path.value)}, ${path.value.length} ${path.value.length === 1 ? "cell" : "cells"}.`;
});

const problem = computed(() => pathProblem(board.value, path.value));

const status = computed<{ tone: "ok" | "warn" | "bad"; text: string }>(() => {
  if (problem.value !== null) return { tone: refused.value ? "bad" : "warn", text: problem.value };
  return { tone: "ok", text: `${chainText(props.puzzle, draft.value)}.` };
});

const stepRows = computed(() =>
  steps.value.map((relation, index) => ({
    index,
    relation,
    from: cellName(width.value, path.value[index]!),
    to: cellName(width.value, path.value[index + 1]!),
  })),
);

function setPath(cells: number[]): void {
  steps.value = carrySteps(path.value, steps.value, cells, fallback.value);
  path.value = cells;
  refused.value = false;
}

function setStep(index: number, relation: Relation): void {
  const next = [...steps.value];
  next[index] = relation;
  steps.value = next;
  fallback.value = relation;
}

function setEvery(relation: Relation): void {
  steps.value = steps.value.map(() => relation);
  fallback.value = relation;
  message.value = `Every step now asks for ${relation === "same" ? "the same color" : "different colors"}.`;
}

function reverse(): void {
  if (path.value.length < 2) return;
  path.value = [...path.value].reverse();
  steps.value = [...steps.value].reverse();
  message.value = `Path reversed. It now starts at ${cellName(width.value, path.value[0]!)}; each step keeps its comparison.`;
}

function startOver(): void {
  path.value = [];
  steps.value = [];
  message.value = "Path cleared. Draw it again.";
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
  if (problem.value !== null) {
    refused.value = true;
    return;
  }
  const clue = draft.value;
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
    class="confirm count-editor chain-editor"
    :aria-labelledby="`${id}-title`"
    :aria-describedby="`${id}-help`"
    data-testid="chain-editor"
    @cancel.prevent="onDialogCancel"
    @close="cancel"
  >
    <h2 :id="`${id}-title`" class="confirm__title count-editor__title">
      <AppIcon name="chain" /> {{ index === null ? "Add a path condition" : `Path condition #${index + 1}` }}
    </h2>
    <p :id="`${id}-help`" class="hint count-editor__help">
      Draw a path through neighboring cells. Each step compares the colors of two cells: = asks for the same color,
      ≠ for different colors. Then choose whether every step or at least one must hold, and whether that must be
      true or false. Other clues on the path are not affected.
    </p>
    <form class="count-editor__form" novalidate @submit.prevent="save">
      <div class="count-editor__frame">
        <CountPicker
          ref="picker"
          :puzzle="puzzle"
          kind="path"
          :line="0"
          :cells="path"
          :steps="steps"
          :display="display"
          :others="counts"
          :extra-paths="otherChains"
          position="cell"
          @path="setPath"
          @message="message = $event"
        />
      </div>
      <p class="count-editor__where" data-testid="chain-where">{{ where }}</p>
      <p class="visually-hidden" aria-live="polite" data-testid="chain-message">{{ message }}</p>
      <div class="count-editor__path-actions">
        <button type="button" class="button button--quiet" :disabled="path.length < 2" data-testid="reverse-chain" @click="reverse">
          Reverse
        </button>
        <button type="button" class="button button--quiet" :disabled="path.length === 0" data-testid="clear-chain" @click="startOver">
          <AppIcon name="erase" /> Start over
        </button>
      </div>

      <fieldset class="chain-editor__steps" data-testid="chain-steps-editor">
        <legend class="count-editor__label">Steps</legend>
        <p v-if="stepRows.length === 0" class="hint chain-editor__empty">Each pair of neighboring cells on the path is a step.</p>
        <template v-else>
          <div class="chain-editor__every" role="group" :aria-label="`Set all ${stepRows.length} steps`">
            <span class="chain-editor__every-label" aria-hidden="true">All steps</span>
            <button type="button" class="button button--quiet" data-testid="chain-all-same" @click="setEvery('same')">
              <svg viewBox="-13 -13 26 26" aria-hidden="true"><ChainStepMark relation="same" :x="0" :y="0" /></svg> Same
            </button>
            <button type="button" class="button button--quiet" data-testid="chain-all-different" @click="setEvery('different')">
              <svg viewBox="-13 -13 26 26" aria-hidden="true"><ChainStepMark relation="different" :x="0" :y="0" /></svg> Different
            </button>
          </div>
          <ol class="chain-editor__list">
            <li v-for="row in stepRows" :key="row.index" class="chain-editor__step" data-testid="chain-step-row" :data-step="row.index">
              <span :id="`${id}-step-${row.index}`" class="chain-editor__step-name">
                <span class="chain-editor__step-number">{{ row.index + 1 }}</span> {{ row.from }} → {{ row.to }}
              </span>
              <div class="segmented segmented--two chain-editor__choice" role="group" :aria-labelledby="`${id}-step-${row.index}`">
                <button type="button" :aria-pressed="row.relation === 'same'" @click="setStep(row.index, 'same')">= Same</button>
                <button type="button" :aria-pressed="row.relation === 'different'" @click="setStep(row.index, 'different')">
                  ≠ Different
                </button>
              </div>
            </li>
          </ol>
        </template>
      </fieldset>

      <div class="count-editor__field">
        <span :id="`${id}-join`" class="count-editor__label">Which steps</span>
        <div class="segmented segmented--two" role="group" :aria-labelledby="`${id}-join`" data-testid="chain-join">
          <button type="button" :aria-pressed="join === 'all'" @click="join = 'all'">Every step</button>
          <button type="button" :aria-pressed="join === 'any'" @click="join = 'any'">At least one</button>
        </div>
      </div>

      <div class="count-editor__field">
        <span :id="`${id}-negate`" class="count-editor__label">That statement must be</span>
        <div class="segmented segmented--two" role="group" :aria-labelledby="`${id}-negate`" data-testid="chain-negate">
          <button type="button" :aria-pressed="!negate" @click="negate = false">True</button>
          <button type="button" :aria-pressed="negate" @click="negate = true">False</button>
        </div>
        <p class="hint chain-editor__requirement" data-testid="chain-requirement">
          So {{ requirementText({ join, negate }) }}{{ steps.length === 1 ? " (with one step, every and at least one agree)" : "" }}.
        </p>
      </div>

      <div class="count-editor__field">
        <span :id="`${id}-display`" class="count-editor__label">Line</span>
        <div class="segmented segmented--two" role="group" :aria-labelledby="`${id}-display`" data-testid="chain-display">
          <button type="button" :aria-pressed="display === 'solid'" @click="display = 'solid'">
            <svg class="count-editor__sample chain-sample" viewBox="0 0 28 12" aria-hidden="true">
              <path class="chain-sample__casing" d="M4 6h20" /><path class="chain-sample__line" d="M4 6h20" />
            </svg>
            Solid
          </button>
          <button type="button" :aria-pressed="display === 'dashed'" @click="display = 'dashed'">
            <svg class="count-editor__sample chain-sample chain-sample--dashed" viewBox="0 0 28 12" aria-hidden="true">
              <path class="chain-sample__casing" d="M4 6h20" /><path class="chain-sample__line" d="M4 6h20" />
            </svg>
            Dashed
          </button>
        </div>
      </div>

      <p
        :id="`${id}-status`"
        class="clue-editor__status"
        :data-state="status.tone"
        :role="status.tone === 'bad' ? 'alert' : undefined"
        data-testid="chain-status"
      >
        <AppIcon v-if="status.tone !== 'ok'" name="alert" />
        {{ status.text }}
      </p>
      <div class="confirm__actions count-editor__actions">
        <button v-if="index !== null" type="button" class="button button--quiet count-editor__remove" data-testid="remove-chain-clue" @click="remove">
          <AppIcon name="erase" /> Remove
        </button>
        <button type="button" class="button button--quiet" @click="cancel">Cancel</button>
        <button type="submit" class="button button--primary" data-testid="save-chain" :aria-disabled="problem !== null" :aria-describedby="`${id}-status`">
          <AppIcon name="check" /> {{ index === null ? "Add" : "Save" }}
        </button>
      </div>
    </form>
  </dialog>
</template>
