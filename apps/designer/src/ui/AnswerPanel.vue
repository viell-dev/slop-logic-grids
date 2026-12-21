<script setup lang="ts">
import { computed, ref } from "vue";
import { visibleCharacters } from "../document/characters";
import type { AnswerKind, Answers, Key, Play, WriteSettings } from "../document/design";
import { choicesOf, keypadFor, toolName, type Proposal } from "../play/proposal";
import AnswerSample from "./AnswerSample.vue";

const props = defineProps<{ proposal: Proposal; repeats: number }>();
const emit = defineEmits<{ take: [keys: readonly Key[]]; read: [kind: "fills" | "borders", divide: boolean]; change: [play: Play] }>();
const section = ref<HTMLElement>();
defineExpose({ focus: () => section.value?.focus() });
const covered = computed(() => props.proposal.total - [...props.proposal.missing.values()].reduce((sum, keys) => sum + keys.length, 0));
const write = computed(() => props.proposal.write);
const settings = computed(() => props.proposal.reading.answers?.Write);
const keypad = computed(() => keypadFor(write.value?.choices ?? []).keypad);
const gaps = computed(() => {
  const keys = new Set(keypad.value);
  return choicesOf(keys).filter((key) => !keys.has(key));
});
const tools = computed(() => [
  ...(write.value ? [{ name: "Write" } as const] : []),
  ...props.proposal.brushes, ...props.proposal.pens,
  ...(props.proposal.division ? [{ name: "Divide" } as const] : []),
]);
const alreadyMatches = computed(() => {
  const { total, ready, brushes, pens, division, answer, write } = props.proposal;
  if (!total) return !!props.repeats;
  return ready && !brushes.length && !pens.length && answer.size === (write?.given.size ?? 0)
    && (!division || division.expected.size === division.given.size);
});

function change(kind: AnswerKind, tool: Answers[AnswerKind]) {
  const play = { ...props.proposal.reading };
  const answers = { ...play.answers };
  if (tool && Object.keys(tool).length) answers[kind] = tool;
  else delete answers[kind];
  if (kind === "Write" && !props.proposal.written && !answers.Write?.choices) {
    delete answers.Write;
    delete play.greyAfter;
  }
  if (Object.keys(answers).length) play.answers = answers;
  else delete play.answers;
  emit("change", play);
}

function rename(kind: AnswerKind, event: Event) {
  const input = event.target as HTMLInputElement;
  const name = input.value.trim();
  const tool: { name?: string } = { ...props.proposal.reading.answers?.[kind] };
  if (name && name !== kind) tool.name = name;
  else delete tool.name;
  input.value = tool.name ?? kind;
  change(kind, tool);
}

function setWrite<K extends keyof WriteSettings>(key: K, value: WriteSettings[K]) {
  const tool = { ...settings.value };
  if (value === undefined) delete tool[key];
  else tool[key] = value;
  change("Write", tool);
}

function characters(event: Event) {
  const input = event.target as HTMLInputElement;
  const keys = visibleCharacters(input.value).replace(/[\r\n\t]/g, "");
  if (!keys.trim() && !settings.value?.choices) input.value = write.value!.choices.join("");
  setWrite("choices", keys.trim() ? keys : undefined);
}

function length(event: Event) {
  const value = (event.target as HTMLSelectElement).value;
  setWrite("long", value === "auto" ? undefined : value === "long");
}

