<script setup lang="ts">
// The player's answer: progress, an explicit check that explains what is missing or wrong, one
// explained hint at a time, and a reset that Undo takes back. A correct grid is also recognized
// without asking after each edit.
import { computed, useId } from "vue";
import AppIcon from "../components/AppIcon.vue";
import { useActionStatus } from "../composables/useActionStatus";
import type { TaskState } from "../composables/useEngineTask";
import DigitHintStatus from "./DigitHintStatus.vue";
import type { HintState } from "./hint";
import type { DigitFeedback } from "./model";

const props = defineProps<{
  state: TaskState;
  feedback: DigitFeedback | null;
  solved: boolean;
  filled: number;
  total: number;
  /** Live warnings about digits that repeat, shown without asking. */
  clashes: readonly string[];
  canReset: boolean;
  hint: HintState;
  cellName: (cell: number) => string;
  /** Why hints do not apply to this puzzle, which hides the Hint button; null when they do. */
  hintLimit?: string | null;
  /** Cells marked shaded or clear, for a puzzle whose shading is a separate answer. */
  shadeProgress?: { decided: number; total: number } | null;
}>();
const emit = defineEmits<{ check: []; reset: []; hint: []; showHint: [cell: number] }>();
const id = useId();

const plural = (count: number, noun: string): string => `${count} ${noun}${count === 1 ? "" : "s"}`;

const verdict = computed(() => {
  if (props.solved) return { tone: "good", title: "Solved!", text: "Every rule holds." } as const;
  const feedback = props.feedback;
  if (feedback !== null) {
    const shown = feedback.empty.slice(0, 8).join(", ");
    const more = feedback.empty.length > 8 ? ` and ${feedback.empty.length - 8} more` : "";
    const empty = feedback.empty.length > 0 ? `${plural(feedback.empty.length, "cell")} still empty: ${shown}${more}.` : "";
    const unshaded = feedback.unshaded ?? [];
    const shownShade = unshaded.slice(0, 8).join(", ");
    const moreShade = unshaded.length > 8 ? ` and ${unshaded.length - 8} more` : "";
    const undecided =
      unshaded.length > 0 ? `${plural(unshaded.length, "cell")} not yet marked shaded or clear: ${shownShade}${moreShade}.` : "";
    if (feedback.clashes.length > 0) {
      return {
        tone: "bad",
        title: "Some digits repeat.",
        text: [feedback.clashes.join(" "), empty, undecided].filter(Boolean).join(" "),
      } as const;
    }
    return { tone: "warn", title: "Not finished yet.", text: [empty, undecided, "No digit repeats so far."].filter(Boolean).join(" ") } as const;
  }
  const state = props.state;
  switch (state.phase) {
    case "running":
      return { tone: "busy", title: "Checking…", text: "" } as const;
    case "failed":
      return { tone: "error", title: "Could not check.", text: state.message } as const;
    case "outdated":
      return { tone: "neutral", title: "Marks changed.", text: "Check again to test the current grid." } as const;
    case "cancelled":
      return { tone: "neutral", title: "Check cancelled.", text: "" } as const;
    case "done": {
      const response = state.response;
      if (response.status === "valid") return { tone: "good", title: "Solved!", text: "Every rule holds." } as const;
      if (response.status === "invalid" && "message" in response) {
        return { tone: "bad", title: "Not a solution.", text: response.message } as const;
      }
      return { tone: "error", title: "Unexpected reply.", text: "The engine answered with an unexpected result." } as const;
    }
    default:
      return null;
  }
});

const { status, afterAction } = useActionStatus(() => props.state.phase);
function check(): void {
  if (props.state.phase === "running") return;
  emit("check");
  void afterAction();
}

// The status helper only needs to know whether the request is still running.
const hintStatus = useActionStatus(() => (props.hint.phase === "running" ? "running" : props.hint.phase === "idle" ? "idle" : "done"));
const hintRegion = hintStatus.status;
function askHint(): void {
  // A press while a hint is on its way is ignored, so repeated taps never queue a second step.
  if (props.hint.phase === "running") return;
  emit("hint");
  void hintStatus.afterAction();
}
</script>

