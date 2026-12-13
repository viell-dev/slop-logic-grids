<script setup lang="ts">
// A square digit grid: classic Sudoku, its 4×4 form, or a Latin square without boxes. The shell
// owns the puzzle, entries, notes, selection and conflicts; the board draws them and reports input.
// Custom groups are drawn over the cells: diagonals as lines through the centers and other groups
// as dashed outlines inside their cells. Digits and pencil marks stay on top of every drawing.
// A puzzle with shading run clues gains clue margins above and to the left, and shaded cells. The
// margins and grid share one square, so the board keeps its footprint and only its cells shrink.
import { computed, nextTick, ref, watch, type FunctionalComponent } from "vue";
import { digitShadingOf, type DigitPuzzle } from "../engine";
import { boardLabel, boxLines, cellLines, cellViews, isCell, keyAction, noteColumns, type DigitCellView } from "./board";
import { groupViews } from "./board-groups";
import { cellShades, marginDepth, marginKey, runViews } from "./board-shading";
import type { ShadeAxis } from "./shading";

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
  /** The custom group picked out from the key, zero-based, or null for none. */
  highlightGroup?: number | null;
  /** The cell the last hint filled, marked until the next edit. */
  hinted?: number | null;
  /**
   * Independent shading marks: true is shaded, false is clear, and a missing cell is undecided.
   * Ignored unless the puzzle's shading is an answer of its own.
   */
  shades?: ReadonlyMap<number, boolean>;
  /** In play, a cell click or Space reports `shade` for the shell to change that cell's mark. */
  shadeTool?: boolean;
}>();

const emit = defineEmits<{
  select: [cell: number];
  digit: [digit: number];
  erase: [];
  toggleNotes: [];
  /** I was pressed on a cell of a puzzle with custom groups; the shell picks out the next one. */
  inspect: [cell: number];
  /** A clue margin was chosen in design mode. */
  editRun: [axis: ShadeAxis, index: number];
  /** A cell was clicked, or Space pressed on it, in play with the shade tool on. */
  shade: [cell: number];
}>();

/** Renders its children with no element of its own, so a board without shading keeps its markup. */
const Bare: FunctionalComponent = (_, { slots }) => slots.default?.();

const root = ref<HTMLElement | null>(null);
const size = computed(() => props.puzzle.width);
const interactive = computed(() => props.mode !== "view");
const shading = computed(() => digitShadingOf(props.puzzle));
const values = computed(() => {
  const result = new Map<number, number>(props.entries);
  for (const [id, digit] of props.puzzle.givens) result.set(id, digit);
  return result;
});
const shadeList = computed(() =>
  shading.value === null ? undefined : cellShades(shading.value, size.value, values.value, props.shades),
);
const runs = computed(() =>
  shading.value === null || shadeList.value === undefined
    ? null
    : runViews(shading.value, size.value, shadeList.value, props.selected, props.mode),
);
/**
 * Each clue margin is half a cell per number of the longest clue, plus a quarter cell between the
 * clues and the grid, so both margins and the grid share one square.
 */
const span = computed(() => (shading.value === null ? 0 : marginDepth(shading.value) * 0.5 + 0.25));
/** The board's footprint in cells, margins included, which the shell sizes the board and itself by. */
const footprint = computed(() => ({ "--board-w": size.value + span.value, "--board-h": props.puzzle.height + span.value }));
const frame = computed(() =>
  shading.value === null
    ? {}
    : {
        class: ["digit-shaded", `digit-shaded--${props.mode}`],
        style: { "--n": size.value, "--span": span.value, ...footprint.value },
        "data-testid": "digit-shaded-board",
      },
);
const frameGrid = computed(() => (shading.value === null ? {} : { class: "digit-shaded__grid" }));
/** The margin item in each clue toolbar that takes Tab focus in design mode. */
const marginFocus = ref<Record<ShadeAxis, number>>({ row: 0, column: 0 });
/** Kept on the board when a smaller puzzle replaces a larger one. */
const marginStop = (axis: ShadeAxis): number => Math.min(marginFocus.value[axis], size.value - 1);
const views = computed(() =>
  cellViews(props.puzzle, {
    entries: props.entries,
    notes: props.notes,
    selected: props.selected,
    conflicts: props.conflicts,
    differences: props.differences,
    mode: props.mode,
    highlightGroup: props.highlightGroup ?? null,
    shades: shadeList.value,
  }),
);
const groups = computed(() => groupViews(props.puzzle));
const highlight = computed(() => {
  const index = props.highlightGroup ?? null;
  return index !== null && index >= 0 && index < groups.value.length ? index : null;
});
/** The picked-out group comes last so it is drawn over the others. */
const drawn = computed(() => [...groups.value].sort((a, b) => Number(a.index === highlight.value) - Number(b.index === highlight.value)));
/** Groups holding the selected cell are drawn darker, so a player can see what a cell belongs to. */
const active = computed(() => new Set(views.value.find((view) => view.selected)?.groups ?? []));
/** Past this many groups the overview recedes and only the selected cell's groups stand out. */
const DENSE_GROUPS = 12;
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
  if (props.mode === "play" && props.shadeTool && shading.value !== null) emit("shade", id);
}

function onRunClick(axis: ShadeAxis, index: number): void {
  marginFocus.value = { ...marginFocus.value, [axis]: index };
  emit("editRun", axis, index);
}

function onRunKeydown(event: KeyboardEvent, axis: ShadeAxis, index: number): void {
  if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
  const next = marginKey(event.key, axis, index, size.value);
  if (next === null) return;
  event.preventDefault();
  marginFocus.value = { ...marginFocus.value, [axis]: next };
  const frameElement = root.value?.parentElement;
  frameElement?.querySelector<HTMLElement>(`[data-testid="digit-run-${axis}-${next}"]`)?.focus();
}

