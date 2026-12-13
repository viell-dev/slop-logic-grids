<script setup lang="ts">
// Analysis of a digit design: one cancellable search for up to two answers. A result is shown only
// for the design it was computed from; any later edit makes it read as outdated.
import { computed, onBeforeUnmount, ref, useId, watch } from "vue";
import AppIcon from "../components/AppIcon.vue";
import { useActionStatus } from "../composables/useActionStatus";
import type { TaskState } from "../composables/useEngineTask";
import type { DigitPuzzle } from "../engine";
import { cellName } from "../model/geometry";
import DigitBoard from "./DigitBoard.vue";
import { answerDifferences, entriesOfAnswer, shadesOfAnswer } from "./model";
import { shadingOf } from "./shading";

const props = defineProps<{ puzzle: DigitPuzzle; state: TaskState; puzzleKey: string }>();
const emit = defineEmits<{ analyze: []; cancel: [] }>();
const id = useId();

const result = computed(() => {
  const state = props.state;
  if (state.phase !== "done" || state.key !== props.puzzleKey) return null;
  return "solutions" in state.response ? state.response : null;
});

const phase = computed(() => (props.state.phase === "done" && result.value === null ? "outdated" : props.state.phase));

const NO_NOTES: ReadonlyMap<number, readonly number[]> = new Map();
const NO_CELLS: ReadonlySet<number> = new Set();

const witnesses = computed(() => {
  const [first, second] = result.value?.solutions ?? [];
  if (first === undefined || second === undefined) return null;
  const cells = answerDifferences(first, second);
  const one = new Map(first.digits ?? []);
  const two = new Map(second.digits ?? []);
  const firstShades = shadesOfAnswer(props.puzzle, first);
  const secondShades = shadesOfAnswer(props.puzzle, second);
  // Answers to a puzzle with independent shading can differ only in shading, so say which.
  const shadeWord = (shades: ReadonlyMap<number, boolean> | null, cell: number): string =>
    shades === null ? "" : shades.get(cell) ? ", shaded" : ", clear";
  return {
    first: entriesOfAnswer(props.puzzle, first),
    second: entriesOfAnswer(props.puzzle, second),
    firstShades: firstShades ?? undefined,
    secondShades: secondShades ?? undefined,
    differences: new Set(cells) as ReadonlySet<number>,
    rows: cells.map((cell) => ({
      cell,
      name: cellName(props.puzzle.width, cell),
      first: `${one.get(cell) ?? ""}${shadeWord(firstShades, cell)}`,
      second: `${two.get(cell) ?? ""}${shadeWord(secondShades, cell)}`,
    })),
  };
});

const unique = computed(() => {
  const answer = result.value?.status === "unique" ? result.value.solutions[0] : undefined;
  if (answer === undefined) return null;
  return { entries: entriesOfAnswer(props.puzzle, answer), shades: shadesOfAnswer(props.puzzle, answer) ?? undefined };
});

const shaded = computed(() => shadingOf(props.puzzle) !== null);