function grey(event: Event) {
  const input = event.target as HTMLInputElement;
  if (!input.validity.valid) {
    input.value = String(write.value?.greyAfter ?? "");
    return;
  }
  const play = { ...props.proposal.reading };
  if (input.value) play.greyAfter = input.valueAsNumber;
  else delete play.greyAfter;
  emit("change", play);
}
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
    <p v-if="proposal.total" :class="{ covered: !proposal.missing.size }">{{ covered }} of {{ proposal.total }} marks in End covered.</p>
    <p v-if="alreadyMatches">Start alone already matches End.</p>
    <p v-else-if="!proposal.total">{{ tools.length ? "No saved answer. You can play without checking." : "Draw the answer in End or add a tool to play without checking." }}</p>
    <button v-for="[why, keys] of proposal.missing" :key="why" type="button" class="quiet problem" @click="$emit('take', keys)">
      <b>{{ keys.length }}</b> {{ why }}
    </button>
    <p v-if="proposal.division?.open.size" class="note">Press Play to see the open edges and finish the areas.</p>
    <p v-else-if="proposal.missing.size" class="note">You can play without checking. Click a reason to select those marks.</p>
    <p v-if="tools.length" class="note">The solver sees these names and choices.</p>
    <details v-for="tool of tools" :key="tool.name" open>
      <summary>
        <strong>{{ toolName(proposal, tool.name) }}</strong> ·
        <span v-if="tool.name === 'Divide' && proposal.division">{{ proposal.division.count }} {{ proposal.division.count === 1 ? "area" : "areas" }}</span>
        <span v-else-if="tool.name === 'Write'">{{ keypad.length }} {{ keypad.length === 1 ? "key" : "keys" }}</span>
        <span v-else-if="'choices' in tool">{{ tool.choices.length }} {{ tool.choices.length === 1 ? "choice" : "choices" }}</span>
      </summary>
      <div class="settings">
        <label>Name <input type="text" :aria-label="tool.name + ' name'" :value="toolName(proposal, tool.name)" @change="rename(tool.name, $event)" /></label>
        <template v-if="tool.name === 'Write' && write">
          <label>Characters <input type="text" spellcheck="false" :value="settings?.choices ?? write.choices.join('')" @change="characters" /></label>
          <div class="keys" aria-label="Keypad in Play"><span v-for="key in keypad" :key="key">{{ key === " " ? "␣" : key }}</span></div>
          <p v-if="gaps.length" class="warning">The solver can see that {{ gaps.join(" ") }} {{ gaps.length === 1 ? "is" : "are" }} missing.</p>
          <p class="note">Type the keys together. A space adds a ␣ key for longer answers.</p>
          <button v-if="settings?.choices" type="button" class="quiet" @click="setWrite('choices', undefined)">
            {{ proposal.written ? "Use characters from End" : "Remove Write" }}
          </button>
          <label>Length
            <select :value="settings?.long === undefined ? 'auto' : settings.long ? 'long' : 'one'" @change="length">
              <option value="auto">Auto · {{ proposal.written?.long ? "Longer" : "One" }}</option>
              <option value="one">One character</option>
              <option value="long">Longer answers</option>
            </select>
          </label>
          <label>Grey out after <input type="number" min="1" max="250000" :value="write.greyAfter" placeholder="Off" @change="grey" /></label>
          <p class="note">How many of each character, including givens. The solver can switch this hint on.</p>
          <label class="check"><input type="checkbox" :checked="settings?.ignoreCase" @change="setWrite('ignoreCase', settings?.ignoreCase ? undefined : true)" />Ignore upper and lower case</label>
          <p class="note">{{ write.given.size }} given · {{ write.skip.size }} cells left out</p>
        </template>
        <p v-else-if="tool.name === 'Divide'" class="note">Compare borders and cuts. Any colours count.</p>
        <template v-else-if="'choices' in tool">
          <div class="samples"><AnswerSample v-for="(choice, i) of tool.choices" :key="i" :choice="choice" /></div>
          <p v-if="'skip' in tool" class="note">{{ tool.given.size }} given · {{ tool.skip.size }} cells left out</p>
          <p v-else-if="tool.name === 'Trace'" class="note">Compare sides and cuts. Any look counts.</p>
          <p v-else class="note">{{ tool.choices.some(item => item.apart) ? "Keep separate lines apart. Compare other lines by joined cells." : "Compare joined cells." }}</p>
        </template>
      </div>
    </details>
    <button v-if="!write" type="button" class="quiet add" @click="setWrite('choices', '123456789')">+ Add Write</button>
  </section>
</template>

<style scoped>
.panel > .answers { gap: 0.5rem; grid-template-columns: minmax(0, 1fr); }
.covered { color: var(--end); }
.warning, .problem { color: var(--start); }
details { border: 1px solid var(--edge); border-radius: 0.375rem; background: var(--shell); }
details[open] { border-color: var(--end); }
summary { padding: 0.5rem; cursor: pointer; overflow-wrap: anywhere; }
summary::marker { color: var(--end); }
summary span { color: var(--quiet); font-size: 0.75rem; }
.settings { display: grid; grid-template-columns: minmax(0, 1fr); padding: 0.5rem; gap: 0.5rem; border-top: 1px solid var(--line); }
label { display: flex; align-items: center; gap: 0.5rem; }
input:not([type="checkbox"]), select {
  flex: 1; min-width: 0; padding: 0.25rem 0.375rem; border: 1px solid var(--edge); border-radius: 0.25rem;
  background: var(--deep); color: var(--text); font: inherit;
}
.note { padding: 0; }
.keys, .samples { display: flex; flex-wrap: wrap; gap: 0.25rem; }
.keys span { min-width: 1.25rem; padding: 0.125rem; text-align: center; border: 1px solid var(--edge); border-radius: 0.1875rem; background: var(--deep); font-weight: 600; }
button { justify-content: flex-start; text-align: left; }
.add { border: 1px dashed var(--edge); justify-content: center; }
</style>
