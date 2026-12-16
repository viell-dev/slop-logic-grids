<script setup lang="ts">
/**
 * The art drawn on the grid, from back to front: fills, lines, the selected region's tint, grid lines, regions,
 * diagonals, borders and the notch a click would draw or clear. It renders inside an SVG whose origin is the core
 * rectangle's top-left corner on a whole pixel. Marks are drawn wherever the sheet holds them, including beyond the
 * grid's cells. Labels, other hover marks and the background belong to the canvas.
 */
import { computed, useId } from "vue";
import { borderGeometry, faceBox, splitEnds, strokePath } from "./artworkGeometry";
import { autoInk, DARK_INK, LIGHT_INK } from "./contrast";
import { parseSheetEdge, parseSheetFace, type Border, type Drawing, type Layout } from "./document";
import { gridPath, onGridLine, regionPath } from "./grid";
import { spacing } from "./spacing";

const props = defineProps<{
  cols: number;
  rows: number;
  layout: Layout;
  drawing: Drawing;
  /** CSS pixels per cell. */
  scale: number;
  /** Index of the selected region in the drawing's list. */
  selectedRegion: number | null;
  /** The notch a click would draw, or with `erase` clear, on one edge. It is shown in place of what the edge holds. */
  notchPreview?: { key: string; style: Border; erase: boolean } | null;
}>();

/** A region colour that asks for whichever ink is legible on each cell the outline crosses. */
const AUTO = "auto";
/** The selected region's tint when its own colour is automatic: a mid-tone that shows on pale and dark fills. */
const AUTO_TINT = "#2f6fed";
/** How see-through a line is, so the fills under it still read. */
const LINE_OPACITY = 0.65;
/** How see-through a notch is while it is only a preview, or about to be cleared. */
const GHOST_OPACITY = 0.35;
/** A rectangle that holds any drawing, for clip paths that keep everything except a few holes. */
const EVERYWHERE = "M-1e7 -1e7H1e7V1e7H-1e7Z";

/** Clip path names that stay unique when several drawings share a page. */
const id = useId().replace(/[^\w-]/g, "-");
const clips = { dark: `${id}-dark`, light: `${id}-light` };
const clipUrl = (name: string): string => `url(#${name})`;

/** A cell-unit length as whole pixels from the grid corner: where lines and fill edges are drawn. */
const px = (cells: number): number => Math.round(cells * props.scale);

/** A cell-unit thickness as whole pixels, so that it looks the same wherever it is drawn. */
const thickness = (cells: number, min = 1): number => Math.max(min, px(cells));

/** Where columns and rows sit once the layout's extra space is inserted. */
const axes = computed(() => spacing(props.layout));

/** The core rectangle's far corner in pixels, unrounded. */
const extent = computed(() => ({
  width: axes.value.x.end(props.cols - 1) * props.scale,
  height: axes.value.y.end(props.rows - 1) * props.scale,
}));

const fills = computed(() =>
  Object.entries(props.drawing.fills).flatMap(([key, color]) => {
    const cell = parseSheetFace(key, props.cols, props.rows, props.layout);
    if (!cell) return [];
    return [{ key, color, ...faceBox(cell, axes.value, props.scale, props.layout.gap) }];
  }),
);

/**
 * Lines grouped by colour. A group fades as one, so segments that meet at a bend or cross in the same colour do not
 * darken where their round ends overlap. The half pixel puts whole coordinates on the centres of the grid lines.
 */
const lineGroups = computed(() => {
  const { x, y } = axes.value;
  const at = (axis: typeof x, value: number): number => axis.at(value) * props.scale + 0.5;
  const groups = new Map<string, { index: number; cells: number; width: number; x1: number; y1: number; x2: number; y2: number }[]>();
  for (const [index, line] of (props.drawing.lines ?? []).entries()) {
    const group = groups.get(line.color) ?? [];
    groups.set(line.color, group);
    group.push({
      index,
      cells: line.width,
      width: Math.max(1, line.width * props.scale),
      x1: at(x, line.x1),
      y1: at(y, line.y1),
      x2: at(x, line.x2),
      y2: at(y, line.y2),
    });
  }
  return [...groups].map(([color, lines]) => ({ color, lines }));
});

/** Read on its own so that the contours are not traced again while a stroke replaces only the paint. */
const regionList = computed(() => props.drawing.regions);
const regions = computed(() =>
  regionList.value.flatMap((region, index) => {
    const cells = region.cells.filter((key) => parseSheetFace(key, props.cols, props.rows, props.layout));
    if (cells.length === 0) return [];
    const auto = region.color === AUTO;
    return [
      {
        index,
        color: region.color,
        auto,
        // An automatic outline starts in dark ink, the right one for the pale sheet and for pale fills.
        ink: auto ? DARK_INK : region.color,
        path: regionPath(cells, props.scale, props.layout.gap, props.layout),
      },
    ];
  }),
);
const selection = computed(() => regions.value.find((region) => region.index === props.selectedRegion));

