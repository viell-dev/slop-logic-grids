<script setup lang="ts">
import { computed, nextTick, ref, watch } from "vue";
import { chainsOf, countsOf, type Puzzle } from "../engine";
import { answerModeOf, asksBorders, asksColors } from "../model/puzzle";
import { shapeKey } from "../model/shapes";
import { focusKeyLink, goToEntry, goToKey, type ClueKind } from "./clueNav";
import "./clue-nav.css";

/**
 * A compact row below the board that leads to the clue keys, however long they are, and back to
 * the entry of whatever is picked out on the board. It only moves focus and the view; `clear` asks
 * the parent to stop showing a clue. It never changes a puzzle or a mark.
 */
const props = defineProps<{
  puzzle: Puzzle;
  /** The letter of the shape picked out on the board, or `null`. */
  shapeHighlight: string | null;
  /** The position of the count picked out on the board, or `null`. */
  countHighlight: number | null;
  /** The position of the path condition picked out on the board, or `null`. */
  chainHighlight: number | null;
}>();
const emit = defineEmits<{ clear: [kind: ClueKind] }>();
const root = ref<HTMLElement | null>(null);

const letters = computed(() => (asksBorders(answerModeOf(props.puzzle)) ? shapeKey(props.puzzle).map((entry) => entry.letter) : []));
const colors = computed(() => asksColors(answerModeOf(props.puzzle)));
const counts = computed(() => (colors.value ? countsOf(props.puzzle).length : 0));
const chains = computed(() => (colors.value ? chainsOf(props.puzzle).length : 0));

const plural = (count: number, one: string): string => `${count} ${one}${count === 1 ? "" : "s"}`;

/** The keys that exist, in the order they follow the board. */
const keys = computed(() => {
  const list: { kind: ClueKind; name: string; count: number; label: string }[] = [];
  if (letters.value.length > 0) {
    list.push({ kind: "shape", name: "Shapes", count: letters.value.length, label: `Shape key, ${plural(letters.value.length, "shape")}` });
  }
  if (counts.value > 0) list.push({ kind: "count", name: "Counts", count: counts.value, label: `Count key, ${plural(counts.value, "count")}` });
  if (chains.value > 0) {
    list.push({ kind: "chain", name: "Path conditions", count: chains.value, label: `Path condition key, ${plural(chains.value, "path condition")}` });
  }
  return list;
});

/** What is picked out on the board now. A highlight whose entry no longer exists is left out. */
const shown = computed(() => {
  const list: { kind: ClueKind; id: string | number; name: string; spoken: string }[] = [];
  const letter = props.shapeHighlight;
  if (letter !== null && letters.value.includes(letter)) list.push({ kind: "shape", id: letter, name: `Shape ${letter}`, spoken: `shape ${letter}` });
  const count = props.countHighlight;
  if (count !== null && count < counts.value) list.push({ kind: "count", id: count, name: `Count #${count + 1}`, spoken: `count #${count + 1}` });
  const chain = props.chainHighlight;
  if (chain !== null && chain < chains.value) list.push({ kind: "chain", id: chain, name: `Path condition #${chain + 1}`, spoken: `path condition #${chain + 1}` });
  return list;
});

// When a control here goes away while it has focus (Stop, an undo, an import), focus moves to the
// link of that key, or the first link left, rather than dropping to the top of the page.
watch(
  [shown, keys],
  () => {
    const active = document.activeElement;
    if (!(active instanceof HTMLElement) || root.value === null || !root.value.contains(active)) return;
    const kind = active.dataset.kind as ClueKind | undefined;
    void nextTick(() => {
      if (active.isConnected) return;
      if (kind === undefined || !focusKeyLink(kind)) root.value?.querySelector<HTMLElement>("button")?.focus();
    });
  },
  { flush: "pre" },
);
</script>

<template>
  <nav v-if="keys.length > 0" ref="root" class="clue-nav" aria-label="Clue keys" data-testid="clue-nav">
    <ul class="clue-nav__group" aria-label="Go to a key">
      <li v-for="key in keys" :key="key.kind">
        <button
          type="button"
          class="clue-nav__link"
          :aria-label="key.label"
          :aria-controls="`${key.kind}-key`"
          data-testid="clue-nav-key"
          :data-kind="key.kind"
          @click="goToKey(key.kind)"
        >
          <svg class="icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M12 5v14M6.5 13.5 12 19l5.5-5.5" /></svg>
          {{ key.name }} <span class="clue-nav__tally tabular">{{ key.count }}</span>
        </button>
      </li>
    </ul>
    <ul v-if="shown.length > 0" class="clue-nav__group clue-nav__group--shown" aria-label="Shown on the board" data-testid="clue-nav-shown">
      <li v-for="item in shown" :key="item.kind" class="clue-nav__shown" :data-kind="item.kind">
        <button
          type="button"
          class="clue-nav__link clue-nav__link--entry"
          :aria-controls="`${item.kind}-entry-${item.id}`"
          data-testid="clue-nav-entry"
          :data-kind="item.kind"
          @click="goToEntry({ kind: item.kind, id: item.id })"
        >
          <svg class="icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M19 5v6a4 4 0 0 1-4 4H5M9.5 10.5 5 15l4.5 4.5" /></svg>
          {{ item.name }} <span class="visually-hidden">shown on the board, go to its key entry</span>
        </button>
        <button
          type="button"
          class="clue-nav__link clue-nav__link--stop"
          :aria-label="`Stop showing ${item.spoken}`"
          data-testid="clue-nav-clear"
          :data-kind="item.kind"
          @click="emit('clear', item.kind)"
        >
          <svg class="icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="m6 6 12 12M18 6 6 18" /></svg>
        </button>
      </li>
    </ul>
  </nav>
</template>
