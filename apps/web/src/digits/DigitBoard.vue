<script setup lang="ts">
// A square digit grid: classic Sudoku, its 4×4 form, or a Latin square without boxes. The shell
// owns the puzzle, entries, notes, selection and conflicts; the board draws them and reports input.
import { computed, nextTick, ref, watch } from "vue";
import type { DigitPuzzle } from "../engine";
import { boardLabel, boxLines, cellLines, cellViews, isCell, keyAction, noteColumns, type DigitCellView } from "./board";

const props = defineProps<{
  puzzle: DigitPuzzle;
  /** Player entries, or nothing in design and view modes that show only givens and answers. */
  entries: ReadonlyMap<number, number>;
  notes: ReadonlyMap<number, readonly number[]>;
  selected: number;
  conflicts: ReadonlySet<number>;
  mode: "design" | "play" | "view";
  noteMode?: boolean;
  /** Cells that differ between two answers, shown in view mode. */
  differences?: ReadonlySet<number>;
}>();

const emit = defineEmits<{
  select: [cell: number];
  digit: [digit: number];
  erase: [];
  toggleNotes: [];
}>();

const root = ref<HTMLElement | null>(null);
const size = computed(() => props.puzzle.width);
const interactive = computed(() => props.mode !== "view");
const views = computed(() =>
  cellViews(props.puzzle, {
    entries: props.entries,
    notes: props.notes,
    selected: props.selected,
    conflicts: props.conflicts,
    differences: props.differences,
    mode: props.mode,
  }),
);
const rows = computed(() => {
  const result: DigitCellView[][] = [];
  for (let row = 0; row < props.puzzle.height; row += 1) result.push(views.value.slice(row * size.value, (row + 1) * size.value));
  return result;
});
const thin = computed(() => cellLines(props.puzzle));
const heavy = computed(() => boxLines(props.puzzle));
const slots = computed(() => Array.from({ length: size.value }, (_, index) => index + 1));
const selectedValue = computed(() => views.value.find((view) => view.selected)?.value ?? null);
/** The cell that takes Tab focus: the selection, or the first cell before anything is selected. */
const anchor = computed(() => (isCell(props.puzzle, props.selected) ? props.selected : 0));

function cellElement(id: number): HTMLElement | null {
  return root.value?.querySelector<HTMLElement>(`[data-cell="${id}"]`) ?? null;
}

function focus(): void {
  if (interactive.value) cellElement(anchor.value)?.focus();
}

// Keep focus on the selected cell when the selection moves while the board has focus.
watch(
  () => props.selected,
  async () => {
    if (!root.value?.contains(document.activeElement)) return;
    await nextTick();
    focus();
  },
);

function onCellFocus(id: number): void {
  if (!isCell(props.puzzle, props.selected)) emit("select", id);
}

function onCellClick(id: number): void {
  if (interactive.value && id !== props.selected) emit("select", id);
}

function onKeydown(event: KeyboardEvent): void {
  const action = keyAction(props.puzzle, props.mode, props.selected, event);
  if (action === null) return;
  event.preventDefault();
  if (action.kind === "move") {
    if (action.cell !== props.selected) emit("select", action.cell);
  } else if (action.kind === "digit") emit("digit", action.digit);
  else if (action.kind === "erase") emit("erase");
  else emit("toggleNotes");
}

defineExpose({ focus });
</script>

<template>
  <div
    ref="root"
    class="digit-board"
    :class="[`digit-board--${mode}`, { 'is-noting': mode === 'play' && noteMode }]"
    :style="{ '--n': size, '--note-columns': noteColumns(size) }"
    :role="interactive ? 'grid' : 'table'"
    :aria-label="boardLabel(puzzle, mode)"
    :aria-readonly="mode === 'view' ? undefined : false"
    data-testid="digit-board"
    @keydown="onKeydown"
  >
    <div v-for="(row, y) in rows" :key="y" class="digit-board__row" role="row">
      <div
        v-for="cell in row"
        :key="cell.id"
        class="digit-board__cell"
        :class="{
          'is-given': cell.given,
          'is-entry': cell.value !== null && !cell.given,
          'is-selected': cell.selected,
          'is-peer': cell.peer,
          'is-same': cell.same,
          'is-conflict': cell.conflict,
          'is-different': cell.differs,
        }"
        :role="interactive ? 'gridcell' : 'cell'"
        :aria-label="cell.label"
        :aria-selected="interactive ? cell.selected : undefined"
        :aria-readonly="interactive && mode === 'play' && cell.given ? true : undefined"
        :tabindex="interactive ? (cell.id === anchor ? 0 : -1) : undefined"
        :data-cell="cell.id"
        :data-testid="`digit-cell-${cell.id}`"
        @focus="onCellFocus(cell.id)"
        @click="onCellClick(cell.id)"
      >
        <span v-if="cell.value !== null" class="digit-board__value" aria-hidden="true">{{ cell.value }}</span>
        <span v-else-if="cell.notes.length > 0" class="digit-board__notes" aria-hidden="true">
          <span
            v-for="digit in slots"
            :key="digit"
            class="digit-board__note"
            :class="{ 'is-match': digit === selectedValue }"
            >{{ cell.notes.includes(digit) ? digit : "" }}</span
          >
        </span>
      </div>
    </div>
    <svg class="digit-board__lines" :viewBox="`0 0 ${size} ${puzzle.height}`" preserveAspectRatio="none" aria-hidden="true" focusable="false">
      <g class="digit-board__thin">
        <line v-for="x in thin.columns" :key="`c${x}`" :x1="x" :x2="x" y1="0" :y2="puzzle.height" vector-effect="non-scaling-stroke" />
        <line v-for="y in thin.rows" :key="`r${y}`" :y1="y" :y2="y" x1="0" :x2="size" vector-effect="non-scaling-stroke" />
      </g>
      <g class="digit-board__heavy">
        <line v-for="x in heavy.columns" :key="`c${x}`" :x1="x" :x2="x" y1="0" :y2="puzzle.height" vector-effect="non-scaling-stroke" />
        <line v-for="y in heavy.rows" :key="`r${y}`" :y1="y" :y2="y" x1="0" :x2="size" vector-effect="non-scaling-stroke" />
      </g>
    </svg>
  </div>
</template>

<style scoped src="./board.css"></style>
