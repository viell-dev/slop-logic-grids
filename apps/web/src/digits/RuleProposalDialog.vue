<script setup lang="ts">
// Review of a rule proposal for the digit grid being designed: the current and proposed boards side
// by side, or one at a time on a narrow screen, the new custom groups, the changes this app worked
// out itself, and the proposal's own notes, which are shown as untrusted text. The author can
// analyze the proposed grid on request; the result says only how many answers it has.
// The shell validates the file before mounting this, detects edits made since (`stale`), rechecks
// and commits on `apply`, and returns focus when the dialog goes. Nothing here changes the puzzle.
import { computed, onMounted, ref, useId, watch } from "vue";
import AppIcon from "../components/AppIcon.vue";
import { useEngineTask } from "../composables/useEngineTask";
import type { RuleReview } from "../engine";
import DigitBoard from "./DigitBoard.vue";
import { addedGroups, gridName, marginSpan } from "./rule-proposal";

const props = defineProps<{ review: RuleReview; stale: boolean }>();
const emit = defineEmits<{ apply: []; cancel: [] }>();
const id = useId();
const dialog = ref<HTMLDialogElement | null>(null);
const title = ref<HTMLElement | null>(null);

const NO_ENTRIES: ReadonlyMap<number, number> = new Map();
const NO_NOTES: ReadonlyMap<number, readonly number[]> = new Map();
const NO_CELLS: ReadonlySet<number> = new Set();

const base = computed(() => props.review.proposal.base);
const proposed = computed(() => props.review.puzzle);
const name = computed(() => gridName(base.value));
const groups = computed(() => addedGroups(base.value, proposed.value));
const assumptions = computed(() => props.review.proposal.assumptions);
/** Both previews share the deeper clue margin, so their cells come out the same size. */
const compareStyle = computed(() => ({
  "--n": base.value.width,
  "--compare-span": Math.max(marginSpan(base.value), marginSpan(proposed.value)),
}));

// ----- Previews -----

/** Which board a narrow screen shows; a wide one shows both. */
const view = ref<"current" | "proposed">("proposed");
// A set of position groups covers the whole board. Highlight one immediately to show the pattern.
const shown = ref<number | null>(groups.value[0]?.index ?? null);

function toggleGroup(index: number): void {
  shown.value = view.value === "proposed" && shown.value === index ? null : index;
  view.value = "proposed";
}

const shownNumber = computed(() => groups.value.find((group) => group.index === shown.value)?.number ?? null);

// ----- Analysis, only on request -----

const analysis = useEngineTask();
/** Whether the last search was stopped because the grid changed rather than by the author. */
const stoppedByEdit = ref(false);

function analyze(): void {
  if (props.stale) return;
  stoppedByEdit.value = false;
  void analysis.run({ op: "solve", puzzle: proposed.value }, "proposal");
}

function stopAnalysis(): void {
  stoppedByEdit.value = false;
  analysis.cancel();
}

watch(
  () => props.stale,
  (stale) => {
    if (!stale || analysis.state.value.phase !== "running") return;
    analysis.cancel();
    stoppedByEdit.value = true;
  },
  { immediate: true },
);

watch(
  () => props.review,
  () => {
    analysis.clear();
    stoppedByEdit.value = false;
    shown.value = groups.value[0]?.index ?? null;
  },
);