/**
 * The boxes of the fills that need light ink, as one path, when an automatic region is there to use it. An outline
 * lies inside its cells' boxes and boxes never overlap, so clipping the light copy to them and the dark copy to
 * everything else paints each stretch of an outline exactly once.
 */
const darkCells = computed(() => {
  if (!regions.value.some((region) => region.auto)) return "";
  let path = "";
  for (const { color, left, top, right, bottom } of fills.value) {
    if (autoInk(color) === LIGHT_INK) path += `M${left} ${top}H${right}V${bottom}H${left}Z`;
  }
  return path;
});

const regionStyle = computed(() => ({
  width: thickness(0.02),
  dashes: `${thickness(0.1, 3)} ${thickness(0.07, 2)}`,
}));

const diagonals = computed(() =>
  Object.entries(props.drawing.diagonals).flatMap(([key, diagonal]) => {
    const cell = parseSheetFace(key, props.cols, props.rows, props.layout);
    if (!cell) return [];
    const [start, end] = splitEnds(faceBox(cell, axes.value, props.scale, props.layout.gap), diagonal.direction);
    return [
      {
        key,
        direction: diagonal.direction,
        color: diagonal.color,
        cells: diagonal.width,
        width: Math.max(1, diagonal.width * props.scale),
        x1: start.x, y1: start.y, x2: end.x, y2: end.y,
      },
    ];
  }),
);

/** A border as drawn: a straight line between two points, or the path of a notched one. */
type DrawnBorder = {
  key: string;
  color: string;
  cells: number;
  width: number;
  notch: Border["notch"];
  path: string;
  x1: number;
  y1: number;
  x2: number;
  y2: number;
};

/**
 * Each border runs along its cell's side, centred on the boundary: in the middle of any space inserted there. A
 * notched border swaps its middle third for a chevron as deep as half that third, a right angle, pointing right or
 * down when positive and left or up when negative.
 */
function drawBorder(key: string, border: Border): DrawnBorder | null {
  const edge = parseSheetEdge(key, props.cols, props.rows, props.layout);
  if (!edge) return null;
  const { start, end, stroke, width } = borderGeometry(edge, border, axes.value, props.scale);
  return {
    key, color: border.color, cells: border.width, width, notch: border.notch,
    path: border.notch ? strokePath(stroke) : "",
    x1: start.x, y1: start.y, x2: end.x, y2: end.y,
  };
}

const borders = computed(() =>
  Object.entries(props.drawing.borders).flatMap(([key, border]) => drawBorder(key, border) ?? []),
);

/** The previewed notch. Clearing shows the notch that is there, since its width can differ from the chosen one. */
const ghost = computed(() => {
  const preview = props.notchPreview;
  if (!preview) return null;
  const held = props.drawing.borders[preview.key];
  const drawn = drawBorder(preview.key, preview.erase && held?.notch ? held : preview.style);
  return drawn?.notch ? { ...drawn, erase: preview.erase } : null;
});

/** The border the preview stands in for. It stays in the document and in the page, unseen. */
const concealed = computed(() => {
  const key = ghost.value?.key;
  return key !== undefined && props.drawing.borders[key] ? key : null;
});

/**
 * The edges a notch draws in place of the grid, shown or previewed. The same set is kept while its members are, so
 * that other edits and pointer moves leave the grid's path alone.
 */
const notched = computed<ReadonlySet<string>>((previous) => {
  const next = new Set<string>();
  const add = (border: DrawnBorder): void => {
    if (border.notch && onGridLine(border.key, props.layout, props.scale)) next.add(border.key);
  };
  borders.value.forEach(add);
  if (ghost.value) add(ghost.value);
  return previous?.size === next.size && [...next].every((key) => previous.has(key)) ? previous : next;
});
const gridLines = computed(() => gridPath(props.cols, props.rows, props.layout, props.scale, notched.value));
</script>

