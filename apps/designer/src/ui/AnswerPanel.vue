<script setup lang="ts">
import { computed, onBeforeUnmount, ref, shallowRef, watch } from "vue";
import { visibleCharacters } from "../document/characters";
import type { AnswerKind, Answers, DrawingKind, DrawingSettings, Key, Play, WriteSettings } from "../document/design";
import { choicesOf, keypadFor, matches, toolName, type Proposal } from "../play/proposal";
import { offer, suggested, withoutChoice } from "../play/offers";
import type { Using } from "../tools/toolbox";
import { choiceWords } from "./words";
import AnswerSample from "./AnswerSample.vue";
import AnswerWhere from "./AnswerWhere.vue";
import StartLooks from "./StartLooks.vue";
import { vWritten } from "./written";

const props = defineProps<{ proposal: Proposal; using: Using | null; repeats: number; names: ReadonlyMap<string, string> }>();
const emit = defineEmits<{
  take: [keys: readonly Key[]]; read: [kind: "fills" | "borders", divide: boolean]; change: [play: Play];
  show: [keys: readonly Key[] | null];
}>();
const showing = shallowRef<{ kind: AnswerKind; keys: readonly Key[] }>();
function show(kind: AnswerKind, keys?: readonly Key[]) {
  if (!keys && showing.value?.kind !== kind) return;
  showing.value = keys && showing.value?.keys !== keys ? { kind, keys } : undefined;
  emit("show", showing.value?.keys ?? null);
}
function clearOutline() {
  if (showing.value) show(showing.value.kind);
}
watch(() => props.proposal, clearOutline);
onBeforeUnmount(clearOutline);
const section = ref<HTMLElement>();
defineExpose({ focus: () => section.value?.focus() });
const covered = computed(() => props.proposal.total - [...props.proposal.missing.values()].reduce((sum, keys) => sum + keys.length, 0));
const write = computed(() => props.proposal.write);
const settings = computed(() => props.proposal.reading.answers?.Write);
const custom = computed(() => props.proposal.reading.answers);
const pending = computed(() => offer(props.proposal, props.using));
const layout = computed(() => keypadFor(write.value?.choices ?? []));
const keypad = computed(() => layout.value.keypad);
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
  if (!ready || answer.size !== (write?.given.size ?? 0) || (division && division.expected.size !== division.given.size)) return false;
  // Avoid listing every painted slice while drawing if there is no way Start can cover the answer.
  if ([...brushes, ...pens].some((tool) => !tool.given.size && suggested(props.proposal, tool.name))) return false;
  return matches(props.proposal, new Map());
});

