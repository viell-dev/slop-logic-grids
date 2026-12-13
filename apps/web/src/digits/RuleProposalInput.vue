<script setup lang="ts">
import { computed, nextTick, onDeactivated, ref, shallowRef, useId, watch } from "vue";
import AppIcon from "../components/AppIcon.vue";
import { useWorkspace } from "../composables/useWorkspace";
import { formatDigitPuzzle, parseRuleJson, reviewRuleProposal, type DigitPuzzle, type RuleReview } from "../engine";
import RuleProposalDialog from "./RuleProposalDialog.vue";

// Proposals have their own limit, shared with the local rule command.
const MAX_PROPOSAL_BYTES = 256 * 1024;

const props = defineProps<{ puzzle: DigitPuzzle }>();
const emit = defineEmits<{ apply: [puzzle: DigitPuzzle] }>();
const id = useId();
const { fileSelection } = useWorkspace();
const input = ref<HTMLInputElement | null>(null);
const choose = ref<HTMLButtonElement | null>(null);
const problem = ref("");
const review = shallowRef<RuleReview | null>(null);
const stale = computed(() => review.value !== null &&
  formatDigitPuzzle(props.puzzle) !== formatDigitPuzzle(review.value.proposal.base));

watch(() => props.puzzle, () => { problem.value = ""; });
onDeactivated(() => {
  review.value = null;
  problem.value = "";
});

async function open(): Promise<void> {
  const field = input.value;
  const file = field?.files?.[0];
  if (!file || !field) return;
  field.value = "";
  problem.value = "";
  // The header, new puzzle picker and draft switch share this counter. Only the last choice wins.
  const selection = ++fileSelection.value;
  try {
    if (file.size > MAX_PROPOSAL_BYTES) throw new Error(`The file exceeds ${MAX_PROPOSAL_BYTES / 1024} KB.`);
    const bytes = await file.arrayBuffer();
    if (selection !== fileSelection.value || !field.isConnected) return;
    if (document.querySelector("dialog[open]")) {
      throw new Error("Close the current dialog and choose the proposal again.");
    }
    let text: string;
    try {
      text = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
    } catch {
      throw new Error("The file is not valid UTF-8 text.");
    }
    review.value = reviewRuleProposal(props.puzzle, parseRuleJson(text));
  } catch (error) {
    if (selection === fileSelection.value && field.isConnected) {
      problem.value = error instanceof Error ? error.message : "The file could not be read.";
    }
  }
}

function close(): void {
  review.value = null;
  void nextTick(() => choose.value?.focus());
}

function apply(): void {
  if (!review.value || stale.value) return;
  // Rebuild from the current design at the point of acceptance. Never install a preview snapshot.
  const { puzzle } = reviewRuleProposal(props.puzzle, review.value.proposal);
  close();
  emit("apply", puzzle);
}
</script>

<template>
  <div class="panel-section">
    <button
      ref="choose"
      type="button"
      class="button"
      data-testid="review-rule-proposal"
      :aria-describedby="id"
      @click="input?.click()"
    >
      <AppIcon name="open-file" /> Review rule changes
    </button>
    <input
      ref="input"
      hidden
      type="file"
      accept=".json,application/json"
      data-testid="rule-proposal-file"
      @change="open"
    />
    <p :id="id" class="hint">Choose a proposal file to compare it with this design before applying changes.</p>
    <p v-if="problem" class="hint hint--warn proposal-error" role="alert" data-testid="rule-proposal-error">
      Could not open the proposal. {{ problem }} Your design is unchanged.
    </p>
    <RuleProposalDialog v-if="review" :review="review" :stale="stale" @keydown.stop @apply="apply" @cancel="close" />
  </div>
</template>

<style scoped>
.proposal-error {
  white-space: pre-line;
  overflow-wrap: anywhere;
}
</style>
