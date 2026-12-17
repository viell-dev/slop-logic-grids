<script setup lang="ts">
import { computed } from "vue";
import { boundsOfCells } from "../geometry/outline";
import { play } from "../help/play";
import { HELP, type Row } from "../help/rows";
import type { ToolId } from "../tools/toolbox";
import HelpFrame from "./HelpFrame.vue";
import Icon from "./Icon.vue";
import { TOOLS } from "./toolList";

const props = defineProps<{ tool: ToolId }>();
defineEmits<{ choose: [tool: ToolId]; close: [] }>();

const current = computed(() => TOOLS.find((entry) => entry.id === props.tool)!);
const rows = computed(() => HELP[props.tool].map((row) => {
  const { pictures, field } = play(props.tool, row);
  const { right, bottom } = boundsOfCells(field.lattice, field.cells)!;
  return { ...row, pictures, bounds: { width: Math.max(right, furthest(row, 0)), height: Math.max(bottom, furthest(row, 1)) } };
}));

/** A row can draw beyond the edge of its grid, and its frames must show that. */
const furthest = (row: Row, axis: 0 | 1) => Math.max(...row.moves.flatMap(({ way }) => way.map((point) => point[axis] + 0.35)));
</script>

<template>
  <section class="help" aria-label="Help">
    <header>
      <Icon :name="current.icon" />
      <h2>{{ current.name }}</h2>
      <kbd>{{ current.key }}</kbd>
      <span class="eyebrow">Help</span>
      <button type="button" class="quiet" @click="$emit('close')"><Icon name="close" />Close</button>
    </header>
    <nav aria-label="Help for">
      <button
        v-for="entry in TOOLS"
        :key="entry.id"
        type="button"
        :aria-pressed="entry.id === tool"
        @click="$emit('choose', entry.id)"
      >{{ entry.name }}</button>
    </nav>
    <ol>
      <li v-for="(row, i) in rows" :key="row.caption">
        <h3><span aria-hidden="true">{{ i + 1 }}</span>{{ row.caption }}</h3>
        <p class="hidden">{{ row.says }}</p>
        <div class="frames" :class="{ three: row.pictures.length === 3 }">
          <HelpFrame
            v-for="(picture, n) in row.pictures"
            :key="n"
            :picture="picture"
            :number="n + 1"
            :bounds="row.bounds"
            :look="row.look"
            :pans="tool === 'hand'"
          />
        </div>
      </li>
    </ol>
  </section>
</template>
