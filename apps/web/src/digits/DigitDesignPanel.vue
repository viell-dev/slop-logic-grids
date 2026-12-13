<script setup lang="ts">
// Board settings for a digit design: new boards, the example, boxes, and pasting a whole grid.
// Pasted text is checked here; only a valid grid reaches the shell, so bad input never costs work.
import { ref, useId } from "vue";
import AppIcon from "../components/AppIcon.vue";
import EditorTools from "../components/EditorTools.vue";
import type { CellDigit, DigitPuzzle } from "../engine";
import { customGroupsOf, formatDigitGrid, gridDropsGroups, parseDigitGrid, type DigitSize } from "./model";

const props = defineProps<{ puzzle: DigitPuzzle; clashes: readonly string[] }>();
const emit = defineEmits<{
  blank: [size: DigitSize];
  example: [];
  boxes: [enabled: boolean];
  grid: [size: DigitSize, givens: CellDigit[]];
}>();
const id = useId();

const text = ref("");
const error = ref<string | null>(null);

function usePasted(): void {
  const parsed = parseDigitGrid(text.value);
  if (!parsed.ok) {
    error.value = parsed.message;
    return;
  }
  error.value = null;
  // A grid of another size asks before dropping groups, so keep the text in case the author cancels.
  if (!gridDropsGroups(props.puzzle, parsed.size)) text.value = "";
  emit("grid", parsed.size, parsed.givens);
}

function copyCurrent(): void {
  text.value = formatDigitGrid(props.puzzle);
  error.value = null;
}
</script>

<template>
  <EditorTools :puzzle="puzzle">
    <template #board>
      <section class="panel-section" :aria-labelledby="`${id}-board`">
        <h2 :id="`${id}-board`" class="panel-section__title">Board</h2>
        <div class="button-row">
          <button type="button" class="button" data-testid="digit-blank-9" @click="emit('blank', 9)">
            <AppIcon name="blank" /> Blank 9 × 9
          </button>
          <button type="button" class="button" data-testid="digit-blank-4" @click="emit('blank', 4)">
            <AppIcon name="blank" /> Blank 4 × 4
          </button>
          <button type="button" class="button button--quiet" data-testid="digit-example" @click="emit('example')">
            <AppIcon name="spark" /> Morning squares
          </button>
        </div>
        <p class="hint">A new board replaces the givens. Undo brings the previous design back.</p>
      </section>
      <section class="panel-section" :aria-labelledby="`${id}-paste`">
        <h2 :id="`${id}-paste`" class="panel-section__title">Grid as text</h2>
        <label :for="`${id}-text`" class="hint digit-design__label">
          Paste or type one whole grid, row by row: digits for givens and <kbd>.</kbd> or <kbd>0</kbd> for blanks. Spaces and
          line breaks are ignored. 81 cells make a 9 × 9 board and 16 a 4 × 4 board.
          <template v-if="customGroupsOf(puzzle).length > 0">
            A grid of the same size keeps the custom groups; another size removes them after asking.
          </template>
        </label>
        <textarea
          :id="`${id}-text`"
          v-model="text"
          class="digit-design__text"
          rows="5"
          spellcheck="false"
          autocomplete="off"
          :aria-invalid="error !== null"
          :aria-describedby="error ? `${id}-error` : undefined"
          data-testid="digit-paste"
          @input="error = null"
        />
        <p v-if="error" :id="`${id}-error`" class="hint hint--warn" role="alert" data-testid="digit-paste-error">
          {{ error }} The current design is unchanged.
        </p>
        <div class="button-row">
          <button type="button" class="button button--primary" data-testid="digit-paste-apply" @click="usePasted">Use this grid</button>
          <button type="button" class="button button--quiet" data-testid="digit-copy-grid" @click="copyCurrent">Show current grid</button>
        </div>
      </section>
      <p class="hint digit-compatibility">
        Colors, tiles and region borders need a separate board for now. Choose New to start one.
      </p>
    </template>
    <template #digits>
      <section class="panel-section" :aria-labelledby="`${id}-rules`">
        <h2 :id="`${id}-rules`" class="panel-section__title">Rules</h2>
        <p class="hint">Every row and column holds each digit from 1 to {{ puzzle.width }} once.</p>
        <label class="switch">
          <input
            type="checkbox"
            role="switch"
            data-testid="digit-boxes"
            :checked="puzzle.rules.boxes !== null"
            @change="emit('boxes', ($event.target as HTMLInputElement).checked)"
          />
          <span class="switch__track" aria-hidden="true"><span class="switch__thumb" /></span>
          <span class="switch__text">
            <strong>{{ puzzle.width === 4 ? "2 × 2" : "3 × 3" }} boxes</strong>
            <span>Each box also holds every digit once. Without boxes the grid is a Latin square.</span>
          </span>
        </label>
        <div v-if="clashes.length > 0" class="verdict verdict--warn" data-testid="digit-design-conflicts">
          <AppIcon name="alert" />
          <span>
            <strong>Some givens repeat a digit,</strong> so the puzzle has no answer.
            <span v-for="clash in clashes" :key="clash" class="digit-design__clash">{{ clash }}</span>
          </span>
        </div>
      </section>
      <slot name="groups" />
    </template>
    <template #runs><slot name="runs" /></template>
  </EditorTools>
</template>

<style scoped>
.digit-compatibility {
  padding: 0 20px 16px;
}

.digit-design__text {
  inline-size: 100%;
  min-block-size: 8.5em;
  padding: 8px 10px;
  border: 1px solid var(--hairline);
  border-radius: var(--radius-small);
  background: var(--paper);
  color: var(--ink);
  font-family: var(--font-mono);
  font-size: 0.95rem;
  letter-spacing: 0.12em;
  resize: vertical;
}

.digit-design__text[aria-invalid="true"] {
  border-color: var(--bad);
}

.digit-design__text:focus-visible {
  outline: 2px solid var(--focus);
  outline-offset: 2px;
}

.digit-design__label {
  display: block;
}

.digit-design__clash {
  display: block;
}

kbd {
  padding: 0 4px;
  border: 1px solid var(--hairline);
  border-radius: 4px;
  font-family: var(--font-mono);
}
</style>
