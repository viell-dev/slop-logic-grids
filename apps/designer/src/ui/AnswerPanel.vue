<script setup lang="ts">
import { computed, ref } from "vue";
import type { Key } from "../document/design";
import type { Proposal } from "../play/proposal";
import AnswerSample from "./AnswerSample.vue";

const props = defineProps<{ proposal: Proposal; repeats: number }>();
const emit = defineEmits<{ take: [keys: readonly Key[]]; read: [kind: "fills" | "borders", divide: boolean]; grey: [count: number | undefined] }>();
function grey(event: Event) {
  const input = event.target as HTMLInputElement;
  if (input.validity.valid) emit("grey", input.valueAsNumber || undefined);
  else input.value = String(write.value?.greyAfter ?? "");
}
const section = ref<HTMLElement>();
defineExpose({ focus: () => section.value?.focus() });
const covered = computed(() => props.proposal.total - [...props.proposal.missing.values()].reduce((sum, keys) => sum + keys.length, 0));
const write = computed(() => props.proposal.write);
const alreadyMatches = computed(() => {
  const { total, ready, brushes, pens, division, answer, write } = props.proposal;
  if (!total) return !!props.repeats;
  return ready && !brushes.length && !pens.length && answer.size === (write?.given.size ?? 0)
    && (!division || division.expected.size === division.given.size);
});
</script>

<template>
  <section ref="section" aria-label="Answer tools" tabindex="-1" class="answers">
    <h3 class="eyebrow">Answer tools</h3>
    <template v-for="kind in proposal.questions" :key="kind">
      <p class="note">{{ kind === "fills" ? "Colours across the grid" : "Borders that split the grid" }}</p>
      <button type="button" :aria-pressed="proposal.reading[kind] === (kind === 'fills' ? 'shade' : 'trace')" @click="$emit('read', kind, false)">
        {{ kind === "fills" ? "The colours matter" : "The loop matters" }}
      </button>
      <button type="button" :aria-pressed="proposal.reading[kind] === 'divide'" @click="$emit('read', kind, true)">It divides the grid</button>
    </template>
    <template v-if="proposal.division">
      <p><strong>Divide</strong> · {{ proposal.division.count }} {{ proposal.division.count === 1 ? "area" : "areas" }}</p>
      <p class="note">Compare borders and cuts. Any colours count.</p>
    </template>
    <template v-if="write">
      <p><strong>Write</strong> · {{ write.long ? "Longer answers" : "One character" }}</p>
      <p class="choices">{{ write.choices.join(" ") }}</p>
      <p class="note">{{ write.given.size }} given · {{ write.skip.size }} cells left out</p>
      <label>Grey out after <input type="number" min="1" max="250000" :value="write.greyAfter" placeholder="Off" @change="grey" /></label>
      <p class="note">How many of each character, including givens. The solver can switch this hint on.</p>
    </template>
    <template v-for="brush in [...proposal.brushes, ...proposal.pens]" :key="brush.name">
      <p><strong>{{ brush.name }}</strong> · {{ brush.choices.length }} {{ brush.choices.length === 1 ? "choice" : "choices" }}</p>
      <div class="samples"><AnswerSample v-for="(choice, i) of brush.choices" :key="i" :choice="choice" /></div>
      <p v-if="'skip' in brush" class="note">{{ brush.given.size }} given · {{ brush.skip.size }} cells left out</p>
      <p v-else-if="brush.name === 'Trace'" class="note">Compare sides and cuts. Any look counts.</p>
      <p v-else class="note">{{ brush.choices.some(item => item.apart) ? "Keep separate lines apart. Compare other lines by joined cells." : "Compare joined cells." }}</p>
    </template>
    <p v-if="proposal.total">{{ covered }} of {{ proposal.total }} marks in End covered.</p>
    <p v-if="alreadyMatches">Start alone already matches End.</p>
    <p v-else-if="!proposal.total">Draw the answer in End to offer its tools in Play.</p>
    <button v-for="[why, keys] of proposal.missing" :key="why" type="button" class="quiet" @click="$emit('take', keys)">
      <b>{{ keys.length }}</b> {{ why }}
    </button>
    <p v-if="proposal.division?.open.size" class="note">Press Play to see the open edges and finish the areas.</p>
    <p v-else-if="proposal.missing.size" class="note">You can play without checking. Click a reason to select those marks.</p>
  </section>
</template>

<style scoped>
.panel > .answers { gap: 0.375rem; }
label { display: flex; align-items: center; gap: 0.5rem; }
input { width: 5.5rem; }
.note { padding: 0; }
.choices { color: var(--end); font-weight: 600; overflow-wrap: anywhere; }
.samples { display: flex; flex-wrap: wrap; gap: 0.3rem; }
button { justify-content: flex-start; text-align: left; }
</style>
