<script setup lang="ts">
import { computed } from "vue";
import { countCells, type Color, type CountClue, type Puzzle } from "../engine";
import { cellColumn, cellRow } from "../model/geometry";
import CountBadge from "./CountBadge.vue";
import {
  COLUMN_LABEL_STEP,
  LABEL_BAND_PAD,
  ROW_LABEL_STEP,
  badgeSpots,
  badgeWidth,
  countSymbol,
  laneOffset,
  pathLanes,
  type MarginLabel,
} from "./countClues";
import "./board-counts.css";

/**
 * One layer of a board's count clues. The board draws `paths` over the cells and under the clues on
 * sides and cells, so a path never hides a relation, a difference or a color mark, and `badges` (each
 * path's number) and `margins` (row and column labels) above them. Only the margin labels take
 * pointer input: choosing one sends `choose`. Everything else leaves taps to the cells and sides.
 */
const props = defineProps<{
  layer: "paths" | "badges" | "margins";
  puzzle: Puzzle;
  counts: readonly CountClue[];
  labels: readonly MarginLabel[];
  starts: ReadonlyMap<number, readonly number[]>;
  /** Shapes and path conditions leave only the right slot for a count. */
  leftSlots: ReadonlySet<number>;
  badgeY: number;
  /** The stored color read as ink on a board with run clues, or `null`. */
  ink: Color | null;
  /** The grid's top-left corner and the edges of the margins that hold labels. */
  originX: number;
  originY: number;
  size: number;
  /** Where the right and bottom label margins begin, and where the left and top ones end. */
  rightStart: number;
  bottomStart: number;
  leftEnd: number;
  topEnd: number;
  /** The clue picked out from the key or the board, or `null`. */
  highlight: number | null;
  /** Whether margin labels respond to the pointer. */
  interactive: boolean;
}>();
const emit = defineEmits<{ choose: [index: number] }>();

const center = (cell: number) => ({
  x: props.originX + cellColumn(props.puzzle.width, cell) * props.size + props.size / 2,
  y: props.originY + cellRow(props.puzzle.width, cell) * props.size + props.size / 2,
});

const pathCells = computed(() => props.counts.map((clue) => (clue.target.kind === "path" ? clue.target.cells : null)));

interface PathView {
  index: number;
  d: string;
  start: { x: number; y: number };
  end: { x: number; y: number };
  dashed: boolean;
  lit: boolean;
  dim: boolean;
}

const paths = computed<PathView[]>(() => {
  const lanes = pathLanes(pathCells.value);
  const views: PathView[] = [];
  pathCells.value.forEach((cells, index) => {
    if (cells === null || cells.length === 0) return;
    const offset = laneOffset(lanes[index] ?? 0);
    const points = cells.map((cell) => {
      const point = center(cell);
      return { x: point.x + offset, y: point.y + offset };
    });
    views.push({
      index,
      d: points.map((point, step) => `${step === 0 ? "M" : "L"}${point.x} ${point.y}`).join(""),
      start: points[0]!,
      end: points.at(-1)!,
      dashed: props.counts[index]?.display === "dashed",
      lit: props.highlight === index,
      dim: props.highlight !== null && props.highlight !== index,
    });
  });
  // The picked-out path goes on top of the others.
  return views.sort((a, b) => Number(a.lit) - Number(b.lit));
});

/** The cells of the picked-out clue, ringed so its whole target stands out. */
const litCells = computed(() => {
  const clue = props.highlight === null ? undefined : props.counts[props.highlight];
  if (clue === undefined) return [];
  return countCells(props.puzzle, clue.target).map((cell) => {
    const { x, y } = center(cell);
    return { key: cell, x: x - props.size / 2, y: y - props.size / 2 };
  });
});

