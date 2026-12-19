<script setup lang="ts">
import type { Key } from "../document/design";
import type { Drawing } from "../document/document";
import type { Way } from "../sheet/stacking";
import Icon from "./Icon.vue";
import type { Here, Selected } from "./selected";

/** What lies where the last click of Select was, and what can be done with the marks that are selected. */
defineProps<{ here: Here | null; selected: boolean; sharing: Selected["sharing"]; other: Drawing }>();
defineEmits<{ take: [key: Key, more: boolean]; same: []; duplicate: []; arrange: [way: Way]; share: [how: "beside" | "over"]; move: []; remove: [] }>();

const WAYS = [["beside", "Side by side"], ["over", "Over each other"]] as const;
</script>

<template>
  <section v-if="here?.marks.length" class="here" aria-label="Here">
    <h3><span class="eyebrow">Here</span>{{ here.where || "off the grid" }}</h3>
    <ol>
      <li v-for="({ key, words, look, chosen }, i) in here.marks" :key="key">
        <button type="button" :aria-pressed="chosen" :title="[words, look].filter(Boolean).join(' · ')" @click="$emit('take', key, $event.shiftKey)">
          <b aria-hidden="true">{{ i + 1 }}</b><span>{{ words }}</span><small>{{ look }}</small>
        </button>
      </li>
    </ol>
  </section>
  <section v-if="selected" class="with" aria-label="With the selection">
    <h3 class="eyebrow">With the selection</h3>
    <fieldset v-if="sharing" class="segments" title="How the texts and symbols share their place">
      <legend class="eyebrow">On one place</legend>
      <label v-for="[how, name] in WAYS" :key="how">
        <input type="radio" name="sharing" :value="how" :checked="how === sharing" @change="$emit('share', how)" /><span>{{ name }}</span>
      </label>
    </fieldset>
    <div>
      <button type="button" title="In front of the next thing that lies over it (Page Up)" @click="$emit('arrange', 1)"><Icon name="forward" />Bring forward</button>
      <button type="button" title="Behind the next thing that lies under it (Page Down)" @click="$emit('arrange', -1)"><Icon name="back" />Send back</button>
      <button type="button" title="A copy beside it (Ctrl+D). Ctrl+C, X and V copy, cut and paste" @click="$emit('duplicate')"><Icon name="duplicate" />Duplicate</button>
      <button type="button" class="delete" title="Delete (Del)" @click="$emit('remove')"><Icon name="delete" />Delete</button>
      <button type="button" class="wide" title="Every mark in the design that looks like these, wherever it is" @click="$emit('same')"><Icon name="alike" />Select same look</button>
      <button type="button" class="wide" title="Take them to the other drawing, which shows then" @click="$emit('move')"><Icon :name="other" />Move to {{ other === "end" ? "End" : "Start" }}</button>
    </div>
  </section>
</template>
