<script setup lang="ts">
import { computed, onBeforeUnmount, ref, useId, watch } from "vue";
import { useActionStatus } from "../composables/useActionStatus";
import { tileRunsOf, type Answer, type Puzzle } from "../engine";
import type { TaskState } from "../composables/useEngineTask";
import { answerDifference, answerView } from "../model/answers";
import { cellName, edgeName } from "../model/geometry";
import { answerModeOf, runsOf } from "../model/puzzle";
import { colorWord } from "../model/runClues";
import AppIcon from "./AppIcon.vue";
import BoardView from "./BoardView.vue";
import { describeTile, valueLabel } from "./tileClues";
import TileSwatch from "./TileSwatch.vue";
import "./tile-editor.css";

const props = defineProps<{ puzzle: Puzzle; state: TaskState; puzzleKey: string }>();
const emit = defineEmits<{ analyze: []; cancel: [] }>();
const id = useId();

type SolveStatus = "none" | "unique" | "multiple" | "inconclusive";

const result = computed(() => {
  const state = props.state;
  if (state.phase !== "done" || state.key !== props.puzzleKey) return null;
  const response = state.response;
  if (!("solutions" in response)) return null;
  return { status: response.status as SolveStatus, solutions: response.solutions as Answer[] };
});

/** A finished result for a different puzzle is never shown; it reads as outdated instead. */
const phase = computed(() => {
  const state = props.state;
  if (state.phase === "done" && result.value === null) return "outdated";
  return state.phase;
});

const witnesses = computed(() => {
  const value = result.value;
  if (value === null || value.solutions.length < 2) return null;
  const [first, second] = value.solutions;
  if (first === undefined || second === undefined) return null;
  return { first, second, difference: answerDifference(props.puzzle, first, second) };
});

const tiles = computed(() => tileRunsOf(props.puzzle));

interface DifferenceItem {
  key: string;
  place: string;
  first: string;
  second: string;
  /** The tile values on either side, drawn beside their names, in a tile puzzle. */
  firstTile?: string;
  secondTile?: string;
}

const differenceItems = computed((): DifferenceItem[] => {
  const value = witnesses.value;
  if (value === null) return [];
  const one = answerView(value.first);
  const two = answerView(value.second);
  const width = props.puzzle.width;
  const cellItem = (cell: number): DifferenceItem => {
    const place = `Cell ${cellName(width, cell)}`;
    if (tiles.value !== null) {
      // Tiles are named by letter, so two tiles with identical colors still read as different.
      const first = one.tiles.get(cell);
      const second = two.tiles.get(cell);
      return {
        key: `c${cell}`,
        place,
        first: first === undefined ? "?" : valueLabel(first),
        second: second === undefined ? "?" : valueLabel(second),
        firstTile: first,
        secondTile: second,
      };
    }
    const first = one.colors.get(cell);
    const second = two.colors.get(cell);
    return {
      key: `c${cell}`,
      place,
      first: first === undefined ? "?" : colorWord(props.puzzle, first),
      second: second === undefined ? "?" : colorWord(props.puzzle, second),
    };
  };
  return [
    ...value.difference.cells.map(cellItem),
    ...value.difference.edges.map((edge) => ({
      key: `e${edge.key}`,
      place: `Side ${edgeName(width, edge.a, edge.b)}`,
      first: one.edges.get(edge.key) ?? "?",
      second: two.edges.get(edge.key) ?? "?",
    })),
  ];
});