const pathBadges = computed(() =>
  Array.from(props.starts).flatMap(([cell, indices]) => {
    const point = center(cell);
    return badgeSpots(indices, props.leftSlots.has(cell), props.highlight).map(({ index, x, width }) => {
      const clue = props.counts[index]!;
      return {
        index,
        x: point.x - props.size / 2 + x,
        y: point.y - props.size / 2 + props.badgeY,
        scale: Math.min(0.82, width / badgeWidth(clue.count)),
        symbol: countSymbol(clue.color, props.ink),
        count: clue.count,
        lit: props.highlight === index,
        dim: props.highlight !== null && props.highlight !== index,
      };
    });
  }),
);

const margins = computed(() =>
  props.labels.flatMap((label) => {
    const clue = props.counts[label.index];
    if (clue === undefined) return [];
    const along = (label.side === "left" || label.side === "right" ? props.originY : props.originX) + (label.line + 0.5) * props.size;
    const rowOut = LABEL_BAND_PAD + (label.slot + 0.5) * ROW_LABEL_STEP;
    const columnOut = LABEL_BAND_PAD + (label.slot + 0.5) * COLUMN_LABEL_STEP;
    const at = {
      left: { x: props.leftEnd - rowOut, y: along },
      right: { x: props.rightStart + rowOut, y: along },
      top: { x: along, y: props.topEnd - columnOut },
      bottom: { x: along, y: props.bottomStart + columnOut },
    }[label.side];
    return [
      {
        index: label.index,
        side: label.side,
        ...at,
        symbol: countSymbol(clue.color, props.ink),
        count: clue.count,
        lit: props.highlight === label.index,
        dim: props.highlight !== null && props.highlight !== label.index,
      },
    ];
  }),
);
</script>

<template>
  <g v-if="layer === 'paths'" class="board__counts" aria-hidden="true">
    <rect
      v-for="cell in litCells"
      :key="`lit-${cell.key}`"
      class="board__count-ring"
      data-testid="count-ring"
      :data-cell="cell.key"
      :x="cell.x + 5"
      :y="cell.y + 5"
      :width="size - 10"
      :height="size - 10"
      rx="12"
    />
    <g
      v-for="path in paths"
      :key="`path-${path.index}`"
      class="board__count-path"
      :class="{ 'is-dashed': path.dashed, 'is-lit': path.lit, 'is-dim': path.dim }"
      data-testid="count-path"
      :data-index="path.index"
      :data-style="path.dashed ? 'dashed' : 'solid'"
    >
      <path class="board__count-casing" :d="path.d" />
      <path class="board__count-line" :d="path.d" />
      <circle class="board__count-end" :cx="path.start.x" :cy="path.start.y" r="7" />
      <circle class="board__count-end" :cx="path.end.x" :cy="path.end.y" r="7" />
    </g>
  </g>
  <g v-else-if="layer === 'badges'" class="board__counts" aria-hidden="true">
    <g
      v-for="badge in pathBadges"
      :key="`badge-${badge.index}`"
      class="board__count-badge"
      :class="{ 'is-lit': badge.lit, 'is-dim': badge.dim }"
      data-testid="count-badge"
      :data-index="badge.index"
    >
      <CountBadge :symbol="badge.symbol" :count="badge.count" :x="badge.x" :y="badge.y" :scale="badge.scale" />
    </g>
  </g>
  <!-- Duplicates of the count key for pointer users; the key is how keyboards and screen readers reach them. -->
  <g v-else class="board__counts board__count-margins" aria-hidden="true">
    <g
      v-for="label in margins"
      :key="`label-${label.index}`"
      class="board__count-label"
      :class="{ 'is-lit': label.lit, 'is-dim': label.dim, 'is-interactive': interactive }"
      data-testid="count-label"
      :data-index="label.index"
      :data-side="label.side"
      @click="interactive && emit('choose', label.index)"
    >
      <CountBadge :symbol="label.symbol" :count="label.count" :x="label.x" :y="label.y" />
    </g>
  </g>
</template>
