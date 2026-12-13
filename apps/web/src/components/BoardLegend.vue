<script setup lang="ts">
import { computed } from "vue";
import { runsOf, tileRunsOf, type Puzzle } from "../engine";
import { answerModeOf, areasOf, asksBorders, asksColors, chainsOf, countsOf, differencesOf, relationsOf, shapesOf } from "../model/puzzle";
import ChainStepMark from "./ChainStepMark.vue";
import CountBadge from "./CountBadge.vue";
import TileSwatch from "./TileSwatch.vue";
import { BACKGROUND, describeTile } from "./boardTiles";
import { countSymbol } from "./countClues";
import { backgroundOf } from "../model/runLines";
import "./board-areas.css";
import "./board-chains.css";
import "./board-counts.css";
import "./board-regions.css";
import "./board-runs.css";
import "./board-shapes.css";
import "./board-tiles.css";
import type { BoardMode } from "./types";

const props = defineProps<{ mode: BoardMode; puzzle: Puzzle }>();

const colors = computed(() => asksColors(answerModeOf(props.puzzle)));
/** With run clues, the colors read as ink and background, named by the stored color they use. */
const runs = computed(() => (colors.value ? runsOf(props.puzzle) : null));
const background = computed(() => (runs.value === null ? null : backgroundOf(runs.value)));
/** With tiles, each tile in palette order with its letter and appearance, then background. */
const tiles = computed(() => (colors.value ? tileRunsOf(props.puzzle) : null));
const tileEntries = computed(() =>
  (tiles.value?.tiles ?? []).map((tile) => ({ id: tile.id, text: describeTile(tiles.value!, tile.id) })),
);
/** The two-color clues and relations do not exist alongside tiles. */
const twoColor = computed(() => colors.value && tiles.value === null);
const borders = computed(() => asksBorders(answerModeOf(props.puzzle)));
/** Players of a borders-only puzzle can paint regions as well as draw borders. */
const regions = computed(() => props.mode === "play" && answerModeOf(props.puzzle) === "borders");
/** Authors see area sizes whenever they can place them; players only when the puzzle has some. */
const areaShown = computed(
  () => borders.value && (areasOf(props.puzzle).length > 0 || props.mode === "design"),
);
/** Authors see size differences whenever they can place them; players only when the puzzle has some. */
const differenceShown = computed(
  () => borders.value && (differencesOf(props.puzzle).length > 0 || props.mode === "design"),
);
/** Authors see cell shapes whenever they can place them; players only when the puzzle has some. */
const shapeShown = computed(
  () => borders.value && (shapesOf(props.puzzle).length > 0 || props.mode === "design"),
);
/** Authors see both kinds of count whenever they can place them; players only those the puzzle uses. */
const countShown = computed(() => {
  const counts = colors.value ? countsOf(props.puzzle) : [];
  const all = props.mode === "design" && twoColor.value;
  return {
    line: all || counts.some((clue) => clue.target.kind !== "path"),
    path: all || counts.some((clue) => clue.target.kind === "path"),
  };
});
/** Authors see path conditions whenever they can place them; players only when the puzzle has some. */
const chainShown = computed(() => colors.value && ((props.mode === "design" && twoColor.value) || chainsOf(props.puzzle).length > 0));
const countExample = computed(() => countSymbol("blue", runs.value?.ink ?? null));

/** Authors see every relation they can place; players only those the puzzle uses. */
const relationShown = computed(() => {
  const used = new Set(relationsOf(props.puzzle).map(([, , relation]) => relation));
  const all = props.mode === "design" && twoColor.value;
  return { same: all || used.has("same"), different: all || used.has("different") };
});
</script>