type Tone = "good" | "warn" | "bad" | "error" | "neutral" | "busy";
const verdict = computed<{ key: string; tone: Tone; icon: "check" | "alert" | "close" | "info" | "stop" | null; text: string } | null>(() => {
  const state = analysis.state.value;
  switch (state.phase) {
    case "running":
      return { key: "running", tone: "busy", icon: null, text: "Checking the proposed grid…" };
    case "cancelled":
      return stoppedByEdit.value
        ? { key: "cancelled", tone: "neutral", icon: "stop", text: "Stopped because the grid changed." }
        : { key: "cancelled", tone: "neutral", icon: "stop", text: "Stopped. No result." };
    case "failed":
      return { key: "error", tone: "error", icon: "alert", text: `Could not check the proposed grid. ${state.message}` };
    case "done": {
      const status = state.response.status;
      if (status === "unique") return { key: "unique", tone: "good", icon: "check", text: "Exactly one answer." };
      if (status === "multiple") return { key: "multiple", tone: "warn", icon: "alert", text: "More than one answer." };
      if (status === "none") return { key: "none", tone: "bad", icon: "close", text: "No answer." };
      if (status === "inconclusive") return { key: "inconclusive", tone: "neutral", icon: "info", text: "Not sure: the search stopped before it finished." };
      return { key: "error", tone: "error", icon: "alert", text: "Could not check the proposed grid." };
    }
    default:
      return null;
  }
});
const running = computed(() => analysis.state.value.phase === "running");

// ----- Closing -----

function apply(): void {
  if (props.stale) return;
  analysis.clear();
  emit("apply");
}

let cancelled = false;
function cancel(): void {
  if (cancelled) return;
  cancelled = true;
  analysis.clear();
  emit("cancel");
}

// A modal dialog keeps the page inert, so the design cannot change through it while it is open.
onMounted(() => {
  dialog.value?.showModal();
  title.value?.focus();
});
</script>

