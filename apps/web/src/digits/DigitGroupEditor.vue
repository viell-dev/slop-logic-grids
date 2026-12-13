<script setup lang="ts">
// Picks the cells of one custom group on a board of its own, so the puzzle cannot change while the
// author draws. Cells toggle by tap, click, Space or Enter; arrows move. Nothing reaches the puzzle
// until the author saves, and saving is one undoable step in the shell.
import { computed, nextTick, onMounted, ref, useId } from "vue";
import AppIcon from "../components/AppIcon.vue";
import type { DigitPuzzle } from "../engine";
import { cellName } from "../model/geometry";
import { cellList, checkGroupDraft, givenMap, mainDiagonal, otherDiagonal, toggledGroupCell } from "./model";

const props = defineProps<{
  puzzle: DigitPuzzle;
  /** The group being changed, zero-based, or null for a new group. */
  index: number | null;
  /** The cells the drawing starts from, in file order. */
  cells: readonly number[];
  /** The number the group has or will have in the key. */
  number: number;
}>();
const emit = defineEmits<{ save: [cells: number[]]; cancel: [] }>();

const id = useId();
const dialog = ref<HTMLDialogElement | null>(null);
const grid = ref<HTMLElement | null>(null);

const size = computed(() => props.puzzle.width);
const draft = ref<number[]>([...props.cells]);
const current = ref(props.cells.length > 0 ? Math.min(...props.cells) : 0);
/** Set when the author tried to save a group of the wrong size, which stresses why. */
const refused = ref(false);

const givens = computed(() => givenMap(props.puzzle));
const members = computed(() => new Set(draft.value));
const check = computed(() => checkGroupDraft(props.puzzle, draft.value, props.index));
const title = computed(() => (props.index === null ? `New group ${props.number}` : `Group ${props.number}`));

const rows = computed(() =>
  Array.from({ length: size.value }, (_, row) => Array.from({ length: size.value }, (_, column) => row * size.value + column)),
);

/** Lines after which a box ends, so the author sees the board they know. */
function boxEdge(cell: number): { right: boolean; bottom: boolean } {
  const boxes = props.puzzle.rules.boxes;
  if (boxes === null) return { right: false, bottom: false };
  const column = cell % size.value;
  const row = Math.floor(cell / size.value);
  return {
    right: column < size.value - 1 && (column + 1) % boxes.width === 0,
    bottom: row < size.value - 1 && (row + 1) % boxes.height === 0,
  };
}

const plural = (count: number, noun: string): string => `${count} ${noun}${count === 1 ? "" : "s"}`;

const status = computed((): { tone: "neutral" | "good" | "warn" | "bad"; text: string } => {
  const result = check.value;
  const picked = draft.value.length === 0 ? "" : ` ${cellList(props.puzzle, draft.value)}.`;
  if (!result.ok && result.problem === "few") {
    return {
      tone: refused.value ? "bad" : "neutral",
      text: `${plural(draft.value.length, "cell")} picked.${picked} A group needs at least 2 cells.`,
    };
  }
  if (!result.ok) {
    return {
      tone: refused.value ? "bad" : "warn",
      text: `${plural(draft.value.length, "cell")} picked. A group on this board holds at most ${size.value} cells, one for each digit.`,
    };
  }
  const meaning =
    draft.value.length === size.value
      ? "They hold every digit once."
      : `Their digits differ; the group may leave ${plural(size.value - draft.value.length, "digit")} out.`;
  const duplicate =
    result.duplicate === null ? "" : ` Group ${result.duplicate + 1} has the same cells, so this changes no answer.`;
  return { tone: "good", text: `${plural(draft.value.length, "cell")}:${picked} ${meaning}${duplicate}` };
});

function cellLabel(cell: number): string {
  const given = givens.value.get(cell);
  return `Cell ${cellName(size.value, cell)}${given === undefined ? "" : `, given ${given}`}`;
}

function toggle(cell: number): void {
  current.value = cell;
  draft.value = toggledGroupCell(draft.value, cell);
  refused.value = false;
}

function usePreset(cells: number[]): void {
  draft.value = cells;
  refused.value = false;
  void focusCell(cells[0] ?? 0);
}

function clear(): void {
  draft.value = [];
  refused.value = false;
  void focusCell(current.value);
}

async function focusCell(cell: number): Promise<void> {
  current.value = cell;
  await nextTick();
  grid.value?.querySelector<HTMLElement>(`[data-cell="${cell}"]`)?.focus();
}

function onGridKeydown(event: KeyboardEvent): void {
  if (event.ctrlKey || event.metaKey || event.altKey) return;
  const n = size.value;
  const row = Math.floor(current.value / n);
  const column = current.value % n;
  const moves: Record<string, [number, number]> = {
    ArrowUp: [Math.max(0, row - 1), column],
    ArrowDown: [Math.min(n - 1, row + 1), column],
    ArrowLeft: [row, Math.max(0, column - 1)],
    ArrowRight: [row, Math.min(n - 1, column + 1)],
    Home: [row, 0],
    End: [row, n - 1],
  };
  const move = moves[event.key];
  if (move !== undefined) {
    event.preventDefault();
    void focusCell(move[0] * n + move[1]);
    return;
  }
  if ((event.key === "Delete" || event.key === "Backspace") && members.value.has(current.value)) {
    event.preventDefault();
    toggle(current.value);
  }
}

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
  if (!check.value.ok) {
    refused.value = true;
    return;
  }
  const cells = [...draft.value];
  finish(() => emit("save", cells));
}

function cancel(): void {
  finish(() => emit("cancel"));
}

