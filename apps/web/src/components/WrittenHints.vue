<script setup lang="ts">
import { onDeactivated, ref, watch } from "vue";
import type { PuzzleDocument } from "../engine";
import type { Mode } from "../model/storage";
import AuthorHintEditor from "./AuthorHintEditor.vue";
import AuthorHintReader from "./AuthorHintReader.vue";

const props = defineProps<{ puzzle: PuzzleDocument; mode: Mode }>();
const emit = defineEmits<{ save: [hints: string[]] }>();
const editing = ref(false);
const session = ref(0);

// KeepAlive preserves both drafts. Even reopening the same file should start with its pages hidden.
function leavePuzzle(): void {
  editing.value = false;
  session.value++;
}
onDeactivated(leavePuzzle);
watch(() => props.puzzle, leavePuzzle);

function save(hints: string[]): void {
  editing.value = false;
  emit("save", hints);
}
</script>

<template>
  <div v-if="mode === 'design'" class="panel-section">
    <button
      type="button"
      class="button"
      data-testid="edit-author-hints"
      aria-haspopup="dialog"
      @click="editing = true"
    >
      {{ puzzle.authorHints ? `Edit author hints (${puzzle.authorHints.length})` : "Write author hints" }}
    </button>
    <AuthorHintEditor
      v-if="editing"
      :hints="puzzle.authorHints ?? []"
      @keydown.stop
      @save="save"
      @cancel="editing = false"
    />
  </div>
  <AuthorHintReader v-else-if="puzzle.authorHints" :key="session" :hints="puzzle.authorHints" />
</template>
