<script setup lang="ts">
import { computed, useId } from "vue";
import { countCells, countsOf, runsOf, type Puzzle } from "../engine";
import type { Attempt } from "../model/answers";
import { cellName } from "../model/geometry";
import { answerModeOf, asksColors, colorClueMap } from "../model/puzzle";
import AppIcon from "./AppIcon.vue";
import CountBadge from "./CountBadge.vue";
import { countSentence, countSymbol, countTally, displayText, tallyText } from "./countClues";
import "./board-counts.css";
import type { BoardMode } from "./types";

/**
 * Every count clue in file order, so each one can be found, read and picked out on the board even
 * where paths share cells or labels crowd a line. Picking one out never changes a mark. While
 * designing, each clue can be edited or removed on its own; while playing, each shows how its cells
 * are marked so far.
 */
const props = defineProps<{ puzzle: Puzzle; mode: BoardMode; attempt?: Attempt; highlight: number | null }>();
const emit = defineEmits<{
  highlight: [index: number | null];
  edit: [index: number];
  remove: [index: number];
  add: [];
}>();
const id = useId();

const ink = computed(() => runsOf(props.puzzle)?.ink ?? null);
const givens = computed(() => colorClueMap(props.puzzle));

const entries = computed(() => {
  if (!asksColors(answerModeOf(props.puzzle))) return [];
  const width = props.puzzle.width;
  return countsOf(props.puzzle).map((clue, index) => {
    const cells = countCells(props.puzzle, clue.target);
    const names = cells.map((cell) => cellName(width, cell));
    const where =
      clue.target.kind === "path"
        ? `${names.length} cells, ${displayText(clue.target, clue.display)}`
        : `${names.length === 0 ? "no active cells" : names.join(", ")}; ${displayText(clue.target, clue.display)}`;
    let tally: { text: string; off: boolean } | null = null;
    if (props.mode === "play" && props.attempt !== undefined) {
      const colors = props.attempt.colors;
      const counted = countTally(props.puzzle, clue, (cell) => givens.value.get(cell) ?? colors.get(cell));
      tally = {
        text: tallyText(counted, clue, ink.value),
        off: counted.matched > clue.count || counted.matched + counted.blank < clue.count,
      };
    }
    return {
      index,
      number: index + 1,
      clue,
      symbol: countSymbol(clue.color, ink.value),
      text: countSentence(props.puzzle, clue, ink.value),
      where,
      tally,
    };
  });
});

function toggle(index: number): void {
  emit("highlight", props.highlight === index ? null : index);
}
</script>

<template>
  <section v-if="entries.length > 0" class="count-key-section" :aria-labelledby="`${id}-title`" data-testid="count-key">
    <h2 :id="`${id}-title`" class="count-key__title">Count key</h2>
    <p class="hint count-key__intro">
      Each count asks for exactly that many cells of its color in a row, a column, or the cells along a path. Its
      symbol shows the color. Press I on a cell to find the counts through it. When several numbers
      share a small space, choose Show to bring any one of them onto the board.
    </p>
    <ul class="count-key">
      <li
        v-for="entry in entries"
        :key="entry.index"
        class="count-key__entry"
        :class="{ 'is-lit': highlight === entry.index }"
        data-testid="count-key-entry"
        :data-index="entry.index"
      >
        <div class="count-key__badge" aria-hidden="true">
          <svg viewBox="0 0 64 36">
            <CountBadge :symbol="entry.symbol" :count="entry.clue.count" :x="32" :y="18" />
          </svg>
          <span class="count-key__number">#{{ entry.number }}</span>
        </div>
        <div class="count-key__body">
          <p class="count-key__text"><span class="visually-hidden">Count {{ entry.number }}: </span>{{ entry.text }}</p>
          <p class="count-key__detail">{{ entry.where }}</p>
          <p v-if="entry.tally" class="count-key__tally" :class="{ 'is-off': entry.tally.off }" data-testid="count-tally">
            {{ entry.tally.text }}
          </p>
          <div class="count-key__actions">
            <button
              type="button"
              class="button button--quiet"
              :aria-pressed="highlight === entry.index"
              data-testid="show-count"
              @click="toggle(entry.index)"
            >
              <AppIcon name="search" /> Show #{{ entry.number }}
            </button>
            <template v-if="mode === 'design'">
              <button type="button" class="button button--quiet" data-testid="edit-count" @click="emit('edit', entry.index)">
                <AppIcon name="count" /> Edit #{{ entry.number }}
              </button>
              <button type="button" class="button button--quiet" data-testid="remove-count" @click="emit('remove', entry.index)">
                <AppIcon name="erase" /> Remove #{{ entry.number }}
              </button>
            </template>
          </div>
        </div>
      </li>
    </ul>
  </section>
</template>