function onKeydown(event: KeyboardEvent): void {
  const plain = !event.altKey && !event.ctrlKey && !event.metaKey && !event.shiftKey;
  if (event.key === " " && plain && props.mode === "play" && props.shadeTool && shading.value !== null) {
    event.preventDefault();
    emit("shade", anchor.value);
    return;
  }
  const action = keyAction(props.puzzle, props.mode, props.selected, event);
  if (action === null) return;
  event.preventDefault();
  if (action.kind === "move") {
    if (action.cell !== props.selected) emit("select", action.cell);
  } else if (action.kind === "digit") emit("digit", action.digit);
  else if (action.kind === "erase") emit("erase");
  else if (action.kind === "inspect") emit("inspect", action.cell);
  else emit("toggleNotes");
}

defineExpose({ focus, footprint });
</script>

<template>
  <component :is="shading ? 'div' : Bare" v-bind="frame">
  <component :is="shading ? 'div' : Bare" v-bind="frameGrid">
  <div
    ref="root"
    class="digit-board"
    :class="[
      `digit-board--${mode}`,
      { 'is-noting': mode === 'play' && noteMode, 'is-shading': mode === 'play' && shadeTool && shading !== null, 'has-shading': shading !== null, 'has-groups': groups.length > 0, 'has-many-groups': groups.length > DENSE_GROUPS, 'is-showing-group': highlight !== null },
    ]"
    :style="{ '--n': size, '--note-columns': noteColumns(size), ...(shading ? {} : footprint) }"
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
          'is-shown': cell.shown,
          'is-hinted': cell.id === hinted && cell.value !== null,
          [`is-${cell.shade}`]: cell.shade !== null,
        }"
        :role="interactive ? 'gridcell' : 'cell'"
        :aria-label="cell.label"
        :aria-selected="interactive ? cell.selected : undefined"
        :aria-readonly="interactive && mode === 'play' && cell.given ? true : undefined"
        :tabindex="interactive ? (cell.id === anchor ? 0 : -1) : undefined"
        :data-cell="cell.id"
        :data-testid="`digit-cell-${cell.id}`"
        :data-shade="cell.shade ?? undefined"
        @focus="onCellFocus(cell.id)"
        @click="onCellClick(cell.id)"
      >
        <span v-if="cell.shade === 'shaded'" class="digit-board__shade" aria-hidden="true"></span>
        <span v-else-if="cell.shade === 'clear' && shading?.digits === null" class="digit-board__clear" aria-hidden="true"></span>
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
    <svg
      v-if="groups.length > 0"
      class="digit-board__groups"
      :viewBox="`0 0 ${size} ${puzzle.height}`"
      preserveAspectRatio="none"
      aria-hidden="true"
      focusable="false"
      data-testid="digit-board-groups"
    >
      <path
        v-for="group in drawn"
        :key="group.index"
        class="digit-group"
        :class="[
          `digit-group--${group.drawing}`,
          `digit-group--layer-${group.layer}`,
          { 'is-active': active.has(group.index), 'is-shown': group.index === highlight, 'is-muted': highlight !== null && group.index !== highlight },
        ]"
        :d="group.path"
        :data-group="group.index"
        vector-effect="non-scaling-stroke"
      />
    </svg>
  </div>
  <template v-if="runs">
    <div
      v-for="axis in (['column', 'row'] as const)"
      :key="axis"
      class="digit-runs"
      :class="`digit-runs--${axis}`"
      :role="mode === 'design' ? 'toolbar' : 'list'"
      :aria-label="axis === 'row' ? 'Row clues' : 'Column clues'"
      :aria-orientation="mode === 'design' ? (axis === 'row' ? 'vertical' : 'horizontal') : undefined"
      :data-testid="`digit-runs-${axis}`"
    >
      <template v-for="run in axis === 'row' ? runs.rows : runs.columns" :key="run.index">
        <button
          v-if="mode === 'design'"
          type="button"
          class="digit-run"
          :class="[`digit-run--${run.state}`, { 'is-active': run.active }]"
          :aria-label="run.label"
          :tabindex="marginStop(axis) === run.index ? 0 : -1"
          :data-state="run.state"
          :data-testid="`digit-run-${axis}-${run.index}`"
          @click="onRunClick(axis, run.index)"
          @keydown="onRunKeydown($event, axis, run.index)"
        >
          <span class="digit-run__numbers" aria-hidden="true">
            <span v-for="(text, position) in run.numbers" :key="position" class="digit-run__number">{{ text }}</span>
            <span v-if="run.numbers.length === 0" class="digit-run__number digit-run__none">+</span>
          </span>
        </button>
        <div
          v-else
          role="listitem"
          class="digit-run"
          :class="[`digit-run--${run.state}`, { 'is-active': run.active }]"
          :data-state="run.state"
          :data-testid="`digit-run-${axis}-${run.index}`"
        >
          <span class="visually-hidden">{{ run.label }}</span>
          <span class="digit-run__numbers" aria-hidden="true">
            <span v-for="(text, position) in run.numbers" :key="position" class="digit-run__number">{{ text }}</span>
            <span v-if="run.numbers.length === 0" class="digit-run__number digit-run__none">–</span>
          </span>
        </div>
      </template>
    </div>
  </template>
  </component>
  </component>
</template>

<style scoped src="./board.css"></style>
<style scoped src="./board-shading.css"></style>
