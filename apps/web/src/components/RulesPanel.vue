<script setup lang="ts">
import { computed, nextTick, ref, useId, watch } from "vue";
import { chainsOf, MAX_CHAINS, MAX_COUNTS, tileRunsOf, type Puzzle } from "../engine";
import { MAX_REGION_SIZE, MAX_SIDE, MIN_SIDE, type AnswerMode, type CellColor, type Rules } from "../model/geometry";
import {
  activeCount,
  answerModeOf,
  areasOf,
  areaWarnings,
  countsOf,
  countWarnings,
  asksBorders,
  asksColors,
  cluedCount,
  differencesOf,
  differenceWarnings,
  regionShapeOf,
  relationConflicts,
  runsOf,
  shapesOf,
} from "../model/puzzle";
import { runWarnings } from "../model/runClues";
import { backgroundOf } from "../model/runLines";
import { regionWarnings, shapeClueWarnings, shapeKey } from "../model/shapes";
import AppIcon from "./AppIcon.vue";
import BoardSizeFields from "./BoardSizeFields.vue";
import { validSize, type BoardSize } from "./boardSize";
import EditorTools from "./EditorTools.vue";
import NumberStepper from "./NumberStepper.vue";
import ShapeRule from "./ShapeRule.vue";
import TileSetting from "./TileSetting.vue";
import type { IconName } from "./types";

const props = defineProps<{ puzzle: Puzzle }>();
const emit = defineEmits<{
  resize: [width: number, height: number];
  rules: [rules: Partial<Rules>];
  answerMode: [mode: AnswerMode];
  blank: [];
  example: [];
  /** Opens the template editor, to draw a region shape or change the current one. */
  editShape: [];
  removeShape: [];
  /** Turns the row and column run rule on or off. */
  runs: [enabled: boolean];
  /** Chooses which stored color is ink while runs are on. */
  runInk: [ink: CellColor];
  /** Opens the clue editor for every row and column. */
  editRuns: [];
  /** Opens the count editor for a new count clue. */
  addCount: [];
  /** Opens the path condition editor for a new condition. */
  addChain: [];
  /** Turns multicolor tiles on or off; the parent confirms anything this removes. */
  tiles: [enabled: boolean];
  /** Opens the tile palette editor. */
  editPalette: [];
  /** Opens the clue editor for every row and column of tiles. */
  editTiles: [];
}>();

const id = useId();
const cells = computed(() => activeCount(props.puzzle));
const size = computed(() => props.puzzle.rules.regionSize);
const shape = computed(() => regionShapeOf(props.puzzle));
const mode = computed(() => answerModeOf(props.puzzle));
const regionProblems = computed(() => regionWarnings(props.puzzle));
const runs = computed(() => runsOf(props.puzzle));
const tiles = computed(() => tileRunsOf(props.puzzle));
/** Two-color rules and clues: colors are asked for and tiles do not replace them. */
const twoColors = computed(() => asksColors(mode.value) && tiles.value === null);
const areaCount = computed(() => areasOf(props.puzzle).length);
const areaProblems = computed(() => areaWarnings(props.puzzle));
const differenceCount = computed(() => differencesOf(props.puzzle).length);
const differenceProblems = computed(() => differenceWarnings(props.puzzle));
const runProblems = computed(() => runWarnings(props.puzzle));
const shapeClueCount = computed(() => shapesOf(props.puzzle).length);
const shapeLetters = computed(() => shapeKey(props.puzzle).length);
const shapeClueProblems = computed(() => shapeClueWarnings(props.puzzle));
const countTotal = computed(() => countsOf(props.puzzle).length);
const countProblems = computed(() => countWarnings(props.puzzle));
const chainTotal = computed(() => chainsOf(props.puzzle).length);
const runSummary = computed(() => {
  const value = runs.value;
  if (value === null) return "";
  const total = props.puzzle.width + props.puzzle.height;
  const clued = cluedCount(value);
  const blanks = "players may leave background cells blank, and a finished picture is recognized as they play";
  if (mode.value !== "colors") return `${clued} of ${total} lines have clues.`;
  if (clued === total) return `Every line has a clue, so ${blanks}.`;
  return `${clued} of ${total} lines have clues. With a clue on every line, ${blanks}.`;
});
const INK_CHOICES: readonly { value: CellColor; label: string }[] = [
  { value: "blue", label: "Blue" },
  { value: "yellow", label: "Yellow" },
];

