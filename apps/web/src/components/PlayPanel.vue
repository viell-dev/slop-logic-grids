<script setup lang="ts">
import { computed, useId } from "vue";
import type { Puzzle } from "../engine";
import type { TaskState } from "../composables/useEngineTask";
import type { Attempt } from "../model/answers";
import { cellName } from "../model/geometry";
import { activeCount, answerModeOf, asksBorders, asksColors, blanksAreBackground, describeRules, regionShapeOf, runsOf } from "../model/puzzle";
import AppIcon from "./AppIcon.vue";
import ShapeRule from "./ShapeRule.vue";

const props = withDefaults(
  defineProps<{
    puzzle: Puzzle;
    attempt: Attempt;
    state: TaskState;
    uncolored: number[] | null;
    canRestore: boolean;
    /** Why the marks of a borders-only puzzle do not describe one set of regions. */
    problem?: string | null;
    /** Whether a check, asked or not, found the current marks correct. */
    solved?: boolean;
    /** How many blank cells the last check read as background. */
    filled?: number;
  }>(),
  { problem: null, solved: false, filled: 0 },
);
const emit = defineEmits<{ check: []; reset: []; restore: [] }>();
const id = useId();

const plural = (count: number, noun: string): string => `${count} ${noun}${count === 1 ? "" : "s"}`;
const rules = computed(() => describeRules(props.puzzle));
const shape = computed(() => regionShapeOf(props.puzzle));
const colorsOn = computed(() => asksColors(answerModeOf(props.puzzle)));
const bordersOn = computed(() => asksBorders(answerModeOf(props.puzzle)));
const regionsOn = computed(() => answerModeOf(props.puzzle) === "borders");
const bordersDrawn = computed(() => {
  const drawn = `${plural(props.attempt.borders.size, "border")} drawn`;
  const painted = props.attempt.paint.size;
  return regionsOn.value && painted > 0 ? `${drawn} · ${plural(painted, "cell")} painted` : drawn;
});
const totalCells = computed(() => activeCount(props.puzzle));
const colored = computed(() => props.puzzle.colors.length + props.attempt.colors.size);
const progress = computed(() => (totalCells.value === 0 ? 0 : colored.value / totalCells.value));
const runs = computed(() => runsOf(props.puzzle));
/** In a fully clued colors-only run puzzle, blanks are read as background and success is recognized unasked. */
const blanksBackground = computed(() => blanksAreBackground(props.puzzle));
const inked = computed(() => {
  const ink = runs.value?.ink;
  if (ink === undefined) return 0;
  const given = props.puzzle.colors.filter(([, color]) => color === ink).length;
  return given + [...props.attempt.colors.values()].filter((color) => color === ink).length;
});
const filledNote = computed(() =>
  props.filled > 0 ? ` ${plural(props.filled, "blank cell")} ${props.filled === 1 ? "was" : "were"} read as background.` : "",
);

const verdict = computed(() => {
  if (props.uncolored !== null) {
    const names = props.uncolored.map((cell) => cellName(props.puzzle.width, cell));
    const shown = names.slice(0, 6).join(", ");
    const more = names.length > 6 ? ` and ${names.length - 6} more` : "";
    const what = runs.value === null ? "Color every cell" : "Mark every cell ink or background";
    return {
      tone: "warn",
      title: "Not finished yet.",
      text: `${what} before checking. Still blank: ${shown}${more}.`,
    } as const;
  }
  if (props.problem !== null) {
    return { tone: "warn", title: "The regions are not clear yet.", text: props.problem } as const;
  }
  const state = props.state;
  if (state.phase === "idle" && props.solved) {
    return { tone: "good", title: "Solved!", text: "Every rule and clue holds." } as const;
  }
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
        return { tone: "good", title: "Solved!", text: `Every rule and clue holds.${filledNote.value}` } as const;
      }
      if (response.status === "invalid" && "message" in response) {
        return { tone: "bad", title: "Not a solution yet.", text: `${response.message}${filledNote.value}` } as const;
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
    <ShapeRule v-if="shape !== null" :shape="shape" large />
    <p class="hint">Fixed clues cannot be changed. The key below the board shows how each one looks.</p>
  </section>

  <section class="panel-section" :aria-labelledby="`${id}-answer`">
    <h2 :id="`${id}-answer`" class="panel-section__title">Your answer</h2>
    <div v-if="colorsOn" class="progress" aria-hidden="true">
      <span class="progress__bar" :style="{ inlineSize: `${Math.round(progress * 100)}%` }" />
    </div>
    <p class="hint tabular" data-testid="play-progress">
      <template v-if="runs">{{ colored }} of {{ totalCells }} cells marked · {{ inked }} ink</template>
      <template v-else-if="colorsOn">{{ colored }} of {{ totalCells }} cells colored</template>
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
    <p v-if="regionsOn" class="hint" data-testid="auto-check-hint">
      A finished answer is recognized as you play. Check answer explains what still breaks a rule.
    </p>
    <p v-else-if="blanksBackground" class="hint" data-testid="auto-check-hint">
      Blank cells count as background. Once your ink matches every clue, a finished picture is recognized as you
      play. Check answer explains what still breaks a rule.
    </p>
    <p v-else-if="runs" class="hint" data-testid="run-check-hint">
      Mark every cell ink or background, then choose Check answer.
    </p>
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
