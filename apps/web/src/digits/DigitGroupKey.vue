<script setup lang="ts">
// The key to a digit puzzle's custom groups, in file order and numbered from 1. Each entry has a
// small map of its cells, its coordinates, and a button that picks the group out on the board;
// picking one out never changes a mark. While designing, each can also be edited or removed. The
// shell owns the puzzle, the selection and which group is picked out.
import { computed, nextTick, ref, useId } from "vue";
import AppIcon from "../components/AppIcon.vue";
import type { DigitPuzzle } from "../engine";
import { cellName } from "../model/geometry";
import { groupDetail, groupList, groupSummary, groupViews } from "./board-groups";

const props = defineProps<{
  puzzle: DigitPuzzle;
  mode: "design" | "play";
  selected: number;
  /** The group picked out on the board, zero-based, or null. */
  highlightGroup: number | null;
}>();
const emit = defineEmits<{
  /** Picks out a group on the board, or stops with null. */
  highlight: [index: number | null, destination: "board" | "key"];
  edit: [index: number];
  remove: [index: number];
  /** Returns focus to the board. */
  board: [];
}>();
const id = useId();
const root = ref<HTMLElement | null>(null);

const size = computed(() => props.puzzle.width);
const entries = computed(() =>
  groupViews(props.puzzle).map((group) => ({
    ...group,
    summary: groupSummary(props.puzzle, group),
    detail: groupDetail(props.puzzle, group),
    members: new Set(group.cells),
    holdsSelected: group.cells.includes(props.selected),
  })),
);
const selectedName = computed(() =>
  Number.isInteger(props.selected) && props.selected >= 0 && props.selected < size.value * props.puzzle.height
    ? cellName(size.value, props.selected)
    : null,
);
const holding = computed(() => entries.value.filter((entry) => entry.holdsSelected).map((entry) => entry.index));

function toggle(index: number): void {
  emit("highlight", props.highlightGroup === index ? null : index, "board");
}

function showButton(index: number): HTMLElement | null {
  return root.value?.querySelector<HTMLElement>(`[data-index="${index}"] [data-testid="show-digit-group"]`) ?? null;
}

/** Brings an entry into view and onto its Show button, for the shortcuts to the selected cell's groups. */
async function goTo(index: number): Promise<void> {
  emit("highlight", index, "key");
  await nextTick();
  const button = showButton(index);
  button?.scrollIntoView({ block: "nearest" });
  button?.focus({ preventScroll: true });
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
  else showButton(Math.min(index, remaining - 1))?.focus();
}

function onKeydown(event: KeyboardEvent): void {
  if (event.key !== "Escape" || event.defaultPrevented) return;
  event.preventDefault();
  emit("board");
}

/** Cells as squares on an N×N map in cell units. */
const cells = computed(() => Array.from({ length: size.value * props.puzzle.height }, (_, cell) => cell));
</script>

<template>
  <section
    v-if="entries.length > 0 || mode === 'design'"
    ref="root"
    class="group-key"
    :aria-labelledby="`${id}-title`"
    data-testid="digit-group-key"
    @keydown="onKeydown"
  >
    <div class="group-key__head">
      <h2 :id="`${id}-title`" class="group-key__title" tabindex="-1">Groups</h2>
      <button v-if="entries.length > 0" type="button" class="button button--quiet group-key__board" data-testid="digit-group-to-board" @click="emit('board')">
        <svg class="icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M12 19V5M6.5 10.5 12 5l5.5 5.5" /></svg> Back to board
      </button>
    </div>
    <p v-if="entries.length === 0" class="hint" data-testid="digit-group-empty">
      No custom groups. A group is any set of cells whose digits must all differ, such as a diagonal.
    </p>
    <template v-else>
      <p class="hint group-key__intro">
        Digits in each group must all differ. Diagonals are drawn as lines and other groups as dashed outlines. Press I on a cell to
        show its groups in turn.
      </p>
      <p v-if="selectedName !== null" class="group-key__selected" data-testid="digit-group-selected" aria-live="polite">
        <template v-if="holding.length === 0">{{ selectedName }} is in no custom group.</template>
        <template v-else>
          {{ selectedName }} is in {{ groupList(holding) }}:
          <span class="group-key__jumps">
            <button
              v-for="index in holding"
              :key="index"
              type="button"
              class="group-key__jump"
              :aria-pressed="highlightGroup === index"
              :aria-label="`Show group ${index + 1}`"
              data-testid="digit-group-jump"
              :data-index="index"
              @click="highlightGroup === index ? toggle(index) : goTo(index)"
            >
              {{ index + 1 }}
            </button>
          </span>
        </template>
      </p>
      <ol class="group-key__list" :class="{ 'is-long': entries.length > 8 }">
        <li
          v-for="entry in entries"
          :key="entry.index"
          class="group-key__entry"
          :class="{ 'is-lit': highlightGroup === entry.index, 'holds-selected': entry.holdsSelected }"
          data-testid="digit-group-entry"
          :data-index="entry.index"
        >
          <svg class="group-key__map" :viewBox="`-0.15 -0.15 ${size + 0.3} ${puzzle.height + 0.3}`" aria-hidden="true" focusable="false">
            <rect
              v-for="cell in cells"
              :key="cell"
              :x="cell % size + 0.06"
              :y="Math.floor(cell / size) + 0.06"
              width="0.88"
              height="0.88"
              rx="0.12"
              :class="{ 'is-member': entry.members.has(cell), 'is-selected': cell === selected }"
            />
          </svg>
          <div class="group-key__body">
            <p class="group-key__text">
              <span class="group-key__number">{{ entry.number }}</span>
              <span class="visually-hidden">Group {{ entry.number }}: </span>{{ entry.summary }}
            </p>
            <p class="group-key__detail">
              {{ entry.detail }}<template v-if="entry.holdsSelected && selectedName">; <strong>holds {{ selectedName }}</strong></template>
            </p>
          </div>
          <div class="group-key__actions">
            <button
              type="button"
              class="button button--quiet"
              :aria-pressed="highlightGroup === entry.index"
              data-testid="show-digit-group"
              @click="toggle(entry.index)"
            >
              <AppIcon name="search" /> <span>Show <span class="visually-hidden">group </span><span aria-hidden="true">#</span>{{ entry.number }}</span>
            </button>
            <button v-if="highlightGroup === entry.index" type="button" class="button button--quiet" data-testid="digit-group-entry-to-board" @click="emit('board')">
              <svg class="icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M12 19V5M6.5 10.5 12 5l5.5 5.5" /></svg> Back to board
            </button>
            <template v-if="mode === 'design'">
              <button type="button" class="button button--quiet" data-testid="edit-digit-group" @click="emit('edit', entry.index)">
                <AppIcon name="shape" /> <span>Edit <span class="visually-hidden">group </span><span aria-hidden="true">#</span>{{ entry.number }}</span>
              </button>
              <button type="button" class="button button--quiet" data-testid="remove-digit-group" @click="remove(entry.index)">
                <AppIcon name="erase" /> <span>Remove <span class="visually-hidden">group </span><span aria-hidden="true">#</span>{{ entry.number }}</span>
              </button>
            </template>
          </div>
        </li>
      </ol>
    </template>
  </section>
</template>

<style scoped src="./group-key.css"></style>