<template>
  <ul
    class="legend"
    :class="{ 'legend--regions': regions, 'legend--runs': runs !== null || tiles !== null, 'legend--tiles': tiles !== null }"
    aria-label="Board key"
  >
    <template v-if="tiles">
      <li v-for="entry in tileEntries" :key="entry.id" :data-testid="`legend-tile-${entry.id}`">
        <TileSwatch class="legend__swatch" :runs="tiles" :value="entry.id" />
        <span><span class="legend__tile-id">{{ entry.id }}</span> <span class="legend__run-key">{{ entry.text }}</span></span>
      </li>
      <li data-testid="legend-tile-background">
        <TileSwatch class="legend__swatch" :runs="tiles" :value="BACKGROUND" />
        Background <span class="legend__run-key">({{ tiles.background.toUpperCase() }}, cross)</span>
      </li>
      <li data-testid="legend-tile-undecided">
        <svg viewBox="0 0 40 40" aria-hidden="true" class="legend__swatch">
          <rect width="40" height="40" class="board__cell board__cell--tile-undecided" />
        </svg>
        Undecided
      </li>
      <li>
        <svg viewBox="0 0 40 40" aria-hidden="true" class="legend__swatch">
          <rect width="40" height="40" class="board__cell board__cell--tile-undecided" />
          <path d="M4 4h14L4 18Z" class="board__pin board__pin--legend" />
        </svg>
        Fixed (pin)
      </li>
      <li v-if="mode === 'play'" data-testid="legend-satisfied">
        <svg viewBox="0 0 40 40" aria-hidden="true" class="legend__swatch board__run-clue--satisfied">
          <rect width="40" height="40" class="board__run-tray" />
          <path d="M11 21l6 6l12 -14" class="board__run-tick" />
        </svg>
        Line satisfied, undecided cells as background
      </li>
      <li v-if="mode !== 'view'" data-testid="legend-impossible">
        <svg viewBox="0 0 40 40" aria-hidden="true" class="legend__swatch board__run-clue--impossible">
          <rect width="40" height="40" class="board__run-tray" />
          <g class="board__run-alert">
            <circle cx="20" cy="20" r="12" />
            <path d="M20 13v8" />
            <circle class="board__run-alert-dot" cx="20" cy="26.5" r="2.2" />
          </g>
        </svg>
        {{ mode === "play" ? "Line impossible so far" : "Impossible clue" }}
      </li>
    </template>
    <template v-else-if="runs">
      <li data-testid="legend-ink">
        <svg viewBox="0 0 40 40" aria-hidden="true" class="legend__swatch">
          <rect width="40" height="40" class="board__cell board__cell--ink" />
        </svg>
        Ink <span class="legend__run-key">({{ runs.ink }})</span>
      </li>
      <li data-testid="legend-background">
        <svg viewBox="0 0 40 40" aria-hidden="true" class="legend__swatch">
          <rect width="40" height="40" class="board__cell board__cell--background" />
          <path d="M13 13l14 14m0 -14l-14 14" class="board__run-cross" />
        </svg>
        Background <span class="legend__run-key">({{ background }}, cross)</span>
      </li>
      <li data-testid="legend-blank">
        <svg viewBox="0 0 40 40" aria-hidden="true" class="legend__swatch">
          <rect width="40" height="40" class="board__cell board__cell--blank" />
        </svg>
        Blank
      </li>
      <li>
        <svg viewBox="0 0 40 40" aria-hidden="true" class="legend__swatch">
          <rect width="40" height="40" class="board__cell board__cell--ink" />
          <g class="board__run-mark--ink"><path d="M4 4h14L4 18Z" class="board__pin" /></g>
        </svg>
        Fixed (pin)
      </li>
      <li v-if="mode === 'play'" data-testid="legend-satisfied">
        <svg viewBox="0 0 40 40" aria-hidden="true" class="legend__swatch board__run-clue--satisfied">
          <rect width="40" height="40" class="board__run-tray" />
          <path d="M11 21l6 6l12 -14" class="board__run-tick" />
        </svg>
        Line satisfied, blanks as background
      </li>
      <li v-if="mode !== 'view'" data-testid="legend-impossible">
        <svg viewBox="0 0 40 40" aria-hidden="true" class="legend__swatch board__run-clue--impossible">
          <rect width="40" height="40" class="board__run-tray" />
          <g class="board__run-alert">
            <circle cx="20" cy="20" r="12" />
            <path d="M20 13v8" />
            <circle class="board__run-alert-dot" cx="20" cy="26.5" r="2.2" />
          </g>
        </svg>
        {{ mode === "play" ? "Line impossible so far" : "Impossible clue" }}
      </li>
    </template>
    <template v-else-if="colors">
      <li>
        <svg viewBox="0 0 40 40" aria-hidden="true" class="legend__swatch">
          <rect width="40" height="40" class="board__cell board__cell--blue" />
          <circle cx="20" cy="20" r="8" class="board__glyph board__glyph--blue" />
        </svg>
        Blue (circle)
      </li>
      <li>
        <svg viewBox="0 0 40 40" aria-hidden="true" class="legend__swatch">
          <rect width="40" height="40" class="board__cell board__cell--yellow" />
          <path d="M20 10 30 20 20 30 10 20Z" class="board__glyph board__glyph--yellow" />
        </svg>
        Yellow (diamond)
      </li>
      <li>
        <svg viewBox="0 0 40 40" aria-hidden="true" class="legend__swatch">
          <rect width="40" height="40" class="board__cell board__cell--empty" />
          <path d="M4 4h14L4 18Z" class="board__pin board__pin--legend" />
        </svg>
        Fixed color (pin)
      </li>
    </template>
    <li v-if="relationShown.same">
      <svg viewBox="0 0 40 40" aria-hidden="true" class="legend__swatch">
        <rect width="40" height="40" class="board__cell board__cell--empty" />
        <line x1="20" y1="2" x2="20" y2="38" class="board__grid" />
        <g class="board__relation board__relation--same">
          <circle cx="20" cy="20" r="11" />
          <path d="M14.5 17h11M14.5 23h11" />
        </g>
      </svg>
      Same color (=)
    </li>
    <li v-if="relationShown.different">
      <svg viewBox="0 0 40 40" aria-hidden="true" class="legend__swatch">
        <rect width="40" height="40" class="board__cell board__cell--empty" />
        <line x1="20" y1="2" x2="20" y2="38" class="board__grid" />
        <g class="board__relation board__relation--different">
          <circle cx="20" cy="20" r="11" />
          <path d="M14.5 17h11M14.5 23h11M22.5 12.5l-5 15" />
        </g>
      </svg>
      Different colors (≠)
    </li>
    <li v-if="countShown.line" data-testid="legend-count-line">
      <svg viewBox="0 0 40 40" aria-hidden="true" class="legend__swatch">
        <rect width="40" height="40" class="board__cell board__cell--empty" />
        <CountBadge :symbol="countExample" :count="2" :x="20" :y="20" :scale="0.72" />
      </svg>
      Count beside a row or column: exactly that many cells of the color shown
    </li>
    <li v-if="countShown.path" data-testid="legend-count-path">
      <svg viewBox="0 0 40 40" aria-hidden="true" class="legend__swatch">
        <rect width="40" height="40" class="board__cell board__cell--empty" />
        <path class="count-sample__casing" d="M6 31H22V9H34" />
        <path class="count-sample__line" d="M6 31H22V9H34" />
        <circle class="board__count-end" cx="6" cy="31" r="3" />
        <circle class="board__count-end" cx="34" cy="9" r="3" />
      </svg>
      Count path, solid or dashed: exactly that many of the cells it passes through
    </li>
    <li v-if="chainShown" data-testid="legend-chain">
      <svg viewBox="0 0 40 40" aria-hidden="true" class="legend__swatch">
        <rect width="40" height="40" class="board__cell board__cell--empty" />
        <path class="chain-sample__casing" d="M5 30H20V8H35" />
        <path class="chain-sample__line" d="M5 30H20V8H35" />
        <ChainStepMark relation="same" :x="20" :y="19" :scale="0.62" />
        <ChainStepMark relation="different" :x="29" :y="8" :scale="0.62" />
      </svg>
      Path condition: each step asks for the same color (=) or different colors (≠); its key says every step, at
      least one, not all or none
    </li>
    <template v-if="regions">
      <li data-testid="legend-paint">
        <svg viewBox="0 0 40 40" aria-hidden="true" class="legend__swatch">
          <rect width="40" height="40" class="board__paint board__paint--teal" />
          <text class="paint-initial" x="20" y="20">T</text>
        </svg>
        Same paint joins cells unless a border divides them
      </li>
      <li data-testid="legend-implied">
        <svg viewBox="0 0 40 40" aria-hidden="true" class="legend__swatch">
          <rect width="20" height="40" class="board__paint board__paint--blue" />
          <rect x="20" width="20" height="40" class="board__paint board__paint--yellow" />
          <text class="paint-initial" x="9" y="20">B</text>
          <text class="paint-initial" x="31" y="20">Y</text>
          <line x1="20" y1="1" x2="20" y2="39" class="board__seam" />
        </svg>
        Paint changes: implied border
      </li>
      <li data-testid="legend-drawn">
        <svg viewBox="0 0 40 40" aria-hidden="true" class="legend__swatch">
          <rect width="40" height="40" class="board__paint board__paint--blue" />
          <line x1="20" y1="4" x2="20" y2="36" class="board__border-casing" />
          <line x1="20" y1="4" x2="20" y2="36" class="board__border" />
        </svg>
        Your border
      </li>
      <li>
        <svg viewBox="0 0 40 40" aria-hidden="true" class="legend__swatch">
          <rect width="40" height="40" class="board__cell board__cell--empty" />
          <line x1="20" y1="4" x2="20" y2="36" class="board__border-casing" />
          <line x1="20" y1="4" x2="20" y2="36" class="board__border" />
          <circle cx="20" cy="20" r="3" class="board__rivet" />
        </svg>
        Fixed border (rivet)
      </li>
    </template>
    <template v-else-if="borders">
      <li>
        <svg viewBox="0 0 40 40" aria-hidden="true" class="legend__swatch">
          <rect width="40" height="40" class="board__cell board__cell--empty" />
          <line x1="20" y1="2" x2="20" y2="38" class="board__border board__border--given-line" />
          <circle cx="20" cy="20" r="3" class="board__rivet" />
        </svg>
        Fixed border (rivet)
      </li>
      <li v-if="mode === 'play'">
        <svg viewBox="0 0 40 40" aria-hidden="true" class="legend__swatch">
          <rect width="40" height="40" class="board__cell board__cell--empty" />
          <line x1="20" y1="2" x2="20" y2="38" class="board__border board__border--drawn-line" />
        </svg>
        Your border
      </li>
    </template>
    <li v-if="borders">
      <svg viewBox="0 0 40 40" aria-hidden="true" class="legend__swatch">
        <rect width="40" height="40" class="board__cell board__cell--empty" />
        <line x1="2" y1="20" x2="38" y2="20" class="board__grid" />
        <g class="board__bridge" transform="translate(20 20) scale(0.7)">
          <rect x="-7" y="-16" width="14" height="19" rx="7" />
          <rect x="-7" y="-3" width="14" height="19" rx="7" />
        </g>
      </svg>
      Fixed open (link)
    </li>
    <li v-if="areaShown" data-testid="legend-area">
      <svg viewBox="0 0 40 40" aria-hidden="true" class="legend__swatch">
        <rect width="40" height="40" class="board__cell board__cell--empty" />
        <g class="board__area" transform="translate(9 9) scale(0.55)">
          <rect class="board__area-tag" width="39" height="40" rx="11" />
          <text class="board__area-number" x="19.5" y="21">3</text>
        </g>
      </svg>
      Region size (counts its own cell)
    </li>
    <li v-if="differenceShown" data-testid="legend-difference">
      <svg viewBox="0 0 40 40" aria-hidden="true" class="legend__swatch">
        <rect width="40" height="40" class="board__cell board__cell--empty" />
        <line x1="20" y1="0" x2="20" y2="40" class="board__grid" />
        <g class="board__difference" transform="translate(20 20) scale(0.62)">
          <path class="board__difference-badge" d="M-11 -11H11L17 0L11 11H-11L-17 0Z" />
          <text class="board__difference-number" x="0" y="1">2</text>
        </g>
      </svg>
      Region size difference (0 also allows one region)
    </li>
    <li v-if="shapeShown" data-testid="legend-shape">
      <svg viewBox="0 0 40 40" aria-hidden="true" class="legend__swatch">
        <rect width="40" height="40" class="board__cell board__cell--empty" />
        <g class="board__shape" transform="translate(3 12) scale(0.5)">
          <rect class="board__shape-tag" width="68" height="30" rx="8" />
          <path class="board__shape-cells" d="M8 6h9v9h-9ZM17 6h9v9h-9ZM26 6h9v9h-9ZM17 15h9v9h-9Z" />
          <path class="board__shape-outline" d="M8 6h27v9h-9v9h-9v-9h-9Z" />
          <text class="board__shape-letter" x="51" y="16">A</text>
        </g>
      </svg>
      Region shape, lettered as in the shape key
    </li>
    <li>
      <svg viewBox="0 0 40 40" aria-hidden="true" class="legend__swatch">
        <rect width="40" height="40" class="legend__hole" />
      </svg>
      Hole
    </li>
  </ul>
</template>
