<script setup lang="ts">
import type { Key } from "../document/design";
import Icon from "./Icon.vue";
import type { Here } from "./selected";

/** What lies where the last click of Select was, and what can be done with the marks that are selected. */
defineProps<{ here: Here | null; selected: boolean }>();
defineEmits<{ take: [key: Key, more: boolean]; same: []; remove: [] }>();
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
    <div>
      <button type="button" title="Every mark in the design that looks like these, wherever it is" @click="$emit('same')"><Icon name="alike" />Select same look</button>
      <button type="button" class="delete" title="Delete (Del)" @click="$emit('remove')"><Icon name="delete" />Delete</button>
    </div>
  </section>
</template>
