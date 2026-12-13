<script setup lang="ts">
import { computed, useId } from "vue";
import type { Puzzle } from "../engine";
import { cellName } from "../model/geometry";
import { answerModeOf, asksBorders } from "../model/puzzle";
import { describeShape, shapeKey } from "../model/shapes";
import AppIcon from "./AppIcon.vue";
import "./board-shapes.css";
import "./clue-nav.css";
import ShapeRule from "./ShapeRule.vue";
import type { BoardMode } from "./types";

const props = defineProps<{
  puzzle: Puzzle;
  mode: BoardMode;
  /** The letter of the shape whose cells stand out on the board, or `null`. */
  highlight: string | null;
}>();
const emit = defineEmits<{
  /** Picks out a shape's cells on the board, or stops with `null`. Marks never change. */
  highlight: [letter: string | null];
  /** Opens a cell's shape clue for editing, while designing. */
  edit: [id: number];
  /** Returns to the board, to the place last used on it. */
  board: [];
}>();
const id = useId();

/**
 * Every lettered shape, drawn large with its allowed turns and the mirror image it excludes, so a
 * player can read a clue in full without touching the board.
 */
const entries = computed(() =>
  asksBorders(answerModeOf(props.puzzle))
    ? shapeKey(props.puzzle).map((entry) => {
        const names = entry.cells.map((cell) => cellName(props.puzzle.width, cell));
        return { ...entry, names, text: describeShape(entry.shape.cells) };
      })
    : [],
);

const list = (names: readonly string[]): string =>
  names.length <= 1 ? (names[0] ?? "") : `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`;

function toggle(letter: string): void {
  emit("highlight", props.highlight === letter ? null : letter);
}
</script>

<template>
  <section id="shape-key" v-if="entries.length > 0" class="shape-key-section" :aria-labelledby="`${id}-title`" data-testid="shape-key">
    <div class="clue-key__head">
      <h2 :id="`${id}-title`" class="shape-key__title" tabindex="-1">Shape key</h2>
      <button type="button" class="button button--quiet clue-key__board" data-testid="key-to-board" @click="emit('board')">
        <svg class="icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M12 19V5M6.5 10.5 12 5l5.5 5.5" /></svg> Back to board
      </button>
    </div>
    <p class="hint shape-key__intro">
      A lettered badge in a cell gives the shape of the region containing that cell. The cell can be any part of
      the shape. Press I on a cell to read its shape.
    </p>
    <ul class="shape-key">
      <li
        v-for="entry in entries"
        :key="entry.letter"
        class="shape-key__entry"
        :class="{ 'is-lit': highlight === entry.letter }"
        :id="`shape-entry-${entry.letter}`"
        data-testid="shape-key-entry"
        :data-letter="entry.letter"
      >
        <span class="shape-key__letter" aria-hidden="true">{{ entry.letter }}</span>
        <div class="shape-key__body">
          <ShapeRule
            :shape="entry.shape"
            :name="`Shape ${entry.letter}`"
            :note="`At ${list(entry.names)}. Turns allowed, flips not.`"
          />
          <!-- The drawing's description says the same to screen readers. -->
          <p class="shape-key__text" aria-hidden="true">{{ entry.text }}.</p>
          <div class="shape-key__cells">
            <button
              type="button"
              class="button button--quiet"
              :aria-pressed="highlight === entry.letter"
              data-testid="show-shape"
              @click="toggle(entry.letter)"
            >
              <AppIcon name="search" /> Show {{ entry.letter }} on the board
            </button>
            <button
              v-if="highlight === entry.letter"
              type="button"
              class="button button--quiet"
              data-testid="entry-to-board"
              @click="emit('board')"
            >
              <svg class="icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M12 19V5M6.5 10.5 12 5l5.5 5.5" /></svg> Back to board
            </button>
            <template v-if="mode === 'design'">
              <button
                v-for="(cell, index) in entry.cells"
                :key="cell"
                type="button"
                class="button button--quiet"
                data-testid="edit-shape-clue"
                @click="emit('edit', cell)"
              >
                <AppIcon name="shape" /> Edit at {{ entry.names[index] }}
              </button>
            </template>
          </div>
        </div>
      </li>
    </ul>
  </section>
</template>
