<script setup lang="ts">
import { computed } from "vue";
import type { ChainClue, Color, CountClue, Puzzle } from "../engine";
import { cellColumn, cellRow, edgeKey } from "../model/geometry";
import ChainStepMark from "./ChainStepMark.vue";
import { readChain, requirementWord, type ChainReading } from "./chainClues";
import { laneOffset, pathLanes } from "./countClues";
import "./board-chains.css";
import "./board-counts.css";

/**
 * One layer of a board's path conditions. The board draws `paths` over the cells and under every
 * clue on sides and cells, like count paths, and `marks` (each step's = or ≠ and each path's word
 * badge) above the cells' marks. Paths that share a stretch with a count path or another condition
 * get their own lane. Nothing here takes pointer input: the key is where conditions are chosen.
 */
const props = defineProps<{
  layer: "paths" | "marks";
  puzzle: Puzzle;
  chains: readonly ChainClue[];
  /** The count clues, whose paths keep the first lanes. */
  counts: readonly CountClue[];
  /** Number of marker positions already in use on each side. */
  occupied: ReadonlyMap<string, number>;
  originX: number;
  originY: number;
  size: number;
  /** The condition picked out from the key or the board, or `null`. */
  highlight: number | null;
  /** The colors a player sees, givens included, or `null` outside Play. */
  colorOf: ((cell: number) => Color | null | undefined) | null;
  /** How far below a cell's top edge its lower band's middle is, where badges go. */
  badgeY: number;
  shapes: ReadonlyMap<number, unknown>;
  countStarts: ReadonlyMap<number, readonly number[]>;
}>();

const center = (cell: number) => ({
  x: props.originX + cellColumn(props.puzzle.width, cell) * props.size + props.size / 2,
  y: props.originY + cellRow(props.puzzle.width, cell) * props.size + props.size / 2,
});

const offsets = computed(() => {
  const countPaths = props.counts.map((clue) => (clue.target.kind === "path" ? clue.target.cells : null));
  const lanes = pathLanes([...countPaths, ...props.chains.map((clue) => clue.cells)]);
  return props.chains.map((_, index) => laneOffset(lanes[countPaths.length + index] ?? 0));
});

const readings = computed<(ChainReading | null)[]>(() => {
  const colorOf = props.colorOf;
  return props.chains.map((clue) => (colorOf === null ? null : readChain(clue, colorOf)));
});

const state = (index: number) => ({
  lit: props.highlight === index,
  dim: props.highlight !== null && props.highlight !== index,
});

const paths = computed(() =>
  props.chains
    .map((clue, index) => {
      const offset = offsets.value[index] ?? 0;
      const points = clue.cells.map((cell) => {
        const point = center(cell);
        return { x: point.x + offset, y: point.y + offset };
      });
      return {
        index,
        d: points.map((point, step) => `${step === 0 ? "M" : "L"}${point.x} ${point.y}`).join(""),
        start: points[0]!,
        end: points.at(-1)!,
        dashed: clue.display === "dashed",
        ...state(index),
      };
    })
    // The picked-out path goes on top of the others.
    .sort((a, b) => Number(a.lit) - Number(b.lit)),
);

/** The cells of the picked-out condition, ringed so its whole path stands out. */
const litCells = computed(() => {
  const clue = props.highlight === null ? undefined : props.chains[props.highlight];
  if (clue === undefined) return [];
  return clue.cells.map((cell) => {
    const { x, y } = center(cell);
    return { key: cell, x: x - props.size / 2, y: y - props.size / 2 };
  });
});

// Keep step marks on the side. Moving one along the path into a cell would cover its
// color, number or shape. Allocate space to the inspected comparison first.
const crossings = computed(() => {
  const result = new Map<string, number[]>();
  props.chains.forEach((clue, index) => {
    for (let i = 1; i < clue.cells.length; i++) {
      const side = edgeKey(clue.cells[i - 1]!, clue.cells[i]!);
      const list = result.get(side) ?? [];
      list.push(index);
      result.set(side, list);
    }
  });
  return result;
});

const marks = computed(() =>
  props.chains
    .map((clue, index) => {
      const lit = props.highlight === index;
      const reading = readings.value[index];
      return {
        index,
        ...state(index),
        steps: clue.steps.flatMap((relation, step) => {
          const a = clue.cells[step]!;
          const b = clue.cells[step + 1]!;
          const side = edgeKey(a, b);
          const shared = crossings.value.get(side)!;
          const used = props.occupied.get(side) ?? 0;
          const space = 2 - used;
          if (space <= 0) return [];
          // Highlighting an already visible step must not swap the two markers.
          const picked = props.highlight === null ? -1 : shared.indexOf(props.highlight);
          const slot = lit && picked >= space ? space - 1 : shared.indexOf(index);
          if (slot >= space || (!lit && picked >= space && slot === space - 1)) return [];
          const lane = offsets.value[index] ?? 0;
          const offset = used ? 25 : shared.length === 1 ? Math.max(-13, Math.min(13, lane)) : slot === 0 ? -13 : 13;
          const from = center(a);
          const to = center(b);
          return [{
            key: step,
            relation,
            x: (from.x + to.x) / 2 + (from.x === to.x ? offset : 0),
            y: (from.y + to.y) / 2 + (from.y === to.y ? offset : 0),
            scale: used ? 0.72 : lit ? 1 : 0.86,
            // Players see which steps their colors decide on the condition they inspect.
            state: lit && reading ? reading.steps[step]! : null,
          }];
        }),
      };
    })
    .sort((a, b) => Number(a.lit) - Number(b.lit)),
);