const showUnique = ref(false);
watch(
  () => props.puzzleKey,
  () => {
    showUnique.value = false;
  },
);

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
      <button
        type="button"
        class="button"
        :class="phase === 'running' ? 'button--quiet' : 'button--primary'"
        :data-testid="phase === 'running' ? 'analysis-cancel' : 'analyze'"
        @click="phase === 'running' ? emit('cancel') : analyze()"
      >
        <template v-if="phase === 'running'"><AppIcon name="stop" /> Cancel</template>
        <template v-else><AppIcon name="search" /> {{ phase === "idle" ? "Analyze puzzle" : "Analyze again" }}</template>
      </button>
    </div>

    <div ref="status" class="analysis__status" role="status" aria-live="polite" data-testid="analysis-status">
      <p v-if="phase === 'idle'" class="verdict verdict--neutral">
        <AppIcon name="info" />
        <span>
          Find out whether the {{ shaded ? "givens and run clues" : "givens" }} allow exactly one completed grid. Analysis
          runs in this browser.
        </span>
      </p>
      <p v-else-if="phase === 'running'" class="verdict verdict--busy">
        <span class="spinner" aria-hidden="true" />
        <span>Searching for answers… <span class="tabular">{{ elapsed.toFixed(1) }} s</span></span>
      </p>
      <p v-else-if="phase === 'cancelled'" class="verdict verdict--neutral" data-verdict="cancelled">
        <AppIcon name="stop" />
        <span><strong>Analysis cancelled.</strong> No conclusion was reached.</span>
      </p>
      <p v-else-if="phase === 'outdated'" class="verdict verdict--neutral" data-verdict="outdated">
        <AppIcon name="info" />
        <span><strong>The puzzle changed.</strong> The previous analysis no longer applies; analyze again.</span>
      </p>
      <p v-else-if="phase === 'failed' && state.phase === 'failed'" class="verdict verdict--error" data-verdict="failed">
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
          <span><strong>No answer.</strong> No way of filling the empty cells satisfies every group.</span>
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
      <div v-if="witnesses" class="digit-witnesses">
        <figure class="digit-witness">
          <DigitBoard
            :puzzle="puzzle"
            :entries="witnesses.first"
            :shades="witnesses.firstShades"
            :notes="NO_NOTES"
            :selected="-1"
            :conflicts="NO_CELLS"
            :differences="witnesses.differences"
            mode="view"
          />
          <figcaption>Answer 1</figcaption>
        </figure>
        <figure class="digit-witness">
          <DigitBoard
            :puzzle="puzzle"
            :entries="witnesses.second"
            :shades="witnesses.secondShades"
            :notes="NO_NOTES"
            :selected="-1"
            :conflicts="NO_CELLS"
            :differences="witnesses.differences"
            mode="view"
          />
          <figcaption>Answer 2</figcaption>
        </figure>
      </div>
      <div v-if="witnesses" class="differences">
        <h3 class="differences__title">
          <svg viewBox="0 0 20 20" aria-hidden="true" class="differences__mark"><path d="M10 2 18 10 10 18 2 10Z" /></svg>
          Where they differ ({{ witnesses.rows.length }} cells)
        </h3>
        <table class="differences__table" data-testid="differences">
          <thead>
            <tr><th scope="col">Cell</th><th scope="col">Answer 1</th><th scope="col">Answer 2</th></tr>
          </thead>
          <tbody>
            <tr v-for="row in witnesses.rows" :key="row.cell">
              <th scope="row">{{ row.name }}</th>
              <td>{{ row.first }}</td>
              <td>{{ row.second }}</td>
            </tr>
          </tbody>
        </table>
        <p class="hint">
          {{
            shaded
              ? "Add a given or a run clue that tells these cells apart to rule out an answer, then analyze again."
              : "Add a given at one of these cells to rule out an answer, then analyze again."
          }}
        </p>
      </div>

      <details v-if="unique" class="reveal" :open="showUnique" @toggle="showUnique = ($event.target as HTMLDetailsElement).open">
        <summary>Show the answer</summary>
        <figure class="digit-witness digit-witness--single">
          <DigitBoard
            :puzzle="puzzle"
            :entries="unique.entries"
            :shades="unique.shades"
            :notes="NO_NOTES"
            :selected="-1"
            :conflicts="NO_CELLS"
            mode="view"
          />
        </figure>
      </details>

      <p v-if="result.status === 'none'" class="hint">
        {{
          shaded
            ? "Givens and run clues can rule out every answer even when no two givens repeat a digit. Remove or change a given or a clue; Undo steps back through recent edits."
            : "Givens can rule out every answer even when no two of them repeat a digit. Remove or change a given; Undo steps back through recent edits."
        }}
      </p>
    </template>
  </section>
</template>

<style scoped>
.digit-witnesses {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(150px, 1fr));
  gap: 12px;
}

.digit-witness {
  display: grid;
  gap: 6px;
  justify-items: center;
  margin: 0;
}

.digit-witness figcaption {
  color: var(--muted);
  font-size: 0.85rem;
}

.digit-witness--single {
  max-inline-size: 280px;
  margin-block-start: 10px;
  margin-inline: auto;
}
</style>
