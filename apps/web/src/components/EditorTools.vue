<script setup lang="ts">
import { computed } from "vue";
import { useWorkspace } from "../composables/useWorkspace";
import { addDigits, type Layout } from "../model/starters";
import {
  answerModeOf, digitGroupsOf, digitShadingOf, isDigitPuzzle, runsOf, tileRunsOf, type PuzzleDocument,
} from "../engine";

const props = defineProps<{ puzzle: PuzzleDocument }>();
const { layout, chooseStarter } = useWorkspace();
const labels = { board: "Board", digits: "Digits", runs: "Runs" } as const;
const tools: readonly Layout[] = ["board", "digits", "runs"];
const order = computed(() => [layout.value, ...tools.filter((item) => item !== layout.value)]);
const copy = computed(() => isDigitPuzzle(props.puzzle) ? null : addDigits(props.puzzle));
const summary = computed(() => {
  const p = props.puzzle;
  const items: string[] = [];
  if (isDigitPuzzle(p)) {
    items.push(`Digits 1–${p.width}`);
    if (p.rules.boxes) items.push(`${p.rules.boxes.width} × ${p.rules.boxes.height} boxes`);
    const groups = digitGroupsOf(p).length;
    if (groups) items.push(`${groups} custom ${groups === 1 ? "group" : "groups"}`);
    const shading = digitShadingOf(p);
    if (shading) items.push(shading.digits ? `runs on ${shading.digits.join(", ")}` : "independent runs");
  } else {
    items.push({ colors: "Colors", borders: "Borders", both: "Colors and borders" }[answerModeOf(p)]);
    if (runsOf(p)) items.push("row and column runs");
    if (tileRunsOf(p)) items.push("multicolor tiles");
    if (p.rules.alternate) items.push("alternating");
    if (p.rules.regionSize) items.push(`size ${p.rules.regionSize}`);
    if (p.rules.regionShape) items.push("region shape");
  }
  return items.join(" · ");
});
</script>

<template>
  <section class="panel-section editor-order" aria-label="Editor layout">
    <strong>Show first</strong>
    <div class="segmented" role="group" aria-label="Show these tools first">
      <button
        v-for="tool in tools"
        :key="tool"
        type="button"
        :aria-pressed="layout === tool"
        :data-testid="`layout-${tool}`"
        @click="layout = tool"
      >{{ labels[tool] }}</button>
    </div>
    <p class="hint" data-testid="active-rules">{{ summary }}</p>
  </section>

  <!-- Move the existing controls in reading and tab order. Local edits such as pasted text survive. -->
  <div v-for="tool in order" :key="tool" class="editor-tools" :data-tools="tool">
    <section v-if="tool === 'digits' && copy" class="panel-section">
      <h2 class="panel-section__title">Digits</h2>
      <p v-if="copy.reason" class="hint" data-testid="digit-requirements">{{ copy.reason }}</p>
      <template v-else-if="copy.puzzle">
        <p class="hint">Keep your picture and add Sudoku rules. You can shade by digit or play both answers separately.</p>
        <button type="button" class="button" data-testid="add-digits" @click="chooseStarter(copy.puzzle)">
          Add digits to a copy
        </button>
      </template>
    </section>
    <slot v-else :name="tool" />
  </div>
</template>

<style scoped>
.editor-order {
  gap: 8px;
}

.editor-tools {
  border-block-start: 1px solid var(--hairline);
  min-inline-size: 0;
}
</style>