/**
 * Adding or removing the shape swaps the buttons under it. When the button that had focus goes,
 * focus moves to the one that replaces it instead of falling back to the page.
 */
const shapeActions = ref<HTMLElement | null>(null);
watch(
  () => shape.value === null,
  async () => {
    await nextTick();
    const focused = document.activeElement;
    if (focused !== null && focused !== document.body) return;
    shapeActions.value?.querySelector<HTMLElement>("button")?.focus();
  },
);

const plural = (count: number, noun: string, nouns = `${noun}s`): string => `${count} ${count === 1 ? noun : nouns}`;
const conflictWarnings = computed(() => {
  const conflicts = relationConflicts(props.puzzle);
  const warnings: string[] = [];
  if (conflicts.alternation > 0) {
    warnings.push(
      `Alternating colors contradicts ${plural(conflicts.alternation, "same-color clue")}, so the puzzle has no answer.`,
    );
  }
  if (conflicts.givens > 0) {
    warnings.push(
      `${plural(conflicts.givens, "side clue")} ${conflicts.givens === 1 ? "contradicts" : "contradict"} the fixed colors on both sides, so the puzzle has no answer.`,
    );
  }
  return warnings;
});

const modes: { value: AnswerMode; label: string; icon: IconName; description: string }[] = [
  {
    value: "colors",
    label: "Colors",
    icon: "mode-colors",
    description: "Players color every cell. Sides can carry same or different color clues.",
  },
  {
    value: "borders",
    label: "Borders",
    icon: "mode-borders",
    description: "Players divide the board into regions. They can draw borders, paint cells, or mix the two.",
  },
  {
    value: "both",
    label: "Both",
    icon: "mode-both",
    description: "Players color every cell and draw borders between regions.",
  },
];
const modeDescription = computed(() => {
  if (tiles.value !== null && mode.value === "colors") return "Players give every cell a tile or background.";
  if (tiles.value !== null && mode.value === "both") {
    return "Players give every cell a tile or background and draw borders between regions.";
  }
  return modes.find((option) => option.value === mode.value)?.description ?? "";
});

function setAlternate(alternate: boolean): void {
  emit("rules", { alternate });
}

function setSizeEnabled(enabled: boolean): void {
  // A new size rule starts out agreeing with the shape, if there is one.
  const fallback = shape.value?.cells.length ?? (Math.min(3, cells.value) || 1);
  emit("rules", { regionSize: enabled ? Math.min(MAX_REGION_SIZE, fallback) : null });
}

function setSize(value: number): void {
  emit("rules", { regionSize: value });
}

const resizeDialog = ref<HTMLDialogElement | null>(null);
const sizeDraft = ref<BoardSize | null>(null);
const canResize = computed(() => sizeDraft.value && validSize(sizeDraft.value)
  && (sizeDraft.value.width !== props.puzzle.width || sizeDraft.value.height !== props.puzzle.height));

async function openResize(): Promise<void> {
  sizeDraft.value = { width: props.puzzle.width, height: props.puzzle.height };
  await nextTick();
  resizeDialog.value?.showModal();
}

function resize(): void {
  if (!canResize.value || !sizeDraft.value) return;
  resizeDialog.value?.close();
  emit("resize", sizeDraft.value.width, sizeDraft.value.height);
}
</script>