<template>
  <section class="panel-section digit-answer" :aria-labelledby="`${id}-answer`">
    <h2 :id="`${id}-answer`" class="panel-section__title">Your answer</h2>
    <div class="progress" aria-hidden="true">
      <span class="progress__bar" :style="{ inlineSize: `${Math.round((filled / total) * 100)}%` }" />
    </div>
    <p class="hint tabular" data-testid="digit-progress">{{ filled }} of {{ total }} cells filled</p>
    <p v-if="shadeProgress" class="hint tabular" data-testid="digit-shade-progress">
      {{ shadeProgress.decided }} of {{ shadeProgress.total }} cells marked shaded or clear
    </p>
    <div class="button-row">
      <button type="button" class="button button--primary" data-testid="check" :aria-disabled="state.phase === 'running'" @click="check">
        <AppIcon name="check" /> Check answer
      </button>
      <button
        v-if="!hintLimit"
        type="button"
        class="button digit-hint-button"
        data-testid="digit-hint"
        :aria-disabled="hint.phase === 'running'"
        :aria-describedby="`${id}-hint-about`"
        @click="askHint"
      >
        <svg class="icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
          <path d="M9 18h6M10 21h4M12 3a6 6 0 0 0-3.6 10.8c.7.6 1.1 1.3 1.1 2.2h5c0-.9.4-1.6 1.1-2.2A6 6 0 0 0 12 3Z" />
        </svg>
        Hint
      </button>
      <button type="button" class="button button--quiet" data-testid="digit-reset" :disabled="!canReset" @click="emit('reset')">
        <AppIcon name="reset" /> Reset
      </button>
    </div>
    <div ref="status" class="analysis__status" role="status" aria-live="polite" data-testid="check-status">
      <p v-if="verdict" class="verdict" :class="`verdict--${verdict.tone}`" :data-verdict="verdict.tone">
        <span v-if="verdict.tone === 'busy'" class="spinner" aria-hidden="true" />
        <AppIcon v-else :name="verdict.tone === 'good' ? 'check' : verdict.tone === 'neutral' ? 'info' : 'alert'" />
        <span><strong>{{ verdict.title }}</strong> {{ verdict.text }}</span>
      </p>
    </div>
    <div v-if="!hintLimit" ref="hintRegion" class="analysis__status" role="status" aria-live="polite" data-testid="digit-hint-status">
      <DigitHintStatus :state="hint" :cell-name="cellName" @show="emit('showHint', $event)" />
    </div>
    <ul v-if="clashes.length > 0 && !feedback" class="digit-clashes" data-testid="digit-conflicts">
      <li v-for="clash in clashes" :key="clash"><AppIcon name="alert" /> {{ clash }}</li>
    </ul>
    <p class="hint">
      A correct grid is recognized as soon as you
      {{ shadeProgress ? "fill it and mark every cell shaded or clear" : "fill it" }}. Check answer explains what is missing or wrong.
    </p>
    <p v-if="hintLimit" class="hint" data-testid="digit-hint-unavailable">{{ hintLimit }}</p>
    <p v-else :id="`${id}-hint-about`" class="hint">Hint fills one cell and explains why. Undo takes it back.</p>
  </section>
</template>

<style scoped>
.digit-answer {
  container-type: inline-size;
}

/* Keep the actions together when the answer panel moves below the board. */
@container (max-width: 370px) {
  .button-row .button {
    flex-grow: 1;
    gap: 4px;
    padding-inline: 8px;
  }
}

@container (max-width: 320px) {
  .button-row .button:not(.digit-hint-button) :deep(.icon) {
    display: none;
  }
}

.digit-clashes {
  display: grid;
  gap: 4px;
  margin: 0;
  padding: 0;
  color: var(--bad);
  font-size: 0.9rem;
  list-style: none;
}

.digit-clashes li {
  display: flex;
  align-items: flex-start;
  gap: 6px;
}

.digit-clashes :deep(.icon) {
  flex: none;
  inline-size: 1.1em;
  block-size: 1.1em;
  margin-block-start: 0.1em;
}
</style>