<template>
  <dialog
    ref="dialog"
    class="confirm rule-proposal"
    :aria-labelledby="`${id}-title`"
    :aria-describedby="`${id}-grid`"
    data-testid="rule-proposal-dialog"
    @cancel.prevent="cancel"
    @close="cancel"
  >
    <header class="rule-proposal__head">
      <h2 :id="`${id}-title`" ref="title" class="confirm__title rule-proposal__title" tabindex="-1">
        <AppIcon name="different" /> Review rule changes
      </h2>
      <p :id="`${id}-grid`" class="rule-proposal__grid" data-testid="rule-proposal-grid">{{ name }}</p>
    </header>

    <div class="rule-proposal__body">
      <section class="rule-proposal__compare" :style="compareStyle" :aria-labelledby="`${id}-boards`">
        <h3 :id="`${id}-boards`" class="visually-hidden">Boards</h3>
        <div class="segmented rule-proposal__switch" role="group" aria-label="Board to show">
          <button type="button" :aria-pressed="view === 'current'" data-testid="rule-proposal-show-current" @click="view = 'current'">Current</button>
          <button type="button" :aria-pressed="view === 'proposed'" data-testid="rule-proposal-show-proposed" @click="view = 'proposed'">Proposed</button>
        </div>
        <div class="rule-proposal__boards">
          <figure class="rule-proposal__board" :class="{ 'is-chosen': view === 'current' }" data-testid="rule-proposal-current">
            <DigitBoard
              :puzzle="base"
              :entries="NO_ENTRIES"
              :notes="NO_NOTES"
              :selected="-1"
              :conflicts="NO_CELLS"
              mode="view"
              view-label="Current design"
            />
            <figcaption>Current</figcaption>
          </figure>
          <figure class="rule-proposal__board" :class="{ 'is-chosen': view === 'proposed' }" data-testid="rule-proposal-proposed">
            <DigitBoard
              :puzzle="proposed"
              :entries="NO_ENTRIES"
              :notes="NO_NOTES"
              :selected="-1"
              :conflicts="NO_CELLS"
              :highlight-group="shown"
              mode="view"
              view-label="Proposed design"
            />
            <!-- Below the boards, so the captions line up when only one board has clue margins. -->
            <figcaption>
              Proposed<template v-if="shownNumber !== null"><span class="rule-proposal__shown"> · group {{ shownNumber }} shown</span></template>
            </figcaption>
          </figure>
        </div>
      </section>

      <section v-if="groups.length > 0" class="rule-proposal__section" :aria-labelledby="`${id}-groups`">
        <h3 :id="`${id}-groups`" class="rule-proposal__heading">New groups</h3>
        <p class="hint">Digits in each group must all differ. Press one to show its cells on the proposed board.</p>
        <ul class="rule-proposal__groups">
          <li v-for="group in groups" :key="group.index">
            <button
              type="button"
              class="rule-proposal__group"
              :aria-pressed="shown === group.index"
              data-testid="rule-proposal-group"
              :data-index="group.index"
              @click="toggleGroup(group.index)"
            >
              <span class="rule-proposal__number"><span class="visually-hidden">Group </span>{{ group.number }}</span>{{ " " }}<span class="rule-proposal__cells">{{ group.cells }}</span>
              <AppIcon v-if="shown === group.index" name="check" />
            </button>
          </li>
        </ul>
      </section>

      <section class="rule-proposal__section" :aria-labelledby="`${id}-changes`">
        <h3 :id="`${id}-changes`" class="rule-proposal__heading">Changes</h3>
        <p class="hint">Logic Grids checked these changes against your design.</p>
        <ul v-if="review.summaries.length > 0" class="rule-proposal__list" data-testid="rule-proposal-changes">
          <li v-for="(summary, index) in review.summaries" :key="index">{{ summary }}</li>
        </ul>
        <p v-else class="rule-proposal__empty" data-testid="rule-proposal-changes">No changes.</p>
      </section>

      <section v-if="assumptions.length > 0" class="rule-proposal__section" :aria-labelledby="`${id}-notes`">
        <h3 :id="`${id}-notes`" class="rule-proposal__heading">Assumptions in the proposal</h3>
        <p class="hint">Check that these assumptions match what you meant.</p>
        <ul class="rule-proposal__list rule-proposal__notes" data-testid="rule-proposal-assumptions">
          <li v-for="(note, index) in assumptions" :key="index">{{ note }}</li>
        </ul>
      </section>

      <section class="rule-proposal__section" :aria-labelledby="`${id}-analysis`">
        <div class="rule-proposal__analysis-head">
          <h3 :id="`${id}-analysis`" class="rule-proposal__heading">Answers</h3>
          <button
            type="button"
            class="button button--quiet rule-proposal__analyze"
            :aria-disabled="!running && stale ? true : undefined"
            :data-testid="running ? 'stop-rule-proposal-analysis' : 'analyze-rule-proposal'"
            @click="running ? stopAnalysis() : analyze()"
          >
            <template v-if="running"><AppIcon name="stop" /> Stop</template>
            <template v-else><AppIcon name="search" /> Analyze proposal</template>
          </button>
        </div>
        <p v-if="verdict === null" class="hint">Optional. Checks whether the proposed grid has exactly one answer, without showing it.</p>
        <div class="rule-proposal__result" role="status" aria-live="polite" data-testid="rule-proposal-result">
          <p v-if="verdict" class="verdict" :class="`verdict--${verdict.tone}`" :data-verdict="verdict.key">
            <span v-if="verdict.icon === null" class="spinner" aria-hidden="true" />
            <AppIcon v-else :name="verdict.icon" />
            <span>{{ verdict.text }}</span>
          </p>
        </div>
      </section>
    </div>

    <footer class="rule-proposal__foot">
      <p v-if="stale" class="verdict verdict--warn rule-proposal__stale" role="alert" data-testid="rule-proposal-stale">
        <AppIcon name="alert" />
        <span>The grid changed after this proposal was made, so it can't be applied. Ask for a new one.</span>
      </p>
      <div class="confirm__actions rule-proposal__actions">
        <button type="button" class="button button--quiet" data-testid="cancel-rule-proposal" @click="cancel">Cancel</button>
        <button
          type="button"
          class="button button--primary"
          :aria-disabled="stale ? true : undefined"
          data-testid="apply-rule-proposal"
          @click="apply"
        >
          <AppIcon name="check" /> Apply changes
        </button>
      </div>
    </footer>
  </dialog>
</template>

<style scoped src="./rule-proposal.css"></style>