function change<K extends AnswerKind>(kind: K, tool: Answers[K]) {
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

function drawing<K extends keyof DrawingSettings>(kind: DrawingKind, key: K, value: DrawingSettings[K]) {
  const tool = { ...custom.value?.[kind] };
  if (value === undefined) delete tool[key];
  else tool[key] = value;
  if (key === "choices" && !value && !suggested(props.proposal, kind)) change(kind, undefined);
  else change(kind, tool);
}

function grouping(event: Event) {
  const value = (event.target as HTMLSelectElement).value;
  drawing("Connect", "perLine", value === "auto" ? undefined : value === "lines");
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
    <p v-if="proposal.total" :class="{ covered: !proposal.missing.size }">
      {{ covered }} of {{ proposal.total }} {{ proposal.total === 1 ? "mark" : "marks" }} in End covered.
    </p>
    <button v-if="proposal.reading.leftOut?.length" type="button" class="quiet" @click="$emit('take', proposal.reading.leftOut)">
      Select {{ proposal.reading.leftOut.length }} {{ proposal.reading.leftOut.length === 1 ? "mark" : "marks" }} left out
    </button>
    <p v-if="alreadyMatches">Start alone already matches End.</p>
    <p v-else-if="!proposal.total">{{ tools.length ? "No saved answer. You can play without checking." : "Draw the answer in End or add a tool to play without checking." }}</p>
    <button v-for="[why, keys] of proposal.missing" :key="why" type="button" class="quiet problem" @click="$emit('take', keys)">
      <b>{{ keys.length }}</b> {{ why }}
    </button>
    <p v-if="proposal.division?.open.size" class="note">Press Play to see the open edges and finish the areas.</p>
    <p v-else-if="proposal.missing.size" class="note">You can play without checking. Click a reason to select those marks.</p>
    <p v-if="proposal.total && !proposal.reading.leftOut?.length" class="note">Select marks in End to leave them out of the answer.</p>
    <button v-if="pending" type="button" class="add" :disabled="pending.present"
      @click="drawing(pending.kind, 'choices', pending.choices)">
      <AnswerSample :choice="pending.choice" />
      {{ pending.present ? "Already in" : pending.adding ? "Add" : "Add to" }} {{ toolName(proposal, pending.kind) }}
    </button>
    <p v-if="!pending || pending.present" class="note">For another choice, set up Fill, Symbol, Border or Line above.</p>
    <p v-if="tools.length" class="note">The solver sees these names and choices.</p>
    <details v-for="tool of tools" :key="tool.name" open @toggle="!($event.target as HTMLDetailsElement).open && show(tool.name)">
      <summary>
        <strong>{{ toolName(proposal, tool.name) }}</strong> ·
        <span v-if="tool.name === 'Divide' && !proposal.suggestedDivision">Borders and paint</span>
        <span v-else-if="tool.name === 'Divide' && proposal.division">{{ proposal.division.count }} {{ proposal.division.count === 1 ? "area" : "areas" }}</span>
        <span v-else-if="tool.name === 'Write'">{{ keypad.length }} {{ keypad.length === 1 ? "key" : "keys" }}</span>
        <span v-else-if="'choices' in tool">{{ tool.choices.length }} {{ tool.choices.length === 1 ? "choice" : "choices" }}</span>
      </summary>
      <div class="settings">
        <label>Name <input type="text" :aria-label="tool.name + ' name'" v-written="toolName(proposal, tool.name)" @change="rename(tool.name, $event)" /></label>
        <template v-if="tool.name === 'Write' && write">
          <label>Characters <input type="text" spellcheck="false" v-written="settings?.choices ?? write.choices.join('')" @change="characters" /></label>
          <div class="keys" :class="{ phone: layout.phone }" aria-label="Keypad in Play">
            <span v-for="key in keypad" :key="key" :class="{ zero: layout.withZero && key === '0' }">
              {{ key === " " ? "␣" : key }}<kbd v-if="layout.shortcuts.has(key)">{{ layout.shortcuts.get(key) }}</kbd>
            </span>
          </div>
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
          <label>Grey out after <input type="number" min="1" max="250000" v-written="write.greyAfter" placeholder="Off" @change="grey" /></label>
          <p class="note">How many of each character, including givens. The solver can switch this hint on.</p>
          <label class="check"><input type="checkbox" :checked="settings?.ignoreCase" @change="setWrite('ignoreCase', settings?.ignoreCase ? undefined : true)" />Ignore upper and lower case</label>
          <p class="note">{{ write.given.size }} given · {{ write.skip.size }} cells left out</p>
        </template>
        <template v-else-if="tool.name === 'Divide'">
          <p class="note">Compare borders and cuts. Any colours count.</p>
          <button v-if="!proposal.suggestedDivision" type="button" class="quiet" @click="change('Divide', undefined)">Remove Divide</button>
        </template>
        <template v-else-if="'choices' in tool">
          <div class="samples">
            <template v-for="(choice, i) of tool.choices" :key="i">
              <button v-if="tool.choices.length > 1" type="button" class="remove" :aria-label="'Remove ' + choiceWords(choice)"
                :title="'Remove ' + choiceWords(choice)" @click="drawing(tool.name, 'choices', withoutChoice(proposal, tool.name, tool.choices, choice))">
                <AnswerSample :choice="choice" /><span aria-hidden="true">×</span>
              </button>
              <AnswerSample v-else :choice="choice" />
            </template>
          </div>
          <button v-if="custom?.[tool.name]?.choices" type="button" class="quiet" @click="drawing(tool.name, 'choices', undefined)">
            {{ suggested(proposal, tool.name) ? "Use choices from End" : "Remove " + tool.name }}
          </button>
          <p v-if="'lands' in tool" class="note">{{ tool.given.size }} given · {{ tool.skip.size }} cells left out</p>
          <label v-if="tool.name === 'Place'" class="check">
            <input type="checkbox" :checked="custom?.Place?.ignoreDirection" @change="drawing('Place', 'ignoreDirection', custom?.Place?.ignoreDirection ? undefined : true)" />
            Ignore symbol direction
          </label>
          <label v-else-if="tool.name === 'Trace'" class="check">
            <input type="checkbox" :checked="custom?.Trace?.anyLook !== false" @change="drawing('Trace', 'anyLook', custom?.Trace?.anyLook === false ? undefined : false)" />
            Any border look counts
          </label>
          <label v-else-if="tool.name === 'Shade'" class="check">
            <input type="checkbox" :checked="custom?.Shade?.anyLook" @change="drawing('Shade', 'anyLook', custom?.Shade?.anyLook ? undefined : true)" />
            Any colour counts as filled
          </label>
          <template v-else>
            <label>Compare
              <select :value="custom?.Connect?.perLine === undefined ? 'auto' : custom.Connect.perLine ? 'lines' : 'pairs'" @change="grouping">
                <option value="auto">As drawn</option>
                <option value="pairs">Joined cells</option>
                <option value="lines">Each line</option>
              </select>
            </label>
            <label class="check">
              <input type="checkbox" :checked="custom?.Connect?.anyLook" @change="drawing('Connect', 'anyLook', custom?.Connect?.anyLook ? undefined : true)" />
              Any line look counts
            </label>
            <label v-if="proposal.canDirect" class="check">
              <input type="checkbox" :checked="custom?.Connect?.directed" @change="drawing('Connect', 'directed', custom?.Connect?.directed ? undefined : true)" />
              Count direction from the arrow or bulb
            </label>
          </template>
        </template>
        <AnswerWhere :kind="tool.name" :names="names" :proposal="proposal" @change="change(tool.name, $event)" />
        <StartLooks :kind="tool.name" :proposal="proposal" :showing="showing?.keys"
          @change="change(tool.name, $event)" @show="show(tool.name, $event)" />
      </div>
    </details>
    <button v-if="!write" type="button" class="quiet add" @click="setWrite('choices', '123456789')">+ Add Write</button>
    <button v-if="!proposal.division" type="button" class="quiet add" @click="change('Divide', { ...custom?.Divide, added: true })">+ Add Divide</button>
  </section>
</template>

<style scoped>
.panel > .answers { gap: 0.5rem; grid-template-columns: minmax(0, 1fr); }
.covered { color: var(--end); }
.warning, .problem { color: var(--start); }
.answers > details { border: 1px solid var(--edge); border-radius: 0.375rem; background: var(--shell); }
.answers > details[open] { border-color: var(--end); }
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
.keys.phone { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); }
.keys .zero { grid-column: 2; }
.keys span { min-width: 1.25rem; padding: 0.125rem; text-align: center; border: 1px solid var(--edge); border-radius: 0.1875rem; background: var(--deep); font-weight: 600; }
button { justify-content: flex-start; text-align: left; }
.add { border: 1px dashed var(--edge); justify-content: center; }
.add:not(:disabled):hover { border-color: var(--end); }
.remove { padding: 0.125rem 0.375rem 0.125rem 0.125rem; gap: 0.25rem; border-color: var(--edge); }
.remove span { color: var(--quiet); font-size: 1rem; }
</style>