// A modal dialog keeps the rest of the page inert, so the puzzle cannot change while it is open.
onMounted(() => {
  dialog.value?.showModal();
  void focusCell(current.value);
});
</script>

<template>
  <dialog
    ref="dialog"
    class="confirm shape-editor digit-group-editor"
    :aria-labelledby="`${id}-title`"
    :aria-describedby="`${id}-help`"
    data-testid="digit-group-editor"
    @cancel.prevent="cancel"
    @close="cancel"
  >
    <h2 :id="`${id}-title`" class="confirm__title shape-editor__title"><AppIcon name="different" /> {{ title }}</h2>
    <p :id="`${id}-help`" class="hint shape-editor__help">
      Digits in a group must all differ. Pick 2 to {{ size }} cells anywhere on the board; they need not touch. Tap or
      click a cell to add or remove it. With a keyboard, use the arrows and Space.
    </p>
    <div class="digit-group-editor__presets" role="group" :aria-labelledby="`${id}-presets`">
      <span :id="`${id}-presets`" class="digit-group-editor__presets-label">Pick</span>
      <button
        type="button"
        class="button button--quiet"
        data-testid="group-main-diagonal"
        @click="usePreset(mainDiagonal(size))"
      >
        <svg class="icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M5 5 19 19" /></svg>
        Main diagonal
      </button>
      <button
        type="button"
        class="button button--quiet"
        data-testid="group-other-diagonal"
        @click="usePreset(otherDiagonal(size))"
      >
        <svg class="icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M19 5 5 19" /></svg>
        Other diagonal
      </button>
    </div>
    <div class="digit-group-editor__frame">
      <div
        ref="grid"
        class="digit-group-grid"
        :style="{ '--n': size }"
        role="group"
        :aria-label="`Cells of the group, ${size} columns by ${size} rows`"
        data-testid="group-grid"
        @keydown="onGridKeydown"
      >
        <template v-for="row in rows" :key="row[0]">
          <button
            v-for="cell in row"
            :key="cell"
            type="button"
            class="digit-group-grid__cell"
            :class="{
              'is-member': members.has(cell),
              'is-given': givens.has(cell),
              'is-box-right': boxEdge(cell).right,
              'is-box-bottom': boxEdge(cell).bottom,
            }"
            :data-cell="cell"
            :data-testid="`group-cell-${cell}`"
            :aria-label="cellLabel(cell)"
            :aria-pressed="members.has(cell)"
            :tabindex="cell === current ? 0 : -1"
            @click="toggle(cell)"
            @focus="current = cell"
          >
            <span class="digit-group-grid__digit" aria-hidden="true">{{ givens.get(cell) ?? "" }}</span>
          </button>
        </template>
      </div>
    </div>
    <p class="verdict shape-editor__status" :class="`verdict--${status.tone}`" aria-live="polite" data-testid="group-status">
      <AppIcon :name="status.tone === 'good' ? 'check' : status.tone === 'neutral' ? 'info' : 'alert'" />
      <span>{{ status.text }}</span>
    </p>
    <div class="confirm__actions shape-editor__actions">
      <button type="button" class="button button--quiet shape-editor__clear" :disabled="draft.length === 0" @click="clear">
        <AppIcon name="erase" /> Clear
      </button>
      <button type="button" class="button button--quiet" @click="cancel">Cancel</button>
      <button
        type="button"
        class="button button--primary"
        :aria-disabled="!check.ok"
        data-testid="save-digit-group"
        @click="save"
      >
        <AppIcon name="check" /> Save group
      </button>
    </div>
  </dialog>
</template>

<style scoped>
.digit-group-editor__presets {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
  margin: 0 0 10px;
}

.digit-group-editor__presets-label {
  color: var(--muted);
  font-size: 0.8rem;
  font-weight: 600;
}

.digit-group-editor__frame {
  inline-size: min(100%, 336px);
  margin-inline: auto;
  padding: 4px;
  border: 1px solid var(--hairline);
  border-radius: var(--radius-small);
  background: var(--paper-sunk);
}

.digit-group-grid {
  display: grid;
  grid-template-columns: repeat(var(--n), minmax(0, 1fr));
  aspect-ratio: 1;
  border: 2px solid var(--ink);
  background: var(--paper-raised);
}

.digit-group-grid__cell {
  position: relative;
  display: grid;
  place-items: center;
  min-inline-size: 0;
  min-block-size: 0;
  padding: 0;
  border: 0;
  border-inline-end: 1px solid var(--grid);
  border-block-end: 1px solid var(--grid);
  background: var(--paper-raised);
  color: var(--ink);
  font-family: var(--font-display);
  font-size: calc(min(336px, 100vw - 72px) / var(--n) * 0.48);
  cursor: pointer;
  touch-action: manipulation;
}

.digit-group-grid__cell.is-box-right {
  border-inline-end: 2px solid var(--ink);
}

.digit-group-grid__cell.is-box-bottom {
  border-block-end: 2px solid var(--ink);
}

.digit-group-grid__cell.is-given {
  font-weight: 700;
}

/* Members are filled and also ringed, so membership does not rest on color alone. */
.digit-group-grid__cell.is-member {
  background: var(--ink-2);
  color: var(--paper-raised);
  box-shadow: inset 0 0 0 3px var(--paper-raised), inset 0 0 0 5px var(--ink-2);
}

.digit-group-grid__cell:focus-visible {
  z-index: 1;
  outline: 3px solid var(--focus);
  outline-offset: -2px;
}

@media (hover: hover) {
  .digit-group-grid__cell:not(.is-member):hover {
    background: var(--paper);
  }
}
</style>
