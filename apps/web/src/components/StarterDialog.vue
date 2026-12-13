<script setup lang="ts">
import { computed, onMounted, ref } from "vue";
import { isDigitPuzzle, type DigitPuzzle, type PuzzleDocument } from "../engine";
import { useWorkspace } from "../composables/useWorkspace";
import { EXAMPLES, STARTERS, type Layout, type Starter } from "../model/starters";

const props = defineProps<{ copy: DigitPuzzle | null }>();
const emit = defineEmits<{ start: [puzzle: PuzzleDocument, layout: Layout]; cancel: [] }>();
const workspace = useWorkspace();
const dialog = ref<HTMLDialogElement | null>(null);
const sections = [
  { title: "Blank boards", choices: STARTERS },
  { title: "Worked examples", choices: EXAMPLES },
];
const selected = ref<Starter>(STARTERS[0]!);
const puzzle = computed(() => props.copy ?? selected.value.create());
const destination = computed(() => workspace.titles[isDigitPuzzle(puzzle.value) ? "digits" : "grid"]);
onMounted(() => dialog.value?.showModal());

function finish(start: boolean): void {
  dialog.value?.close();
  if (start) emit("start", puzzle.value, props.copy ? "runs" : selected.value.layout);
  else emit("cancel");
}
</script>

<template>
  <dialog
    ref="dialog"
    class="confirm starter"
    data-testid="starter-dialog"
    aria-labelledby="starter-title"
    aria-describedby="starter-draft"
    @cancel.prevent="finish(false)"
    @keydown.stop
  >
    <h2 id="starter-title" class="confirm__title">{{ copy ? "Add digits to a copy" : "New puzzle" }}</h2>
    <p v-if="copy">
      The copy keeps the run clues and adds digits 1 to 4 with 2 × 2 boxes. The two answers start
      out independent. Edit the runs to link shading to digits. Your original draft and play marks stay in place.
    </p>
    <div v-else class="starter__options">
      <p class="hint">Choose a starting point. You can change the rules and tool order in Design.</p>
      <div v-for="section in sections" :key="section.title">
        <h3>{{ section.title }}</h3>
        <div class="starter__choices">
          <label v-for="item in section.choices" :key="item.id">
            <input v-model="selected" type="radio" name="starter" :value="item" :data-testid="`starter-${item.id}`" />
            <span><strong>{{ item.name }}</strong><small>{{ item.detail }}</small></span>
          </label>
        </div>
      </div>
    </div>
    <p id="starter-draft" class="hint" role="status">
      Replaces the draft <strong>“{{ destination }}”</strong>. Undo in Design brings it back until you reload.
      Save a file first to keep a permanent copy.
    </p>
    <div class="confirm__actions">
      <button type="button" class="button button--quiet" @click="finish(false)">Cancel</button>
      <button type="button" class="button button--primary" data-testid="start-puzzle" @click="finish(true)">
        {{ copy ? "Create copy" : "Start designing" }}
      </button>
    </div>
  </dialog>
</template>

<style scoped>
.starter {
  inline-size: min(590px, calc(100vw - 24px));
  overflow-wrap: anywhere;
}

.starter h3 {
  font-size: 0.94rem;
  margin-block: 1em 0.45em;
}

.starter__choices {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(100%, 220px), 1fr));
  gap: 6px;
}

.starter__choices label {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 9px;
  border: 1px solid var(--hairline);
  border-radius: var(--radius-small);
  cursor: pointer;
}

.starter__choices label:has(:checked) {
  border-color: var(--blue);
  background: var(--paper-sunk);
}

.starter__choices input {
  margin: 0;
  accent-color: var(--blue);
}

.starter__choices small {
  display: block;
  color: var(--muted);
}

#starter-draft {
  display: block;
  margin-block: 16px;
}

/* Keep the destination and actions visible when the list is taller than a phone. */
@media (min-height: 580px) {
  .starter[open] {
    display: flex;
    flex-direction: column;
    max-block-size: calc(100dvh - 32px);
  }

  .starter__options {
    overflow-y: auto;
    padding: 3px;
    scroll-padding-block: 12px;
  }

  .starter .confirm__actions {
    margin-block-start: 0;
  }
}

@media (max-width: 520px) {
  .starter {
    padding: 14px;
  }

  .starter h3 {
    margin-block: 0.65em 0.35em;
  }

  .starter__choices label {
    padding-block: 6px;
  }

  #starter-draft {
    margin-block: 10px;
  }
}
</style>
