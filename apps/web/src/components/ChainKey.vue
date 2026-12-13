<script setup lang="ts">
import { computed, nextTick, useId } from "vue";
import { chainsOf, type Puzzle } from "../engine";
import type { Attempt } from "../model/answers";
import { chainText } from "../model/chains";
import { answerModeOf, asksColors, colorClueMap } from "../model/puzzle";
import AppIcon from "./AppIcon.vue";
import ChainStepMark from "./ChainStepMark.vue";
import { readChain, readingText, requirementWord, stepText, type StepState } from "./chainClues";
import "./board-chains.css";
import "./board-counts.css";
import "./clue-nav.css";
import { focusEntryAfterRemoval } from "./clueNav";
import type { BoardMode } from "./types";

/**
 * Every path condition in file order, so each one can be found, read and picked out on the board
 * even where paths share a start, cross side clues or run beside counts. Picking one out never
 * changes a mark. While designing, each can be edited or removed on its own; while playing, each
 * reads the colors on the board, givens included, and says whether they already settle it. That
 * reading is local and is not a check of the whole answer.
 */
const props = defineProps<{ puzzle: Puzzle; mode: BoardMode; attempt?: Attempt; highlight: number | null }>();
const emit = defineEmits<{
  highlight: [index: number | null];
  edit: [index: number];
  remove: [index: number];
  /** Returns to the board, to the place last used on it. */
  board: [];
}>();
const id = useId();

const givens = computed(() => colorClueMap(props.puzzle));
const STEP_WORD: Readonly<Record<StepState, string>> = { holds: "holds", fails: "fails", open: "undecided" };
const READING_ICON = { met: "check", broken: "alert", open: "info" } as const;

const entries = computed(() => {
  if (!asksColors(answerModeOf(props.puzzle))) return [];
  const width = props.puzzle.width;
  const attempt = props.mode === "play" ? props.attempt : undefined;
  return chainsOf(props.puzzle).map((clue, index) => {
    const reading =
      attempt === undefined ? null : readChain(clue, (cell) => givens.value.get(cell) ?? attempt.colors.get(cell) ?? null);
    return {
      index,
      number: index + 1,
      word: requirementWord(clue),
      text: `${chainText(props.puzzle, clue)}.`,
      detail: `${clue.cells.length} cells, ${clue.display} line, ${clue.steps.length === 1 ? "1 step" : `${clue.steps.length} steps`}.`,
      steps: clue.steps.map((relation, step) => ({
        key: step,
        relation,
        text: stepText(width, clue.cells, clue.steps, step),
        state: reading?.steps[step] ?? null,
      })),
      reading: reading === null ? null : { state: reading.result, text: readingText(reading) },
    };
  });
});

function toggle(index: number): void {
  emit("highlight", props.highlight === index ? null : index);
}

/**
 * Removing an entry takes its buttons away. Focus moves to the entry now in its place, or to the
 * board once the key is empty, rather than dropping to the top of the page.
 */
async function remove(index: number): Promise<void> {
  const before = entries.value.length;
  emit("remove", index);
  await nextTick();
  const remaining = entries.value.length;
  if (remaining >= before) return;
  if (remaining === 0) emit("board");
  else focusEntryAfterRemoval("chain", index, remaining);
}
</script>

<template>
  <section id="chain-key" v-if="entries.length > 0" class="count-key-section chain-key-section" :aria-labelledby="`${id}-title`" data-testid="chain-key">
    <div class="clue-key__head">
      <h2 :id="`${id}-title`" class="count-key__title" tabindex="-1">Path condition key</h2>
      <button type="button" class="button button--quiet clue-key__board" data-testid="key-to-board" @click="emit('board')">
        <svg class="icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M12 19V5M6.5 10.5 12 5l5.5 5.5" /></svg> Back to board
      </button>
    </div>
    <p class="hint count-key__intro">
      Each step compares two neighbors. = asks for the same color and ≠ for different colors.
      Crowded cells may show a path number. Use this key to read every step, even where other clues
      fill a side. Press I on a cell to find the conditions through it.
      <template v-if="mode === 'play'">
        The feedback below uses the colors on the board. Check answer tests the whole puzzle.
      </template>
    </p>
    <ul class="count-key">
      <li
        v-for="entry in entries"
        :key="entry.index"
        class="count-key__entry chain-key__entry"
        :class="{ 'is-lit': highlight === entry.index }"
        :id="`chain-entry-${entry.index}`"
        data-testid="chain-key-entry"
        :data-index="entry.index"
      >
        <div class="count-key__badge" aria-hidden="true">
          <svg viewBox="0 0 76 30">
            <g class="chain-badge">
              <rect class="chain-badge__tag" x="2" y="3" width="72" height="24" rx="8" />
              <text class="chain-badge__text" x="38" y="16">{{ entry.word }}</text>
            </g>
          </svg>
          <span class="count-key__number">#{{ entry.number }}</span>
        </div>
        <div class="count-key__body">
          <p class="count-key__text"><span class="visually-hidden">Path condition {{ entry.number }}: </span>{{ entry.text }}</p>
          <p class="count-key__detail">{{ entry.detail }}</p>
          <ul class="chain-key__steps" :aria-label="`Steps of path condition ${entry.number}`">
            <li v-for="step in entry.steps" :key="step.key" class="chain-key__step" data-testid="chain-key-step" :data-state="step.state ?? undefined">
              <svg viewBox="-17 -17 34 34" aria-hidden="true"><ChainStepMark :relation="step.relation" :x="0" :y="0" :state="step.state" /></svg>
              {{ step.text }}<template v-if="step.state">, {{ STEP_WORD[step.state] }}</template>
            </li>
          </ul>
          <p v-if="entry.reading" class="chain-key__reading" :data-state="entry.reading.state" data-testid="chain-reading">
            <AppIcon :name="READING_ICON[entry.reading.state]" />
            <span>{{ entry.reading.text }}</span>
          </p>
          <div class="count-key__actions">
            <button
              type="button"
              class="button button--quiet"
              :aria-pressed="highlight === entry.index"
              data-testid="show-chain"
              @click="toggle(entry.index)"
            >
              <AppIcon name="search" /> Show <span class="visually-hidden">path condition </span>#{{ entry.number }}
            </button>
            <button
              v-if="highlight === entry.index"
              type="button"
              class="button button--quiet"
              data-testid="entry-to-board"
              @click="emit('board')"
            >
              <svg class="icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M12 19V5M6.5 10.5 12 5l5.5 5.5" /></svg> Back to board
            </button>
            <template v-if="mode === 'design'">
              <button type="button" class="button button--quiet" data-testid="edit-chain" @click="emit('edit', entry.index)">
                <AppIcon name="chain" /> Edit <span class="visually-hidden">path condition </span>#{{ entry.number }}
              </button>
              <button type="button" class="button button--quiet" data-testid="remove-chain" @click="remove(entry.index)">
                <AppIcon name="erase" /> Remove <span class="visually-hidden">path condition </span>#{{ entry.number }}
              </button>
            </template>
          </div>
        </div>
      </li>
    </ul>
  </section>
</template>
