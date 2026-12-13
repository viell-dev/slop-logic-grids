<script setup lang="ts">
// The player's answer: progress, an explicit check that explains what is missing or wrong, and a
// reset that Undo takes back. A correct grid is also recognized without asking after each edit.
import { computed, useId } from "vue";
import AppIcon from "../components/AppIcon.vue";
import { useActionStatus } from "../composables/useActionStatus";
import type { TaskState } from "../composables/useEngineTask";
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
}>();
const emit = defineEmits<{ check: []; reset: [] }>();
const id = useId();

const plural = (count: number, noun: string): string => `${count} ${noun}${count === 1 ? "" : "s"}`;

const verdict = computed(() => {
  if (props.solved) return { tone: "good", title: "Solved!", text: "Every rule holds." } as const;
  const feedback = props.feedback;
  if (feedback !== null) {
    const shown = feedback.empty.slice(0, 8).join(", ");
    const more = feedback.empty.length > 8 ? ` and ${feedback.empty.length - 8} more` : "";
    const empty = feedback.empty.length > 0 ? `${plural(feedback.empty.length, "cell")} still empty: ${shown}${more}.` : "";
    if (feedback.clashes.length > 0) {
      return { tone: "bad", title: "Some digits repeat.", text: [feedback.clashes.join(" "), empty].filter(Boolean).join(" ") } as const;
    }
    return { tone: "warn", title: "Not finished yet.", text: `${empty} No digit repeats so far.` } as const;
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
</script>

<template>
  <section class="panel-section" :aria-labelledby="`${id}-answer`">
    <h2 :id="`${id}-answer`" class="panel-section__title">Your answer</h2>
    <div class="progress" aria-hidden="true">
      <span class="progress__bar" :style="{ inlineSize: `${Math.round((filled / total) * 100)}%` }" />
    </div>
    <p class="hint tabular" data-testid="digit-progress">{{ filled }} of {{ total }} cells filled</p>
    <div class="button-row">
      <button type="button" class="button button--primary" data-testid="check" :aria-disabled="state.phase === 'running'" @click="check">
        <AppIcon name="check" /> Check answer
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
    <ul v-if="clashes.length > 0 && !feedback" class="digit-clashes" data-testid="digit-conflicts">
      <li v-for="clash in clashes" :key="clash"><AppIcon name="alert" /> {{ clash }}</li>
    </ul>
    <p class="hint">A correct grid is recognized as soon as you fill it. Check answer explains what is missing or wrong.</p>
  </section>
</template>

<style scoped>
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