const mode = computed(() => answerModeOf(props.puzzle));
const hasRuns = computed(() => runsOf(props.puzzle) !== null);
const differenceHint = computed(() => {
  if (tiles.value !== null) {
    return mode.value === "both"
      ? "Add or change a tile clue, or fix a tile or side where the answers differ, then analyze again."
      : "Add or change a tile clue, or fix a tile where the answers differ, then analyze again.";
  }
  if (hasRuns.value) {
    return mode.value === "both"
      ? "Add or change a run clue, or fix a cell or side where the answers differ, then analyze again."
      : "Add or change a run clue, or fix a cell where the answers differ, then analyze again.";
  }
  return {
    colors: "Fix the color of a cell where the answers differ, then analyze again.",
    borders: "Fix a side at one of these places to rule out an answer, then analyze again.",
    both: "Fix a color or side at one of these places to rule out an answer, then analyze again.",
  }[mode.value];
});
const noneHint = computed(() => {
  if (tiles.value !== null) return "Try changing a tile clue, removing a fixed tile, or restoring a cut cell.";
  if (hasRuns.value) return "Try changing a run clue, removing a fixed clue, or restoring a cut cell.";
  return {
    colors: "Try removing a clue, turning off alternating colors, or restoring a cut cell.",
    borders: "Try removing a side clue, restoring a cut cell, or changing the region size or shape.",
    both: "Try removing a clue, restoring a cut cell, or changing the region size or shape.",
  }[mode.value];
});

const showUnique = ref(false);
watch(
  () => props.puzzleKey,
  () => {
    showUnique.value = false;
  },
);

// A visible timer makes a long search legible and shows that cancelling is possible.
const elapsed = ref(0);
let timer: number | undefined;
watch(
  () => props.state,
  (state) => {
    window.clearInterval(timer);
    if (state.phase === "running") {
      elapsed.value = 0;
      timer = window.setInterval(() => {
        elapsed.value = (performance.now() - state.startedAt) / 1000;
      }, 100);
    }
  },
  { immediate: true },
);
onBeforeUnmount(() => window.clearInterval(timer));

const { status, afterAction } = useActionStatus(() => props.state.phase);
function analyze(): void {
  emit("analyze");
  void afterAction();
}
</script>