<template>
  <g>
    <!-- The layers that can hold thousands of marks are memoized, so moving a notch preview does not compare them. -->
    <g v-memo="[fills]" data-layer="fills" shape-rendering="crispEdges">
      <!-- One pixel past the far lines, so a fill reaches under the grid on every side at any zoom. -->
      <rect
        v-for="fill in fills"
        :key="fill.key"
        data-layer="fill"
        :data-key="fill.key"
        :data-color="fill.color"
        :x="fill.left"
        :y="fill.top"
        :width="fill.right - fill.left + 1"
        :height="fill.bottom - fill.top + 1"
        :fill="fill.color"
      />
    </g>

    <g v-memo="[lineGroups]" data-layer="lines" fill="none" stroke-linecap="round">
      <g v-for="group in lineGroups" :key="group.color" :opacity="LINE_OPACITY">
        <line
          v-for="line in group.lines"
          :key="line.index"
          data-layer="line"
          :data-index="line.index"
          :data-color="group.color"
          :data-width="line.cells"
          :x1="line.x1"
          :y1="line.y1"
          :x2="line.x2"
          :y2="line.y2"
          :stroke="group.color"
          :stroke-width="line.width"
        />
      </g>
    </g>

    <path
      v-if="selection"
      class="region-selection"
      :class="{ auto: selection.auto }"
      data-testid="region-selection"
      :d="selection.path"
      :fill="selection.auto ? AUTO_TINT : selection.color"
      :stroke="selection.auto ? AUTO_TINT : selection.color"
      :stroke-width="thickness(0.12, 3)"
    />

    <!-- Drawn without the edges that are notched, so whatever lies beneath shows through and nothing has to match it. -->
    <path class="grid-lines" data-layer="grid" :d="gridLines" />
    <!-- The core rectangle's exact extent, unrounded and whatever the layout: tests and tools measure cells from it. -->
    <rect data-testid="grid" :data-cols="cols" :data-rows="rows" x="0" y="0" :width="extent.width" :height="extent.height" fill="none" />

    <!-- An automatic outline is drawn twice from one path, in light ink over dark fills only, so its dashes stay in step. -->
    <template v-if="darkCells">
      <clipPath :id="clips.dark"><path :d="darkCells" /></clipPath>
      <clipPath :id="clips.light"><path clip-rule="evenodd" :d="EVERYWHERE + darkCells" /></clipPath>
    </template>
    <g data-layer="regions" shape-rendering="crispEdges" fill="none" :stroke-width="regionStyle.width" :stroke-dasharray="regionStyle.dashes">
      <template v-for="region in regions" :key="region.index">
        <path
          data-layer="region"
          :data-index="region.index"
          :data-color="region.color"
          :data-selected="region.index === selectedRegion"
          :d="region.path"
          :stroke="region.ink"
          :clip-path="region.auto && darkCells ? clipUrl(clips.light) : undefined"
        />
        <path
          v-if="region.auto && darkCells"
          data-layer="region-contrast"
          :data-index="region.index"
          :d="region.path"
          :stroke="LIGHT_INK"
          :clip-path="clipUrl(clips.dark)"
        />
      </template>
    </g>

    <g v-memo="[diagonals]" data-layer="diagonals" stroke-linecap="round">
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

    <!-- A notched border's straight ends stay on whole pixels; only the chevron's slopes need smoothing. -->
    <g
      v-memo="[borders, concealed]"
      data-layer="borders"
      shape-rendering="crispEdges"
      stroke-linecap="square"
      fill="none"
    >
      <template v-for="border in borders" :key="border.key">
        <path
          v-if="border.notch"
          data-layer="border"
          :data-key="border.key"
          :data-color="border.color"
          :data-width="border.cells"
          :data-notch="border.notch"
          :visibility="border.key === concealed ? 'hidden' : undefined"
          :d="border.path"
          :stroke="border.color"
          :stroke-width="border.width"
          stroke-linejoin="miter"
          shape-rendering="geometricPrecision"
        />
        <line
          v-else
          data-layer="border"
          :data-key="border.key"
          :data-color="border.color"
          :data-width="border.cells"
          :visibility="border.key === concealed ? 'hidden' : undefined"
          :x1="border.x1"
          :y1="border.y1"
          :x2="border.x2"
          :y2="border.y2"
          :stroke="border.color"
          :stroke-width="border.width"
        />
      </template>
    </g>

    <path
      v-if="ghost"
      class="notch-ghost"
      data-hover="notch"
      :data-key="ghost.key"
      :data-erase="ghost.erase"
      :d="ghost.path"
      fill="none"
      :stroke="ghost.color"
      :stroke-width="ghost.width"
      stroke-linecap="square"
      stroke-linejoin="miter"
      shape-rendering="geometricPrecision"
      :opacity="GHOST_OPACITY"
    />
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

.notch-ghost {
  pointer-events: none;
}

.region-selection {
  /* Holes stay clear whichever way their contours wind. */
  fill-rule: evenodd;
  /* Fades the fill and its outline together, so they do not darken where they overlap. */
  opacity: 0.16;
  pointer-events: none;
}

/* Stronger, because an automatic region is the one expected to sit on dark fills. */
.region-selection.auto {
  opacity: 0.3;
}
</style>