<template>
  <EditorTools :puzzle="puzzle">
    <template #board>
      <section class="panel-section" :aria-labelledby="`${id}-board`">
        <h2 :id="`${id}-board`" class="panel-section__title">Board</h2>
        <div class="steppers">
          <NumberStepper
            label="Columns"
            :value="puzzle.width"
            :min="MIN_SIDE"
            :max="MAX_SIDE"
            test-id="columns"
            @change="(value) => emit('resize', value, puzzle.height)"
          />
          <NumberStepper
            label="Rows"
            :value="puzzle.height"
            :min="MIN_SIDE"
            :max="MAX_SIDE"
            test-id="rows"
            @change="(value) => emit('resize', puzzle.width, value)"
          />
        </div>
        <p class="hint">{{ cells }} active {{ cells === 1 ? "cell" : "cells" }}. Resizing keeps clues and marks inside the new board.</p>
        <div class="button-row">
          <button type="button" class="button" data-testid="resize-board" @click="openResize">Resize board</button>
          <button type="button" class="button button--quiet" @click="emit('blank')">
            <AppIcon name="blank" /> Blank board
          </button>
          <button type="button" class="button button--quiet" @click="emit('example')">
            <AppIcon name="spark" /> Worked example
          </button>
        </div>
      </section>

      <section class="panel-section" :aria-labelledby="`${id}-answer`">
        <h2 :id="`${id}-answer`" class="panel-section__title">Answer</h2>
        <div class="segmented" role="group" aria-label="Players answer with" data-testid="answer-mode">
          <button
            v-for="option in modes"
            :key="option.value"
            type="button"
            :aria-pressed="mode === option.value"
            @click="emit('answerMode', option.value)"
          >
            <AppIcon :name="option.icon" /> {{ option.label }}
          </button>
        </div>
        <p class="hint" data-testid="answer-mode-description">{{ modeDescription }}</p>
      </section>
    </template>
    <template #runs>
      <section class="panel-section" :aria-labelledby="`${id}-picture`">
        <h2 :id="`${id}-picture`" class="panel-section__title">Picture clues</h2>
        <div v-if="twoColors" class="runs-setting" data-testid="runs-setting">
          <label class="switch">
            <input
              type="checkbox"
              role="switch"
              data-testid="runs-switch"
              :checked="runs !== null"
              @change="emit('runs', ($event.target as HTMLInputElement).checked)"
            />
            <span class="switch__track" aria-hidden="true"><span class="switch__thumb" /></span>
            <span class="switch__text">
              <strong>Row and column runs</strong>
              <span>Numbers beside the board give the stretches of ink along each row and column, in order.</span>
            </span>
          </label>
          <div v-if="runs !== null" class="runs-setting__body">
            <div class="button-row">
              <button type="button" class="button button--quiet" data-testid="edit-runs" @click="emit('editRuns')">
                <AppIcon name="runs" /> Edit run clues
              </button>
            </div>
            <p class="hint" data-testid="runs-summary">{{ runSummary }}</p>
            <div class="runs-ink">
              <span :id="`${id}-ink`" class="runs-ink__label">Ink is stored as</span>
              <div class="segmented segmented--two" role="group" :aria-labelledby="`${id}-ink`" data-testid="run-ink">
                <button
                  v-for="choice in INK_CHOICES"
                  :key="choice.value"
                  type="button"
                  :aria-pressed="runs.ink === choice.value"
                  @click="emit('runInk', choice.value)"
                >
                  <AppIcon :name="choice.value" /> {{ choice.label }}
                </button>
              </div>
            </div>
            <p class="hint">
              Cells stored as {{ backgroundOf(runs) }} are background. Turn runs off to see and keep the stored colors.
            </p>
          </div>
        </div>
        <p v-else-if="!asksColors(mode)" class="hint" data-testid="runs-unavailable">
          Row and column runs need players to color cells. Choose Colors or Both to use them.
        </p>
        <TileSetting
          v-if="asksColors(mode)"
          :puzzle="puzzle"
          :runs="tiles"
          :mode="mode"
          @tiles="emit('tiles', $event)"
          @edit-palette="emit('editPalette')"
          @edit-clues="emit('editTiles')"
        />
        <p v-else class="hint" data-testid="tiles-unavailable">
          Multicolor tiles need players to color cells. Choose Colors or Both to use them.
        </p>
        <p v-for="problem in runProblems" :key="problem" class="hint hint--warn" data-testid="run-warning">
          <AppIcon name="alert" /> {{ problem }}
        </p>
      </section>
    </template>
  </EditorTools>
  <dialog ref="resizeDialog" class="confirm" :aria-labelledby="`${id}-resize`" @close="sizeDraft = null">
    <h2 :id="`${id}-resize`" class="confirm__title">Resize board</h2>
    <form v-if="sizeDraft" @submit.prevent="resize">
      <div class="confirm__body">
        <p>Current size is {{ puzzle.width }} × {{ puzzle.height }}. The top left corner stays in place.</p>
        <BoardSizeFields v-model="sizeDraft" />
      </div>
      <div class="confirm__actions">
        <button type="button" class="button button--quiet" @click="resizeDialog?.close()">Cancel</button>
        <button type="submit" class="button button--primary" :disabled="!canResize">Apply size</button>
      </div>
    </form>
  </dialog>

  <section class="panel-section" :aria-labelledby="`${id}-rules`">
    <h2 :id="`${id}-rules`" class="panel-section__title">Rules</h2>
    <label v-if="twoColors" class="switch">
      <input
        type="checkbox"
        role="switch"
        :checked="puzzle.rules.alternate"
        @change="setAlternate(($event.target as HTMLInputElement).checked)"
      />
      <span class="switch__track" aria-hidden="true"><span class="switch__thumb" /></span>
      <span class="switch__text">
        <strong>Alternating colors</strong>
        <span>Cells sharing a side are opposite colors{{ mode === "both" ? ", even across a border" : "" }}.</span>
      </span>
    </label>
    <div v-if="twoColors" class="shape-setting area-setting count-setting" data-testid="count-setting">
      <span class="shape-setting__icon" aria-hidden="true"><AppIcon name="count" /></span>
      <span class="shape-setting__text">
        <strong>Color counts</strong>
        <span data-testid="count-summary">
          {{ countTotal === 0 ? "None yet." : `${plural(countTotal, "count clue")}, listed in the count key below the board.` }}
          A count gives exactly how many cells of one color are in a row, a column, or a path you draw. Choose Add
          count, or press C on a cell to start a path there.
        </span>
      </span>
      <div class="button-row shape-setting__actions">
        <button
          type="button"
          class="button button--quiet"
          data-testid="add-count"
          :disabled="countTotal >= MAX_COUNTS"
          @click="emit('addCount')"
        >
          <AppIcon name="count" /> Add count
        </button>
      </div>
    </div>
    <p v-if="twoColors && countTotal >= MAX_COUNTS" class="hint" data-testid="count-full">
      A puzzle can have at most {{ MAX_COUNTS }} count clues. Remove one to add another.
    </p>
    <p v-for="problem in countProblems" :key="problem" class="hint hint--warn" data-testid="count-warning">
      <AppIcon name="alert" /> {{ problem }}
    </p>
    <div v-if="twoColors" class="shape-setting area-setting count-setting chain-setting" data-testid="chain-setting">
      <span class="shape-setting__icon" aria-hidden="true"><AppIcon name="chain" /></span>
      <span class="shape-setting__text">
        <strong>Path conditions</strong>
        <span data-testid="chain-summary">
          {{ chainTotal === 0 ? "None yet." : `${plural(chainTotal, "path condition")}, listed in the path condition key below the board.` }}
          A path condition compares neighboring cells along a path you draw, asking that every step or at least one keeps
          or changes color, or that this fails. Choose Add condition, or press P on a cell to start a path there.
        </span>
      </span>
      <div class="button-row shape-setting__actions">
        <button
          type="button"
          class="button button--quiet"
          data-testid="add-chain"
          :disabled="chainTotal >= MAX_CHAINS"
          @click="emit('addChain')"
        >
          <AppIcon name="chain" /> Add condition
        </button>
      </div>
    </div>
    <p v-if="twoColors && chainTotal >= MAX_CHAINS" class="hint" data-testid="chain-full">
      A puzzle can have at most {{ MAX_CHAINS }} path conditions. Remove one to add another.
    </p>
    <label v-if="asksBorders(mode)" class="switch">
      <input
        type="checkbox"
        role="switch"
        :checked="size !== null"
        @change="setSizeEnabled(($event.target as HTMLInputElement).checked)"
      />
      <span class="switch__track" aria-hidden="true"><span class="switch__thumb" /></span>
      <span class="switch__text">
        <strong>Fixed region size</strong>
        <span>Cells joined through open sides form regions of one size.</span>
      </span>
    </label>
    <div v-if="size !== null" class="region-size">
      <NumberStepper label="Cells per region" :value="size" :min="1" :max="MAX_REGION_SIZE" unit="cells" test-id="region-size" @change="setSize" />
    </div>
    <div v-if="asksBorders(mode)" class="shape-setting" role="group" :aria-labelledby="`${id}-shape`" data-testid="shape-setting">
      <span class="shape-setting__icon" aria-hidden="true"><AppIcon name="shape" /></span>
      <span class="shape-setting__text">
        <strong :id="`${id}-shape`">Region shape</strong>
        <span v-if="shape === null">Every region matches a shape you draw, turned any way but never flipped.</span>
      </span>
      <ShapeRule v-if="shape !== null" class="shape-setting__rule" :shape="shape" />
      <div ref="shapeActions" class="button-row shape-setting__actions">
        <button v-if="shape === null" type="button" class="button button--quiet" data-testid="draw-shape" @click="emit('editShape')">
          <AppIcon name="shape" /> Draw region shape
        </button>
        <template v-else>
          <button type="button" class="button button--quiet" data-testid="edit-shape" @click="emit('editShape')">
            <AppIcon name="shape" /> Edit shape
          </button>
          <button type="button" class="button button--quiet" data-testid="remove-shape" @click="emit('removeShape')">
            <AppIcon name="erase" /> Remove shape
          </button>
        </template>
      </div>
    </div>
    <p
      v-for="problem in regionProblems"
      :key="problem.text"
      class="hint hint--warn region-warning"
      data-testid="region-warning"
    >
      <AppIcon name="alert" />
      <span>
        {{ problem.text }}
        <span v-if="problem.sizeConflict" class="region-warning__actions">
          <button type="button" class="link-button" @click="setSizeEnabled(false)">Turn off region size</button>
          <button type="button" class="link-button" @click="emit('removeShape')">Remove shape</button>
        </span>
      </span>
    </p>
    <div v-if="asksBorders(mode)" class="shape-setting area-setting" data-testid="area-setting">
      <span class="shape-setting__icon" aria-hidden="true"><AppIcon name="area" /></span>
      <span class="shape-setting__text">
        <strong>Area sizes</strong>
        <span data-testid="area-summary">
          {{ areaCount === 0 ? "None yet." : `${plural(areaCount, "numbered cell")}.` }}
          Each number gives the size of its region. Choose <em>Area size</em> (9) and select a cell, or press A on a cell.
        </span>
      </span>
    </div>
    <p v-for="problem in areaProblems" :key="problem" class="hint hint--warn" data-testid="area-warning">
      <AppIcon name="alert" /> {{ problem }}
    </p>
    <div v-if="asksBorders(mode)" class="shape-setting area-setting" data-testid="difference-setting">
      <span class="shape-setting__icon" aria-hidden="true"><AppIcon name="difference" /></span>
      <span class="shape-setting__text">
        <strong>Area differences</strong>
        <span data-testid="difference-summary">
          {{ differenceCount === 0 ? "None yet." : `${plural(differenceCount, "numbered side")}.` }}
          A side number compares the sizes of the two regions. A 0 allows a shared region unless you fix a border
          there. Choose <em>Area difference</em> (0) and select a side, or press G on a side.
        </span>
      </span>
    </div>
    <p v-for="problem in differenceProblems" :key="problem" class="hint hint--warn" data-testid="difference-warning">
      <AppIcon name="alert" /> {{ problem }}
    </p>
    <div v-if="asksBorders(mode)" class="shape-setting area-setting" data-testid="shape-clue-setting">
      <span class="shape-setting__icon" aria-hidden="true"><AppIcon name="shape" /></span>
      <span class="shape-setting__text">
        <strong>Cell shapes</strong>
        <span data-testid="shape-clue-summary">
          {{
            shapeClueCount === 0
              ? "None yet."
              : `${plural(shapeClueCount, "cell")} with ${plural(shapeLetters, "different shape")}, lettered in the shape key.`
          }}
          A shape in a cell applies only to the region containing it, unlike the region shape above. Choose
          <em>Cell shape</em> (H) and select a cell, or press S on a cell.
        </span>
      </span>
    </div>
    <p v-for="problem in shapeClueProblems" :key="problem" class="hint hint--warn" data-testid="shape-clue-warning">
      <AppIcon name="alert" /> {{ problem }}
    </p>
    <p v-for="warning in conflictWarnings" :key="warning" class="hint hint--warn" data-testid="conflict-warning">
      <AppIcon name="alert" /> {{ warning }}
    </p>
    <p v-if="asksBorders(mode)" class="hint">Always: every border must separate two different regions.</p>
  </section>
</template>
