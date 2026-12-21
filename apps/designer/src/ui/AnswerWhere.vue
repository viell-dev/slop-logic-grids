<script setup lang="ts">
import { computed } from "vue";
import { PLACES, type AnswerKind, type AnswerPlace, type Answers, type Where } from "../document/design";
import { toolName, type Proposal } from "../play/proposal";
import { placeNames, whereFor } from "../play/where";

const props = defineProps<{ proposal: Proposal; kind: AnswerKind; names: ReadonlyMap<string, string> }>();
const emit = defineEmits<{ change: [tool: NonNullable<Answers[AnswerKind]>] }>();
const tool = computed(() => props.proposal.reading.answers?.[props.kind]);
const options = computed<readonly AnswerPlace[]>(() => PLACES[props.kind]);
const borders = computed(() => props.kind === "Trace" || props.kind === "Divide");
const where = computed(() => whereFor(props.proposal, props.kind));
const summary = computed(() => {
  const { grids, places } = where.value;
  const parts: string[] = [];
  if (props.names.size > 1) parts.push(grids.length === 1 ? props.names.get(grids[0]!)! : grids.length + " grids");
  if (options.value.length > 1) parts.push(places.map((place) => place === "cut" ? "cuts" : placeNames[place].toLowerCase()).join(", "));
  return parts.join(" · ");
});

function set<K extends keyof Where>(field: K, value?: Where[K]) {
  const next: Where = { ...tool.value };
  if (value) next[field] = value;
  else delete next[field];
  emit("change", next);
}

function toggle<T extends string>(all: readonly T[], selected: readonly T[], item: T) {
  return all.filter((one) => selected.includes(one) !== (one === item));
}
</script>

<template>
  <details v-if="names.size > 1 || tool?.grids || options.length > 1" class="where">
    <summary :aria-label="'Where for ' + toolName(proposal, kind)">Where <span>· {{ summary }}</span></summary>
    <div v-if="names.size > 1 || tool?.grids" role="group" aria-label="Grids">
      <b>Grids</b>
      <label v-for="[id, name] in names" :key="id">
        <input type="checkbox" :checked="where.grids.includes(id)" :disabled="where.grids.length === 1 && where.grids[0] === id"
          @change="set('grids', toggle([...names.keys()], where.grids, id))" />
        {{ name }}
      </label>
      <button v-if="tool?.grids" type="button" class="quiet" @click="set('grids')">Use grids from End</button>
    </div>
    <div v-if="options.length > 1" role="group" aria-label="Places">
      <b>Places</b>
      <label v-for="place in options" :key="place">
        <input type="checkbox" :checked="where.places.includes(place)"
          :disabled="borders ? place === 'side' : where.places.length === 1 && where.places[0] === place"
          @change="set('on', borders && !where.places.includes('cut') ? undefined : toggle(options, where.places, place))" />
        {{ placeNames[place] }}
      </label>
      <p v-if="where.places.includes('piece')" class="note">Pieces are the parts of a cell separated by cuts in Start.</p>
      <p v-if="borders" class="note">Sides include half sides.</p>
      <button v-if="tool?.on && !borders" type="button" class="quiet" @click="set('on')">Use places from End</button>
    </div>
  </details>
</template>

<style scoped>
.where { border-top: 1px solid var(--line); padding-top: 0.375rem; }
summary { cursor: pointer; overflow-wrap: anywhere; }
summary::marker { color: var(--end); }
summary span { color: var(--quiet); font-size: 0.75rem; }
div { display: grid; gap: 0.375rem; margin: 0.625rem 0 0 0.75rem; }
b { font-size: 0.75rem; color: var(--quiet); }
label { display: flex; align-items: center; gap: 0.375rem; overflow-wrap: anywhere; cursor: pointer; }
label:has(:disabled) { cursor: default; }
.note { padding: 0; }
</style>
