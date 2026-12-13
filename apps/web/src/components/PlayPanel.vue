<script setup lang="ts">
import { computed, useId } from "vue";
import type { Puzzle } from "../engine";
import type { TaskState } from "../composables/useEngineTask";
import type { Attempt } from "../model/answers";
import { cellName } from "../model/geometry";
import { activeCount, answerModeOf, asksBorders, asksColors, describeRules } from "../model/puzzle";
import AppIcon from "./AppIcon.vue";

const props = defineProps<{
  puzzle: Puzzle;
  attempt: Attempt;
  state: TaskState;
  uncolored: number[] | null;
  canRestore: boolean;
}>();
const emit = defineEmits<{ check: []; reset: []; restore: [] }>();
const id = useId();

const rules = computed(() => describeRules(props.puzzle));
const colorsOn = computed(() => asksColors(answerModeOf(props.puzzle)));
const bordersOn = computed(() => asksBorders(answerModeOf(props.puzzle)));
const bordersDrawn = computed(() => `${props.attempt.borders.size} ${props.attempt.borders.size === 1 ? "border" : "borders"} drawn`);
const totalCells = computed(() => activeCount(props.puzzle));
const colored = computed(() => props.puzzle.colors.length + props.attempt.colors.size);
const progress = computed(() => (totalCells.value === 0 ? 0 : colored.value / totalCells.value));

const verdict = computed(() => {
  if (props.uncolored !== null) {
    const names = props.uncolored.map((cell) => cellName(props.puzzle.width, cell));
    const shown = names.slice(0, 6).join(", ");
    const more = names.length > 6 ? ` and ${names.length - 6} more` : "";
    return {
      tone: "warn",
      title: "Not finished yet.",
      text: `Color every cell before checking. Still blank: ${shown}${more}.`,
    } as const;
  }
  const state = props.state;
  switch (state.phase) {
    case "running":
      return { tone: "busy", title: "Checking…", text: "" } as const;
    case "failed":
      return { tone: "error", title: "Could not check.", text: state.message } as const;
    case "outdated":
      return { tone: "neutral", title: "Marks changed.", text: "Check again to test the current answer." } as const;
    case "cancelled":
      return { tone: "neutral", title: "Check cancelled.", text: "" } as const;
    case "done": {
      const response = state.response;
      if (response.status === "valid") {
        return { tone: "good", title: "Solved!", text: "Every rule and clue holds." } as const;
      }
      if (response.status === "invalid" && "message" in response) {
        return { tone: "bad", title: "Not a solution yet.", text: response.message } as const;
      }
      return { tone: "error", title: "Unexpected reply.", text: "The engine answered with an unexpected result." } as const;
    }
    default:
      return null;
  }
});
</script>

<template>
  <section class="panel-section" :aria-labelledby="`${id}-rules`">
    <h2 :id="`${id}-rules`" class="panel-section__title">Rules</h2>
    <ol class="rules-list">
      <li v-for="rule in rules" :key="rule">{{ rule }}</li>
    </ol>
    <p class="hint">Fixed clues cannot be changed. The key below the board shows how each one looks.</p>
  </section>

  <section class="panel-section" :aria-labelledby="`${id}-answer`">
    <h2 :id="`${id}-answer`" class="panel-section__title">Your answer</h2>
    <div v-if="colorsOn" class="progress" aria-hidden="true">
      <span class="progress__bar" :style="{ inlineSize: `${Math.round(progress * 100)}%` }" />
    </div>
    <p class="hint tabular" data-testid="play-progress">
      <template v-if="colorsOn">{{ colored }} of {{ totalCells }} cells colored</template>
      <template v-if="colorsOn && bordersOn"> · </template>
      <template v-if="bordersOn">{{ bordersDrawn }}</template>
    </p>
    <div class="button-row">
      <button type="button" class="button button--primary" data-testid="check" :disabled="state.phase === 'running'" @click="emit('check')">
        <AppIcon name="check" /> Check answer
      </button>
      <button type="button" class="button button--quiet" @click="emit('reset')">
        <AppIcon name="reset" /> Reset
      </button>
    </div>
    <div class="analysis__status" role="status" aria-live="polite" data-testid="check-status">
      <p v-if="verdict" class="verdict" :class="`verdict--${verdict.tone}`" :data-verdict="verdict.tone">
        <span v-if="verdict.tone === 'busy'" class="spinner" aria-hidden="true" />
        <AppIcon v-else :name="verdict.tone === 'good' ? 'check' : verdict.tone === 'neutral' ? 'info' : 'alert'" />
        <span>
          <strong>{{ verdict.title }}</strong> {{ verdict.text }}
        </span>
      </p>
      <p v-if="canRestore" class="verdict verdict--neutral">
        <AppIcon name="info" />
        <span>
          Marks cleared.
          <button type="button" class="link-button" @click="emit('restore')">Bring them back</button>
        </span>
      </p>
    </div>
  </section>
</template>
