<script setup lang="ts">
/**
 * The art drawn on the grid, from back to front: fills, the selected region's tint, grid lines, regions, diagonals and
 * borders. It renders inside an SVG whose origin is the core rectangle's top-left corner on a whole pixel. Labels, hover
 * marks and the background belong to the canvas.
 */
import { computed } from "vue";
import { parseEdge, parseFace, type Drawing, type Layout } from "./document";
import { gridPath, regionPath } from "./grid";

const props = defineProps<{
  cols: number;
  rows: number;
  layout: Layout;
  drawing: Drawing;
  /** CSS pixels per cell. */
  scale: number;
  /** Index of the selected region in the drawing's list. */
  selectedRegion: number | null;
}>();

/** A cell-unit length as whole pixels from the grid corner: where lines and fill edges are drawn. */
const px = (cells: number): number => Math.round(cells * props.scale);

/** A cell-unit thickness as whole pixels, so that it looks the same wherever it is drawn. */
const thickness = (cells: number, min = 1): number => Math.max(min, px(cells));

/** The pixels that hold a cell's outline. A gap insets every side by half its size. */
function faceBox(cell: { x: number; y: number }) {
  const inset = props.layout.gap / 2;
  return {
    left: px(cell.x + inset),
    top: px(cell.y + inset),
    right: px(cell.x + 1 - inset),
    bottom: px(cell.y + 1 - inset),
  };
}

const gridLines = computed(() => gridPath(props.cols, props.rows, props.layout, props.scale));

const fills = computed(() =>
  Object.entries(props.drawing.fills).flatMap(([key, color]) => {
    const cell = parseFace(key, props.cols, props.rows, props.layout);
    if (!cell) return [];
    // One pixel past the far lines, so a fill reaches under the grid on every side at any zoom.
    const { left, top, right, bottom } = faceBox(cell);
    return [{ key, color, x: left, y: top, width: right - left + 1, height: bottom - top + 1 }];
  }),
);

/** Read on its own so that the contours are not traced again while a stroke replaces only the paint. */
const regionList = computed(() => props.drawing.regions);
const regions = computed(() =>
  regionList.value.flatMap((region, index) => {
    const cells = region.cells.filter((key) => parseFace(key, props.cols, props.rows, props.layout));
    if (cells.length === 0) return [];
    return [{ index, color: region.color, path: regionPath(cells, props.scale, props.layout.gap) }];
  }),
);
const selection = computed(() => regions.value.find((region) => region.index === props.selectedRegion));

const regionStyle = computed(() => ({
  width: thickness(0.02),
  dashes: `${thickness(0.1, 3)} ${thickness(0.07, 2)}`,
}));

const diagonals = computed(() =>
  Object.entries(props.drawing.diagonals).flatMap(([key, diagonal]) => {
    const cell = parseFace(key, props.cols, props.rows, props.layout);
    if (!cell) return [];
    const { left, top, right, bottom } = faceBox(cell);
    const rising = diagonal.direction === "/";
    // Half a pixel in, the ends sit on the centres of the grid lines that meet at the corners.
    return [
      {
        key,
        direction: diagonal.direction,
        color: diagonal.color,
        cells: diagonal.width,
        width: Math.max(1, diagonal.width * props.scale),
        x1: left + 0.5,
        y1: (rising ? bottom : top) + 0.5,
        x2: right + 0.5,
        y2: (rising ? top : bottom) + 0.5,
      },
    ];
  }),
);

const borders = computed(() =>
  Object.entries(props.drawing.borders).flatMap(([key, border]) => {
    const edge = parseEdge(key, props.cols, props.rows, props.layout);
    if (!edge) return [];
    const width = thickness(border.width);
    // The half pixel centres an odd width on its grid line.
    const nudge = width % 2 === 1 ? 0.5 : 0;
    return [
      {
        key,
        color: border.color,
        cells: border.width,
        width,
        x1: px(edge.x1) + nudge,
        y1: px(edge.y1) + nudge,
        x2: px(edge.x2) + nudge,
        y2: px(edge.y2) + nudge,
      },
    ];
  }),
);
</script>

<template>
  <g>
    <g data-layer="fills" shape-rendering="crispEdges">
      <rect
        v-for="fill in fills"
        :key="fill.key"
        data-layer="fill"
        :data-key="fill.key"
        :data-color="fill.color"
        :x="fill.x"
        :y="fill.y"
        :width="fill.width"
        :height="fill.height"
        :fill="fill.color"
      />
    </g>

    <path
      v-if="selection"
      class="region-selection"
      data-testid="region-selection"
      :d="selection.path"
      :fill="selection.color"
      :stroke="selection.color"
      :stroke-width="thickness(0.12, 3)"
    />

    <path class="grid-lines" data-layer="grid" :d="gridLines" />
    <!-- The core rectangle's exact extent, unrounded and whatever the layout: tests and tools measure cells from it. -->
    <rect data-testid="grid" :data-cols="cols" :data-rows="rows" x="0" y="0" :width="cols * scale" :height="rows * scale" fill="none" />

    <g data-layer="regions" shape-rendering="crispEdges" fill="none" :stroke-width="regionStyle.width" :stroke-dasharray="regionStyle.dashes">
      <path
        v-for="region in regions"
        :key="region.index"
        data-layer="region"
        :data-index="region.index"
        :data-color="region.color"
        :data-selected="region.index === selectedRegion"
        :d="region.path"
        :stroke="region.color"
      />
    </g>

    <g data-layer="diagonals" stroke-linecap="round">
      <line
        v-for="diagonal in diagonals"
        :key="diagonal.key"
        data-layer="diagonal"
        :data-key="diagonal.key"
        :data-direction="diagonal.direction"
        :data-color="diagonal.color"
        :data-width="diagonal.cells"
        :x1="diagonal.x1"
        :y1="diagonal.y1"
        :x2="diagonal.x2"
        :y2="diagonal.y2"
        :stroke="diagonal.color"
        :stroke-width="diagonal.width"
      />
    </g>

    <g data-layer="borders" shape-rendering="crispEdges" stroke-linecap="square">
      <line
        v-for="border in borders"
        :key="border.key"
        data-layer="border"
        :data-key="border.key"
        :data-color="border.color"
        :data-width="border.cells"
        :x1="border.x1"
        :y1="border.y1"
        :x2="border.x2"
        :y2="border.y2"
        :stroke="border.color"
        :stroke-width="border.width"
      />
    </g>
  </g>
</template>

<style scoped>
.grid-lines {
  fill: none;
  stroke: #97a0ae;
  stroke-width: 1;
  shape-rendering: crispEdges;
  pointer-events: none;
}

.region-selection {
  /* Holes stay clear whichever way their contours wind. */
  fill-rule: evenodd;
  /* Fades the fill and its outline together, so they do not darken where they overlap. */
  opacity: 0.16;
  pointer-events: none;
}
</style>
