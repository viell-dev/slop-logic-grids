<script setup lang="ts">
import { computed, ref } from "vue";
import type { Key } from "../document/design";
import type { Proposal } from "../play/proposal";
import AnswerSample from "./AnswerSample.vue";

const props = defineProps<{ proposal: Proposal; repeats: number }>();
defineEmits<{ take: [keys: readonly Key[]] }>();
const section = ref<HTMLElement>();
defineExpose({ focus: () => section.value?.focus() });
const covered = computed(() => props.proposal.total - [...props.proposal.missing.values()].reduce((sum, keys) => sum + keys.length, 0));
const write = computed(() => props.proposal.write);
</script>

<template>
  <section ref="section" aria-label="Answer tools" tabindex="-1" class="answers">
    <h3 class="eyebrow">Answer tools</h3>
    <template v-if="write">
      <p><strong>Write</strong> · {{ write.long ? "Longer answers" : "One character" }}</p>
      <p class="choices">{{ write.choices.join(" ") }}</p>
      <p class="note">{{ write.given.size }} given · {{ write.skip.size }} cells left out</p>
    </template>
    <template v-for="brush in [...proposal.brushes, ...proposal.pens]" :key="brush.name">
      <p><strong>{{ brush.name }}</strong> · {{ brush.choices.length }} {{ brush.choices.length === 1 ? "choice" : "choices" }}</p>
      <div class="samples"><AnswerSample v-for="(choice, i) of brush.choices" :key="i" :choice="choice" /></div>
      <p v-if="'skip' in brush" class="note">{{ brush.given.size }} given · {{ brush.skip.size }} cells left out</p>
      <p v-else-if="brush.name === 'Trace'" class="note">Compare sides and cuts. Any look counts.</p>
      <p v-else class="note">{{ brush.choices.some(item => item.apart) ? "Keep separate lines apart. Compare other lines by joined cells." : "Compare joined cells." }}</p>
    </template>
    <p v-if="proposal.total">{{ covered }} of {{ proposal.total }} marks in End covered.</p>
    <p v-if="(!proposal.total && repeats) || (proposal.ready && !proposal.brushes.length && !proposal.pens.length && proposal.answer.size === write?.given.size)">Start alone already matches End.</p>
    <p v-else-if="!proposal.total">Draw the answer in End to offer its tools in Play.</p>
    <button v-for="[why, keys] of proposal.missing" :key="why" type="button" class="quiet" @click="$emit('take', keys)">
      <b>{{ keys.length }}</b> {{ why }}
    </button>
    <p v-if="proposal.missing.size" class="note">You can play without checking. Click a reason to select those marks.</p>
  </section>
</template>

<style scoped>
.panel > .answers { gap: 0.375rem; }
.note { padding: 0; }
.choices { color: var(--end); font-weight: 600; overflow-wrap: anywhere; }
.samples { display: flex; flex-wrap: wrap; gap: 0.3rem; }
button { justify-content: flex-start; text-align: left; }
</style>
