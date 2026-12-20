<script setup lang="ts">
import type { Block } from "../document/rulesText";

/** Formatted rules. They are built from what was read, and nothing in them is ever markup of the page. */
defineProps<{ blocks: readonly Block[] }>();
</script>

<template>
  <template v-for="(block, i) in blocks" :key="i">
    <p v-if="block.kind === 'paragraph'">
      <template v-for="(line, n) in block.lines" :key="n">
        <br v-if="n" />
        <component :is="bold ? 'strong' : 'span'" v-for="({ text, bold, italic }, r) in line" :key="r"><em v-if="italic">{{ text }}</em><template v-else>{{ text }}</template></component>
      </template>
    </p>
    <component :is="block.ordered ? 'ol' : 'ul'" v-else :class="{ loose: block.loose }">
      <li v-for="(item, n) in block.items" :key="n">
        <span class="sign" :aria-hidden="!block.ordered">{{ item.sign || "•" }}</span>
        <div><RulesText :blocks="item.blocks" /></div>
      </li>
    </component>
  </template>
</template>
