<script setup lang="ts">
// The run clue part of a digit design: which lines carry clues, what decides shading, and buttons
// to edit or remove them. The editing itself happens in the run editor dialog.
import { computed, useId } from "vue";
import AppIcon from "../components/AppIcon.vue";
import type { DigitPuzzle } from "../engine";
import { clueSummary, overfullLines, RUNS_SENTENCE, ruleOf, shadingOf, shadingSentence, shadingTotalProblem } from "./shading";

const props = defineProps<{ puzzle: DigitPuzzle }>();
const emit = defineEmits<{ edit: []; remove: [] }>();
const id = useId();

const shading = computed(() => shadingOf(props.puzzle));
const summary = computed(() => (shading.value === null ? [] : clueSummary(shading.value)));
const sentence = computed(() => (shading.value === null ? "" : shadingSentence(ruleOf(shading.value), props.puzzle.width)));
const overfull = computed(() => (shading.value === null ? [] : overfullLines(shading.value, props.puzzle.width)));
const totalProblem = computed(() => shading.value && shadingTotalProblem(shading.value));
</script>

<template>
  <section class="panel-section digit-run-settings" :aria-labelledby="`${id}-title`" data-testid="digit-run-settings">
    <h2 :id="`${id}-title`" class="panel-section__title">Run clues</h2>
    <template v-if="shading === null">
      <p class="hint">
        Add nonogram run clues to rows and columns, then link shading to digits or make it an answer of its own.
        {{ RUNS_SENTENCE }}
      </p>
    </template>
    <template v-else>
      <ul v-if="summary.length" class="digit-run-settings__list" data-testid="digit-run-summary">
        <li v-for="line in summary" :key="line">{{ line }}</li>
      </ul>
      <p v-else class="hint">No line has a clue yet.</p>
      <p class="hint" data-testid="digit-run-rule">{{ sentence }}</p>
      <div v-if="overfull.length > 0" class="verdict verdict--warn" data-testid="digit-run-overfull">
        <AppIcon name="alert" />
        <span><strong>Some clues cannot fit,</strong> so the puzzle has no answer: {{ overfull.join(", ") }}.</span>
      </div>
      <p v-else-if="totalProblem" class="hint hint--warn" data-testid="digit-run-total">{{ totalProblem }}</p>
    </template>
    <div class="button-row">
      <button type="button" class="button" data-testid="edit-digit-runs" @click="emit('edit')">
        <AppIcon name="runs" /> {{ shading === null ? "Add run clues" : "Edit run clues" }}
      </button>
      <button v-if="shading !== null" type="button" class="button button--quiet" data-testid="remove-digit-runs" @click="emit('remove')">
        <AppIcon name="close" /> Remove run clues
      </button>
    </div>
    <p v-if="shading !== null" class="hint">Click a clue beside the board to edit that line.</p>
  </section>
</template>

<style scoped>
.digit-run-settings__list {
  display: flex;
  flex-wrap: wrap;
  gap: 4px 12px;
  margin: 0;
  padding: 0;
  font-family: var(--font-mono);
  font-size: 0.9rem;
  list-style: none;
}

.digit-run-settings__list li {
  padding: 2px 8px;
  border: 1px solid var(--hairline);
  border-radius: var(--radius-small);
  background: var(--paper);
}
</style>