/** Characters of the badge's word, and the room for a settled mark after it. */
const CHAR = 8.6;
const PAD = 7;
const MARK = 15;
const BADGE_HEIGHT = 24;
/** The widest badge in an empty lower band, and in the right half beside a count or shape. */
const WIDE = 56;
const NARROW = 27;

/**
 * One word badge per starting cell, in the lower band the board keeps free for badges: the first
 * condition that starts there, or the picked-out one. In a shared cell use the number
 * in the key instead of trying to squeeze the entire requirement into half a badge.
 */
const badges = computed(() => {
  const starts = new Map<number, number[]>();
  props.chains.forEach((clue, index) => {
    const list = starts.get(clue.cells[0]!);
    if (list) list.push(index);
    else starts.set(clue.cells[0]!, [index]);
  });
  return Array.from(starts).flatMap(([cell, indices]) => {
    const shape = props.shapes.has(cell);
    const count = props.countStarts.has(cell);
    if (shape && count) return [];
    const narrow = shape || count;
    const index = props.highlight !== null && indices.includes(props.highlight) ? props.highlight : indices[0]!;
    const clue = props.chains[index]!;
    const word = requirementWord(clue);
    const text = narrow ? `#${index + 1}` : indices.length > 1 ? `${word} +${indices.length - 1}` : word;
    const result = readings.value[index]?.result ?? "open";
    const mark = result === "open" ? null : result;
    const natural = PAD * 2 + text.length * CHAR + (mark ? MARK : 0);
    const { x, y } = center(cell);
    const cx = x + (shape ? 15 : count ? -15 : 0);
    const cy = y - props.size / 2 + props.badgeY;
    return [{
      index,
      cell,
      text,
      mark,
      x: cx - natural / 2,
      y: cy - BADGE_HEIGHT / 2,
      width: natural,
      scale: Math.min(1, (narrow ? NARROW : WIDE) / natural),
      cx,
      cy,
      ...state(index),
    }];
  });
});
</script>

<template>
  <g v-if="layer === 'paths'" class="board__chains" aria-hidden="true">
    <rect
      v-for="cell in litCells"
      :key="`lit-${cell.key}`"
      class="board__count-ring"
      data-testid="chain-ring"
      :data-cell="cell.key"
      :x="cell.x + 5"
      :y="cell.y + 5"
      :width="size - 10"
      :height="size - 10"
      rx="12"
    />
    <g
      v-for="path in paths"
      :key="`chain-${path.index}`"
      class="board__chain"
      :class="{ 'is-dashed': path.dashed, 'is-lit': path.lit, 'is-dim': path.dim }"
      data-testid="chain-path"
      :data-index="path.index"
      :data-style="path.dashed ? 'dashed' : 'solid'"
    >
      <path class="board__chain-casing" :d="path.d" />
      <path class="board__chain-line" :d="path.d" />
      <circle class="board__chain-end" :cx="path.start.x" :cy="path.start.y" r="6" />
      <circle class="board__chain-end" :cx="path.end.x" :cy="path.end.y" r="6" />
    </g>
  </g>
  <g v-else class="board__chains" aria-hidden="true">
    <g
      v-for="chain in marks"
      :key="`marks-${chain.index}`"
      class="board__chain-marks"
      :class="{ 'is-lit': chain.lit, 'is-dim': chain.dim }"
      data-testid="chain-steps"
      :data-index="chain.index"
    >
      <ChainStepMark
        v-for="step in chain.steps"
        :key="step.key"
        :relation="step.relation"
        :x="step.x"
        :y="step.y"
        :state="step.state"
        :scale="step.scale"
        data-testid="chain-step"
        :data-step="step.key"
        :data-relation="step.relation"
        :data-state="step.state ?? undefined"
      />
    </g>
    <g
      v-for="badge in badges"
      :key="`badge-${badge.cell}`"
      class="board__chain-badge chain-badge"
      :class="{ 'is-lit': badge.lit, 'is-dim': badge.dim, [`is-${badge.mark}`]: badge.mark !== null }"
      data-testid="chain-badge"
      :data-index="badge.index"
      :data-result="badge.mark ?? 'open'"
      :transform="badge.scale === 1 ? undefined : `translate(${badge.cx} ${badge.cy}) scale(${badge.scale}) translate(${-badge.cx} ${-badge.cy})`"
    >
      <rect class="chain-badge__tag" :x="badge.x" :y="badge.y" :width="badge.width" :height="BADGE_HEIGHT" rx="8" />
      <text class="chain-badge__text" :x="badge.x + PAD + (badge.text.length * CHAR) / 2" :y="badge.cy + 1">{{ badge.text }}</text>
      <path
        v-if="badge.mark === 'met'"
        class="chain-badge__mark"
        :d="`M${badge.x + badge.width - PAD - 12} ${badge.cy}l4 4l8 -9`"
      />
      <path
        v-else-if="badge.mark === 'broken'"
        class="chain-badge__mark"
        :d="`M${badge.x + badge.width - PAD - 11} ${badge.cy - 5}l9 10m0 -10l-9 10`"
      />
    </g>
  </g>
</template>
