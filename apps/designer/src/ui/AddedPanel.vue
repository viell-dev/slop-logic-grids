<script setup lang="ts">
import { computed } from "vue";
import type { Key } from "../document/design";
import type { Added } from "./adds";
import { thumbOf } from "./sample";
import { Shapes } from "./Shapes";

/** What End adds to Start. A click on a line of the list selects the marks that it counts. */
const props = defineProps<{ added: Added }>();
defineEmits<{ take: [keys: readonly Key[]] }>();

const groups = computed(() => props.added.groups.map((group) => ({ ...group, thumb: thumbOf(group.using, shortened(group.text)) })));
/** The picture has room for two characters. */
const shortened = (text: string | undefined) => (text && [...text].length <= 2 ? text : undefined);
</script>

<template>
  <section class="added" aria-label="What End adds">
    <h3><span class="eyebrow">What End adds</span>{{ added.words }}</h3>
    <ul v-if="groups.length">
      <li v-for="{ keys, name, what, thumb } in groups" :key="keys[0]">
        <button type="button" :title="`Select ${keys.length === 1 ? 'it' : 'them'}`" @click="$emit('take', keys)">
          <svg class="thumb" :viewBox="thumb.box" aria-hidden="true"><Shapes :shapes="thumb.shapes" /></svg><b>{{ keys.length }}</b><span>{{ name }}</span><small>{{ what }}</small>
        </button>
      </li>
    </ul>
    <ul v-if="added.again.length || added.differ.length" class="odd">
      <li v-if="added.differ.length">
        <button type="button" title="Select them. Start has another text beneath" @click="$emit('take', added.differ)"><b>{{ added.differ.length }}</b><span>over another text of Start</span></button>
      </li>
      <li v-if="added.again.length">
        <button type="button" title="Select them. They are not counted above" @click="$emit('take', added.again)"><b>{{ added.again.length }}</b><span>the same as Start, adding nothing</span></button>
      </li>
    </ul>
    <p class="note">End is Start plus these marks. Correct a clue in Start and it is corrected here too.</p>
  </section>
</template>