<template>
  <section class="panel-section analysis" :aria-labelledby="`${id}-title`">
    <div class="panel-section__head">
      <h2 :id="`${id}-title`" class="panel-section__title">Analysis</h2>
      <!-- One button that turns into Cancel and back keeps keyboard focus through a run. -->
      <button
        type="button"
        class="button"
        :class="phase === 'running' ? 'button--quiet' : 'button--primary'"
        :data-testid="phase === 'running' ? undefined : 'analyze'"
        @click="phase === 'running' ? emit('cancel') : analyze()"
      >
        <template v-if="phase === 'running'"><AppIcon name="stop" /> Cancel</template>
        <template v-else><AppIcon name="search" /> {{ phase === "idle" ? "Analyze puzzle" : "Analyze again" }}</template>
      </button>
    </div>

    <div ref="status" class="analysis__status" role="status" aria-live="polite" data-testid="analysis-status">
      <p v-if="phase === 'idle'" class="verdict verdict--neutral">
        <AppIcon name="info" />
        <span>Find out whether the rules and clues allow exactly one answer. Analysis runs in this browser.</span>
      </p>
      <p v-else-if="phase === 'running'" class="verdict verdict--busy">
        <span class="spinner" aria-hidden="true" />
        <span>Searching for answers… <span class="tabular">{{ elapsed.toFixed(1) }} s</span></span>
      </p>
      <p v-else-if="phase === 'cancelled'" class="verdict verdict--neutral">
        <AppIcon name="stop" />
        <span><strong>Analysis cancelled.</strong> No conclusion was reached.</span>
      </p>
      <p v-else-if="phase === 'outdated'" class="verdict verdict--neutral" data-verdict="outdated">
        <AppIcon name="info" />
        <span><strong>The puzzle changed.</strong> The previous analysis no longer applies; analyze again.</span>
      </p>
      <p v-else-if="phase === 'failed' && state.phase === 'failed'" class="verdict verdict--error">
        <AppIcon name="alert" />
        <span><strong>Analysis failed.</strong> {{ state.message }}</span>
      </p>
      <template v-else-if="result">
        <p v-if="result.status === 'unique'" class="verdict verdict--good" data-verdict="unique">
          <AppIcon name="check" />
          <span><strong>Exactly one answer.</strong> The puzzle is ready to share.</span>
        </p>
        <p v-else-if="result.status === 'multiple'" class="verdict verdict--warn" data-verdict="multiple">
          <AppIcon name="alert" />
          <span><strong>More than one answer.</strong> Two of them are compared below.</span>
        </p>
        <p v-else-if="result.status === 'none'" class="verdict verdict--bad" data-verdict="none">
          <AppIcon name="close" />
          <span><strong>No answer.</strong> These rules and clues contradict each other.</span>
        </p>
        <p v-else class="verdict verdict--neutral" data-verdict="inconclusive">
          <AppIcon name="info" />
          <span>
            <strong>Inconclusive.</strong> The search stopped before finishing, so uniqueness is unproven
            ({{ result.solutions.length }} {{ result.solutions.length === 1 ? "answer" : "answers" }} found).
          </span>
        </p>
      </template>
    </div>

    <template v-if="result">
      <div v-if="witnesses" class="witnesses">
        <figure class="witness">
          <BoardView
            :puzzle="puzzle"
            mode="view"
            :solution="witnesses.first"
            :difference="witnesses.difference"
            :coordinates="true"
            label="Answer 1, with differences from answer 2 marked"
          />
          <figcaption>Answer 1</figcaption>
        </figure>
        <figure class="witness">
          <BoardView
            :puzzle="puzzle"
            mode="view"
            :solution="witnesses.second"
            :difference="witnesses.difference"
            :coordinates="true"
            label="Answer 2, with differences from answer 1 marked"
          />
          <figcaption>Answer 2</figcaption>
        </figure>
      </div>
      <div v-if="witnesses" class="differences">
        <h3 class="differences__title">
          <svg viewBox="0 0 20 20" aria-hidden="true" class="differences__mark"><path d="M10 2 18 10 10 18 2 10Z" /></svg>
          Where they differ
        </h3>
        <table class="differences__table" data-testid="differences">
          <thead>
            <tr><th scope="col">Place</th><th scope="col">Answer 1</th><th scope="col">Answer 2</th></tr>
          </thead>
          <tbody>
            <tr v-for="item in differenceItems" :key="item.key">
              <th scope="row">{{ item.place }}</th>
              <td>
                <span v-if="tiles && item.firstTile !== undefined" class="tile-value">
                  <TileSwatch class="tile-value__swatch" :runs="tiles" :value="item.firstTile" />{{ item.first }}
                </span>
                <template v-else>{{ item.first }}</template>
              </td>
              <td>
                <span v-if="tiles && item.secondTile !== undefined" class="tile-value">
                  <TileSwatch class="tile-value__swatch" :runs="tiles" :value="item.secondTile" />{{ item.second }}
                </span>
                <template v-else>{{ item.second }}</template>
              </td>
            </tr>
          </tbody>
        </table>
        <p class="hint">{{ differenceHint }}</p>
      </div>
      <ul v-if="tiles && (witnesses || result.status === 'unique')" class="tile-key tile-key--analysis" aria-label="Tiles in the answers" data-testid="analysis-tile-key">
        <li v-for="tile in tiles.tiles" :key="tile.id" :title="describeTile(tile)">
          <TileSwatch class="tile-key__swatch" :runs="tiles" :value="tile.id" />
          <span class="visually-hidden">Tile {{ tile.id }}, {{ describeTile(tile) }}</span>
          <strong aria-hidden="true">{{ tile.id }}</strong>
        </li>
        <li title="Background">
          <TileSwatch class="tile-key__swatch" :runs="tiles" value="." />
          <span class="visually-hidden">Background</span>
          <span aria-hidden="true">bg</span>
        </li>
      </ul>

      <details v-if="result.status === 'unique' && result.solutions[0]" class="reveal" :open="showUnique" @toggle="showUnique = ($event.target as HTMLDetailsElement).open">
        <summary>Show the answer</summary>
        <figure class="witness witness--single">
          <BoardView :puzzle="puzzle" mode="view" :solution="result.solutions[0]" label="The unique answer" />
        </figure>
      </details>

      <p v-if="result.status === 'none'" class="hint">{{ noneHint }} Undo steps back through recent edits.</p>
    </template>
  </section>
</template>
